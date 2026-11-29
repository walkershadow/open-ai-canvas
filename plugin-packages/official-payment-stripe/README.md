# Stripe Checkout

1.2.1 支持 Stripe 实际返回的 `/c/pay/` 与 `/g/pay/` 托管收银路径。仍只接受 HTTPS 的 `checkout.stripe.com` 和有效 Checkout Session ID，查单不请求收银地址中的主机。

通过官方 `yingce.payment/v1` RPC 插件使用 Stripe 托管收银台。当前只启用银行卡支付，支持 USD/CNY 两位小数货币，金额使用整数分。密钥只保存在服务器。

后台安装本插件后，在支付渠道配置 Secret Key、Webhook Signing Secret、服务器公网 HTTPS 地址和结算货币。测试环境使用 `sk_test_`，上线使用 `sk_live_`，签名密钥必须对应同一环境与回调端点。

1.2.0 使用固定 `/api/payments/notify/stripe`，不再随订单配置版本变化。后台首次初始化独立接收配置时，可由服务器从现有加密配置导入 signing secret；以后单独轮换，最多接受当前密钥和一个 0-72 小时的过渡密钥，可立即撤销。初始化与轮换均不启用充值。FrameIsle 使用 `siteId=frameisle`，旧站保留 `seedance-cheap`；不得共用签名密钥或覆盖旧站端点。

新建 Session 写入 `metadata.site`、`metadata.yingce_order` 和 `client_reference_id`，幂等键包含站点。查单、关单、创建结果和本站通知都校验站点与订单一致。只有验签、环境、事件类型和 Session 身份通过且明确属于另一站的通知才返回忽略，宿主返回 200、不创建通知收件箱或账单。缺失/非法 site、本站未知订单、错金额/币种、错配置端点仍失败；不能用忽略掩盖配置错误。

此插件必须与支持独立接收配置的宿主一并升级。订单仍保留创建时的配置版本，查单和关单沿用该版本；回调先以接收端有效密钥验签，再校验历史订单配置。旧版本 URL 保留为过渡路由；初始化后也使用独立接收密钥，不能绕过撤销或到期。未初始化时旧路由维持原行为，固定路由拒绝。首期初始化后不支持改变站点、测试/正式环境或公网地址。

在 Stripe Dashboard 配置宿主显示的完整通知 URL，订阅 `checkout.session.completed`、`checkout.session.async_payment_succeeded`、`checkout.session.expired`。回调使用原始请求体校验 `Stripe-Signature`（五分钟时间容差），宿主按事件与订单幂等入账。页面跳回不代表已付款。

参考：[Checkout Sessions](https://docs.stripe.com/api/checkout/sessions/create)、[Webhook](https://docs.stripe.com/webhooks)、[Session 过期](https://docs.stripe.com/api/checkout/sessions/expire)。
