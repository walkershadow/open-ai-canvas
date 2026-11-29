package paymentplugins

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type StripeProvider struct {
	client *http.Client
	now    func() time.Time
}

func NewStripeProvider(client *http.Client) *StripeProvider {
	if client == nil {
		client = &http.Client{Timeout: 25 * time.Second}
	}
	copy := *client
	copy.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &StripeProvider{client: &copy, now: time.Now}
}

func (p *StripeProvider) Descriptor() Descriptor {
	return Descriptor{ID: "stripe", PluginID: "official-payment-stripe", PluginVersion: "1.2.1", Name: "Stripe", CheckoutMode: "redirect", IdentityFields: []string{"secretKey", "siteId"}, NotificationSuccess: NotificationResponse{Status: 200, ContentType: "text/plain", Body: "ok"}, NotificationFailure: NotificationResponse{Status: 400, ContentType: "text/plain", Body: "invalid"}}
}

func (p *StripeProvider) ValidateConfig(c Config) error {
	if !stripeSiteID.MatchString(c["siteId"]) {
		return errors.New("Stripe 需要稳定的站点标识（小写字母、数字和连字符，1-64 位）")
	}
	if !(strings.HasPrefix(c["secretKey"], "sk_test_") || strings.HasPrefix(c["secretKey"], "sk_live_")) || !strings.HasPrefix(c["webhookSecret"], "whsec_") {
		return errors.New("Stripe 需要 Secret Key 和 Webhook Signing Secret")
	}
	if c["settlementCurrency"] != "USD" && c["settlementCurrency"] != "CNY" {
		return errors.New("Stripe 结算货币必须为 USD 或 CNY")
	}
	return nil
}

type stripeSession struct {
	ID            string            `json:"id"`
	Object        string            `json:"object"`
	URL           string            `json:"url"`
	Mode          string            `json:"mode"`
	Order         string            `json:"client_reference_id"`
	Amount        int64             `json:"amount_total"`
	Currency      string            `json:"currency"`
	Status        string            `json:"status"`
	PaymentStatus string            `json:"payment_status"`
	Expires       int64             `json:"expires_at"`
	Live          bool              `json:"livemode"`
	Metadata      map[string]string `json:"metadata"`
}

var stripeSessionID = regexp.MustCompile(`^cs_(test_|live_)?[A-Za-z0-9]+$`)
var stripeSiteID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

// Checkout URLs are retained in the host order. Only the validated
// session identifier is used to construct API requests, never the supplied host.
func stripeCheckoutID(raw string) (string, error) {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.Host != "checkout.stripe.com" || u.User != nil {
		return "", errors.New("Stripe 收银地址无效，无法安全查单")
	}
	var id string
	if strings.HasPrefix(u.Path, "/c/pay/") {
		id = strings.TrimPrefix(u.Path, "/c/pay/")
	} else if strings.HasPrefix(u.Path, "/g/pay/") {
		id = strings.TrimPrefix(u.Path, "/g/pay/")
	} else {
		return "", errors.New("Stripe 收银地址路径无效，无法安全查单")
	}
	if !stripeSessionID.MatchString(id) {
		return "", errors.New("Stripe Checkout Session ID 无效")
	}
	return id, nil
}

