import { translate as translateStudio } from "@/i18n";
import { useId, useState } from "react";
import { App, Button, Checkbox, Input, Select } from "antd";
import { Plus, Trash2 } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { Switch } from "@/components/ui/base/switch";
import { saveMCPTemplate, type MCPParameter, type MCPServerTemplate, type MCPServerTemplateInput, type MCPTransport } from "@/services/api/agent-mcp";

export function MCPTemplateEditor({ template, onClose, onSaved }: { template?: MCPServerTemplate; onClose: () => void; onSaved: () => void }) {
    const { message } = App.useApp();
    const fieldId = useId();
    const [draft, setDraft] = useState<MCPServerTemplateInput>(() => ({
        name: template?.name ?? "",
        description: template?.description ?? "",
        homepage: template?.homepage ?? "",
        transport: template?.transport ?? "streamable_http",
        serverUrl: template?.serverUrl ?? "",
        headers: template?.headers ?? {},
        parameters: template?.parameters.map((parameter) => ({ ...parameter })) ?? [],
        published: template?.published ?? false,
    }));
    const [headersText, setHeadersText] = useState(() => JSON.stringify(template?.headers ?? {}, null, 2));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const updateParameter = (index: number, patch: Partial<MCPParameter>) => setDraft((current) => ({ ...current, parameters: current.parameters.map((parameter, position) => (position === index ? { ...parameter, ...patch } : parameter)) }));

    const save = async () => {
        let headers: Record<string, string>;
        try {
            const parsed: unknown = JSON.parse(headersText);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.values(parsed).some((value) => typeof value !== "string")) throw new Error();
            headers = parsed as Record<string, string>;
        } catch {
            setError(translateStudio("studioCopy.s5dff97ba7e37"));
            return;
        }
        if (!draft.name.trim()) {
            setError(translateStudio("studioCopy.s3981b600bf24"));
            return;
        }
        const names = draft.parameters.map((parameter) => parameter.name.trim());
        if (names.some((name) => !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name)) || new Set(names).size !== names.length) {
            setError(translateStudio("studioCopy.s8ecf54d5b32e"));
            return;
        }
        setSaving(true);
        setError("");
        try {
            await saveMCPTemplate(template?.id, {
                ...draft,
                name: draft.name.trim(),
                serverUrl: draft.serverUrl.trim(),
                homepage: draft.homepage.trim(),
                headers,
                parameters: draft.parameters.map((parameter) => ({ ...parameter, name: parameter.name.trim(), defaultValue: parameter.type === "secret" ? undefined : parameter.defaultValue })),
            });
            onSaved();
            message.success(translateStudio("studioCopy.sd989d21c8499"));
            onClose();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.scddd3eacfdc8"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <AppModal
            open
            title={template ? translateStudio("studioCopy.sa957b5b6e57d") : translateStudio("studioCopy.sec293c7383c3")}
            width={720}
            okText={translateStudio("studioCopy.sa3030bf8f16d")}
            cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
            confirmLoading={saving}
            onOk={() => void save()}
            onCancel={onClose}
            cancelButtonProps={{ disabled: saving }}
            closable={!saving}
            maskClosable={!saving}
        >
            <div className="space-y-4 pt-2">
                {error ? (
                    <p role="alert" className="text-caption text-status-error">
                        {error}
                    </p>
                ) : null}
                <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-name`} className="text-caption font-medium">
                        {translateStudio("studioCopy.sd44e9b3d3b31")}
                    </label>
                    <Input id={`${fieldId}-name`} value={draft.name} maxLength={100} disabled={saving} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} autoFocus />
                </div>
                <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-description`} className="text-caption font-medium">
                        {translateStudio("studioCopy.s66a66f52a2b1")}
                    </label>
                    <Input.TextArea
                        id={`${fieldId}-description`}
                        value={draft.description}
                        maxLength={2000}
                        autoSize={{ minRows: 2, maxRows: 4 }}
                        disabled={saving}
                        onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
                    />
                </div>
                <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-homepage`} className="text-caption font-medium">
                        {translateStudio("studioCopy.se561c84b7dbf")}
                    </label>
                    <Input id={`${fieldId}-homepage`} value={draft.homepage} placeholder="https://..." disabled={saving} onChange={(event) => setDraft((current) => ({ ...current, homepage: event.target.value }))} />
                </div>
                <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-transport`} className="text-caption font-medium">
                        {translateStudio("studioCopy.s485a26050ce5")}
                    </label>
                    <Select
                        id={`${fieldId}-transport`}
                        className="w-full"
                        value={draft.transport}
                        disabled={saving}
                        options={[
                            { value: "streamable_http", label: "Streamable HTTP" },
                            { value: "sse", label: "SSE" },
                        ]}
                        onChange={(transport: MCPTransport) => setDraft((current) => ({ ...current, transport }))}
                    />
                </div>
                <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-url`} className="text-caption font-medium">
                        {translateStudio("studioCopy.sd1588bf2ab05")}
                    </label>
                    <Input id={`${fieldId}-url`} value={draft.serverUrl} placeholder={translateStudio("studioCopy.s87e3d563da3d")} disabled={saving} onChange={(event) => setDraft((current) => ({ ...current, serverUrl: event.target.value }))} />
                </div>
                <section className="space-y-3" aria-label={translateStudio("studioCopy.s767aba2dd81e")}>
                    <div className="flex items-center justify-between gap-3">
                        <h3 className="text-sm font-medium">{translateStudio("studioCopy.s767aba2dd81e")}</h3>
                        <Button
                            size="small"
                            disabled={saving}
                            icon={<Plus className="size-3.5" />}
                            onClick={() => setDraft((current) => ({ ...current, parameters: [...current.parameters, { name: "", label: "", description: "", type: "string", required: false }] }))}
                        >
                            {translateStudio("studioCopy.se90e7274bf7a")}
                        </Button>
                    </div>
                    {draft.parameters.map((parameter, index) => (
                        <div key={index} className="space-y-2 rounded-xl bg-surface-secondary p-3">
                            <div className="grid grid-cols-2 gap-2">
                                <Input
                                    value={parameter.name}
                                    aria-label={translateStudio("studioCopy.s9691477f5581", { p0: index + 1 })}
                                    placeholder={translateStudio("studioCopy.s095094204016")}
                                    disabled={saving}
                                    onChange={(event) => updateParameter(index, { name: event.target.value })}
                                />
                                <Input
                                    value={parameter.label}
                                    aria-label={translateStudio("studioCopy.sad3765633ce9", { p0: index + 1 })}
                                    placeholder={translateStudio("studioCopy.sa98585871c53")}
                                    disabled={saving}
                                    onChange={(event) => updateParameter(index, { label: event.target.value })}
                                />
                            </div>
                            <Input
                                value={parameter.description}
                                aria-label={translateStudio("studioCopy.sbc6da5a8721a", { p0: index + 1 })}
                                placeholder={translateStudio("studioCopy.se0e71fb61447")}
                                disabled={saving}
                                onChange={(event) => updateParameter(index, { description: event.target.value })}
                            />
                            <div className="flex flex-wrap items-center gap-3">
                                <Select
                                    value={parameter.type}
                                    aria-label={translateStudio("studioCopy.s055cd5d667d6", { p0: index + 1 })}
                                    className="w-28"
                                    disabled={saving}
                                    options={[
                                        { value: "string", label: translateStudio("studioCopy.sff3646740af5") },
                                        { value: "secret", label: translateStudio("studioCopy.sf67bca8f42bc") },
                                    ]}
                                    onChange={(type: MCPParameter["type"]) => updateParameter(index, { type, defaultValue: type === "secret" ? undefined : parameter.defaultValue })}
                                />
                                <Checkbox checked={parameter.required} disabled={saving} onChange={(event) => updateParameter(index, { required: event.target.checked })}>
                                    {translateStudio("studioCopy.s11da9dc44285")}
                                </Checkbox>
                                <Button
                                    type="text"
                                    danger
                                    size="small"
                                    className="ml-auto"
                                    icon={<Trash2 className="size-3.5" />}
                                    aria-label={translateStudio("studioCopy.see4ca4e8823a", { p0: index + 1 })}
                                    disabled={saving}
                                    onClick={() => setDraft((current) => ({ ...current, parameters: current.parameters.filter((_, position) => position !== index) }))}
                                />
                            </div>
                            {parameter.type === "string" ? (
                                <Input
                                    value={parameter.defaultValue ?? ""}
                                    aria-label={translateStudio("studioCopy.s29d97e92ed27", { p0: index + 1 })}
                                    placeholder={translateStudio("studioCopy.saabb2043a632")}
                                    disabled={saving}
                                    onChange={(event) => updateParameter(index, { defaultValue: event.target.value })}
                                />
                            ) : null}
                        </div>
                    ))}
                </section>
                <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-headers`} className="text-caption font-medium">
                        {translateStudio("studioCopy.s3df17cf5af52")}
                    </label>
                    <Input.TextArea id={`${fieldId}-headers`} value={headersText} autoSize={{ minRows: 3, maxRows: 6 }} spellCheck={false} disabled={saving} onChange={(event) => setHeadersText(event.target.value)} />
                    <p className="text-[var(--fs-label)] text-muted-foreground">
                        {translateStudio("studioCopy.sf2945c3926f2")}
                        {`{"Authorization": "Bearer {{token}}"}`}
                        {translateStudio("studioCopy.s7a8fa4f3ac7e")}
                    </p>
                </div>
                <div className="flex items-center justify-between gap-3">
                    <label htmlFor={`${fieldId}-published`} className="text-caption font-medium">
                        {translateStudio("studioCopy.s4dba9e9327df")}
                    </label>
                    <Switch id={`${fieldId}-published`} checked={draft.published} disabled={saving} onChange={(published) => setDraft((current) => ({ ...current, published }))} />
                </div>
                {template ? <p className="text-caption text-status-warning">{translateStudio("studioCopy.s36438374b3ca")}</p> : null}
            </div>
        </AppModal>
    );
}
