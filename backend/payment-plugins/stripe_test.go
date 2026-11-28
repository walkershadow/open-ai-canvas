package paymentplugins

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type stripeTestTransport func(*http.Request) (*http.Response, error)

func (f stripeTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func stripeTestConfig() Config {
	return Config{"secretKey": "sk_test_fixture", "webhookSecret": "whsec_fixture", "settlementCurrency": "USD"}
}
func stripeFixtureSession() stripeSession {
	return stripeSession{ID: "cs_test_fixture", Object: "checkout.session", URL: "https://checkout.stripe.com/c/pay/cs_test_fixture#opaque", Mode: "payment", Order: "order-1", Amount: 500, Currency: "usd", Status: "open", PaymentStatus: "unpaid", Expires: time.Now().Add(time.Hour).Unix()}
}

func TestStripeCreateQueryClose(t *testing.T) {
	s := stripeFixtureSession()
	calls := 0
	p := NewStripeProvider(&http.Client{Transport: stripeTestTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Host != "api.stripe.com" {
			t.Fatal("unexpected host")
		}
		key, _, ok := r.BasicAuth()
		if !ok || key != "sk_test_fixture" {
			t.Fatal("missing server auth")
		}
		if r.Method == "POST" && r.URL.Path == "/v1/checkout/sessions" {
			if e := r.ParseForm(); e != nil {
				t.Fatal(e)
			}
			for k, want := range map[string]string{"mode": "payment", "client_reference_id": "order-1", "line_items[0][price_data][unit_amount]": "500", "line_items[0][price_data][currency]": "usd", "payment_method_types[0]": "card"} {
				if r.Form.Get(k) != want {
					t.Fatalf("%s=%q", k, r.Form.Get(k))
				}
			}
			if r.Header.Get("Idempotency-Key") != "yingce-create-order-1" {
				t.Fatal("missing idempotency")
			}
		} else if r.Method == "POST" && strings.HasSuffix(r.URL.Path, "/expire") {
			s.Status = "expired"
		} else if r.Method != "GET" {
			t.Fatalf("unexpected request %s", r.URL)
		}
		b, _ := json.Marshal(s)
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(b))), Header: make(http.Header)}, nil
	})})
	c := stripeTestConfig()
	checkout, e := p.CreateOrder(context.Background(), c, CreateRequest{MerchantOrderNo: "order-1", AmountFen: 500, Currency: "USD", Description: "credits", ExpiresAt: time.Now().Add(time.Hour), ReturnURL: "https://example.com/wallet"})
	if e != nil {
		t.Fatal(e)
	}
	r, e := p.QueryOrder(context.Background(), c, QueryRequest{MerchantOrderNo: "order-1", CheckoutValue: checkout.Value})
	if e != nil || r.Paid || r.Closed {
		t.Fatalf("query %#v %v", r, e)
	}
	r, e = p.CloseOrder(context.Background(), c, CloseRequest{MerchantOrderNo: "order-1", CheckoutValue: checkout.Value})
	if e != nil || !r.Closed || r.Paid {
		t.Fatalf("close %#v %v", r, e)
	}
	before := calls
	if _, e = p.QueryOrder(context.Background(), c, QueryRequest{MerchantOrderNo: "order-1", CheckoutValue: "https://evil.example/c/pay/cs_test_fixture"}); e == nil || calls != before {
		t.Fatal("unsafe URL made network request")
	}
}

func TestStripeWebhookSignatureAndPaymentValidation(t *testing.T) {
	now := time.Unix(1800000000, 0)
	p := NewStripeProvider(nil)
	p.now = func() time.Time { return now }
	c := stripeTestConfig()
	sign := func(body []byte, stamp string) http.Header {
		mac := hmac.New(sha256.New, []byte(c["webhookSecret"]))
		mac.Write([]byte(stamp + "."))
		mac.Write(body)
		return http.Header{"Stripe-Signature": []string{"t=" + stamp + ",v1=invalid,v1=" + hex.EncodeToString(mac.Sum(nil))}}
	}
	for _, tc := range []struct {
		name, status, payment, currency string
		live, paid, invalid             bool
	}{
		{"paid", "complete", "paid", "usd", false, true, false},
		{"not paid", "complete", "unpaid", "usd", false, false, false},
		{"wrong currency", "complete", "paid", "cny", false, false, true},
		{"wrong mode", "complete", "paid", "usd", true, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := stripeFixtureSession()
			s.Status, s.PaymentStatus, s.Currency, s.Live = tc.status, tc.payment, tc.currency, tc.live
			b, _ := json.Marshal(map[string]any{"id": "evt_1", "type": "checkout.session.completed", "created": now.Unix(), "livemode": false, "data": map[string]any{"object": s}})
			n, e := p.VerifyNotification(context.Background(), c, sign(b, "1800000000"), b)
			if (e != nil) != tc.invalid || e == nil && n.Paid != tc.paid {
				t.Fatalf("%#v %v", n, e)
			}
			if _, e = p.VerifyNotification(context.Background(), c, sign(b, "1799999000"), b); e == nil {
				t.Fatal("stale signature accepted")
			}
			if _, e = p.VerifyNotification(context.Background(), c, sign(b, "1800000000"), append(b, ' ')); e == nil {
				t.Fatal("modified body accepted")
			}
		})
	}
}

func TestStripePaidOrderIsNotExpired(t *testing.T) {
	calls := 0
	s := stripeFixtureSession()
	s.Status = "complete"
	s.PaymentStatus = "paid"
	p := NewStripeProvider(&http.Client{Transport: stripeTestTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Method != "GET" {
			t.Fatal("paid order expired")
		}
		b, _ := json.Marshal(s)
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(b)))}, nil
	})})
	r, e := p.CloseOrder(context.Background(), stripeTestConfig(), CloseRequest{MerchantOrderNo: "order-1", CheckoutValue: s.URL})
	if e != nil || !r.Paid || calls != 1 {
		t.Fatalf("%#v %v calls=%d", r, e, calls)
	}
}
