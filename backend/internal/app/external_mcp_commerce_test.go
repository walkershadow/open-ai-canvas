package app

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"yingce/backend/internal/model"
	"yingce/backend/internal/payment"
)

type mcpPaymentStub struct {
	payment.Provider
	descriptor payment.Descriptor
	calls      int
}

func (p *mcpPaymentStub) Descriptor() payment.Descriptor { return p.descriptor }
func (p *mcpPaymentStub) CreateOrder(_ context.Context, _ payment.Config, req payment.CreateRequest) (payment.Checkout, error) {
	p.calls++
	return payment.Checkout{Mode: "redirect", Value: "https://checkout.example/owned-order", ExpiresAt: req.ExpiresAt}, nil
}

func TestExternalMCPCommerce(t *testing.T) {
	t.Setenv("REDIS_URL", "")
	base, db, limited := externalImageFixture(t)
	s := New(base.repo, base.dataDir)
	t.Cleanup(func() { _ = s.Close() })
	ctx := context.Background()
	key, err := s.CreateExternalAPIKey(ctx, "user", CreateExternalAPIKeyRequest{Name: "commerce", Scopes: []string{"models:read", "assets:write", "payments:read", "payments:write"}})
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.AuthenticateExternalAPI(ctx, "Bearer "+key.Secret)
	if err != nil {
		t.Fatal(err)
	}
	call := func(name string, args any) any {
		t.Helper()
		raw, _ := json.Marshal(args)
		value, err := s.CallExternalMCP(ctx, p, name, raw)
		if err != nil {
			t.Fatal(name, err)
		}
		return value
	}
	for _, name := range []string{"list_models", "import_asset", "list_payment_options", "create_payment_order", "get_payment_order"} {
		if _, err := s.CallExternalMCP(ctx, limited, name, json.RawMessage(`{}`)); err == nil {
			t.Fatal("missing scope accepted", name)
		}
	}
	models := call("list_models", map[string]any{"capability": "image", "extra": true}).(map[string]any)["models"].([]PublicChannelModel)
	if len(models) != 1 || models[0].ID != "image-cm" {
		t.Fatalf("catalog %+v", models)
	}
	args := map[string]any{"base64": base64.StdEncoding.EncodeToString(editPNG(t, 4, 20)), "product_id": 123}
	asset := call("import_asset", args).(map[string]any)
	if repeat := call("import_asset", args).(map[string]any); repeat["resource_id"] != asset["resource_id"] {
		t.Fatal("asset retry duplicated")
	}
	if asset["kind"] != "image" {
		t.Fatalf("asset %+v", asset)
	}
	// A valid PNG with trailing padding exercises the decoded byte boundary.
	large := make([]byte, 5<<20)
	copy(large, editPNG(t, 4, 20))
	largeAsset := call("import_asset", map[string]any{"base64": base64.StdEncoding.EncodeToString(large)}).(map[string]any)
	if largeAsset["bytes"] != int64(len(large)) {
		t.Fatal("5 MiB image was not accepted intact")
	}
	for _, size := range []int{(5 << 20) + 1, (5 << 20) + 3} {
		raw, _ := json.Marshal(map[string]any{"base64": base64.StdEncoding.EncodeToString(make([]byte, size))})
		if _, err := s.CallExternalMCP(ctx, p, "import_asset", raw); err == nil || !strings.Contains(err.Error(), "5 MiB") {
			t.Fatalf("oversized decoded asset accepted: size=%d err=%v", size, err)
		}
	}
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "127.0.0.1")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write(editPNG(t, 4, 20)) }))
	remote := call("import_asset", map[string]any{"url": server.URL + "/image.png"}).(map[string]any)
	server.Close()
	t.Setenv("CANVAS_ALLOWED_PRIVATE_UPSTREAM_HOSTS", "")
	if remote["resource_id"] != asset["resource_id"] {
		t.Fatal("URL and base64 content did not deduplicate")
	}
	for _, raw := range []string{`{"url":"http://127.0.0.1/private"}`, `{"base64":"broken"}`, `{"url":"file:///etc/passwd"}`, `{"url":"https://example.invalid","base64":"YQ=="}`} {
		if _, err := s.CallExternalMCP(ctx, p, "import_asset", json.RawMessage(raw)); err == nil {
			t.Fatal("invalid asset accepted", raw)
		}
	}
	manifest := bundledPaymentPluginManifests()[0]
	manifest.Metadata.Enabled = true
	raw, _ := json.Marshal(manifest)
	s.pluginRuntime = &pluginRuntime{plugins: map[string]pluginRecord{manifest.Metadata.ID: {Raw: raw, Metadata: manifest.Metadata, Source: PluginOriginUploaded, Status: "enabled"}}}
	desc := payment.DescriptorFromManifest(manifest, manifest.Contributes.PaymentProviders[0])
	stub := &mcpPaymentStub{descriptor: desc}
	s.paymentRegistry, err = payment.NewRegistry(stub)
	if err != nil {
		t.Fatal(err)
	}
	cipher, err := s.encryptSettingSecret(`{"settlementCurrency":"USD"}`)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range []any{
		&model.PaymentProviderConfig{ID: "mcp-config", ProviderID: desc.ID, PluginID: desc.PluginID, Version: 1, ConfigCipher: cipher, Enabled: true, CloseAfterMinutes: 30},
		&model.TopupProduct{ID: "mcp-product", Name: "Test credits", Kind: model.TopupProductKindCredits, Currency: "USD", AmountFen: 100, CreditsMicrocredits: 1000, Enabled: true},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	call("list_payment_options", map[string]any{})
	payArgs := map[string]any{"product_id": "mcp-product", "provider_id": desc.ID, "idempotency_key": "payment-1"}
	order := call("create_payment_order", payArgs).(map[string]any)["order"].(*PaymentOrderView)
	if order.Checkout.URL != "https://checkout.example/owned-order" || order.Currency != "USD" || order.AmountFen != 100 {
		t.Fatalf("order %+v", order)
	}
	if replay := call("create_payment_order", payArgs).(map[string]any)["order"].(*PaymentOrderView); replay.ID != order.ID || stub.calls != 1 {
		t.Fatal("payment replay duplicated")
	}
	payArgs["product_id"] = "different"
	raw, _ = json.Marshal(payArgs)
	if _, err := s.CallExternalMCP(ctx, p, "create_payment_order", raw); err == nil {
		t.Fatal("payment conflict accepted")
	}
	call("get_payment_order", map[string]any{"order_id": order.ID})
	var before model.CreditAccount
	if err := db.First(&before, "user_id = ?", "user").Error; err != nil {
		t.Fatal(err)
	}
	if before.AvailableMicrocredits != 10000 {
		t.Fatal("pending payment changed wallet")
	}
	// Simulated verified provider evidence, never a real payment or client assertion.
	evidence := payment.Result{MerchantOrderNo: order.MerchantOrderNo, ProviderTradeNo: "mock-trade", ProviderStatus: "paid", Paid: true, AmountFen: 100, Currency: "USD", PaidAt: time.Now()}
	for i := 0; i < 2; i++ {
		if _, err := s.applyPaymentResult(desc.ID, evidence); err != nil {
			t.Fatal(err)
		}
	}
	paid := call("get_payment_order", map[string]any{"order_id": order.ID}).(map[string]any)["order"].(*PaymentOrderView)
	if paid.Status != model.PaymentOrderCredited || paid.Checkout.URL != "" {
		t.Fatalf("paid view %+v", paid)
	}
	if err := db.Model(&model.PaymentOrder{}).Where("id = ?", order.ID).Update("user_id", "other").Error; err != nil {
		t.Fatal(err)
	}
	raw, _ = json.Marshal(map[string]any{"order_id": order.ID})
	if _, err := s.CallExternalMCP(ctx, p, "get_payment_order", raw); err == nil {
		t.Fatal("cross-user order exposed")
	}
	var account model.CreditAccount
	if err := db.First(&account, "user_id = ?", "user").Error; err != nil {
		t.Fatal(err)
	}
	if account.AvailableMicrocredits != 11000 || stub.calls != 1 {
		t.Fatal("payment evidence credited more than once")
	}
	if err := db.Model(&model.ExternalAPIKey{}).Where("id = ?", p.APIKeyID).Update("expires_at", time.Now().Add(-time.Minute)).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := s.CallExternalMCP(ctx, p, "list_models", nil); err == nil {
		t.Fatal("expired key accepted")
	}
}
