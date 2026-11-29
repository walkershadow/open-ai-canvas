package app

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"gorm.io/gorm"
	"yingce/backend/internal/model"
	"yingce/backend/internal/payment"
)

const stripeWebhookPath = "/api/payments/notify/stripe"

type PaymentWebhookView struct {
	URL               string     `json:"url"`
	Revision          int64      `json:"revision"`
	Configured        bool       `json:"configured"`
	KeyID             string     `json:"keyId,omitempty"`
	PreviousExpiresAt *time.Time `json:"previousExpiresAt,omitempty"`
}

type UpdatePaymentWebhookRequest struct {
	Revision     int64  `json:"revision"`
	Action       string `json:"action"` // initialize, rotate, revoke_previous
	Secret       string `json:"secret"`
	OverlapHours int    `json:"overlapHours"`
}

func (s *Service) stripeWebhookView(values payment.Config) (*PaymentWebhookView, error) {
	view := &PaymentWebhookView{URL: strings.TrimRight(values["publicBaseUrl"], "/") + stripeWebhookPath}
	row, err := s.repo.PaymentWebhook("stripe")
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return view, nil
	}
	if err != nil {
		return nil, err
	}
	view.URL = row.PublicBaseURL + stripeWebhookPath
	view.Configured, view.Revision, view.KeyID = true, row.Revision, row.KeyID
	if row.PreviousExpiresAt != nil && row.PreviousExpiresAt.After(time.Now()) {
		view.PreviousExpiresAt = row.PreviousExpiresAt
	}
	return view, nil
}

// Initialize is an explicit admin write: schema migration and GET never read or
// copy credentials. The existing encrypted configuration is imported server-side.
func (s *Service) UpdateStripeWebhook(actor *model.User, request UpdatePaymentWebhookRequest) (*PaymentWebhookView, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	row, err := s.repo.PaymentWebhook("stripe")
	missing := errors.Is(err, gorm.ErrRecordNotFound)
	if err != nil && !missing {
		return nil, err
	}
	if request.Revision < 0 || (missing && request.Revision != 0) || (!missing && row.Revision != request.Revision) {
		return nil, BadAuthRequest("接收配置已变化，请刷新后重试")
	}
	now := time.Now().UTC()
	switch request.Action {
	case "initialize":
		if !missing {
			return nil, BadAuthRequest("接收端已初始化，请使用密钥轮换")
		}
		config, err := s.repo.LatestPaymentProviderConfig("stripe")
		if err != nil {
			return nil, BadAuthRequest("请先保存 Stripe 渠道配置")
		}
		values, err := s.decryptPaymentConfig(config)
		if err != nil {
			return nil, err
		}
		secret := strings.TrimSpace(request.Secret)
		if secret == "" {
			secret = values["webhookSecret"]
		}
		if !validStripeWebhookSecret(secret) {
			return nil, BadAuthRequest("请配置 Webhook Signing Secret")
		}
		if err := validatePaymentPublicBaseURL(values["publicBaseUrl"]); err != nil || values["publicBaseUrl"] == "" {
			return nil, BadAuthRequest("请先配置公网 HTTPS 地址")
		}
		provider, ok := s.paymentRegistry.Get("stripe")
		values["webhookSecret"] = secret
		if !ok {
			return nil, BadAuthRequest("Stripe 插件不可用")
		}
		if err := provider.ValidateConfig(values); err != nil {
			return nil, BadAuthRequest("Stripe 渠道配置不完整")
		}
		cipher, err := s.encryptSettingSecret(secret)
		if err != nil {
			return nil, err
		}
		mode := "test"
		if strings.HasPrefix(values["secretKey"], "sk_live_") {
			mode = "live"
		}
		row = &model.PaymentWebhook{ProviderID: "stripe", SiteID: values["siteId"], Mode: mode, PublicBaseURL: strings.TrimRight(values["publicBaseUrl"], "/"), SecretCipher: cipher, KeyID: newID()}
	case "rotate":
		if missing {
			return nil, BadAuthRequest("请先初始化接收端")
		}
		secret := strings.TrimSpace(request.Secret)
		if !validStripeWebhookSecret(secret) || request.OverlapHours < 0 || request.OverlapHours > 72 {
			return nil, BadAuthRequest("密钥格式无效，或过渡时间不在 0-72 小时内")
		}
		old, err := s.decryptSettingSecret(row.SecretCipher)
		if err != nil {
			return nil, err
		}
		if old == secret {
			return nil, BadAuthRequest("新密钥与当前密钥相同")
		}
		if row.PreviousExpiresAt != nil && row.PreviousExpiresAt.After(now) {
			return nil, BadAuthRequest("上一轮过渡尚未结束，请先撤销旧密钥")
		}
		row.PreviousSecretCipher, row.PreviousKeyID, row.PreviousExpiresAt = "", "", nil
		if request.OverlapHours > 0 {
			until := now.Add(time.Duration(request.OverlapHours) * time.Hour)
			row.PreviousSecretCipher, row.PreviousKeyID, row.PreviousExpiresAt = row.SecretCipher, row.KeyID, &until
		}
		row.SecretCipher, err = s.encryptSettingSecret(secret)
		if err != nil {
			return nil, err
		}
		row.KeyID = newID()
	case "revoke_previous":
		if missing {
			return nil, BadAuthRequest("请先初始化接收端")
		}
		row.PreviousSecretCipher, row.PreviousKeyID, row.PreviousExpiresAt = "", "", nil
	default:
		return nil, BadAuthRequest("未知接收配置操作")
	}
	row.UpdatedAt, row.UpdatedBy = now, actor.ID
	audit, err := newAdminAuditEvent(actor, "payment_webhook."+request.Action, "payment_provider", "stripe", "更新 Stripe 接收配置", map[string]any{"revision": request.Revision + 1, "keyId": row.KeyID, "previousExpiresAt": row.PreviousExpiresAt})
	if err != nil {
		return nil, err
	}
	if err := s.repo.SavePaymentWebhook(row, request.Revision, audit); err != nil {
		return nil, err
	}
	return s.stripeWebhookView(nil)
}

