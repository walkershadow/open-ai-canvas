import { translate as translateStudio } from "@/i18n";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Cable, Cloud, Hash, MessageSquareText, PlugZap, RefreshCw, Shapes } from "lucide-react";
import { Tooltip } from "@/components/ui/base/tooltip";
import GithubLogo from "@lobehub/icons/es/Github/components/Mono";
import NotionLogo from "@lobehub/icons/es/Notion/components/Mono";
import { listMCPConnections, type MCPConnection } from "@/services/api/agent-mcp";
import { useUserStore } from "@/stores/use-user-store";
import "./canvas-cloud-agent-connectors.css";

export type AgentMCPDestination = "connections" | "market";

type AgentConnectorsBarProps = {
    onOpenMCP?: (destination: AgentMCPDestination) => void;
};

function connectionState(connection: MCPConnection) {
    if (connection.enabled) return { label: translateStudio("studioCopy.sd7c7c4b63304", { p0: connection.allowedTools.length }), tone: "ready" as const };
    if (connection.lastTestAt) return { label: translateStudio("studioCopy.sff930381e0da"), tone: "pending" as const };
    return { label: translateStudio("studioCopy.sd80109d7decd"), tone: "muted" as const };
}

function connectionLabel(connection: MCPConnection) {
    return connection.scope === "platform" ? translateStudio("studioCopy.s065108ecbbf8", { p0: connection.name }) : connection.name;
}

function connectorVisual(name: string) {
    const key = name.toLocaleLowerCase();
    if (key.includes("github")) return { Icon: GithubLogo, color: "#24292f", ink: "#ffffff" };
    if (key.includes("notion")) return { Icon: NotionLogo, color: "#f5f5f4", ink: "#111827" };
    if (key.includes("feishu") || key.includes("lark") || key.includes("飞书")) return { Icon: MessageSquareText, color: "#3370ff", ink: "#ffffff" };
    if (key.includes("slack")) return { Icon: Hash, color: "#611f69", ink: "#ffffff" };
    if (key.includes("figma")) return { Icon: Shapes, color: "#a259ff", ink: "#ffffff" };
    if (key.includes("google")) return { Icon: Cloud, color: "#4285f4", ink: "#ffffff" };
    return { Icon: PlugZap, color: "var(--status-loading)", ink: "#ffffff" };
}

function ConnectorItem({ connection, onOpen }: { connection: MCPConnection; onOpen?: () => void }) {
    const state = connectionState(connection);
    const visual = connectorVisual(connection.name);
    const Icon = visual.Icon;
    return (
        <Tooltip title={connectionLabel(connection)} placement="top">
            <button
                type="button"
                data-no-press
                className={`agent-connector-item is-${state.tone}`}
                onClick={onOpen}
                aria-label={translateStudio("studioCopy.s7131fdd9e459", { p0: connectionLabel(connection), p1: state.label })}
                style={{ backgroundColor: visual.color, color: visual.ink }}
            >
                <Icon className="agent-connector-glyph" aria-hidden="true" />
                <span className={`agent-connector-status is-${state.tone}`} aria-hidden="true" />
            </button>
        </Tooltip>
    );
}

/** Agent 输入框底部的真实 MCP 连接器入口。连接数据与 MCP 设置页共享 Query 缓存。 */
export function AgentConnectorsBar({ onOpenMCP }: AgentConnectorsBarProps) {
    const userId = useUserStore((state) => state.user?.id);
    const connections = useQuery({
        queryKey: ["agent-mcp", userId, "user", "connections"],
        queryFn: ({ signal }) => listMCPConnections("user", signal),
        enabled: Boolean(userId),
        staleTime: 15_000,
        retry: false,
    });
    const items = connections.data?.items ?? [];
    const loading = Boolean(userId) && connections.isPending;
    return (
        <div className="agent-connectors" role="group" aria-label={translateStudio("studioCopy.s912a8cfb53b5")}>
            <button type="button" className="agent-connectors-heading" onClick={() => onOpenMCP?.("connections")} aria-label={translateStudio("studioCopy.s67d754a840f3")}>
                <Cable className="agent-connectors-brand size-4" aria-hidden="true" />
                <span>{translateStudio("studioCopy.s7587a6fe20a9")}</span>
            </button>
            <div className="agent-connectors-list thin-scrollbar" aria-label={translateStudio("studioCopy.s7e78641f1d1c")}>
                {loading ? <span className="agent-connectors-loading" role="status" aria-label={translateStudio("studioCopy.s1a09f15c9d27")} /> : null}
                {items.map((connection) => (
                    <ConnectorItem key={connection.id} connection={connection} onOpen={() => onOpenMCP?.("connections")} />
                ))}
                {connections.isError ? (
                    <button type="button" className="agent-connector-action" aria-label={translateStudio("studioCopy.s06966ee41394")} title={translateStudio("studioCopy.sdf7392cc96be")} onClick={() => void connections.refetch()}>
                        <RefreshCw className="size-3.5" />
                    </button>
                ) : null}
            </div>
            <button type="button" className="agent-connectors-market" onClick={() => onOpenMCP?.("market")}>
                <span>{translateStudio("studioCopy.sb445c87638cf")}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
        </div>
    );
}
