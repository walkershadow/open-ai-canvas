export const docSections = ["start", "models", "videos", "images", "text", "mcp", "recovery"] as const;
export type DocSection = (typeof docSections)[number];
export const docTitles: Record<"zh" | "en", Record<DocSection, string>> = {
    zh: { start: "快速开始与鉴权", models: "模型与价格", videos: "视频接口", images: "图片接口", text: "文本接口", mcp: "Agent MCP 接入", recovery: "幂等与恢复" },
    en: { start: "Quickstart & authentication", models: "Models & pricing", videos: "Video API", images: "Image API", text: "Text API", mcp: "Agent MCP setup", recovery: "Idempotency & recovery" },
};

export function mcpConfig(origin: string) {
    return JSON.stringify({ mcpServers: { frameisle: { url: `${origin}/mcp`, headers: { Authorization: "Bearer <FRAMEISLE_API_KEY>" } } } }, null, 2);
}

export function agentSetup(origin: string, zh: boolean) {
    return zh
        ? `请为当前 Agent 客户端安装 FrameIsle 远程 MCP：${origin}/mcp，使用 Streamable HTTP。先检查当前客户端支持的配置格式，保留已有 MCP 服务器，添加名为 frameisle 的连接。API Key 由我通过客户端安全凭据输入提供，不要向聊天、日志或仓库输出，也不要使用供应商 Key。若客户端不支持远程 HTTP 或自定义 Authorization header，停止并说明限制，不安装未经确认的桥接包。配置完成后执行 initialize、tools/list，再仅调用 list_models 与 get_balance 验证。不要调用生成或充值工具；这些工具可能消费余额，需我另行授权。每次生成使用稳定 idempotency_key，超时先用 recover_request 恢复，不换键重复提交。`
        : `Set up the FrameIsle remote MCP server at ${origin}/mcp using Streamable HTTP in this Agent client. Inspect the client's supported configuration format and preserve existing servers; add a connection named frameisle. Ask me to enter my platform API key through secure client credential input. Never print credentials in chat, logs or repositories; do not use a provider key. If remote HTTP or custom Authorization headers are unsupported, explain the limitation instead of installing an unapproved bridge package. Verify with initialize, tools/list, then only list_models and get_balance. Do not generate or create payment orders without separate approval. Use stable idempotency_key values for generation, and recover_request after timeouts instead of submitting under a new key.`;
}

