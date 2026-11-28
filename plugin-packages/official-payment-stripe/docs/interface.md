# Stripe 支付接口

- 创建：`POST https://api.stripe.com/v1/checkout/sessions`；`mode=payment`、银行卡、整数 `unit_amount`、`client_reference_id` 对应宿主商户订单号。订单号同时作为幂等键，禁止重复下单。API 版本固定为 `2025-02-24.acacia`。
- 查询：从持久化 `CheckoutValue` 中校验并提取 Stripe Session ID，调用 `GET /v1/checkout/sessions/:id`。只接受 `https://checkout.stripe.com/c/pay/cs_...` 托管地址，不向地址中的主机发送密钥，也不扫描商户的其他订单。若 Stripe 改变 URL 格式，明确失败，需要更新插件；不猜测或创建替代订单。
- 关闭：先查单，已支付保留支付结果；未支付的 open Session 调用 `POST /v1/checkout/sessions/:id/expire`。complete 但尚未付款不视为关闭。接口异常后查单确认，不假定关单成功。
- 通知：签名原文是 `timestamp.rawBody`，HMAC-SHA256，支持多个 v1 签名轮换。校验测试/正式环境、Session ID、商户订单号、金额与货币。`status=complete` 且 `payment_status=paid` 才算支付成功。
- 结算：宿主继续验证订单金额、货币、配置版本及流水唯一性，处理重复事件和积分入账。默认有效期 60 分钟，支持 31 分钟至 24 小时。仅创建同一个 Session，过期后应新建宿主订单。
- 不支持订阅、自动退款、Stripe Connect、折扣、自动税费或交易账单下载。账单下载返回明确的不支持错误；人工在 Stripe Dashboard 对账，不将空账单当作成功。

RPC 的 `query_order`、`close_order` 请求增加可选 `CheckoutValue`，由宿主从已保存的订单读取；其他插件无需使用。旧宿主没有这个字段时 Stripe 查单明确失败，因此必须与本次宿主升级一起安装。

<!-- YINGCE_MANIFEST_CONTRACT_START -->
## Manifest 完整接口定义

以下 JSON 与插件包内实际 `manifest.json` 逐字段一致，覆盖插件身份、权限、配置、鉴权、参数、校验、创建、Agent、查询、取消、结果下载、响应和 Agent 响应映射。`documentation` 字段的值就是当前完整文档；为避免文档在自身内部无限递归，JSON 中仅用等义占位文本表示正文。

```json
{
  "apiVersion": "yingce.plugin/v1",
  "id": "official-payment-stripe",
  "name": "Stripe Checkout",
  "version": "1.0.0",
  "author": "Stripe",
  "description": "Stripe 托管银行卡收银台，支持签名通知、查单和过期关单。",
  "enabled": true,
  "installable": true,
  "runtime": {
    "backend": "rpc",
    "backendEntry": "backend/provider"
  },
  "surfaces": [
    "wallet",
    "settings"
  ],
  "permissions": [
    "payment.create",
    "payment.query",
    "payment.close"
  ],
  "configuration": {
    "fields": [
      {
        "name": "publicBaseUrl",
        "type": "url",
        "label": "服务器公网 HTTPS 地址",
        "required": true
      },
      {
        "name": "secretKey",
        "type": "password",
        "label": "Stripe Secret Key",
        "required": true,
        "secret": true,
        "description": "sk_test_ 或 sk_live_；只保存在后端。"
      },
      {
        "name": "webhookSecret",
        "type": "password",
        "label": "Webhook Signing Secret",
        "required": true,
        "secret": true,
        "description": "Stripe 回调端点的 whsec_ 签名密钥，与 API Secret Key 不同。"
      },
      {
        "name": "settlementCurrency",
        "type": "string",
        "label": "结算货币",
        "required": true,
        "default": "USD",
        "values": [
          "USD",
          "CNY"
        ],
        "description": "金额以美分/分传递。跨币种沿用充值商品配置的汇率，不额外换算。"
      }
    ]
  },
  "contributes": {
    "paymentProviders": [
      {
        "id": "stripe",
        "label": "Stripe",
        "icon": "assets/icon.svg",
        "checkoutMode": "redirect",
        "identityFields": [
          "secretKey"
        ],
        "expiryPolicy": {
          "defaultMinutes": 60,
          "minMinutes": 31,
          "maxMinutes": 1440
        },
        "notificationSuccess": {
          "status": 200,
          "contentType": "text/plain",
          "body": "ok"
        },
        "notificationFailure": {
          "status": 400,
          "contentType": "text/plain",
          "body": "invalid"
        }
      }
    ]
  },
  "documentation": "<当前插件的完整 documentation，由 README.md 与 docs/interface.md 拼接而成；为避免 JSON 递归，此处不重复展开正文。>"
}
```
<!-- YINGCE_MANIFEST_CONTRACT_END -->
