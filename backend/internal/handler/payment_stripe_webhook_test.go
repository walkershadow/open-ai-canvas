package handler

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
	"yingce/backend/internal/service"
)

func TestStripeIndependentWebhookHTTP(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	sql, _ := db.DB()
	sql.SetMaxOpenConns(1)
	defer sql.Close()
	if err = database.MigrateSchema(db); err != nil {
		t.Fatal(err)
	}
	svc := service.New(repository.New(db), t.TempDir())
	defer svc.Close()
	admin := &model.User{ID: "admin", Username: "admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	if err = db.Create(admin).Error; err != nil {
		t.Fatal(err)
	}
	config, err := svc.UpdatePaymentProviderConfig(admin, "stripe", service.UpdatePaymentProviderConfigRequest{Enabled: false, CloseAfterMinutes: 60, Values: map[string]string{"siteId": "frameisle", "secretKey": "sk_test_fixture", "webhookSecret": "whsec_frameisle_endpoint", "settlementCurrency": "USD", "publicBaseUrl": "https://frameisle.example"}})
	if err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	if _, err = svc.UpdateStripeWebhook(admin, service.UpdatePaymentWebhookRequest{Action: "initialize"}); err != nil {
		t.Fatal(err)
	}
	updated, err := svc.UpdatePaymentProviderConfig(admin, "stripe", service.UpdatePaymentProviderConfigRequest{Enabled: false, CloseAfterMinutes: 90, Values: config.Values})
	if err != nil || updated.ConfigID == config.ConfigID || updated.Webhook.URL != config.Webhook.URL || updated.ConfigEnabled {
		t.Fatalf("saving channel changed endpoint or enabled payments: %v", err)
	}
	if _, err = svc.UpdatePaymentProviderConfig(admin, "stripe", service.UpdatePaymentProviderConfigRequest{Enabled: false, CloseAfterMinutes: 60, Values: map[string]string{"webhookSecret": "whsec_wrong_place"}}); err == nil {
		t.Fatal("channel save changed endpoint secret")
	}
	RegisterPaymentRoutes(r.Group("/api"), svc)
	for _, tc := range []struct {
		name, site, secret, configID string
		want                         int
	}{
		{"foreign valid", "seedance-cheap", "whsec_frameisle_endpoint", config.ConfigID, 200},
		{"foreign bad signature", "seedance-cheap", "whsec_old_endpoint", config.ConfigID, 400},
		{"own unknown order", "frameisle", "whsec_frameisle_endpoint", config.ConfigID, 400},
		{"missing site", "", "whsec_frameisle_endpoint", config.ConfigID, 400},
		{"unknown endpoint", "seedance-cheap", "whsec_frameisle_endpoint", "missing-config", 400},
		{"fixed foreign valid", "seedance-cheap", "whsec_frameisle_endpoint", "", 200},
		{"fixed bad signature", "seedance-cheap", "whsec_old_endpoint", "", 400},
		{"fixed unknown order", "frameisle", "whsec_frameisle_endpoint", "", 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			stamp := strconv.FormatInt(time.Now().Unix(), 10)
			body, _ := json.Marshal(map[string]any{"id": "evt_http", "type": "checkout.session.completed", "livemode": false, "data": map[string]any{"object": map[string]any{"id": "cs_test_http", "object": "checkout.session", "mode": "payment", "client_reference_id": "order", "amount_total": 500, "currency": "usd", "status": "complete", "payment_status": "paid", "livemode": false, "metadata": map[string]string{"site": tc.site, "yingce_order": "order"}}}})
			mac := hmac.New(sha256.New, []byte(tc.secret))
			mac.Write(append([]byte(stamp+"."), body...))
			for range 2 {
				path := "/api/payments/notify/stripe"
				if tc.configID != "" {
					path += "/" + tc.configID
				}
				req := httptest.NewRequest("POST", path, bytes.NewReader(body))
				req.Header.Set("Stripe-Signature", "t="+stamp+",v1="+hex.EncodeToString(mac.Sum(nil)))
				w := httptest.NewRecorder()
				r.ServeHTTP(w, req)
				if w.Code != tc.want {
					t.Fatalf("status %d want %d: %s", w.Code, tc.want, w.Body.String())
				}
				if tc.want == 200 && w.Body.String() != "ok" {
					t.Fatal("wrong acknowledgement")
				}
			}
		})
	}
	for _, table := range []string{"payment_orders", "payment_notifications", "credit_ledger_entries"} {
		var n int64
		if err = db.Table(table).Count(&n).Error; err != nil || n != 0 {
			t.Fatal("webhook mutated state", table, n, err)
		}
	}
}
