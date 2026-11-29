# Stripe Checkout

通过官方 `yingce.payment/v1` RPC 插件使用 Stripe 托管收银台。当前只启用银行卡支付，支持 USD/CNY 两位小数货币，金额使用整数分。密钥只保存在服务器。

后台安装本插件后，在支付渠道配置 Secret Key、Webhook Signing Secret、服务器公网 HTTPS 地址和结算货币。测试环境使用 `sk_test_`，上线使用 `sk_live_`，签名密钥必须对应同一环境与回调端点。

1.1.0 必须配置稳定的 `siteId`，FrameIsle 使用 `frameisle`；旧站保留 `seedance-cheap`。同一商户账户可同时服务新旧站，但两站各自维护订单、钱包和通知端点。新站使用后台生成的 `/api/payments/notify/stripe/:configId` 完整地址及其独立 signing secret，不能复用旧站的 webhook secret 或覆盖旧站端点。站点标识属于渠道身份，已有历史订单后不得切换。

新建 Session 写入 `metadata.site`、`metadata.yingce_order` 和 `client_reference_id`，幂等键包含站点。查单、关单、创建结果和本站通知都校验站点与订单一致。只有验签、环境、事件类型和 Session 身份通过且明确属于另一站的通知才返回忽略，宿主返回 200、不创建通知收件箱或账单。缺失/非法 site、本站未知订单、错金额/币种、错配置端点仍失败；不能用忽略掩盖配置错误。

此插件必须与支持通知 `ignored` 字段的宿主一并升级。无站点标记的早期测试订单不自动兼容，不允许靠补默认站点认领；不要在有此类未结束订单时直接启用新版本。配置版本仍由宿主固定到订单及通知 URL，旧 URL 的凭据保留用于原单恢复。

在 Stripe Dashboard 配置宿主显示的完整通知 URL，订阅 `checkout.session.completed`、`checkout.session.async_payment_succeeded`、`checkout.session.expired`。回调使用原始请求体校验 `Stripe-Signature`（五分钟时间容差），宿主按事件与订单幂等入账。页面跳回不代表已付款。

参考：[Checkout Sessions](https://docs.stripe.com/api/checkout/sessions/create)、[Webhook](https://docs.stripe.com/webhooks)、[Session 过期](https://docs.stripe.com/api/checkout/sessions/expire)。
