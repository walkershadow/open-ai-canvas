package handler

import (
	"bytes"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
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

// A separate test executable hosts the actual API. There are no production test routes.
func TestBalanceMigrationProcessHost(t *testing.T) {
	if os.Getenv("CANVAS_TEST_MIGRATION_CHILD") != "1" {
		t.Skip("subprocess only")
	}
	dsn := os.Getenv("CANVAS_TEST_CHILD_DSN")
	u, err := url.Parse(dsn)
	if err != nil || u.Hostname() != "127.0.0.1" || !strings.HasPrefix(u.Query().Get("search_path"), "migration_process_") {
		t.Fatal("isolated schema required")
	}
	cert, err := os.ReadFile(os.Getenv("CANVAS_TEST_CA_FILE"))
	if err != nil {
		t.Fatal(err)
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(cert) {
		t.Fatal("invalid test CA")
	}
	t.Setenv("GODEBUG", os.Getenv("GODEBUG")+",x509usefallbackroots=1")
	x509.SetFallbackRoots(pool)
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	svc := service.New(repository.New(db), os.Getenv("CANVAS_TEST_DATA_DIR"))
	defer svc.Close()
	ConfigureRuntime(svc)
	r := gin.New()
	r.Use(gin.Recovery())
	RegisterCanvasAPI(r.Group("/api"), svc)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(os.Getenv("CANVAS_TEST_READY_FILE"), []byte("http://"+ln.Addr().String()), 0600); err != nil {
		t.Fatal(err)
	}
	if err = http.Serve(ln, r); err != nil {
		t.Fatal(err)
	}
}

type migrationProcess struct {
	cmd  *exec.Cmd
	base string
}

func (p *migrationProcess) stop() {
	if p != nil && p.cmd != nil {
		_ = p.cmd.Process.Kill()
		_ = p.cmd.Wait()
		p.cmd = nil
	}
}

func TestBalanceMigrationMultiProcessRecovery(t *testing.T) {
	source, dsn, redisURL := os.Getenv("CANVAS_TEST_MIGRATION_SOURCE_URL"), os.Getenv("CANVAS_TEST_POSTGRES_DSN"), os.Getenv("CANVAS_TEST_REDIS_URL")
	if source == "" || dsn == "" || redisURL == "" {
		t.Skip("requires isolated source, PostgreSQL and Redis")
	}
	for _, raw := range []string{source, dsn, redisURL} {
		u, e := url.Parse(raw)
		if e != nil || u.Hostname() != "127.0.0.1" {
			t.Fatal("literal loopback required")
		}
	}
	u, _ := url.Parse(dsn)
	if !strings.Contains(u.Path, "test") {
		t.Fatal("test database required")
	}
	admin, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	adminSQL, _ := admin.DB()
	defer adminSQL.Close()
	schema := fmt.Sprintf("migration_process_%d", time.Now().UnixNano())
	if err = admin.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		if e := admin.Exec("DROP SCHEMA " + schema + " CASCADE").Error; e != nil {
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
	sql, _ := db.DB()
	sql.SetMaxOpenConns(16)
	defer sql.Close()
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	repo := repository.New(db)
	dir := t.TempDir()
	client := &http.Client{Timeout: 45 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	control := func(path string, payload any, out any) {
		t.Helper()
		raw, _ := json.Marshal(payload)
		req, _ := http.NewRequest("POST", source+"/__test/"+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-Control", "local-migration-test")
		res, e := client.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != 200 {
			t.Fatalf("source control %s: %d %s", path, res.StatusCode, body)
		}
		if out != nil {
			if e = json.Unmarshal(body, out); e != nil {
				t.Fatal(e)
			}
		}
	}
	type barrier struct {
		path    string
		before  bool
		reached chan struct{}
		release chan struct{}
	}
	var mu sync.Mutex
	var gate *barrier
	var pageProxy *httputil.ReverseProxy
	if raw := os.Getenv("CANVAS_TEST_MIGRATION_PAGE_URL"); raw != "" {
		pageURL, e := url.Parse(raw)
		if e != nil || pageURL.Hostname() != "127.0.0.1" {
			t.Fatal("page origin must be loopback")
		}
		pageProxy = httputil.NewSingleHostReverseProxy(pageURL)
	}
	proxy := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Next development hydration also needs streaming and WebSocket upgrades.
		if pageProxy != nil && !strings.HasPrefix(r.URL.Path, "/internal/") && !strings.HasPrefix(r.URL.Path, "/__test/") {
			pageProxy.ServeHTTP(w, r)
			return
		}
		mu.Lock()
		g := gate
		if g != nil && g.path == r.URL.Path {
			gate = nil
		} else {
			g = nil
		}
		mu.Unlock()
		if g != nil && g.before {
			close(g.reached)
			<-g.release
			return
		}
		req, e := http.NewRequest(r.Method, source+r.URL.RequestURI(), r.Body)
		if e != nil {
			t.Error(e)
			return
		}
		req.Header = r.Header.Clone()
		res, e := client.Do(req)
		if e != nil {
			t.Error(e)
			w.WriteHeader(502)
			return
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		if g != nil {
			if res.StatusCode != 200 {
				t.Errorf("barrier source status %d", res.StatusCode)
			}
			close(g.reached)
			<-g.release
			return
		}
		for k, vs := range res.Header {
			for _, v := range vs {
				w.Header().Add(k, v)
			}
		}
		w.WriteHeader(res.StatusCode)
		_, _ = w.Write(body)
	}))
	if addr := os.Getenv("CANVAS_TEST_MIGRATION_TLS_ADDR"); addr != "" {
		if !strings.HasPrefix(addr, "127.0.0.1:") {
			t.Fatal("TLS listener must be loopback")
		}
		_ = proxy.Listener.Close()
		proxy.Listener, err = net.Listen("tcp", addr)
		if err != nil {
			t.Fatal(err)
		}
	}
	proxy.StartTLS()
	defer proxy.Close()
	certFile := filepath.Join(dir, "ca.pem")
	if err = os.WriteFile(certFile, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: proxy.Certificate().Raw}), 0600); err != nil {
		t.Fatal(err)
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	start := func() *migrationProcess {
		t.Helper()
		ready := filepath.Join(dir, fmt.Sprintf("ready-%d", time.Now().UnixNano()))
		logFile, e := os.Create(ready + ".log")
		if e != nil {
			t.Fatal(e)
		}
		cmd := exec.Command(exe, "-test.run=^TestBalanceMigrationProcessHost$", "-test.timeout=30m")
		cmd.Env = append(os.Environ(), "CANVAS_TEST_MIGRATION_CHILD=1", "CANVAS_TEST_CHILD_DSN="+u.String(), "CANVAS_TEST_READY_FILE="+ready, "CANVAS_TEST_CA_FILE="+certFile, "CANVAS_TEST_DATA_DIR="+dir, "REDIS_URL="+redisURL, "CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS=127.0.0.1", "NO_PROXY=127.0.0.1", "no_proxy=127.0.0.1", "CANVAS_BALANCE_MIGRATION_ENABLED=true", "CANVAS_BALANCE_MIGRATION_SITE=new", "CANVAS_BALANCE_MIGRATION_SOURCE_SITE=old", "CANVAS_BALANCE_MIGRATION_SOURCE_URL="+proxy.URL, "CANVAS_BALANCE_MIGRATION_KEY_ID=test", `CANVAS_BALANCE_MIGRATION_KEYS={"test":"test-only-migration-secret-32-bytes"}`)
		cmd.Stdout = logFile
		cmd.Stderr = logFile
		if e = cmd.Start(); e != nil {
			t.Fatal(e)
		}
		_ = logFile.Close()
		p := &migrationProcess{cmd: cmd}
		t.Cleanup(p.stop)
		until := time.Now().Add(30 * time.Second)
		for time.Now().Before(until) {
			if raw, e := os.ReadFile(ready); e == nil {
				p.base = string(raw)
				return p
			}
			time.Sleep(50 * time.Millisecond)
		}
		raw, _ := os.ReadFile(ready + ".log")
		t.Fatalf("child failed to start: %s", raw)
		return nil
	}
	a, b := start(), start()
	defer func() { a.stop(); b.stop() }()
	call := func(base, user, method, path string, payload any) (int, []byte, error) {
		raw, _ := json.Marshal(payload)
		req, e := http.NewRequest(method, base+path, bytes.NewReader(raw))
		if e != nil {
			return 0, nil, e
		}
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: auth.SessionCookieName, Value: user + ".test-token"})
		res, e := client.Do(req)
		if e != nil {
			return 0, nil, e
		}
		defer res.Body.Close()
		body, e := io.ReadAll(res.Body)
		return res.StatusCode, body, e
	}
	seed := func(user string, role model.UserRole) {
		hash, e := auth.HashPassword("P5-test-only-password")
		if e != nil {
			t.Fatal(e)
		}
		for _, v := range []any{&model.User{ID: user, Username: user, DisplayName: user, Status: model.UserStatusActive, Role: role, PasswordHash: hash}, &model.AuthSession{ID: user, UserID: user, TokenHash: auth.HashToken("test-token"), ExpiresAt: time.Now().Add(time.Hour)}} {
			if e = db.Create(v).Error; e != nil {
				t.Fatal(e)
			}
		}
	}
	for _, phase := range []string{"reserve", "commit", "release"} {
		t.Run(phase, func(t *testing.T) {
			user := fmt.Sprintf("proc_%d", time.Now().UnixNano())
			sourceUser := "source_" + user
			seed(user, model.UserRoleUser)
			control("seed", map[string]string{"source_user_id": sourceUser, "paid_quota": "500001"}, nil)
			// Two independent hosts must not create two active transfers for one account.
			type reply struct {
				status int
				body   []byte
				err    error
			}
			replies := make(chan reply, 2)
			for _, p := range []*migrationProcess{a, b} {
				go func(base string) {
					s, b, e := call(base, user, "POST", "/api/wallet/migrations", map[string]any{})
					replies <- reply{s, b, e}
				}(p.base)
			}
			var started struct {
				Data struct {
					Migration model.BalanceMigration
					State     string
				}
			}
			winners := 0
			for range 2 {
				r := <-replies
				if r.err != nil {
					t.Fatal(r.err)
				}
				if r.status == 200 {
					winners++
					if e := json.Unmarshal(r.body, &started); e != nil {
						t.Fatal(e)
					}
				} else if r.status != 409 {
					t.Fatalf("start: %d %s", r.status, r.body)
				}
			}
			if winners != 1 {
				t.Fatal("multiple active transfers", winners)
			}
			id := started.Data.Migration.ID
			var code struct{ Code string }
			control("authorize", map[string]string{"source_user_id": sourceUser, "migration_id": id, "destination_user_id": user, "state": started.Data.State}, &code)
			g := &barrier{path: "/internal/migrations/" + id + "/" + phase, before: phase == "commit", reached: make(chan struct{}), release: make(chan struct{})}
			if phase == "release" {
				// Stop first after reserve to leave an authorized, uncredited transfer.
				pre := &barrier{path: "/internal/migrations/" + id + "/reserve", reached: make(chan struct{}), release: make(chan struct{})}
				mu.Lock()
				gate = pre
				mu.Unlock()
				done := make(chan struct{})
				go func() {
					defer close(done)
					_, _, _ = call(a.base, user, "POST", "/api/wallet/migrations/"+id+"/authorize", map[string]string{"state": started.Data.State, "code": code.Code})
				}()
				select {
				case <-pre.reached:
				case <-time.After(25 * time.Second):
					t.Fatal("reserve checkpoint missing")
				}
				a.stop()
				close(pre.release)
				<-done
				a = start()
			}
			mu.Lock()
			gate = g
			mu.Unlock()
			done := make(chan struct{})
			operation, payload := "authorize", any(map[string]string{"state": started.Data.State, "code": code.Code})
			if phase == "release" {
				operation = "cancel"
				payload = map[string]any{}
			}
			go func() {
				defer close(done)
				_, _, _ = call(a.base, user, "POST", "/api/wallet/migrations/"+id+"/"+operation, payload)
			}()
			select {
			case <-g.reached:
			case <-time.After(25 * time.Second):
				t.Fatal("checkpoint missing", phase)
			}
			row, e := repo.BalanceMigration(user, id)
			if e != nil {
				t.Fatal(e)
			}
			want := "authorized"
			if phase == "commit" {
				want = "destination_credited"
			}
			if phase == "release" {
				want = "cancelled"
			}
			if row.Status != want {
				t.Fatal("wrong durable checkpoint", row.Status, want)
			}
			oldPID := a.cmd.Process.Pid
			a.stop()
			close(g.release)
			<-done
			a = start()
			if a.cmd.Process.Pid == oldPID {
				t.Fatal("process did not restart")
			}
			var wg sync.WaitGroup
			for i := 0; i < 6; i++ {
				base := a.base
				if i%2 == 1 {
					base = b.base
				}
				wg.Add(1)
				go func(base string) {
					defer wg.Done()
					status, body, e := call(base, user, "POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{})
					if e != nil || (status != 200 && status != 409) {
						t.Errorf("resume %d %s %v", status, body, e)
					}
				}(base)
			}
			wg.Wait()
			control("sync", map[string]string{"source_user_id": sourceUser}, nil)
			for _, p := range []*migrationProcess{a, b} {
				status, body, e := call(p.base, user, "POST", "/api/wallet/migrations/"+id+"/resume", map[string]any{})
				if e != nil || status != 200 {
					t.Fatalf("final resume %d %s %v", status, body, e)
				}
			}
			row, _ = repo.BalanceMigration(user, id)
			account, e := repo.CreditAccount(user)
			if e != nil {
				t.Fatal(e)
			}
			var count int64
			db.Model(&model.CreditLedgerEntry{}).Where("user_id = ? AND type = ?", user, "balance_migration").Count(&count)
			wantAmount, wantCount, final := int64(100000200), int64(1), "completed"
			if phase == "release" {
				wantAmount, wantCount, final = 0, 0, "released"
			}
			if account.AvailableMicrocredits != wantAmount || count != wantCount || row.Status != final || row.SyncStatus != "succeeded" {
				t.Fatal("restart accounting mismatch", account.AvailableMicrocredits, count, row.Status, row.SyncStatus)
			}
			var old struct {
				Status         string `json:"status"`
				Held           string `json:"held_quota"`
				Transferred    string `json:"transferred_quota"`
				Available      string `json:"available_paid_quota"`
				HoldEntries    int    `json:"hold_entries"`
				ReleaseEntries int    `json:"release_entries"`
			}
			control("inspect", map[string]string{"source_user_id": sourceUser, "migration_id": id}, &old)
			if old.Held != "0" || old.HoldEntries != 1 {
				t.Fatal("source hold mismatch", old)
			}
			if phase == "release" {
				if old.Status != "released" || old.Available != "500001" || old.Transferred != "0" || old.ReleaseEntries != 1 {
					t.Fatal(old)
				}
			} else if old.Status != "committed" || old.Available != "0" || old.Transferred != "500001" || old.ReleaseEntries != 0 {
				t.Fatal(old)
			}
			t.Logf("SIGKILL %s: oldPID=%d newPID=%d ledger=%d microcredits=%d status=%s; two hosts recovered same transfer", phase, oldPID, a.cmd.Process.Pid, count, wantAmount, final)
		})
	}
	if hold := os.Getenv("CANVAS_TEST_BROWSER_HOLD_FILE"); hold != "" {
		seed("p5_browser_user", model.UserRoleUser)
		seed("p5_browser_admin", model.UserRoleAdmin)
		info := map[string]string{"destinationURL": a.base, "secondURL": b.base, "sourceURL": source, "proxyURL": proxy.URL, "schema": schema, "username": "p5_browser_user", "adminUsername": "p5_browser_admin", "password": "P5-test-only-password"}
		raw, _ := json.Marshal(info)
		if err = os.WriteFile(hold+".json", raw, 0600); err != nil {
			t.Fatal(err)
		}
		t.Log("BROWSER_READY", hold+".json")
		until := time.Now().Add(25 * time.Minute)
		for time.Now().Before(until) {
			if _, e := os.Stat(hold); e == nil {
				return
			}
			time.Sleep(time.Second)
		}
		t.Fatal("browser hold deadline exceeded")
	}
}
