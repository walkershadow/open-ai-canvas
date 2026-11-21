import { studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Input } from "antd";
import { ExternalLink, Pencil, PlugZap, Plus, RefreshCw, Search, ShieldCheck, Trash2 } from "lucide-react";

import { WorkspaceErrorState, WorkspaceNoResultsState, WorkspaceState } from "@/components/layout/workspace-state";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import { useUserStore } from "@/stores/use-user-store";
import { deleteMCPConnection, deleteMCPTemplate, listMCPConnections, listMCPTemplates, testMCPConnection, type MCPConnection, type MCPManagementScope, type MCPServerTemplate } from "@/services/api/agent-mcp";
import { MCPConnectionEditor } from "./mcp-connection-editor";
import { MCPTemplateEditor } from "./mcp-template-editor";
import { safeMCPHomepage } from "./mcp-form";
import "./mcp-manager.css";

type ConnectionEditorState = { connection?: MCPConnection; template?: MCPServerTemplate };

function ConnectionCard({ connection, editable, busy, disabled, onEdit, onTest, onRemove }: { connection: MCPConnection; editable: boolean; busy: boolean; disabled: boolean; onEdit: () => void; onTest: () => void; onRemove: () => void }) {
    const status = connection.enabled ? translateStudio("studioCopy.sdfb802238b38") : connection.lastTestAt ? translateStudio("studioCopy.sff930381e0da") : translateStudio("studioCopy.sd80109d7decd");
    const statusClass = connection.enabled ? "is-ready" : connection.lastTestAt ? "is-pending" : "is-idle";
    return (
        <article className="mcp-card mcp-connection-card">
            <header className="mcp-card-header">
                <span className="mcp-card-icon" aria-hidden="true">
                    <PlugZap className="size-5" />
                </span>
                <div className="mcp-card-heading">
                    <div className="mcp-card-title-row">
                        <h3 className="mcp-card-title">{connection.name}</h3>
                        <span className={`mcp-status ${statusClass}`}>
                            <span className="mcp-status-dot" aria-hidden="true" />
                            {status}
                        </span>
                    </div>
                    <p className="mcp-card-subtitle">{connection.scope === "platform" ? translateStudio("studioCopy.se180c778b84a") : translateStudio("studioCopy.sa10505facf41")}</p>
                </div>
                {connection.enabled ? <ShieldCheck className="mcp-card-status-icon" aria-label={translateStudio("studioCopy.sdfb802238b38")} /> : null}
            </header>
            <div className="mcp-card-endpoint" title={connection.serverUrl}>
                <span className="mcp-endpoint-label">ENDPOINT</span>
                <code>{connection.serverUrl}</code>
            </div>
            <div className="mcp-card-metrics" aria-label={translateStudio("studioCopy.sb8f945ea49ff")}>
                <span>
                    <strong>{connection.tools.length}</strong>
                    {translateStudio("studioCopy.se43b2a10830f")}
                </span>
                <span>
                    <strong>{connection.allowedTools.length}</strong>
                    {translateStudio("studioCopy.s8128ae63469c")}
                </span>
                <span>
                    {translateStudio("studioCopy.s5f76b2bf82dd")}
                    {connection.revision}
                </span>
            </div>
            {connection.tools.length ? (
                <details className="mcp-tools-details">
                    <summary>
                        <span>{translateStudio("studioCopy.sedcf3bd077f0")}</span>
                        <span>
                            {connection.allowedTools.length}/{connection.tools.length}
                        </span>
                    </summary>
                    <ul className="mcp-tools-list thin-scrollbar">
                        {connection.tools.map((tool) => (
                            <li key={tool.name} className="mcp-tool-item">
                                <div className="mcp-tool-name">
                                    <span className="mcp-tool-dot" aria-hidden="true" />
                                    <span className="break-all">{tool.name}</span>
                                    {connection.allowedTools.includes(tool.name) ? <span className="mcp-tool-authorized">{translateStudio("studioCopy.s521e65ffc7d0")}</span> : null}
                                </div>
                                {tool.description ? <p>{tool.description}</p> : null}
                            </li>
                        ))}
                    </ul>
                </details>
            ) : null}
            <footer className="mcp-card-actions">
                {editable ? (
                    <>
                        <Button size="small" icon={<Pencil className="size-3.5" />} onClick={onEdit} disabled={disabled}>
                            {translateStudio("studioCopy.s148d195e21b0")}
                        </Button>
                        <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={onTest} loading={busy} disabled={disabled}>
                            {translateStudio("studioCopy.sab4acf8e35de")}
                        </Button>
                        <Button size="small" type="text" danger icon={<Trash2 className="size-3.5" />} onClick={onRemove} disabled={disabled}>
                            {translateStudio("studioCopy.s6135d4159e89")}
                        </Button>
                    </>
                ) : (
                    <span className="mcp-card-note">
                        <ShieldCheck className="size-3.5" />
                        {translateStudio("studioCopy.s80853b00960b")}
                    </span>
                )}
            </footer>
        </article>
    );
}

