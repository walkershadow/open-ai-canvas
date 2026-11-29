package app

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/payment"
	"yingce/backend/internal/repository"
	plugins "yingce/backend/payment-plugins"
)

func fixedStripeFixture(t *testing.T) (*Service, *gorm.DB, *model.User) {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	pool, _ := db.DB()
	pool.SetMaxOpenConns(1)
	t.Cleanup(func() { pool.Close() })
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	s := &Service{repo: repository.New(db), dataDir: t.TempDir()}
	s.paymentRegistry, err = payment.NewRegistry(plugins.NewStripeProvider(nil))
	if err != nil {
		t.Fatal(err)
	}
	admin := &model.User{ID: "admin", Username: "admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	values := payment.Config{"siteId": "frameisle", "secretKey": "sk_test_fixture", "webhookSecret": "whsec_original", "settlementCurrency": "USD", "publicBaseUrl": "https://frameisle.example"}
	raw, _ := json.Marshal(values)
	cipher, err := s.encryptSettingSecret(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range []any{admin, &model.User{ID: "member", Username: "member", Status: model.UserStatusActive}, &model.CreditAccount{UserID: "member"}, &model.PaymentProviderConfig{ID: "old", ProviderID: "stripe", Version: 1, ConfigCipher: cipher}, &model.PaymentProviderConfig{ID: "new", ProviderID: "stripe", Version: 2, ConfigCipher: cipher}} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"old", "new"} {
		row := model.PaymentOrder{ID: id, IdempotencyKey: id, CheckoutValue: "https://checkout.stripe.com/c/pay/cs_test_" + id, UserID: "member", MerchantOrderNo: id, ProviderID: "stripe", ProviderConfigID: id, Status: model.PaymentOrderPending, AmountFen: 500, Currency: "USD", ChargeAmountFen: 500, ChargeCurrency: "USD", CreditsMicrocredits: 1000000}
		if err = db.Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	return s, db, admin
}

func TestStripeFixedWebhookRotationAndIdempotency(t *testing.T) {
	s, db, admin := fixedStripeFixture(t)
	call := func(pathID, order, site, key string, amount int64) error {
		h, b := stripeOwnershipEvent(site, order, key, amount)
		return s.AcceptPaymentNotification(context.Background(), "stripe", pathID, h, b)
	}
	if call("", "old", "frameisle", "whsec_original", 500) == nil {
		t.Fatal("uninitialized fixed endpoint accepted")
	}
	view, err := s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "initialize"})
	if err != nil {
		t.Fatal(err)
	}
	if view.URL != "https://frameisle.example/api/payments/notify/stripe" || view.Revision != 1 {
		t.Fatalf("unexpected view %+v", view)
	}
	if _, err = s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "initialize", Revision: 1}); err == nil {
		t.Fatal("reimport allowed")
	}
	view, err = s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "rotate", Revision: 1, Secret: "whsec_rotated", OverlapHours: 1})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "rotate", Revision: 1, Secret: "whsec_stale"}); err == nil {
		t.Fatal("stale writer accepted")
	}
	if _, err = s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "rotate", Revision: 2, Secret: "whsec_third"}); err == nil {
		t.Fatal("active overlap overwritten")
	}
	// A later order configuration uses a different settlement currency and key.
	// Neither may replace the old USD order evidence or the independent receiver.
	latestRaw, _ := json.Marshal(payment.Config{"siteId": "frameisle", "secretKey": "sk_test_fixture", "webhookSecret": "whsec_unrelated", "settlementCurrency": "CNY"})
	latestCipher, err := s.encryptSettingSecret(string(latestRaw))
	if err != nil {
		t.Fatal(err)
	}
	if err = db.Create(&model.PaymentProviderConfig{ID: "latest", ProviderID: "stripe", Version: 3, ConfigCipher: latestCipher}).Error; err != nil {
		t.Fatal(err)
	}
	// Wrong signatures, unsigned bodies, and mismatched legacy routes create nothing.
	if call("", "old", "frameisle", "whsec_wrong", 500) == nil {
		t.Fatal("wrong signature")
	}
	if call("new", "old", "frameisle", "whsec_rotated", 500) == nil {
		t.Fatal("wrong legacy route")
	}
	if err = s.AcceptPaymentNotification(context.Background(), "stripe", "", http.Header{}, []byte(`{}`)); err == nil {
		t.Fatal("unsigned accepted")
	}
	if err = call("", "old", "seedance-cheap", "whsec_rotated", 500); err != nil {
		t.Fatal(err)
	}
	var count int64
	db.Model(&model.PaymentNotification{}).Count(&count)
	if count != 0 {
		t.Fatal("rejected/foreign write")
	}
	// A new endpoint key settles an old order, and the previous key remains valid
	// only during its explicit overlap. Replay both URLs concurrently.
	var wg sync.WaitGroup
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			path, key := "", "whsec_rotated"
			if i%2 == 0 {
				path = "old"
				key = "whsec_original"
			}
			if e := call(path, "old", "frameisle", key, 500); e != nil {
				t.Error(e)
			}
		}(i)
	}
	wg.Wait()
	account, err := s.repo.CreditAccount("member")
	if err != nil || account.AvailableMicrocredits != 1000000 {
		t.Fatal("duplicate credit", err)
	}
	db.Model(&model.PaymentNotification{}).Count(&count)
	if count != 1 {
		t.Fatal("duplicate inbox", count)
	}
	db.Model(&model.CreditLedgerEntry{}).Count(&count)
	if count != 1 {
		t.Fatal("duplicate ledger", count)
	}
	var inbox model.PaymentNotification
	db.First(&inbox)
	if inbox.ProviderConfigID != "old" || inbox.WebhookKeyID == "" {
		t.Fatal("missing version audit")
	}
	// Amount conflicts may enter durable recovery, but cannot credit a second time.
	if err = call("", "old", "frameisle", "whsec_rotated", 501); err != nil {
		t.Fatal(err)
	}
	view, err = s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "revoke_previous", Revision: view.Revision})
	if err != nil {
		t.Fatal(err)
	}
	if call("old", "old", "frameisle", "whsec_original", 500) == nil {
		t.Fatal("legacy route bypasses revocation")
	}
	if err = call("", "new", "frameisle", "whsec_rotated", 500); err != nil {
		t.Fatal(err)
	}
	account, _ = s.repo.CreditAccount("member")
	if account.AvailableMicrocredits != 2000000 {
		t.Fatal("new order not settled")
	}
	// Expiry uses UTC instants and is enforced without a cleanup worker.
	view, err = s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "rotate", Revision: view.Revision, Secret: "whsec_final", OverlapHours: 1})
	if err != nil {
		t.Fatal(err)
	}
	past := time.Now().UTC().Add(-time.Second)
	if err = db.Model(&model.PaymentWebhook{}).Where("provider_id = ?", "stripe").Update("previous_expires_at", past).Error; err != nil {
		t.Fatal(err)
	}
	if call("", "new", "frameisle", "whsec_rotated", 500) == nil {
		t.Fatal("expired key accepted")
	}
	if err = call("", "new", "frameisle", "whsec_final", 500); err != nil {
		t.Fatal(err)
	}
	var enabled int64
	db.Model(&model.PaymentProviderConfig{}).Where("enabled = ?", true).Count(&enabled)
	if enabled != 0 {
		t.Fatal("channel enabled")
	}
	var audits []model.AdminAuditEvent
	db.Find(&audits)
	data, _ := json.Marshal(audits)
	if strings.Contains(string(data), "whsec_") {
		t.Fatal("secret leaked into audit")
	}
	data, _ = json.Marshal(view)
	if strings.Contains(string(data), "whsec_") {
		t.Fatal("secret leaked into view")
	}
}

