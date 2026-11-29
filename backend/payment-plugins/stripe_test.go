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
	return Config{"secretKey": "sk_test_fixture", "webhookSecret": "whsec_fixture", "settlementCurrency": "USD", "siteId": "frameisle"}
}
func stripeFixtureSession() stripeSession {
	return stripeSession{ID: "cs_test_fixture", Object: "checkout.session", URL: "https://checkout.stripe.com/c/pay/cs_test_fixture#opaque", Mode: "payment", Order: "order-1", Amount: 500, Currency: "usd", Status: "open", PaymentStatus: "unpaid", Expires: time.Now().Add(time.Hour).Unix(), Metadata: map[string]string{"site": "frameisle", "yingce_order": "order-1"}}
}

func TestStripeCreateQueryClose(t *testing.T) {
	for _, prefix := range []string{"/c/pay/", "/g/pay/"} {
		t.Run(prefix, func(t *testing.T) { testStripeCreateQueryClosePath(t, prefix) })
	}
}

func testStripeCreateQueryClosePath(t *testing.T, prefix string) {
	s := stripeFixtureSession()
	s.URL = "https://checkout.stripe.com" + prefix + s.ID + "#opaque"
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
			for k, want := range map[string]string{"mode": "payment", "metadata[site]": "frameisle", "metadata[yingce_order]": "order-1", "client_reference_id": "order-1", "line_items[0][price_data][unit_amount]": "500", "line_items[0][price_data][currency]": "usd", "payment_method_types[0]": "card"} {
				if r.Form.Get(k) != want {
					t.Fatalf("%s=%q", k, r.Form.Get(k))
				}
			}
			if r.Header.Get("Idempotency-Key") != "yingce-create-frameisle-order-1" {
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

func TestStripeCheckoutRejectsUnsafeURLs(t *testing.T) {
	for _, raw := range []string{
		"http://checkout.stripe.com/g/pay/cs_live_fixture",
		"https://checkout.stripe.com.evil.example/g/pay/cs_live_fixture",
		"https://user@checkout.stripe.com/g/pay/cs_live_fixture",
		"https://checkout.stripe.com:443/g/pay/cs_live_fixture",
		"https://checkout.stripe.com/x/pay/cs_live_fixture",
		"https://checkout.stripe.com/g/pay/cs_live_fixture/extra",
		"https://checkout.stripe.com/g/pay/../cs_live_fixture",
		"https://checkout.stripe.com/g/pay/not-a-session",
	} {
		if _, err := stripeCheckoutID(raw); err == nil {
			t.Errorf("accepted unsafe URL %q", raw)
		}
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

func TestStripeSharedAccountOwnership(t *testing.T) {
	now := time.Unix(1800000000, 0)
	p := NewStripeProvider(nil)
	p.now = func() time.Time { return now }
	for _, tc := range []struct {
		name, site, order, secret string
		ignored, invalid          bool
	}{
		{"own", "frameisle", "order-1", "whsec_fixture", false, false},
		{"old site same order number", "seedance-cheap", "order-1", "whsec_fixture", true, false},
		{"another site", "other-site", "other-order", "whsec_fixture", true, false},
		{"missing site", "", "order-1", "whsec_fixture", false, true},
		{"invalid site", "foreign site", "order-1", "whsec_fixture", false, true},
		{"own wrong metadata order", "frameisle", "other-order", "whsec_fixture", false, true},
		{"foreign wrong endpoint secret", "seedance-cheap", "order-1", "whsec_old_endpoint", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, kind := range []string{"checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired"} {
				s := stripeFixtureSession()
				s.Metadata = map[string]string{"site": tc.site, "yingce_order": tc.order}
				s.Status, s.PaymentStatus = "complete", "paid"
				if kind == "checkout.session.expired" {
					s.Status, s.PaymentStatus = "expired", "unpaid"
				}
				body, _ := json.Marshal(map[string]any{"id": "evt_shared", "type": kind, "created": now.Unix(), "livemode": false, "data": map[string]any{"object": s}})
				mac := hmac.New(sha256.New, []byte(tc.secret))
				mac.Write(append([]byte("1800000000."), body...))
				headers := http.Header{"Stripe-Signature": {"t=1800000000,v1=" + hex.EncodeToString(mac.Sum(nil))}}
				for range 2 {
					n, err := p.VerifyNotification(context.Background(), stripeTestConfig(), headers, body)
					if (err != nil) != tc.invalid || n.Ignored != tc.ignored {
						t.Fatalf("%s ignored=%v err=%v", kind, n.Ignored, err)
					}
					if n.Ignored && (n.MerchantOrderNo != "" || n.Paid || n.EventID == "") {
						t.Fatal("ignored event contains payment evidence")
					}
				}
			}
		})
	}
	for _, site := range []string{"", "FrameIsle", "a/b", strings.Repeat("x", 65)} {
		c := stripeTestConfig()
		c["siteId"] = site
		if p.ValidateConfig(c) == nil {
			t.Fatal("invalid site accepted", site)
		}
	}
}

func TestStripeForeignSessionCannotBeQueriedOrClosed(t *testing.T) {
	posts := 0
	p := NewStripeProvider(&http.Client{Transport: stripeTestTransport(func(r *http.Request) (*http.Response, error) {
		if r.Method == "POST" {
			posts++
		}
		s := stripeFixtureSession()
		s.Metadata["site"] = "seedance-cheap"
		b, _ := json.Marshal(s)
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(string(b)))}, nil
	})})
	s := stripeFixtureSession()
	if _, err := p.QueryOrder(context.Background(), stripeTestConfig(), QueryRequest{MerchantOrderNo: s.Order, CheckoutValue: s.URL}); err == nil {
		t.Fatal("foreign query accepted")
	}
	if _, err := p.CloseOrder(context.Background(), stripeTestConfig(), CloseRequest{MerchantOrderNo: s.Order, CheckoutValue: s.URL}); err == nil || posts != 0 {
		t.Fatal("foreign session expired", err, posts)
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
