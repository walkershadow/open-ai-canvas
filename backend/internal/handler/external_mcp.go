package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"yingce/backend/internal/kernel"
	"yingce/backend/internal/service"
)

func RegisterExternalMCPRoutes(r *gin.Engine, svc *service.Service) {
	server := mcp.NewServer(&mcp.Implementation{Name: "yingce-external", Version: "1"}, nil)
	for _, name := range []string{"generate_video", "generate_image", "generate_text", "get_task", "get_result", "recover_request", "get_balance", "list_models", "import_asset", "list_payment_options", "create_payment_order", "get_payment_order"} {
		write := strings.HasPrefix(name, "generate_")
		properties := map[string]any{}
		required := []string{}
		description := ""
		if write {
			properties["idempotency_key"] = map[string]any{"type": "string", "minLength": 1, "maxLength": 128}
			fields := map[string]any{"model": map[string]any{"type": "string", "description": "本站 API ID 或产品模型标识 modelKey。产品标识按当前媒体类型和账号可见的启用模型精确匹配；重名返回 ambiguous_model，请改传 id。不是上游 providerModelKey 或展示名称。"}}
			need := []string{"model", "prompt"}
			fields["prompt"] = map[string]any{"type": "string"}
			if name == "generate_text" {
				delete(fields, "prompt")
				fields["messages"] = map[string]any{"type": "array", "items": map[string]any{"type": "object"}}
				need = []string{"model", "messages"}
			}
			properties["request"] = map[string]any{"type": "object", "properties": fields, "required": need, "additionalProperties": true, "description": "沿用对应公开视频/图片/Chat Completions JSON 参数。未知字段忽略。"}
			required = []string{"idempotency_key", "request"}
			description = "需要 tasks:write。按当前模型价格预留并结算余额；仅受理持久任务，不等待生成。重试必须使用原幂等键和参数，返回 ID 后使用 get_task/get_result 查询。不执行客户端工具。"
		} else {
			switch name {
			case "get_task", "get_result":
				properties["task_id"] = map[string]any{"type": "string", "minLength": 1}
				required = []string{"task_id"}
				description = "需要 tasks:read。仅查询原 API Key 的公开任务；get_result 对未完成任务返回状态，完成后返回自有资源 URL 或完整文本结果，不生成或扣费。视频 download_url 可直接下载，无需额外 Authorization；download_expires_at 标明 15 分钟到期时间，到期后重新 get_result。链接包含临时签名，请私密保存；content_url 仍需 API Key。"
			case "recover_request":
				properties["operation"] = map[string]any{"type": "string", "enum": []string{"video.create", "image.create", "image.edit", "text.create"}}
				properties["idempotency_key"] = map[string]any{"type": "string", "minLength": 1}
				required = []string{"operation", "idempotency_key"}
				description = "需要 tasks:read。用原幂等键找回受理记录；用于客户端未收到任务 ID 的恢复，不重复生成。"
			case "get_balance":
				description = "需要 balance:read。查询普通余额、受限额度及冻结额；管理员启用每日额度时按 UTC 日幂等发放当天额度，不充值或触发付费任务。"
			case "list_models":
				properties["capability"] = map[string]any{"type": "string", "enum": []string{"video", "image", "text"}}
				description = "需要 models:read。查询当前用户可见模型、能力和价格；model 可传 id 或唯一匹配的产品标识 modelKey，重名时使用 id。不是上游模型 ID。目录不保证每个模型适用每个公开协议，生成时仍校验能力。"
			case "import_asset":
				properties["url"] = map[string]any{"type": "string", "description": "可公开访问的媒体 URL，最多 16 MiB，服从出站安全限制"}
				properties["base64"] = map[string]any{"type": "string", "description": "纯 Base64，解码后最多 5 MiB；与 url 二选一"}
				description = "需要 assets:write。导入图片、视频或音频，按内容去重，消耗现有存储配额；返回 resource_id 和 resource: 引用。不读取本机路径。"
			case "list_payment_options":
				description = "需要 payments:read。列出现有商品、币种、金额及可用支付渠道/方式；金额单位沿用商品合同。"
			case "create_payment_order":
				for _, field := range []string{"product_id", "provider_id", "method", "idempotency_key"} {
					properties[field] = map[string]any{"type": "string"}
				}
				required = []string{"product_id", "provider_id", "idempotency_key"}
				description = "需要 payments:write。用户确认商品后创建待支付订单，返回收银台链接或二维码，用户自行支付；不自动扣卡或增加余额。同 Key 同幂等键重试复用订单，参数变化报冲突。"
			case "get_payment_order":
				properties["order_id"] = map[string]any{"type": "string", "minLength": 1}
				required = []string{"order_id"}
				description = "需要 payments:read。读取当前用户自己的订单和已确认支付/入账状态；不主动调用支付渠道，不因查单入账。"
			}
		}
		write = write || name == "import_asset" || name == "create_payment_order"
		server.AddTool(&mcp.Tool{Name: name, Description: description, InputSchema: map[string]any{"type": "object", "properties": properties, "required": required, "additionalProperties": true}, Annotations: &mcp.ToolAnnotations{ReadOnlyHint: !write, IdempotentHint: true}}, func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
			if req.Extra == nil {
				return externalMCPResult(nil, kernel.Unauthorized("API Key required")), nil
			}
			p, err := svc.AuthenticateExternalAPI(ctx, req.Extra.Header.Get("Authorization"))
			if err != nil {
				return externalMCPResult(nil, err), nil
			}
			value, err := svc.CallExternalMCP(ctx, p, name, req.Params.Arguments)
			return externalMCPResult(value, err), nil
		})
	}
	const maxRequestBytes = 50 << 20
	transport := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true, MaxRequestBodyBytes: maxRequestBytes})
	r.Any("/mcp", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		if origins := c.Request.Header.Values("Origin"); len(origins) > 0 {
			allowed := false
			if len(origins) == 1 && origins[0] != "" {
				for _, origin := range strings.Split(os.Getenv("CANVAS_CORS_ORIGINS"), ",") {
					if strings.TrimSpace(origin) == origins[0] && origin != "*" {
						allowed = true
					}
				}
			}
			if !allowed {
				failExternal(c, kernel.Forbidden("MCP origin is not allowed"))
				return
			}
		}
		if len(c.Request.Header.Values("Authorization")) != 1 {
			failExternal(c, kernel.Unauthorized("one Bearer API Key is required"))
			return
		}
		ctx, cancel := context.WithTimeout(c.Request.Context(), 100*time.Second)
		defer cancel()
		p, err := svc.AuthenticateExternalAPI(ctx, c.GetHeader("Authorization"))
		if err != nil {
			failExternal(c, err)
			return
		}
		allowed, err := svc.AllowRequest(ctx, "external-mcp:"+p.UserID, 120, time.Minute)
		if err != nil {
			failExternal(c, err)
			return
		}
		if !allowed {
			c.Header("Retry-After", "60")
			failExternal(c, service.RateLimited("MCP request rate limit reached"))
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxRequestBytes)
		transport.ServeHTTP(c.Writer, c.Request.WithContext(ctx))
	})
}