function TemplateCard({ template, installed, admin, busy, onInstall, onEdit, onRemove }: { template: MCPServerTemplate; installed: boolean; admin: boolean; busy: boolean; onInstall: () => void; onEdit: () => void; onRemove: () => void }) {
    const homepage = safeMCPHomepage(template.homepage);
    return (
        <article className="mcp-card mcp-template-card">
            <header className="mcp-card-header">
                <span className="mcp-card-icon is-market" aria-hidden="true">
                    <PlugZap className="size-5" />
                </span>
                <div className="mcp-card-heading">
                    <div className="mcp-card-title-row">
                        <h3 className="mcp-card-title">{studioDisplayText(template.name)}</h3>
                        <span className={`mcp-status ${template.published ? "is-ready" : "is-idle"}`}>
                            <span className="mcp-status-dot" aria-hidden="true" />
                            {template.published ? translateStudio("studioCopy.sd334724d6b2f") : translateStudio("studioCopy.s2a2fd29bd27a")}
                        </span>
                    </div>
                    <p className="mcp-card-subtitle">{template.transport === "sse" ? translateStudio("studioCopy.sf9283f2a88ee") : "Streamable HTTP"}</p>
                </div>
                {homepage ? (
                    <a href={homepage} target="_blank" rel="noopener noreferrer" className="mcp-card-external" aria-label={translateStudio("studioCopy.s94752786037e", { p0: studioDisplayText(template.name) })}>
                        <ExternalLink className="size-4" />
                    </a>
                ) : null}
            </header>
            <p className="mcp-template-description">{studioDisplayText(template.description) || translateStudio("studioCopy.scbf99a54ad8b")}</p>
            <div className="mcp-template-meta">
                <span>
                    {template.parameters.length}
                    {translateStudio("studioCopy.sf87410af0f0f")}
                </span>
                {installed ? <span className="mcp-template-installed">{translateStudio("studioCopy.sa8b6c39dcabf")}</span> : <span>{translateStudio("studioCopy.s06c13d98da3c")}</span>}
            </div>
            <footer className="mcp-card-actions">
                <Button size="small" type="primary" icon={<Plus className="size-3.5" />} disabled={busy} onClick={onInstall}>
                    {admin ? translateStudio("studioCopy.s9a4ae93abfd1") : installed ? translateStudio("studioCopy.sd227f0137fd8") : translateStudio("studioCopy.se8f88f51ccb0")}
                </Button>
                {admin ? (
                    <>
                        <Button size="small" icon={<Pencil className="size-3.5" />} disabled={busy} onClick={onEdit}>
                            {translateStudio("studioCopy.s051836569928")}
                        </Button>
                        <Button size="small" type="text" danger icon={<Trash2 className="size-3.5" />} disabled={busy} onClick={onRemove}>
                            {translateStudio("studioCopy.s463d366f7235")}
                        </Button>
                    </>
                ) : null}
            </footer>
        </article>
    );
}

