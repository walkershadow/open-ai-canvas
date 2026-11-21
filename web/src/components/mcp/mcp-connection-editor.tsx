import { studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { useId, useState } from "react";
import { App, Button, Checkbox, Input, Select } from "antd";
import { ChevronDown, Search } from "lucide-react";

import { Switch } from "@/components/ui/base/switch";
import { AppModal } from "@/components/ui/product/app-modal";
import { saveMCPConnection, testMCPConnection, type MCPConnection, type MCPConnectionInput, type MCPManagementScope, type MCPServerTemplate, type MCPTransport } from "@/services/api/agent-mcp";
import { createMCPConnectionDraft, mcpConnectionChanged, mcpConnectionWrite, mcpParameters, parseMCPToolPolicies, validateMCPConnection } from "./mcp-form";
import "./mcp-connection-editor.css";

export function MCPConnectionEditor({
    scope,
    connection: initialConnection,
    template,
    onClose,
    onSaved,
}: {
    scope: MCPManagementScope;
    connection?: MCPConnection;
    template?: MCPServerTemplate;
    onClose: () => void;
    onSaved: (connection: MCPConnection) => void;
}) {
    const { message } = App.useApp();
    const fieldId = useId();
    const [connection, setConnection] = useState(initialConnection);
    const [draft, setDraft] = useState(() => createMCPConnectionDraft(template, connection));
    const [allowedUsersText, setAllowedUsersText] = useState(() => (connection?.allowedUserIds ?? []).join("\n"));
    const [policyTexts, setPolicyTexts] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(connection?.toolPolicies ?? {}).map(([name, policy]) => [name, JSON.stringify(policy, null, 2)])));
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [needsActivation, setNeedsActivation] = useState(!initialConnection?.enabled);
    const [requiresTest, setRequiresTest] = useState(!initialConnection?.lastTestAt);
    const [error, setError] = useState("");
    const [toolSearch, setToolSearch] = useState("");
    const parameters = mcpParameters(template, connection);
    const changed = mcpConnectionChanged(draft, connection);
    const verified = Boolean(connection?.lastTestAt) && !changed && !requiresTest;
    const busy = saving || testing;
    const tools = connection?.tools ?? [];
    const keyword = toolSearch.trim().toLocaleLowerCase();
    const visibleTools = tools.filter((tool) => !keyword || `${tool.name} ${tool.description}`.toLocaleLowerCase().includes(keyword));
    const canSelectTools = verified && !busy && tools.length > 0;

    const selectAllTools = (selected: boolean) => {
        if (!canSelectTools) return;
        setDraft((current) => ({ ...current, allowedTools: selected ? tools.map((tool) => tool.name) : [], enabled: selected && current.enabled }));
    };

    const acceptConnection = (next: MCPConnection) => {
        setConnection(next);
        setDraft(createMCPConnectionDraft(template, next));
        setAllowedUsersText((next.allowedUserIds ?? []).join("\n"));
        setPolicyTexts(Object.fromEntries(Object.entries(next.toolPolicies ?? {}).map(([name, policy]) => [name, JSON.stringify(policy, null, 2)])));
        setToolSearch("");
        onSaved(next);
    };

    const updateConfiguration = (patch: Partial<MCPConnectionInput>) => {
        setDraft((current) => ({ ...current, ...patch, enabled: false, allowedTools: [], toolPolicies: {} }));
        setPolicyTexts({});
        setNeedsActivation(true);
        setError("");
    };

    const saveAndTest = async () => {
        const input = { ...draft, enabled: false, allowedTools: [], toolPolicies: {} };
        const validation = validateMCPConnection(input, parameters, connection, scope);
        if (validation) {
            setError(validation);
            return;
        }
        setSaving(true);
        setError("");
        let saved = false;
        try {
            const next = await saveMCPConnection(scope, connection?.id, mcpConnectionWrite(input));
            saved = true;
            // 保存后立即清空密钥草稿并记住 ID；检测失败重试时更新同一连接。
            acceptConnection(next);
            setRequiresTest(true);
            setNeedsActivation(true);
            setSaving(false);
            setTesting(true);
            const tested = await testMCPConnection(scope, next.id);
            acceptConnection(tested);
            setRequiresTest(false);
            message.success(tested.tools.length ? translateStudio("studioCopy.s38536236762a", { p0: tested.tools.length }) : translateStudio("studioCopy.sbe43f43a0c8a"));
        } catch (cause) {
            const reason = cause instanceof Error ? cause.message : translateStudio("studioCopy.s976fbf0b5862");
            setError(saved ? translateStudio("studioCopy.se5bff9a0e4d0", { p0: reason }) : reason);
        } finally {
            setSaving(false);
            setTesting(false);
        }
    };

    const save = async () => {
        const enabled = needsActivation ? true : draft.enabled;
        let toolPolicies: MCPConnectionInput["toolPolicies"];
        try {
            toolPolicies = scope === "platform" ? parseMCPToolPolicies(policyTexts, draft.allowedTools, enabled) : {};
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s510ed4b44ae4"));
            return;
        }
        const input = { ...draft, enabled, toolPolicies };
        const validation = validateMCPConnection(input, parameters, connection, scope);
        if (validation) {
            setError(validation);
            return;
        }
        setSaving(true);
        setError("");
        try {
            const next = await saveMCPConnection(scope, connection?.id, mcpConnectionWrite(input));
            onSaved(next);
            message.success(next.enabled ? translateStudio("studioCopy.se6646213041b") : translateStudio("studioCopy.scfb8469e9a00"));
            onClose();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s81f8533e7a55"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <AppModal
            open
            title={connection ? translateStudio("studioCopy.s4adcd379bc23") : template ? translateStudio("studioCopy.s8043dfd68958", { p0: studioDisplayText(template.name) }) : translateStudio("studioCopy.sc4617f60ead4")}
            width={1120}
            centered
            className="mcp-connection-modal"
            okText={testing ? translateStudio("studioCopy.se8b970bc3e05") : !verified ? translateStudio("studioCopy.sa0ef0c36d303") : needsActivation ? translateStudio("studioCopy.s8e3f6f877243") : translateStudio("studioCopy.sa3030bf8f16d")}
            cancelText={translateStudio("studioCopy.s3fd47edce45b")}
            confirmLoading={busy}
            okButtonProps={{ disabled: busy || (verified && needsActivation && !draft.allowedTools.length) }}
            onOk={() => void (verified ? save() : saveAndTest())}
            onCancel={onClose}
            cancelButtonProps={{ disabled: busy }}
            closable={!busy}
            maskClosable={!busy}
            keyboard={!busy}
        >
            <div className="mcp-connection-editor">
                {error ? (
                    <p className="rounded-lg bg-surface-secondary p-3 text-caption text-status-error" role="alert">
                        {error}
                    </p>
                ) : null}
                <div className="mcp-connection-layout">
                    <section className="mcp-connection-fields thin-scrollbar" aria-label={translateStudio("studioCopy.se38ab48681dd")}>
                        <h3 className="mcp-connection-section-title">{translateStudio("studioCopy.se38ab48681dd")}</h3>
                        <div className="space-y-1.5">
                            <label htmlFor={`${fieldId}-name`} className="text-caption font-medium">
                                {translateStudio("studioCopy.s228c3ac9032f")}
                            </label>
                            <Input id={`${fieldId}-name`} value={draft.name} maxLength={100} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} autoFocus disabled={busy} />
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor={`${fieldId}-transport`} className="text-caption font-medium">
                                {translateStudio("studioCopy.s485a26050ce5")}
                            </label>
                            <Select
                                id={`${fieldId}-transport`}
                                className="w-full"
                                value={draft.transport}
                                disabled={busy}
                                options={[
                                    { value: "streamable_http", label: "Streamable HTTP" },
                                    { value: "sse", label: "SSE" },
                                ]}
                                onChange={(transport: MCPTransport) => updateConfiguration({ transport })}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor={`${fieldId}-url`} className="text-caption font-medium">
                                {translateStudio("studioCopy.s303757e93054")}
                            </label>
                            <Input
                                id={`${fieldId}-url`}
                                value={draft.serverUrl}
                                maxLength={2048}
                                placeholder="https://mcp.example.com/mcp"
                                autoComplete="off"
                                spellCheck={false}
                                disabled={busy}
                                onChange={(event) => updateConfiguration({ serverUrl: event.target.value })}
                            />
                            <p className="text-[var(--fs-label)] text-muted-foreground">{translateStudio("studioCopy.s91da9c36f3f2")}</p>
                        </div>
                        {parameters.map((parameter) => {
                            const id = `${fieldId}-parameter-${parameter.name}`;
                            const configured = connection?.configuredSecrets.includes(parameter.name) && draft.serverUrl.trim() === connection.serverUrl && draft.templateId === connection.templateId;
                            const props = {
                                id,
                                value: draft.parameters[parameter.name] ?? "",
                                disabled: busy,
                                autoComplete: "off",
                                placeholder: configured ? translateStudio("studioCopy.s5f9000361b28") : parameter.required ? translateStudio("studioCopy.s11da9dc44285") : translateStudio("studioCopy.sebdcbdcf9c99"),
                                onChange: (event: React.ChangeEvent<HTMLInputElement>) => updateConfiguration({ parameters: { ...draft.parameters, [parameter.name]: event.target.value } }),
                            };
                            return (
                                <div key={parameter.name} className="space-y-1.5">
                                    <label htmlFor={id} className="text-caption font-medium">
                                        {studioDisplayText(parameter.label) || parameter.name}
                                        {parameter.required ? <span className="ml-1 text-muted-foreground">{translateStudio("studioCopy.s94b33f6aadc1")}</span> : null}
                                    </label>
                                    {parameter.type === "secret" ? <Input.Password {...props} /> : <Input {...props} />}
                                    {parameter.description ? <p className="text-[var(--fs-label)] text-muted-foreground">{studioDisplayText(parameter.description)}</p> : null}
                                </div>
                            );
                        })}
                        {scope === "platform" ? (
                            <div className="space-y-1.5">
                                <label htmlFor={`${fieldId}-users`} className="text-caption font-medium">
                                    {translateStudio("studioCopy.s66b1af44fea9")}
                                </label>
                                <Input.TextArea
                                    id={`${fieldId}-users`}
                                    value={allowedUsersText}
                                    rows={3}
                                    placeholder={translateStudio("studioCopy.s3df0fff4ec4e")}
                                    autoComplete="off"
                                    spellCheck={false}
                                    disabled={busy}
                                    onChange={(event) => {
                                        setAllowedUsersText(event.target.value);
                                        setDraft((current) => ({ ...current, allowedUserIds: [...new Set(event.target.value.split(/[\s,，]+/).filter(Boolean))] }));
                                        setError("");
                                    }}
                                />
                                <p className="text-[var(--fs-label)] text-muted-foreground">{translateStudio("studioCopy.sf823d00e8544")}</p>
                            </div>
                        ) : null}
                    </section>
                    <section className="mcp-connection-tools" aria-label={translateStudio("studioCopy.sa2b60a34a75b")}>
                        <div className="mcp-tools-heading">
                            <div>
                                <h3 className="mcp-connection-section-title">{translateStudio("studioCopy.s5f2a04b821c3")}</h3>
                                <p className="mcp-tools-count" role="status">
                                    {translateStudio("studioCopy.s3f4ebc4aad97")} {draft.allowedTools.length} / {tools.length} {translateStudio("studioCopy.se43b2a10830f")}
                                </p>
                            </div>
                            {verified ? (
                                <Button size="small" disabled={busy} onClick={() => void saveAndTest()}>
                                    {translateStudio("studioCopy.sa13550662fea")}
                                </Button>
                            ) : null}
                        </div>
                        {scope === "platform" ? (
                            <div className="space-y-1 text-[var(--fs-label)] text-muted-foreground">
                                <p>{translateStudio("studioCopy.s755c532664b1")}</p>
                                <details>
                                    <summary>{translateStudio("studioCopy.s8b79021bc284")}</summary>
                                    <pre className="whitespace-pre-wrap break-all font-mono">{'{"type":"object","properties":{"owner":{"const":"your-org"},"repo":{"enum":["approved-repo"]}},"required":["owner","repo"]}'}</pre>
                                    <p>{translateStudio("studioCopy.s8a97ac1fa9e9")}</p>
                                </details>
                            </div>
                        ) : null}
                        {!verified ? (
                            <p className="text-caption text-muted-foreground" role="status">
                                {testing ? translateStudio("studioCopy.s2e61edcf651e") : translateStudio("studioCopy.s8f08daffa1c7")}
                            </p>
                        ) : null}
                        {verified && !connection?.tools.length ? <p className="text-caption text-muted-foreground">{translateStudio("studioCopy.s6dd41cd82e00")}</p> : null}
                        {tools.length ? (
                            <>
                                <Input
                                    prefix={<Search className="size-3.5" aria-hidden="true" />}
                                    value={toolSearch}
                                    onChange={(event) => setToolSearch(event.target.value)}
                                    placeholder={translateStudio("studioCopy.s1252a051f3ac")}
                                    aria-label={translateStudio("studioCopy.seae0cd2261e8")}
                                    disabled={busy}
                                    allowClear
                                />
                                <div className="mcp-tools-selection">
                                    <Button size="small" type="text" disabled={!canSelectTools || tools.every((tool) => draft.allowedTools.includes(tool.name))} onClick={() => selectAllTools(true)}>
                                        {translateStudio("studioCopy.sa772ce9bc0ad")}
                                        {tools.length}
                                        {translateStudio("studioCopy.s49ccde43a154")}
                                    </Button>
                                    <Button size="small" type="text" disabled={!canSelectTools || !draft.allowedTools.length} onClick={() => selectAllTools(false)}>
                                        {translateStudio("studioCopy.sf4d4bae588c4")}
                                    </Button>
                                    {keyword ? (
                                        <span>
                                            {translateStudio("studioCopy.s0ccc285138ce")}
                                            {visibleTools.length}
                                            {translateStudio("studioCopy.s49ccde43a154")}
                                        </span>
                                    ) : null}
                                </div>
                                <div className="mcp-tools-options thin-scrollbar" role="group" aria-label={translateStudio("studioCopy.sbf5c378fc1b1")}>
                                    {!visibleTools.length ? (
                                        <p className="mcp-tools-no-results" role="status">
                                            {translateStudio("studioCopy.s46fd1ac168c4")}
                                        </p>
                                    ) : null}
                                    {visibleTools.map((tool) => (
                                        <div key={tool.name} className={`mcp-tool-option${draft.allowedTools.includes(tool.name) ? " is-selected" : ""}`}>
                                            <Checkbox
                                                checked={draft.allowedTools.includes(tool.name)}
                                                disabled={busy || !verified}
                                                onChange={(event) =>
                                                    setDraft((current) => {
                                                        const allowedTools = event.target.checked ? [...current.allowedTools, tool.name] : current.allowedTools.filter((name) => name !== tool.name);
                                                        return { ...current, allowedTools, enabled: allowedTools.length > 0 && current.enabled };
                                                    })
                                                }
                                            >
                                                <span className="mcp-tool-option-name">{tool.name}</span>
                                            </Checkbox>
                                            {tool.description ? (
                                                <details className="mcp-tool-description">
                                                    <summary aria-label={translateStudio("studioCopy.s8c2f5e1f8fd9", { p0: tool.name })}>
                                                        <span className="mcp-tool-description-preview">{tool.description}</span>
                                                        <span className="mcp-tool-description-collapse">{translateStudio("studioCopy.se77e3a08990b")}</span>
                                                        <ChevronDown className="size-3" aria-hidden="true" />
                                                    </summary>
                                                    <p>{tool.description}</p>
                                                </details>
                                            ) : null}
                                            {scope === "platform" && draft.allowedTools.includes(tool.name) ? (
                                                <div className="mt-2 space-y-1.5">
                                                    <label htmlFor={`${fieldId}-policy-${tool.name}`} className="text-caption font-medium">
                                                        {tool.name} {translateStudio("studioCopy.s952fa567e563")}
                                                    </label>
                                                    <Input.TextArea
                                                        id={`${fieldId}-policy-${tool.name}`}
                                                        aria-label={translateStudio("studioCopy.s20d077688a94", { p0: tool.name })}
                                                        value={policyTexts[tool.name] ?? ""}
                                                        rows={5}
                                                        placeholder={translateStudio("studioCopy.sd3e9b9ba274e")}
                                                        spellCheck={false}
                                                        disabled={busy || !verified}
                                                        onChange={(event) => {
                                                            setPolicyTexts((current) => ({ ...current, [tool.name]: event.target.value }));
                                                            setError("");
                                                        }}
                                                    />
                                                    <p className="text-[var(--fs-label)] text-muted-foreground">{translateStudio("studioCopy.s8e0004bd8fec")}</p>
                                                </div>
                                            ) : null}
                                        </div>
                                    ))}
                                </div>
                            </>
                        ) : null}
                        <div className="mcp-tools-footer">
                            {verified && needsActivation ? (
                                <p className="text-caption text-muted-foreground">
                                    {translateStudio("studioCopy.s3f4ebc4aad97")}
                                    {draft.allowedTools.length}
                                    {translateStudio("studioCopy.sdb5159216d94")}
                                </p>
                            ) : null}
                            {verified && !needsActivation ? (
                                <div className="flex items-center justify-between gap-3 pt-2">
                                    <label htmlFor={`${fieldId}-enabled`} className="text-caption font-medium">
                                        {scope === "platform" ? translateStudio("studioCopy.sadf24672ab56") : translateStudio("studioCopy.s4b4cd17a79c2")}
                                    </label>
                                    <Switch id={`${fieldId}-enabled`} checked={draft.enabled} disabled={busy || !verified || !draft.allowedTools.length} onChange={(enabled) => setDraft((current) => ({ ...current, enabled }))} />
                                </div>
                            ) : null}
                            <p className="text-[var(--fs-label)] text-muted-foreground">{translateStudio("studioCopy.s146464808712")}</p>
                        </div>
                    </section>
                </div>
            </div>
        </AppModal>
    );
}
