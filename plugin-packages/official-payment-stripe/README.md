# Stripe Checkout

通过官方 `yingce.payment/v1` RPC 插件使用 Stripe 托管收银台。当前只启用银行卡支付，支持 USD/CNY 两位小数货币，金额使用整数分。密钥只保存在服务器。

后台安装本插件后，在支付渠道配置 Secret Key、Webhook Signing Secret、服务器公网 HTTPS 地址和结算货币。测试环境使用 `sk_test_`，上线使用 `sk_live_`，签名密钥必须对应同一环境与回调端点。

在 Stripe Dashboard 配置宿主显示的完整通知 URL，订阅 `checkout.session.completed`、`checkout.session.async_payment_succeeded`、`checkout.session.expired`。回调使用原始请求体校验 `Stripe-Signature`（五分钟时间容差），宿主按事件与订单幂等入账。页面跳回不代表已付款。

参考：[Checkout Sessions](https://docs.stripe.com/api/checkout/sessions/create)、[Webhook](https://docs.stripe.com/webhooks)、[Session 过期](https://docs.stripe.com/api/checkout/sessions/expire)。