function MCPManagerContent({ scope, userId, initialTab, onTabChange }: { scope: MCPManagementScope; userId: string; initialTab: "connections" | "market"; onTabChange?: (tab: "connections" | "market") => void }) {
    const { message, modal } = App.useApp();
    const queryClient = useQueryClient();
    const [tab, setTab] = useState<"connections" | "market">(initialTab);
    const [search, setSearch] = useState("");
    const [editor, setEditor] = useState<ConnectionEditorState | null>(null);
    const [templateEditor, setTemplateEditor] = useState<{ template?: MCPServerTemplate } | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const admin = scope === "platform";
    const connectionKey = ["agent-mcp", userId, scope, "connections"];
    const catalogKey = ["agent-mcp", userId, scope, "catalog"];
    const connections = useQuery({ queryKey: connectionKey, queryFn: ({ signal }) => listMCPConnections(scope, signal), staleTime: 15_000, retry: false });
    const catalog = useQuery({ queryKey: catalogKey, queryFn: ({ signal }) => listMCPTemplates(scope, signal), staleTime: 15_000, retry: false });
    const query = tab === "connections" ? connections : catalog;
    const keyword = search.trim().toLocaleLowerCase();
    const visibleConnections = (connections.data?.items ?? []).filter((connection) => !keyword || `${connection.name} ${connection.serverUrl}`.toLocaleLowerCase().includes(keyword));
    const visibleTemplates = (catalog.data?.items ?? []).filter((template) => !keyword || `${studioDisplayText(template.name)} ${studioDisplayText(template.description)}`.toLocaleLowerCase().includes(keyword));
    const connectionCount = connections.data?.items.length ?? 0;
    const readyCount = (connections.data?.items ?? []).filter((connection) => connection.enabled).length;
    const toolCount = (connections.data?.items ?? []).reduce((total, connection) => total + connection.tools.length, 0);

    useEffect(() => {
        setTab(initialTab);
        setSearch("");
        onTabChange?.(initialTab);
    }, [initialTab, onTabChange]);

    const changeTab = (nextTab: "connections" | "market") => {
        setTab(nextTab);
        onTabChange?.(nextTab);
    };

    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: ["agent-mcp", userId, scope] });
    };

    const applyConnection = (connection: MCPConnection) => {
        queryClient.setQueryData<{ items: MCPConnection[] }>(connectionKey, (current) => ({
            items: current ? (current.items.some((item) => item.id === connection.id) ? current.items.map((item) => (item.id === connection.id ? connection : item)) : [...current.items, connection]) : [connection],
        }));
        changeTab("connections");
    };

    const testConnection = async (connection: MCPConnection) => {
        setBusyId(connection.id);
        try {
            const next = await testMCPConnection(scope, connection.id);
            applyConnection(next);
            setEditor({ connection: next, template: catalog.data?.items.find((item) => item.id === next.templateId) });
            message.success(next.tools.length ? translateStudio("studioCopy.s8c04d9d7ba72", { p0: next.tools.length }) : translateStudio("studioCopy.sbe43f43a0c8a"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s48d7027fef75"));
            void queryClient.invalidateQueries({ queryKey: connectionKey });
        } finally {
            setBusyId(null);
        }
    };

    const removeConnection = (connection: MCPConnection) => {
        modal.confirm({
            title: translateStudio("studioCopy.saea957c484ba", { p0: connection.name }),
            content: translateStudio("studioCopy.s9c92c8a38559"),
            okText: translateStudio("studioCopy.s6135d4159e89"),
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            okButtonProps: { danger: true },
            onOk: async () => {
                try {
                    await deleteMCPConnection(scope, connection.id);
                } catch (error) {
                    message.error(error instanceof Error ? error.message : translateStudio("studioCopy.se014da1e2fc2"));
                    throw error;
                }
                queryClient.setQueryData<{ items: MCPConnection[] }>(connectionKey, (current) => (current ? { items: current.items.filter((item) => item.id !== connection.id) } : current));
                message.success(translateStudio("studioCopy.sfc6575432e64"));
            },
        });
    };

    const removeTemplate = (template: MCPServerTemplate) => {
        modal.confirm({
            title: translateStudio("studioCopy.s8cc147752a44", { p0: studioDisplayText(template.name) }),
            content: translateStudio("studioCopy.s35382627e361"),
            okText: translateStudio("studioCopy.s6135d4159e89"),
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            okButtonProps: { danger: true },
            onOk: async () => {
                try {
                    await deleteMCPTemplate(template.id);
                } catch (error) {
                    message.error(error instanceof Error ? error.message : translateStudio("studioCopy.scf0414116618"));
                    throw error;
                }
                void queryClient.invalidateQueries({ queryKey: catalogKey });
                message.success(translateStudio("studioCopy.s00a31208672b"));
            },
        });
    };

    return (
        <div className="mcp-manager flex min-h-0 min-w-0 flex-1 flex-col">
            <section className="mcp-manager-intro shrink-0">
                <div className="mcp-manager-kicker">
                    <span className="mcp-manager-kicker-dot" aria-hidden="true" /> AGENT TOOLING
                </div>
                <div className="mcp-manager-intro-row">
                    <div className="min-w-0">
                        <h2 className="mcp-manager-title">{translateStudio("studioCopy.s2d93687ca1d2")}</h2>
                        <p className="mcp-manager-description">{translateStudio("studioCopy.s66fee9eb95f7")}</p>
                    </div>
                    <div className="mcp-manager-stats" aria-label={translateStudio("studioCopy.sce86bf0892e4")}>
                        <span>
                            <strong>{connectionCount}</strong>
                            <small>{translateStudio("studioCopy.sa5574109f020")}</small>
                        </span>
                        <span>
                            <strong>{readyCount}</strong>
                            <small>{translateStudio("studioCopy.sdfb802238b38")}</small>
                        </span>
                        <span>
                            <strong>{toolCount}</strong>
                            <small>{translateStudio("studioCopy.sf8e9bc993f1b")}</small>
                        </span>
                    </div>
                </div>
            </section>
            <div className="mcp-manager-toolbar shrink-0">
                <SegmentedControl
                    size="sm"
                    value={tab}
                    onChange={(value) => {
                        changeTab(value);
                        setSearch("");
                    }}
                    ariaLabel={translateStudio("studioCopy.sc14c58a667eb")}
                    options={[
                        { value: "connections", label: admin ? translateStudio("studioCopy.sc3a3836ba555") : translateStudio("studioCopy.sa8b6c39dcabf") },
                        { value: "market", label: admin ? translateStudio("studioCopy.s288e757905d1") : translateStudio("studioCopy.s49aea2a3eb4a") },
                    ]}
                />
                <div className="mcp-manager-actions">
                    <Button size="small" type="text" icon={<RefreshCw className="size-3.5" />} aria-label={translateStudio("studioCopy.s7e60055b5ff5")} loading={query.isFetching} onClick={refresh} />
                    {admin && tab === "market" ? (
                        <Button size="small" type="primary" icon={<Plus className="size-3.5" />} disabled={busyId !== null} onClick={() => setTemplateEditor({})}>
                            {translateStudio("studioCopy.s5f8f51410e68")}
                        </Button>
                    ) : (
                        <Button size="small" type="primary" icon={<Plus className="size-3.5" />} disabled={busyId !== null} onClick={() => setEditor({})}>
                            {translateStudio("studioCopy.s4ef5849814cc")}
                        </Button>
                    )}
                </div>
            </div>
            <div className="mcp-manager-note shrink-0">
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span>{admin ? translateStudio("studioCopy.s1fc1944fb470") : translateStudio("studioCopy.s31ad3b080ead")}</span>
                <span className="mcp-manager-note-separator" aria-hidden="true" />
                <span>{translateStudio("studioCopy.s0d6caca096ee")}</span>
            </div>
            <div className="mcp-manager-search shrink-0">
                <Search className="size-4" aria-hidden="true" />
                <Input
                    bordered={false}
                    value={search}
                    placeholder={tab === "connections" ? translateStudio("studioCopy.se89f383d0833") : translateStudio("studioCopy.s91b1112e8a5c")}
                    aria-label={tab === "connections" ? translateStudio("studioCopy.s74b5a598118b") : translateStudio("studioCopy.s91b1112e8a5c")}
                    onChange={(event) => setSearch(event.target.value)}
                    allowClear
                />
            </div>
            <div className="mcp-manager-list thin-scrollbar min-h-0 flex-1 overflow-y-auto">
                {query.isError ? (
                    <WorkspaceErrorState compact title={translateStudio("studioCopy.sc9617f977f93")} description={query.error instanceof Error ? query.error.message : translateStudio("studioCopy.s9ba4b48c2d18")} onRetry={refresh} />
                ) : query.isPending ? (
                    <div className="mcp-skeleton-grid" role="status" aria-label={translateStudio("studioCopy.s87c355b93191")}>
                        {[0, 1].map((index) => (
                            <div key={index} className="mcp-skeleton-card motion-safe:animate-pulse" />
                        ))}
                    </div>
                ) : (tab === "connections" ? visibleConnections.length : visibleTemplates.length) === 0 ? (
                    keyword ? (
                        <WorkspaceNoResultsState compact query={search} onClear={() => setSearch("")} />
                    ) : (
                        <WorkspaceState
                            compact
                            icon="empty"
                            title={tab === "connections" ? translateStudio("studioCopy.s2d3e3b9c5de9") : translateStudio("studioCopy.s767df61564b2")}
                            description={tab === "connections" ? translateStudio("studioCopy.s2cd02eafbf9e") : admin ? translateStudio("studioCopy.sa5e9d2a109f3") : translateStudio("studioCopy.s0e64b2d6bca0")}
                            action={
                                <Button
                                    type="primary"
                                    icon={tab === "connections" ? <PlugZap className="size-4" /> : <Plus className="size-4" />}
                                    disabled={busyId !== null}
                                    onClick={() => (tab === "connections" ? changeTab("market") : admin ? setTemplateEditor({}) : setEditor({}))}
                                >
                                    {tab === "connections" ? translateStudio("studioCopy.sa1dbc455c425") : admin ? translateStudio("studioCopy.sa13525323c7f") : translateStudio("studioCopy.s5b789d339b1c")}
                                </Button>
                            }
                        />
                    )
                ) : (
                    <div className="mcp-card-grid">
                        {tab === "connections"
                            ? visibleConnections.map((connection) => (
                                  <ConnectionCard
                                      key={connection.id}
                                      connection={connection}
                                      editable={admin || connection.scope === "user"}
                                      busy={busyId === connection.id}
                                      disabled={busyId !== null}
                                      onEdit={() => setEditor({ connection, template: catalog.data?.items.find((item) => item.id === connection.templateId) })}
                                      onTest={() => void testConnection(connection)}
                                      onRemove={() => removeConnection(connection)}
                                  />
                              ))
                            : visibleTemplates.map((template) => (
                                  <TemplateCard
                                      key={template.id}
                                      template={template}
                                      admin={admin}
                                      busy={busyId !== null}
                                      installed={Boolean(connections.data?.items.some((connection) => connection.templateId === template.id && connection.scope === scope))}
                                      onInstall={() => setEditor({ template })}
                                      onEdit={() => setTemplateEditor({ template })}
                                      onRemove={() => removeTemplate(template)}
                                  />
                              ))}
                    </div>
                )}
            </div>
            {editor ? <MCPConnectionEditor key={editor.connection?.id ?? editor.template?.id ?? "new"} scope={scope} connection={editor.connection} template={editor.template} onClose={() => setEditor(null)} onSaved={applyConnection} /> : null}
            {templateEditor ? <MCPTemplateEditor key={templateEditor.template?.id ?? "new"} template={templateEditor.template} onClose={() => setTemplateEditor(null)} onSaved={refresh} /> : null}
        </div>
    );
}

export default function MCPManager({ scope = "user", initialTab = "connections", onTabChange }: { scope?: MCPManagementScope; initialTab?: "connections" | "market"; onTabChange?: (tab: "connections" | "market") => void }) {
    const userId = useUserStore((state) => state.user?.id);
    if (!userId) return <WorkspaceState compact title={translateStudio("studioCopy.sb13c09601df7")} description={translateStudio("studioCopy.s1f77f7527192")} icon="empty" />;
    return <MCPManagerContent key={`${userId}:${scope}`} userId={userId} scope={scope} initialTab={initialTab} onTabChange={onTabChange} />;
}