func externalMCPResult(value any, err error) *mcp.CallToolResult {
	failed := err != nil
	if failed {
		status, code, message := 500, "internal_error", "Request failed"
		var appErr *kernel.AppError
		if errors.As(err, &appErr) {
			status = appErr.Status
			if status < 500 {
				message = appErr.Message
			}
			switch status {
			case 400:
				code = "invalid_request"
			case 401:
				code = "invalid_api_key"
			case 403:
				code = "insufficient_scope"
			case 404:
				code = "not_found"
			case 409:
				code = "conflict_or_not_ready"
			case 429:
				code = "quota_exceeded"
			case 502:
				code = "upstream_error"
			case 504:
				code = "timeout"
			}
			if appErr.Reason == kernel.ReasonAmbiguousModel {
				code = string(appErr.Reason)
			}
		}
		if errors.Is(err, context.DeadlineExceeded) {
			status, code, message = 504, "timeout", "Request timed out; recover with the original idempotency_key"
		}
		value = map[string]any{"error": map[string]any{"status": status, "code": code, "message": message}}
	}
	raw, e := json.Marshal(value)
	if e != nil {
		return &mcp.CallToolResult{IsError: true, Content: []mcp.Content{&mcp.TextContent{Text: `{"error":{"code":"encoding_error"}}`}}}
	}
	return &mcp.CallToolResult{IsError: failed, StructuredContent: value, Content: []mcp.Content{&mcp.TextContent{Text: string(raw)}}}
}
