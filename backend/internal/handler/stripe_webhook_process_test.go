package handler

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"yingce/backend/internal/auth"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

// Explicit opt-in, loopback, test database and random schema prevent accidental
// production use. Child hosts expose only the real application routes.
func TestStripeWebhookProcessHost(t *testing.T) {
	if os.Getenv("CANVAS_TEST_STRIPE_CHILD") != "1" {
		t.Skip("subprocess only")
	}
	u, err := url.Parse(os.Getenv("CANVAS_TEST_STRIPE_DSN"))
	if err != nil || u.Hostname() != "127.0.0.1" || !strings.Contains(u.Path, "test") || !strings.HasPrefix(u.Query().Get("search_path"), "stripe_process_") {
		t.Fatal("isolated PostgreSQL required")
	}
	db, err := gorm.Open(postgres.Open(u.String()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(repository.New(db), os.Getenv("CANVAS_TEST_STRIPE_DATA"))
	defer svc.Close()
	ConfigureRuntime(svc)
	r := gin.New()
	r.Use(gin.Recovery())
	RegisterCanvasAPI(r.Group("/api"), svc)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(os.Getenv("CANVAS_TEST_STRIPE_READY"), []byte("http://"+ln.Addr().String()), 0600); err != nil {
		t.Fatal(err)
	}
	if err = http.Serve(ln, r); err != nil {
		t.Fatal(err)
	}
}

func TestStripeWebhookPostgresMultiProcess(t *testing.T) {
	dsn := os.Getenv("CANVAS_TEST_STRIPE_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("requires isolated Stripe PostgreSQL DSN")
	}
	u, err := url.Parse(dsn)
	if err != nil || u.Hostname() != "127.0.0.1" || !strings.Contains(u.Path, "test") {
		t.Fatal("literal loopback and test database required")
	}
	t.Setenv("CANVAS_REGISTRATION_ENABLED", "false")
	t.Setenv("CANVAS_BALANCE_MIGRATION_ENABLED", "false")
	t.Setenv("CANVAS_GOOGLE_CLIENT_ID", "")
	t.Setenv("CANVAS_GOOGLE_CLIENT_SECRET", "")
	base, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	baseSQL, _ := base.DB()
	defer baseSQL.Close()
	schema := fmt.Sprintf("stripe_process_%d", time.Now().UnixNano())
	if err = base.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		if e := base.Exec("DROP SCHEMA " + schema + " CASCADE").Error; e != nil {
			t.Error(e)
		}
	}()
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := gorm.Open(postgres.Open(u.String()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	pool, _ := db.DB()
	pool.SetMaxOpenConns(16)
	defer pool.Close()
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	svc := service.New(repository.New(db), dir)
	defer svc.Close()
	hash, err := auth.HashPassword("Stripe-test-only-password")
	if err != nil {
		t.Fatal(err)
	}
	admin := &model.User{ID: "stripe_admin", Username: "stripe_admin", DisplayName: "Stripe test admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive, PasswordHash: hash}
	for _, row := range []any{admin, &model.User{ID: "stripe_member", Username: "stripe_member", Role: model.UserRoleUser, Status: model.UserStatusActive, PasswordHash: hash}, &model.AuthSession{ID: "stripe_test_session", UserID: admin.ID, TokenHash: auth.HashToken("fixture-token"), ExpiresAt: time.Now().Add(time.Hour)}, &model.CreditAccount{ID: "stripe_wallet", UserID: "stripe_member"}} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	config, err := svc.UpdatePaymentProviderConfig(admin, "stripe", service.UpdatePaymentProviderConfigRequest{Enabled: false, CloseAfterMinutes: 60, Values: map[string]string{"siteId": "frameisle", "secretKey": "sk_test_fixture", "webhookSecret": "whsec_fixture", "settlementCurrency": "USD", "publicBaseUrl": "https://frameisle.example"}})
	if err != nil {
		t.Fatal(err)
	}
	order := &model.PaymentOrder{ID: "stripe_order", IdempotencyKey: "stripe_order", UserID: "stripe_member", MerchantOrderNo: "fixtureorder", ProviderID: "stripe", ProviderConfigID: config.ConfigID, ProviderConfigVersion: config.Version, Status: model.PaymentOrderPending, AmountFen: 500, Currency: "USD", ChargeAmountFen: 500, ChargeCurrency: "USD", CreditsMicrocredits: 1000000, CheckoutValue: "https://checkout.stripe.com/c/pay/cs_test_fixtureorder"}
	if err = db.Create(order).Error; err != nil {
		t.Fatal(err)
	}
	exe, _ := os.Executable()
	type host struct {
		cmd  *exec.Cmd
		base string
	}
	stop := func(p *host) {
		if p.cmd != nil {
			_ = p.cmd.Process.Kill()
			_ = p.cmd.Wait()
			p.cmd = nil
		}
	}
	start := func() *host {
		t.Helper()
		ready := filepath.Join(dir, fmt.Sprintf("ready-%d", time.Now().UnixNano()))
		logFile, e := os.Create(ready + ".log")
		if e != nil {
			t.Fatal(e)
		}
		cmd := exec.Command(exe, "-test.run=^TestStripeWebhookProcessHost$", "-test.timeout=40m")
		// Do not forward deployment credentials or provider configuration.
		for _, key := range []string{"PATH", "HOME", "TMPDIR", "GOCACHE"} {
			if value := os.Getenv(key); value != "" {
				cmd.Env = append(cmd.Env, key+"="+value)
			}
		}
		cmd.Env = append(cmd.Env, "CANVAS_TEST_STRIPE_CHILD=1", "CANVAS_TEST_STRIPE_DSN="+u.String(), "CANVAS_TEST_STRIPE_DATA="+dir, "CANVAS_TEST_STRIPE_READY="+ready, "CANVAS_REGISTRATION_ENABLED=false", "CANVAS_BALANCE_MIGRATION_ENABLED=false", "GIN_MODE=release")
		cmd.Stdout = logFile
		cmd.Stderr = logFile
		if e = cmd.Start(); e != nil {
			t.Fatal(e)
		}
		logFile.Close()
		p := &host{cmd: cmd}
		t.Cleanup(func() { stop(p) })
		until := time.Now().Add(45 * time.Second)
		for time.Now().Before(until) {
			if raw, e := os.ReadFile(ready); e == nil {
				p.base = string(raw)
				return p
			}
			time.Sleep(50 * time.Millisecond)
		}
		t.Fatal("child startup timeout; inspect isolated fixture log")
		return nil
	}
	a, b := start(), start()
	defer func() { stop(a); stop(b) }()
	client := &http.Client{Timeout: 30 * time.Second, Transport: &http.Transport{Proxy: nil}}
	type reply struct {
		status int
		body   []byte
		err    error
	}
	call := func(base, method, path string, payload []byte, signed string, admin bool) reply {
		req, e := http.NewRequest(method, base+path, bytes.NewReader(payload))
		if e != nil {
			return reply{err: e}
		}
		req.Header.Set("Content-Type", "application/json")
		if signed != "" {
			req.Header.Set("Stripe-Signature", signed)
		}
		if admin {
			req.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: "stripe_test_session.fixture-token"})
		}
		res, e := client.Do(req)
		if e != nil {
			return reply{err: e}
		}
		defer res.Body.Close()
		raw, e := io.ReadAll(res.Body)
		return reply{res.StatusCode, raw, e}
	}
	adminCall := func(base string, input service.UpdatePaymentWebhookRequest) reply {
		raw, _ := json.Marshal(input)
		return call(base, "PUT", "/api/admin/payments/stripe/webhook", raw, "", true)
	}
	concurrentAdmin := func(revision int64, action string) (string, service.UpdatePaymentWebhookRequest) {
		t.Helper()
		type result struct {
			r     reply
			input service.UpdatePaymentWebhookRequest
		}
		ch := make(chan result, 2)
		gate := make(chan struct{})
		for i, p := range []*host{a, b} {
			go func(i int, p *host) {
				input := service.UpdatePaymentWebhookRequest{Revision: revision, Action: action, OverlapHours: 1}
				if action == "rotate" {
					input.Secret = fmt.Sprintf("whsec_racer_%d", i)
				}
				<-gate
				ch <- result{adminCall(p.base, input), input}
			}(i, p)
		}
		close(gate)
		wins := 0
		var winning service.UpdatePaymentWebhookRequest
		for range 2 {
			r := <-ch
			if r.r.err != nil {
				t.Fatal(r.r.err)
			}
			if r.r.status == 200 {
				wins++
				winning = r.input
			} else if r.r.status != 400 && r.r.status != 500 {
				t.Fatalf("unexpected CAS status %d", r.r.status)
			}
		}
		if wins != 1 {
			t.Fatalf("CAS winners=%d", wins)
		}
		t.Logf("%s: two OS processes, one configuration winner", action)
		return winning.Secret, winning
	}
	concurrentAdmin(0, "initialize")
	key, _ := concurrentAdmin(1, "rotate")
	post := func(base, path, eventID, secret string) reply {
		stamp := strconv.FormatInt(time.Now().Unix(), 10)
		body, _ := json.Marshal(map[string]any{"id": eventID, "type": "checkout.session.completed", "created": time.Now().Unix(), "livemode": false, "data": map[string]any{"object": map[string]any{"id": "cs_test_fixtureorder", "object": "checkout.session", "mode": "payment", "client_reference_id": "fixtureorder", "amount_total": 500, "currency": "usd", "status": "complete", "payment_status": "paid", "livemode": false, "metadata": map[string]string{"site": "frameisle", "yingce_order": "fixtureorder"}}}})
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write(append([]byte(stamp+"."), body...))
		return call(base, "POST", path, body, "t="+stamp+",v1="+hex.EncodeToString(mac.Sum(nil)), false)
	}
	for _, distinct := range []bool{false, true} {
		ch := make(chan reply, 24)
		gate := make(chan struct{})
		for i := 0; i < 24; i++ {
			go func(i int) {
				<-gate
				p, path, k := a, "/api/payments/notify/stripe", key
				if i%2 == 0 {
					p = b
					path += "/" + config.ConfigID
					k = "whsec_fixture"
				}
				id := "evt_shared"
				if distinct {
					id = fmt.Sprintf("evt_distinct_%d", i)
				}
				ch <- post(p.base, path, id, k)
			}(i)
		}
		close(gate)
		for range 24 {
			r := <-ch
			if r.err != nil || r.status != 200 {
				t.Fatalf("callback status=%d err=%v", r.status, r.err)
			}
		}
	}
	assertMoney := func() {
		t.Helper()
		wallet, e := repository.New(db).CreditAccount("stripe_member")
		if e != nil || wallet.AvailableMicrocredits != 1000000 || wallet.ReservedMicrocredits != 0 {
			t.Fatal("wallet mismatch", e)
		}
		var n int64
		if e = db.Model(&model.CreditLedgerEntry{}).Count(&n).Error; e != nil || n != 1 {
			t.Fatal("ledger not unique", n, e)
		}
	}
	assertMoney()
	var inbox int64
	db.Model(&model.PaymentNotification{}).Count(&inbox)
	if inbox != 25 {
		t.Fatalf("inbox=%d want25", inbox)
	}
	var audits int64
	db.Model(&model.AdminAuditEvent{}).Where("action LIKE ?", "payment_webhook.%").Count(&audits)
	if audits != 2 {
		t.Fatalf("audit=%d", audits)
	}
	t.Logf("24 shared-event + 24 distinct-event deliveries: inbox=%d ledger=1 credit=1000000", inbox)
	if r := adminCall(a.base, service.UpdatePaymentWebhookRequest{Revision: 2, Action: "revoke_previous"}); r.status != 200 {
		t.Fatal("revoke failed", r.status)
	}
	for _, p := range []*host{a, b} {
		if r := post(p.base, "/api/payments/notify/stripe/"+config.ConfigID, "evt_revoked", "whsec_fixture"); r.status != 400 {
			t.Fatal("revoked key accepted", r.status)
		}
	}
	if r := adminCall(a.base, service.UpdatePaymentWebhookRequest{Revision: 3, Action: "rotate", Secret: "whsec_expiry_final", OverlapHours: 1}); r.status != 200 {
		t.Fatal("expiry rotation failed", r.status)
	}
	if err = db.Model(&model.PaymentWebhook{}).Where("provider_id = ?", "stripe").Update("previous_expires_at", time.Now().UTC().Add(-time.Second)).Error; err != nil {
		t.Fatal(err)
	}
	for _, p := range []*host{a, b} {
		if r := post(p.base, "/api/payments/notify/stripe/"+config.ConfigID, "evt_expired", key); r.status != 400 {
			t.Fatal("expired key accepted", r.status)
		}
	}
	key = "whsec_expiry_final"
	t.Log("expiry: both processes reject the previous key using the persisted UTC deadline")
	stop(a)
	a = start()
	stop(b)
	b = start()
	if r := post(a.base, "/api/payments/notify/stripe", "evt_after_restart", key); r.status != 200 {
		t.Fatal("restart lost current key", r.status)
	}
	if r := post(b.base, "/api/payments/notify/stripe", "evt_after_restart_revoked", "whsec_fixture"); r.status != 400 {
		t.Fatal("restart revived old key", r.status)
	}
	assertMoney()
	t.Log("restart: both hosts retain key revocation and unique credit")
	if hold := os.Getenv("CANVAS_TEST_STRIPE_BROWSER_HOLD_FILE"); hold != "" {
		// Only this random fixture schema is reset for the real admin UI workflow.
		if err = db.Delete(&model.PaymentWebhook{}, "provider_id = ?", "stripe").Error; err != nil {
			t.Fatal(err)
		}
		info := map[string]string{"backendURL": a.base, "secondURL": b.base, "schema": schema, "username": "stripe_admin", "password": "Stripe-test-only-password"}
		raw, _ := json.Marshal(info)
		if err = os.WriteFile(hold+".json", raw, 0600); err != nil {
			t.Fatal(err)
		}
		t.Log("BROWSER_READY", hold+".json")
		until := time.Now().Add(30 * time.Minute)
		for time.Now().Before(until) {
			if _, e := os.Stat(hold); e == nil {
				assertMoney()
				return
			}
			time.Sleep(time.Second)
		}
		t.Fatal("browser hold deadline exceeded")
	}
}