func (p *StripeProvider) api(ctx context.Context, c Config, method, path string, values url.Values, key string, target any) error {
	if e := p.ValidateConfig(c); e != nil {
		return e
	}
	req, e := http.NewRequestWithContext(ctx, method, "https://api.stripe.com/v1"+path, strings.NewReader(values.Encode()))
	if e != nil {
		return e
	}
	req.SetBasicAuth(c["secretKey"], "")
	req.Header.Set("Stripe-Version", "2025-02-24.acacia")
	if method == http.MethodPost {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	if key != "" {
		req.Header.Set("Idempotency-Key", key)
	}
	resp, e := p.client.Do(req)
	if e != nil {
		return errors.New("Stripe 网络请求失败")
	}
	defer resp.Body.Close()
	b, e := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if e != nil {
		return errors.New("Stripe 响应读取失败")
	}
	if resp.StatusCode == 404 {
		return ErrOrderNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return &ProviderError{Code: "stripe_api_error", Message: fmt.Sprintf("Stripe 请求失败（HTTP %d）", resp.StatusCode), Temporary: resp.StatusCode == 429 || resp.StatusCode >= 500}
	}
	if e = json.Unmarshal(b, target); e != nil {
		return errors.New("Stripe 响应格式无效")
	}
	return nil
}

func (p *StripeProvider) CreateOrder(ctx context.Context, c Config, r CreateRequest) (Checkout, error) {
	if e := p.ValidateConfig(c); e != nil {
		return Checkout{}, e
	}
	if r.MerchantOrderNo == "" || r.AmountFen <= 0 || r.Currency != c["settlementCurrency"] {
		return Checkout{}, errors.New("Stripe 下单金额或货币无效")
	}
	u, e := url.Parse(r.ReturnURL)
	if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil {
		return Checkout{}, errors.New("Stripe 返回地址必须为 HTTPS")
	}
	seconds := r.ExpiresAt.Unix() - p.now().Unix()
	if seconds < 1800 || seconds > 86400 {
		return Checkout{}, errors.New("Stripe 收银有效期须为 30 分钟至 24 小时")
	}
	v := url.Values{"mode": {"payment"}, "payment_method_types[0]": {"card"}, "client_reference_id": {r.MerchantOrderNo}, "metadata[yingce_order]": {r.MerchantOrderNo}, "success_url": {r.ReturnURL}, "cancel_url": {r.ReturnURL}, "expires_at": {strconv.FormatInt(r.ExpiresAt.Unix(), 10)}, "line_items[0][quantity]": {"1"}, "line_items[0][price_data][currency]": {strings.ToLower(r.Currency)}, "line_items[0][price_data][unit_amount]": {strconv.FormatInt(r.AmountFen, 10)}, "line_items[0][price_data][product_data][name]": {r.Description}}
	v.Set("metadata[site]", c["siteId"])
	var s stripeSession
	if e = p.api(ctx, c, "POST", "/checkout/sessions", v, "yingce-create-"+c["siteId"]+"-"+r.MerchantOrderNo, &s); e != nil {
		return Checkout{}, e
	}
	id, e := stripeCheckoutID(s.URL)
	if e != nil {
		return Checkout{}, e
	}
	if id != s.ID || s.Order != r.MerchantOrderNo || s.Amount != r.AmountFen || !strings.EqualFold(s.Currency, r.Currency) || s.Status != "open" {
		return Checkout{}, errors.New("Stripe 下单响应与订单不匹配")
	}
	if _, e = p.sessionResult(c, s, r.MerchantOrderNo); e != nil {
		return Checkout{}, e
	}
	return Checkout{Mode: "redirect", Value: s.URL, ExpiresAt: time.Unix(s.Expires, 0)}, nil
}

func (p *StripeProvider) sessionResult(c Config, s stripeSession, order string) (Result, error) {
	live := strings.HasPrefix(c["secretKey"], "sk_live_")
	if c["webhookMode"] != "" {
		live = c["webhookMode"] == "live"
	}
	if s.Metadata["site"] != c["siteId"] || s.Metadata["yingce_order"] != order {
		return Result{}, errors.New("Stripe Session 站点或订单归属不匹配")
	}
	if !stripeSessionID.MatchString(s.ID) || s.Object != "checkout.session" || s.Mode != "payment" || s.Order == "" || s.Order != order || s.Amount <= 0 || !strings.EqualFold(s.Currency, c["settlementCurrency"]) || s.Live != live {
		return Result{}, errors.New("Stripe Session 身份、金额或模式不匹配")
	}
	if s.Status != "open" && s.Status != "complete" && s.Status != "expired" {
		return Result{}, errors.New("Stripe Session 状态未知")
	}
	if (s.PaymentStatus != "paid" && s.PaymentStatus != "unpaid") || (s.Status != "complete" && s.PaymentStatus == "paid") {
		return Result{}, errors.New("Stripe 支付状态不一致")
	}
	paid := s.Status == "complete" && s.PaymentStatus == "paid"
	return Result{MerchantOrderNo: s.Order, ProviderTradeNo: s.ID, ProviderStatus: s.Status + ":" + s.PaymentStatus, AmountFen: s.Amount, Currency: strings.ToUpper(s.Currency), Paid: paid, Closed: s.Status == "expired" && !paid}, nil
}

func (p *StripeProvider) QueryOrder(ctx context.Context, c Config, r QueryRequest) (Result, error) {
	id, e := stripeCheckoutID(r.CheckoutValue)
	if e != nil {
		return Result{}, e
	}
	var s stripeSession
	if e = p.api(ctx, c, "GET", "/checkout/sessions/"+id, nil, "", &s); e != nil {
		return Result{}, e
	}
	if s.ID != id {
		return Result{}, errors.New("Stripe 查单 ID 不匹配")
	}
	return p.sessionResult(c, s, r.MerchantOrderNo)
}

func (p *StripeProvider) CloseOrder(ctx context.Context, c Config, r CloseRequest) (Result, error) {
	q := QueryRequest{MerchantOrderNo: r.MerchantOrderNo, CheckoutValue: r.CheckoutValue}
	result, e := p.QueryOrder(ctx, c, q)
	if e != nil || result.Paid || result.Closed {
		return result, e
	}
	if !strings.HasPrefix(result.ProviderStatus, "open:") {
		return Result{}, ErrOrderNotPaid
	}
	id, e := stripeCheckoutID(r.CheckoutValue)
	if e != nil {
		return Result{}, e
	}
	var s stripeSession
	if e = p.api(ctx, c, "POST", "/checkout/sessions/"+id+"/expire", nil, "yingce-expire-"+r.MerchantOrderNo, &s); e != nil {
		return p.QueryOrder(ctx, c, q)
	}
	if s.ID != id {
		return Result{}, errors.New("Stripe 关单 ID 不匹配")
	}
	return p.sessionResult(c, s, r.MerchantOrderNo)
}

func (p *StripeProvider) VerifyNotification(ctx context.Context, c Config, headers http.Header, body []byte) (Notification, error) {
	mode := c["webhookMode"]
	if mode == "" {
		if e := p.ValidateConfig(c); e != nil {
			return Notification{}, e
		}
		mode = "test"
		if strings.HasPrefix(c["secretKey"], "sk_live_") {
			mode = "live"
		}
	} else if (mode != "test" && mode != "live") || !stripeSiteID.MatchString(c["siteId"]) || !strings.HasPrefix(c["webhookSecret"], "whsec_") {
		return Notification{}, errors.New("Stripe 接收配置无效")
	}
	var timestamp string
	var signatures []string
	for _, part := range strings.Split(headers.Get("Stripe-Signature"), ",") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		if k == "t" {
			if timestamp != "" {
				return Notification{}, errors.New("Stripe 重复时间戳")
			}
			timestamp = v
		}
		if k == "v1" {
			signatures = append(signatures, v)
		}
	}
	t, e := strconv.ParseInt(timestamp, 10, 64)
	if e != nil || t < p.now().Unix()-300 || t > p.now().Unix()+300 {
		return Notification{}, errors.New("Stripe 签名时间无效")
	}
	mac := hmac.New(sha256.New, []byte(c["webhookSecret"]))
	mac.Write([]byte(timestamp + "."))
	mac.Write(body)
	valid := false
	for _, signature := range signatures {
		raw, e := hex.DecodeString(signature)
		if e == nil && hmac.Equal(raw, mac.Sum(nil)) {
			valid = true
		}
	}
	if !valid {
		return Notification{}, errors.New("Stripe 签名无效")
	}
	var event struct {
		ID      string `json:"id"`
		Type    string `json:"type"`
		Created int64  `json:"created"`
		Live    bool   `json:"livemode"`
		Data    struct {
			Object stripeSession `json:"object"`
		} `json:"data"`
	}
	if e = json.Unmarshal(body, &event); e != nil {
		return Notification{}, errors.New("Stripe 事件格式无效")
	}
	if event.ID == "" || event.Live != (mode == "live") || (event.Type != "checkout.session.completed" && event.Type != "checkout.session.async_payment_succeeded" && event.Type != "checkout.session.expired") {
		return Notification{}, errors.New("Stripe 事件类型或模式不匹配")
	}
	// A missing/malformed site is not evidence of foreign ownership. Never hide
	// malformed own events or authenticate against another endpoint's secret.
	site := event.Data.Object.Metadata["site"]
	if !stripeSiteID.MatchString(site) || event.Data.Object.Object != "checkout.session" || !stripeSessionID.MatchString(event.Data.Object.ID) || event.Data.Object.Live != event.Live {
		return Notification{}, errors.New("Stripe 事件缺少有效的站点或 Session 身份")
	}
	if site != c["siteId"] {
		return Notification{EventID: event.ID, Ignored: true}, nil
	}
	if c["webhookMode"] != "" {
		currency := strings.ToUpper(event.Data.Object.Currency)
		if currency != "USD" && currency != "CNY" {
			return Notification{}, errors.New("Stripe 币种无效")
		}
		// Verification-only config deliberately contains no Stripe API credential.
		c = Config{"siteId": c["siteId"], "settlementCurrency": currency, "webhookMode": mode}
	}
	result, e := p.sessionResult(c, event.Data.Object, event.Data.Object.Order)
	if e != nil {
		return Notification{}, e
	}
	if result.Paid {
		result.PaidAt = time.Unix(event.Created, 0)
	}
	return Notification{EventID: event.ID, Result: result}, nil
}

func (p *StripeProvider) DownloadTradeBill(context.Context, Config, time.Time) ([]BillRecord, error) {
	return nil, &ProviderError{Code: "stripe_bill_unsupported", Message: "Stripe 暂不支持下载交易账单，请在 Stripe Dashboard 对账"}
}
