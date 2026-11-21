import { translate as translateStudio } from "@/i18n";
import { ApiError } from "@/services/api/request";
import { AgentStreamError } from "@/services/api/agent";

export function agentErrorPresentation(cause: unknown, fallback = translateStudio("studioCopy.sa00b33088dbc")) {
    const text = typeof cause === "string" ? cause.trim() : cause instanceof Error ? cause.message : fallback;
    if ((cause instanceof ApiError || cause instanceof AgentStreamError) && cause.status === 404) {
        return {
            title: translateStudio("studioCopy.s65c93c29ae86"),
            text: text || translateStudio("studioCopy.se678a8d964f3"),
            meta: translateStudio("studioCopy.s5617e53aa6ae"),
        };
    }
    if (cause instanceof ApiError && cause.status === 501) {
        return {
            title: translateStudio("studioCopy.sdcf1a7d70a10"),
            text: text || translateStudio("studioCopy.sc112826a6267"),
        };
    }
    // 渠道、鉴权、配额等业务错误保留真实语义，不能按 message 猜测为服务未部署。
    return { title: fallback, text: text || fallback };
}

export function agentErrorContent(text: string, title: string) {
    // 只拆分服务端公开提示中的诊断尾注，不据此推断错误类型或改变业务语义。
    const diagnostic = text.trim().match(/^([\s\S]*?)；如反复出现，请把诊断号\s+([a-zA-Z0-9:_-]+)\s+反馈给管理员[。.]?$/);
    const description = (diagnostic?.[1] ?? text).trim();
    return { description: description === title.trim() ? "" : description, diagnosticId: diagnostic?.[2] };
}

export function agentSubmissionErrorTitle(cause: unknown, accepted: boolean, requestSent = true) {
    if (accepted) return translateStudio("studioCopy.s147e74d3b421");
    if (!requestSent) return translateStudio("studioCopy.s68494765d1fb");
    const status = cause instanceof ApiError ? cause.status : undefined;
    if (status && [400, 401, 403, 404, 422].includes(status)) return translateStudio("studioCopy.sed50b0c64c9a");
    if (status) return translateStudio("studioCopy.s63c916b4ff95");
    return translateStudio("studioCopy.s71a7ce8ee14e");
}
