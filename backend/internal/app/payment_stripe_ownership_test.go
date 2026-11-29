package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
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

func stripeOwnershipEvent(site, order, secret string, amount int64) (http.Header, []byte) {
	stamp := strconv.FormatInt(time.Now().Unix(), 10)
	body, _ := json.Marshal(map[string]any{
		"id": "evt_" + site + "_" + order + "_" + strconv.FormatInt(amount, 10), "type": "checkout.session.completed", "created": time.Now().Unix(), "livemode": false,
		"data": map[string]any{"object": map[string]any{
			"id": "cs_test_" + order, "object": "checkout.session", "mode": "payment", "client_reference_id": order,
			"amount_total": amount, "currency": "usd", "status": "complete", "payment_status": "paid", "livemode": false,
			"metadata": map[string]string{"site": site, "yingce_order": order},
		}},
	})
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(append([]byte(stamp+"."), body...))
	return http.Header{"Stripe-Signature": {"t=" + stamp + ",v1=" + hex.EncodeToString(mac.Sum(nil))}}, body
}

func TestStripeSharedAccountNotificationIsolation(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	sql, _ := db.DB()
	sql.SetMaxOpenConns(1)
	t.Cleanup(func() { sql.Close() })
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	s := &Service{repo: repository.New(db), dataDir: t.TempDir()}
	s.paymentRegistry, err = payment.NewRegistry(plugins.NewStripeProvider(nil))
	if err != nil {
		t.Fatal(err)
	}
	for i, id := range []string{"endpoint-a", "endpoint-b"} {
		raw, _ := json.Marshal(payment.Config{"siteId": "frameisle", "secretKey": "sk_test_fixture", "webhookSecret": "whsec_" + id, "settlementCurrency": "USD"})
		cipher, e := s.encryptSettingSecret(string(raw))
		if e != nil {
			t.Fatal(e)
		}
		if e = db.Create(&model.PaymentProviderConfig{ID: id, ProviderID: "stripe", PluginID: "official-payment-stripe", Version: int64(i + 1), ConfigCipher: cipher}).Error; e != nil {
			t.Fatal(e)
		}
	}
	order := model.PaymentOrder{ID: "payment", UserID: "member", MerchantOrderNo: "sameorder", ProviderID: "stripe", PluginID: "official-payment-stripe", ProviderConfigID: "endpoint-a", ProviderConfigVersion: 1, Status: model.PaymentOrderPending, AmountFen: 500, Currency: "USD", ChargeAmountFen: 500, ChargeCurrency: "USD", CreditsMicrocredits: 1000000}
	for _, row := range []any{&model.User{ID: "member", Username: "member", Status: model.UserStatusActive}, &model.CreditAccount{UserID: "member"}, &order} {
		if err = db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	call := func(endpoint, site, no, secret string, amount int64) error {
		h, b := stripeOwnershipEvent(site, no, secret, amount)
		return s.AcceptPaymentNotification(context.Background(), "stripe", endpoint, h, b)
	}
	assertState := func(balance, events, ledger int64) {
		t.Helper()
		a, e := s.repo.CreditAccount("member")
		if e != nil {
			t.Fatal(e)
		}
		var n, l int64
		db.Model(&model.PaymentNotification{}).Count(&n)
		db.Model(&model.CreditLedgerEntry{}).Count(&l)
		if a.AvailableMicrocredits != balance || n != events || l != ledger {
			t.Fatalf("balance/events/ledger=%d/%d/%d", a.AvailableMicrocredits, n, l)
		}
	}
	// Even an identical merchant order number from the old site cannot touch this order.
	for range 2 {
		if err = call("endpoint-a", "seedance-cheap", "sameorder", "whsec_endpoint-a", 500); err != nil {
			t.Fatal(err)
		}
	}
	assertState(0, 0, 0)
	for _, tc := range []struct{ endpoint, site, order, secret string }{
		{"endpoint-a", "seedance-cheap", "sameorder", "whsec_oldsite"},
		{"endpoint-b", "frameisle", "sameorder", "whsec_endpoint-a"},
		{"endpoint-b", "frameisle", "sameorder", "whsec_endpoint-b"},
		{"endpoint-a", "frameisle", "unknown", "whsec_endpoint-a"},
		{"endpoint-a", "", "sameorder", "whsec_endpoint-a"},
	} {
		if call(tc.endpoint, tc.site, tc.order, tc.secret, 500) == nil {
			t.Fatal("invalid event accepted", tc.endpoint, tc.site, tc.order)
		}
		assertState(0, 0, 0)
	}
	for range 3 {
		if err = call("endpoint-a", "frameisle", "sameorder", "whsec_endpoint-a", 500); err != nil {
			t.Fatal(err)
		}
	}
	assertState(1000000, 1, 1)
	// A signed but conflicting amount is persisted for retry, never treated as
	// foreign/ignored or as new wallet credit.
	if err = call("endpoint-a", "frameisle", "sameorder", "whsec_endpoint-a", 501); err != nil {
		t.Fatal(err)
	}
	assertState(1000000, 2, 1)
	saved, e := s.repo.PaymentOrder(order.ID)
	if e != nil || saved.Status != model.PaymentOrderCredited {
		t.Fatal("own order not credited", e)
	}
}
