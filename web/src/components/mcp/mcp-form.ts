import { translate as translateStudio } from "@/i18n";
import type { MCPConnection, MCPConnectionInput, MCPManagementScope, MCPParameter, MCPServerTemplate } from "@/services/api/agent-mcp";

const bearerParameter: MCPParameter = { name: "token", label: translateStudio("studioCopy.s7013328537a0"), description: translateStudio("studioCopy.sa9dbae7f12df"), type: "secret", required: false };

export function mcpParameters(template?: MCPServerTemplate, connection?: MCPConnection): MCPParameter[] {
    const declared = template?.parameters ?? (connection?.templateId ? [] : [bearerParameter]);
    const known = new Set(declared.map((parameter) => parameter.name));
    const secrets = new Set(connection?.configuredSecrets ?? []);
    const extra = [...new Set([...Object.keys(connection?.parameters ?? {}), ...secrets])]
        .filter((name) => !known.has(name))
        .map((name): MCPParameter => ({ name, label: name, description: "", type: secrets.has(name) ? "secret" : "string", required: false }));
    return [...declared, ...extra];
}

export function createMCPConnectionDraft(template?: MCPServerTemplate, connection?: MCPConnection): MCPConnectionInput {
    const parameters = Object.fromEntries(mcpParameters(template, connection).map((parameter) => [parameter.name, parameter.type === "secret" ? "" : (connection?.parameters[parameter.name] ?? parameter.defaultValue ?? "")]));
    return {
        name: connection?.name ?? template?.name ?? "",
        templateId: connection?.templateId ?? template?.id,
        transport: connection?.transport ?? template?.transport ?? "streamable_http",
        serverUrl: connection?.serverUrl ?? template?.serverUrl ?? "",
        parameters,
        enabled: connection?.enabled ?? false,
        allowedTools: [...(connection?.allowedTools ?? [])],
        allowedUserIds: [...(connection?.allowedUserIds ?? [])],
        toolPolicies: structuredClone(connection?.toolPolicies ?? {}),
    };
}

export function mcpConnectionChanged(input: MCPConnectionInput, connection?: MCPConnection) {
    if (!connection) return false;
    if (input.serverUrl.trim() !== connection.serverUrl || input.transport !== connection.transport || input.templateId !== connection.templateId) return true;
    const secrets = new Set(connection.configuredSecrets);
    return Object.entries(input.parameters).some(([name, value]) => (secrets.has(name) ? value !== "" : value !== (connection.parameters[name] ?? "")));
}

export function validateMCPConnection(input: MCPConnectionInput, parameters: MCPParameter[], connection?: MCPConnection, scope: MCPManagementScope = connection?.scope ?? "user") {
    if (!input.name.trim()) return translateStudio("studioCopy.s6bee4ac4899f");
    try {
        const url = new URL(input.serverUrl.trim());
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return translateStudio("studioCopy.sb2a0fdfd0361");
        if (url.search || url.hash || input.serverUrl.includes("{{")) return translateStudio("studioCopy.s5e723d4323af");
    } catch {
        return translateStudio("studioCopy.s789f8616100e");
    }
    for (const parameter of parameters) {
        const keepsSecret = parameter.type === "secret" && connection?.configuredSecrets.includes(parameter.name) && input.serverUrl.trim() === connection.serverUrl && input.templateId === connection.templateId;
        if (parameter.required && !input.parameters[parameter.name]?.trim() && !keepsSecret) return translateStudio("studioCopy.sbfd8d22ba7fe", { p0: parameter.label || parameter.name });
    }
    if (scope === "user" && (input.allowedUserIds.length || Object.keys(input.toolPolicies).length)) return translateStudio("studioCopy.sdbe98d456501");
    if (scope === "platform") {
        if (input.allowedUserIds.length > 100) return translateStudio("studioCopy.sddd822726686");
        if (input.allowedUserIds.some((id) => !id.trim() || new TextEncoder().encode(id.trim()).length > 36)) return translateStudio("studioCopy.sb24f650f3bfa");
    }
    if (input.enabled) {
        if (!connection?.lastTestAt || mcpConnectionChanged(input, connection)) return translateStudio("studioCopy.s788336406c4c");
        if (!input.allowedTools.length) return translateStudio("studioCopy.sec879f42bab5");
        if (input.allowedTools.some((name) => !connection.tools.some((tool) => tool.name === name))) return translateStudio("studioCopy.saab3929b638c");
        if (scope === "platform") {
            if (!input.allowedUserIds.length) return translateStudio("studioCopy.sf6e3168ee37a");
            const policyError = validateMCPToolPolicies(input.toolPolicies, input.allowedTools);
            if (policyError) return policyError;
        }
    }
    return "";
}

export function mcpConnectionWrite(input: MCPConnectionInput): MCPConnectionInput {
    const allowedTools = [...new Set(input.allowedTools)];
    return {
        ...input,
        name: input.name.trim(),
        serverUrl: input.serverUrl.trim(),
        parameters: { ...input.parameters },
        allowedTools,
        allowedUserIds: [...new Set(input.allowedUserIds.map((id) => id.trim()).filter(Boolean))],
        toolPolicies: Object.fromEntries(allowedTools.filter((name) => Object.hasOwn(input.toolPolicies, name)).map((name) => [name, structuredClone(input.toolPolicies[name])])),
    };
}

function validateMCPToolPolicies(policies: MCPConnectionInput["toolPolicies"], allowedTools: string[]) {
    for (const name of allowedTools) {
        const policy = policies[name];
        if (!policy || typeof policy !== "object" || Array.isArray(policy) || policy.type !== "object") return translateStudio("studioCopy.s1e7028f2383d", { p0: name });
        if (new TextEncoder().encode(JSON.stringify(policy)).length > 8 * 1024) return translateStudio("studioCopy.s1d83eb347298", { p0: name });
        const pending: unknown[] = [policy];
        while (pending.length) {
            const value = pending.pop();
            if (!value || typeof value !== "object") continue;
            for (const [key, child] of Object.entries(value)) {
                if ((key === "$ref" || key === "$dynamicRef") && typeof child === "string" && !child.startsWith("#")) return translateStudio("studioCopy.s3f9211461153", { p0: name });
                if (child && typeof child === "object") pending.push(child);
            }
        }
    }
    if (new TextEncoder().encode(JSON.stringify(policies)).length > 64 * 1024) return translateStudio("studioCopy.s30d5f2d03b1a");
    return "";
}

export function parseMCPToolPolicies(textByTool: Record<string, string>, allowedTools: string[], requireAll = true): MCPConnectionInput["toolPolicies"] {
    const policies: MCPConnectionInput["toolPolicies"] = {};
    for (const name of new Set(allowedTools)) {
        const text = Object.hasOwn(textByTool, name) ? textByTool[name].trim() : "";
        if (!text) {
            if (requireAll) throw new Error(`请为 ${name} 明确填写参数限制`);
            continue;
        }
        try {
            Object.defineProperty(policies, name, { value: JSON.parse(text), enumerable: true });
        } catch {
            throw new Error(`${name} 的参数限制必须是有效 JSON`);
        }
    }
    const error = validateMCPToolPolicies(policies, Object.keys(policies));
    if (error) throw new Error(error);
    return policies;
}

export function safeMCPHomepage(value: string) {
    try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
    } catch {
        return undefined;
    }
}