func validStripeWebhookSecret(secret string) bool {
	return strings.HasPrefix(secret, "whsec_") && len(secret) > len("whsec_") && len(secret) <= 512 && !strings.ContainsAny(secret, " \t\r\n")
}

func (s *Service) acceptStripeWebhook(ctx context.Context, legacyConfigID string, headers http.Header, body []byte, endpoint *model.PaymentWebhook) error {
	provider, ok := s.paymentRegistry.Get("stripe")
	if !ok {
		return BadAuthRequest("Stripe 插件不可用")
	}
	keys := []struct{ cipher, id string }{{endpoint.SecretCipher, endpoint.KeyID}}
	if endpoint.PreviousExpiresAt != nil && endpoint.PreviousExpiresAt.After(time.Now()) {
		keys = append(keys, struct{ cipher, id string }{endpoint.PreviousSecretCipher, endpoint.PreviousKeyID})
	}
	var notification payment.Notification
	var verifiedSecret, keyID string
	for _, key := range keys {
		secret, err := s.decryptSettingSecret(key.cipher)
		if err != nil {
			return err
		}
		values := payment.Config{"siteId": endpoint.SiteID, "webhookSecret": secret, "webhookMode": endpoint.Mode}
		candidate, err := provider.VerifyNotification(ctx, values, headers, body)
		if err == nil {
			notification, verifiedSecret, keyID = candidate, secret, key.id
			break
		}
	}
	if keyID == "" {
		return BadAuthRequest("支付通知验签失败")
	}
	if legacyConfigID != "" {
		legacy, err := s.repo.PaymentProviderConfig(legacyConfigID)
		if err != nil || legacy.ProviderID != "stripe" {
			return BadAuthRequest("支付通知配置版本不存在")
		}
	}
	if notification.Ignored {
		if notification.EventID == "" {
			return BadAuthRequest("通知缺少事件标识")
		}
		return nil
	}
	order, err := s.repo.PaymentOrderByMerchant("stripe", notification.MerchantOrderNo)
	if err != nil || (legacyConfigID != "" && legacyConfigID != order.ProviderConfigID) {
		return BadAuthRequest("支付通知订单不存在或版本不匹配")
	}
	config, err := s.repo.PaymentProviderConfig(order.ProviderConfigID)
	if err != nil || config.ProviderID != "stripe" {
		return BadAuthRequest("订单配置不存在")
	}
	values, err := s.decryptPaymentConfig(config)
	if err != nil {
		return err
	}
	if values["siteId"] != endpoint.SiteID || strings.HasPrefix(values["secretKey"], "sk_live_") != (endpoint.Mode == "live") {
		return BadAuthRequest("订单与接收端身份不匹配")
	}
	// Revalidate the authenticated payload against the immutable order settings,
	// but use the endpoint key that verified this delivery, not the old order key.
	values["webhookSecret"] = verifiedSecret
	checked, err := provider.VerifyNotification(ctx, values, headers, body)
	if err != nil || checked.Ignored {
		return BadAuthRequest("支付通知与历史订单配置不匹配")
	}
	if order.CheckoutValue != "" {
		checkout, err := url.Parse(order.CheckoutValue)
		if err != nil || checkout.Scheme != "https" || checkout.Host != "checkout.stripe.com" || checkout.User != nil || (checkout.Path != "/c/pay/"+checked.ProviderTradeNo && checkout.Path != "/g/pay/"+checked.ProviderTradeNo) {
			return BadAuthRequest("支付通知 Session 与订单不匹配")
		}
	}
	return s.savePaymentNotification(config, order, checked, body, keyID)
}