func TestStripeFixedWebhookGPathAndSessionBinding(t *testing.T) {
	s, db, admin := fixedStripeFixture(t)
	if _, err := s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "initialize"}); err != nil {
		t.Fatal(err)
	}
	h, body := stripeOwnershipEvent("frameisle", "old", "whsec_original", 500)
	for _, checkout := range []string{
		"https://checkout.stripe.com/g/pay/cs_test_other",
		"https://evil.example/g/pay/cs_test_old",
		"https://checkout.stripe.com/g/pay/cs_test_old/extra",
	} {
		if err := db.Model(&model.PaymentOrder{}).Where("id = ?", "old").Update("checkout_value", checkout).Error; err != nil {
			t.Fatal(err)
		}
		if err := s.AcceptPaymentNotification(context.Background(), "stripe", "", h, body); err == nil {
			t.Fatal("mismatched checkout accepted")
		}
	}
	if err := db.Model(&model.PaymentOrder{}).Where("id = ?", "old").Update("checkout_value", "https://checkout.stripe.com/g/pay/cs_test_old#opaque").Error; err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := s.AcceptPaymentNotification(context.Background(), "stripe", "", h, body); err != nil {
			t.Fatal(err)
		}
	}
	account, err := s.repo.CreditAccount("member")
	if err != nil || account.AvailableMicrocredits != 1000000 {
		t.Fatal("g-path notification did not credit exactly once", err)
	}
}

func TestStripeWebhookAdminAndCompareSwap(t *testing.T) {
	s, db, admin := fixedStripeFixture(t)
	if _, err := s.UpdateStripeWebhook(&model.User{ID: "member"}, UpdatePaymentWebhookRequest{Action: "initialize"}); err == nil {
		t.Fatal("non-admin allowed")
	}
	if _, err := s.UpdateStripeWebhook(admin, UpdatePaymentWebhookRequest{Action: "initialize"}); err != nil {
		t.Fatal(err)
	}
	first, _ := s.repo.PaymentWebhook("stripe")
	stale, _ := s.repo.PaymentWebhook("stripe")
	first.UpdatedBy = "first"
	if err := s.repo.SavePaymentWebhook(first, 1, nil); err != nil {
		t.Fatal(err)
	}
	stale.UpdatedBy = "stale"
	if err := s.repo.SavePaymentWebhook(stale, 1, nil); err != repository.ErrWebhookRevision {
		t.Fatal("lost update", err)
	}
	var count int64
	db.Model(&model.PaymentProviderConfig{}).Count(&count)
	if count != 2 {
		t.Fatal("initialization changed order configs")
	}
	// A failed audit insert must roll back the key update as well.
	var audit model.AdminAuditEvent
	if err := db.First(&audit).Error; err != nil {
		t.Fatal(err)
	}
	row, _ := s.repo.PaymentWebhook("stripe")
	before := row.KeyID
	row.KeyID = "must-roll-back"
	if err := s.repo.SavePaymentWebhook(row, row.Revision, &audit); err == nil {
		t.Fatal("duplicate audit unexpectedly saved")
	}
	row, _ = s.repo.PaymentWebhook("stripe")
	if row.KeyID != before {
		t.Fatal("key update survived failed audit")
	}
}