export function docContent(section: DocSection, zh: boolean, origin: string): string {
    const base = `API_BASE=${origin}\n# ${zh ? "通过本机安全环境提供平台 API Key" : "Provide your platform API key through a secure local environment"}\n`;
    const content: Record<DocSection, [string, string]> = {
        start: [
            `在账号设置的 API Key 管理中创建平台 Key，按需选择权限。所有外部接口使用 \`Authorization: Bearer <平台 API Key>\`，不使用 Google Cookie 或 NewAPI 渠道密钥。Key 只显示一次，请安全保存。\n\n基础地址：\`${origin}\`。平台 REST 地址的 \`/v1\` 与 MCP 地址 \`/mcp\` 都位于站点根路径。\n\n常用权限：\`models:read\`、\`balance:read\`、\`tasks:read\`、\`tasks:write\`、\`assets:write\`。充值另需 \`payments:read\` / \`payments:write\`。生成会按账号实际价格扣费。未知额外参数忽略；缺少必需字段或已知字段非法仍返回错误。`,
            `Create a platform key in account settings → API keys and select the required scopes. External APIs use \`Authorization: Bearer <platform API key>\`, not Google cookies or upstream NewAPI credentials. Keys are shown only once.\n\nBase URL: \`${origin}\`. REST \`/v1\` and MCP \`/mcp\` are rooted at this origin.\n\nTypical scopes: \`models:read\`, \`balance:read\`, \`tasks:read\`, \`tasks:write\`, \`assets:write\`. Payment tools additionally require \`payments:read\` / \`payments:write\`. Generation consumes credits at your account's effective price. Unknown extra parameters are ignored; missing required fields and invalid known parameters are rejected.`,
        ],
        models: [
            `打开[模型广场](/models)查看当前在线模型、具体 modelKey、API ID 和价格。推荐分类优先，分类内部的推荐具体模型也优先。登录后的目录和价格由账号分组决定。\n\n通过 MCP \`list_models\` 获取可供当前 Key 使用的目录。生成参数 \`model\` 使用目录返回的 **id**（如 MODEL_…），不是分类名或自行指定的上游 modelKey。模型能力、规格和启用状态以实时目录为准，提交时再次校验。\n\n积分与法币不同；价格按所选规格、时长或实际 token 结算。模型广场是展示，最终提交报价为准。`,
            `Open the [model marketplace](/models) for online models, exact model keys, API IDs and prices. Recommended families and their recommended individual models appear first. Visibility and pricing follow your account group.\n\nUse MCP \`list_models\` for the current key's catalog. Pass the returned **id** (for example MODEL_…) as \`model\`, not the family label or an arbitrary upstream model key. Capabilities, parameters and availability are checked again at submission.\n\nCredits are not currency. Charges depend on parameters, duration or actual token usage. The submission quote is authoritative.`,
        ],
        videos: [
            `创建：\`POST /v1/videos\`；必需 \`model\`、\`prompt\`。返回异步视频对象。查询：\`GET /v1/videos/{id}\`；下载：\`GET /v1/videos/{id}/content\`，需 Bearer Key。\n\n\`seconds\` 接受整数或整数字符串；\`size\` 使用模型支持的像素规格。可选 \`input_reference\` 为图片 URL、\`resource:<id>\` 或 multipart 文件。多参考扩展 \`images/videos/audios\` 为数组，遵循模型能力。\n\n兼容路径 \`/api/v1/videos\` 和 \`/api/openai/v1/videos\`；旧原生路径完成时附带 video_url。只兼容核心发起/查询，不继承旧站价格或额度。`,
            `Create: \`POST /v1/videos\` with required \`model\` and \`prompt\`; returns an asynchronous video object. Poll \`GET /v1/videos/{id}\`; download via \`GET /v1/videos/{id}/content\` using Bearer authentication.\n\n\`seconds\` accepts an integer or integer string. \`size\` must be supported by the model. Optional \`input_reference\` accepts an image URL, \`resource:<id>\` or multipart file. Extended \`images/videos/audios\` arrays follow model capabilities.\n\nAliases: \`/api/v1/videos\`, \`/api/openai/v1/videos\`. The legacy native alias adds video_url on completion. Compatibility covers core submission and querying, not legacy prices or quotas.`,
        ],
        images: [
            `同步生图：\`POST /v1/images/generations\`，必需 \`model\`、\`prompt\`。\`response_format\` 支持 \`url\` 或 \`b64_json\`，返回已在平台完成资源处理的结果。\n\n参考图编辑：\`POST /v1/images/edits\`，multipart/form-data 上传参考图片、model、prompt。这不是独立的新模型，要求选择支持参考图的图片模型；不保证任意模型支持 mask。\n\n同步交付超时不代表生成失败。保留 X-Request-ID/X-Task-ID，使用返回的 recovery_url 或 \`GET /v1/images/requests/{id}?response_format=url\` 恢复。未完成返回 409。`,
            `Synchronous generation: \`POST /v1/images/generations\`, requiring \`model\` and \`prompt\`. \`response_format\` supports \`url\` or \`b64_json\`; results are delivered after platform resource processing.\n\nReference editing: \`POST /v1/images/edits\` with multipart images, model and prompt. Select an image model supporting references; mask support is not universal.\n\nAn HTTP delivery timeout does not mean generation failed. Preserve X-Request-ID/X-Task-ID and use recovery_url or \`GET /v1/images/requests/{id}?response_format=url\`. Pending results return 409.`,
        ],
        text: [
            `\`POST /v1/chat/completions\` 使用 OpenAI Chat Completions 格式，必需 model 与非空 messages。支持 stream、工具定义及工具调用结果，具体能力由模型决定。工具执行由客户端完成。\n\n\`stream: true\` 返回 SSE，成功结束为 \`[DONE]\`；错误不能当作完成。非流式超时或流式断开后，使用 \`GET /v1/chat/requests/{id}\` 或原幂等键恢复，不自动重新消费。`,
            `\`POST /v1/chat/completions\` uses OpenAI Chat Completions format with required model and nonempty messages. Streaming and function tools depend on model capabilities. Clients execute tools themselves.\n\n\`stream: true\` returns SSE, ending with \`[DONE]\` on success. Errors are not successful completion. Recover timeouts or interruptions using \`GET /v1/chat/requests/{id}\` or the original idempotency key.`,
        ],
        mcp: [
            `远程地址：\`${origin}/mcp\`。传输为 **Streamable HTTP**，每次请求携带 Bearer 平台 Key。不需要部署另一个 MCP 服务；不支持 stdio、旧 SSE 或 MCP OAuth。\n\n点击下方“复制 Agent 安装指令”，交给你的 Agent 自动检查客户端、合并连接配置并执行只读验收。通用 JSON 模板适用于支持 mcpServers/url/headers 的客户端；其他客户端由 Agent 转换为其原生格式。占位 Key 必须经客户端安全输入替换，网页不会收集 Key。复制指令本身不会安装或授权客户端。\n\n工具：generate_video、generate_image、generate_text、get_task、get_result、recover_request、get_balance、list_models、import_asset、list_payment_options、create_payment_order、get_payment_order。生成工具异步返回 task_id；轮询结果。充值只创建待支付订单，付款由用户完成。\n\nimport_asset 的 base64 为纯编码，解码后最多 **5 MiB**，完整 MCP 请求最多 **50 MiB**；也支持 URL 导入（最多 16 MiB，仍受资源策略限制）。获取 resource:<id> 后作为参考输入。\n\n受理预算 100 秒，不代表任务执行时长；未知结果先恢复。不要自动触发付费生成来测试连接。`,
            `Remote endpoint: \`${origin}/mcp\`. Transport: **Streamable HTTP**, with a platform Bearer key on every request. No additional MCP server deployment is needed. stdio, legacy SSE and MCP OAuth are not supported.\n\nCopy the Agent setup instructions below and let your Agent inspect its client, merge the connection configuration and run read-only checks. The generic JSON template applies to clients supporting mcpServers/url/headers; otherwise the Agent must translate it to the client's native format. Replace the placeholder through secure client input; this page never collects keys. Copying instructions does not itself install or authorize a client.\n\nTools: generate_video, generate_image, generate_text, get_task, get_result, recover_request, get_balance, list_models, import_asset, list_payment_options, create_payment_order, get_payment_order. Generation returns task_id asynchronously. Payment tools create pending orders; the user completes payment.\n\nimport_asset accepts pure base64 up to **5 MiB decoded**, with **50 MiB** per MCP request, or a URL (up to 16 MiB, subject to resource policy). Use its resource:<id> reference in generation.\n\nAcceptance budget: 100 seconds, distinct from execution time. Recover unknown outcomes first. Never test connectivity by automatically generating paid content.`,
        ],
        recovery: [
            `REST 使用 \`Idempotency-Key\`；MCP 使用 \`idempotency_key\`（1–128 字节可打印非空白 ASCII）。相同 Key、操作和参数重放只产生同一任务；有效参数变化返回冲突。\n\n任务查询/恢复权限通常绑定原 API Key，请保留原 Key；标准视频查询允许同账号其他有权限 Key。MCP recover_request 需 operation（video.create / image.create / image.edit / text.create）和原键。\n\n普通 API 与资源上传等待预算 600 秒；图片、文本、MCP 有各自更短交付预算，CDN 也可能先超时。超时不自动取消已受理任务，也不代表退款。已受理先查询，不能换键重下单。401 检查 Key，403 检查权限，409 检查冲突/未就绪，429 稍后重试。`,
            `REST uses \`Idempotency-Key\`; MCP uses \`idempotency_key\` (1–128 printable, non-whitespace ASCII bytes). Replaying the same key, operation and effective inputs reuses a task; changed inputs conflict.\n\nMost recovery/query paths require the original API key. Standard video queries also allow another authorized key of the same account. MCP recover_request requires operation (video.create / image.create / image.edit / text.create) and the original key.\n\nOrdinary API/resource upload wait budgets are 600 seconds; image, chat and MCP delivery have their own shorter budgets, and a CDN may time out earlier. Timeouts do not cancel accepted work or imply a refund. Query first; do not resubmit under a new key. Check credentials on 401, permissions on 403, conflict/pending state on 409, and back off on 429.`,
        ],
    };
    let result = content[section][zh ? 0 : 1];
    const endpoints = { videos: "videos", images: "images/generations", text: "chat/completions" };
    if (section === "videos" || section === "images" || section === "text") {
        const body = section === "text" ? { model: "MODEL_ID", messages: [{ role: "user", content: "Hello" }], stream: false } : { model: "MODEL_ID", prompt: "A sunrise over the sea" };
        result += `\n\n\`\`\`sh\n${base}curl "$API_BASE/v1/${endpoints[section]}" \\\n  -H "Authorization: Bearer $FRAMEISLE_API_KEY" \\\n  -H 'Content-Type: application/json' \\\n  -H 'Idempotency-Key: unique-request-001' \\\n  -d '${JSON.stringify(body)}'\n\`\`\``;
    }
    return result;
}
