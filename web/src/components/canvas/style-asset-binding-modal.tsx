import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Input, InputNumber } from "antd";
import { AppModal } from "@/components/ui/product/app-modal";
import { Switch } from "@/components/ui/base/switch";
import { AlertTriangle, Box, Check, FileImage, Link2, Plus, Save, SlidersHorizontal, Trash2 } from "lucide-react";
import { nanoid } from "nanoid";
import { Select } from "@/components/ui/base/select";

import { createStyleProfileSnapshot, MAX_STYLE_ASSETS, styleAssetValidationMessage, type StyleAssetBinding, type StyleAssetKind, type StyleAssetStatus, type StyleProfileSnapshot } from "@/lib/canvas/style-profile";

const kindOptions: Array<{ value: StyleAssetKind; label: string }> = [
    { value: "lora", label: "LoRA" },
    { value: "template", label: translateStudio("studioCopy.sb18f3404a679") },
    { value: "reference", label: translateStudio("studioCopy.s30ecbb8dc0a3") },
    { value: "prompt", label: translateStudio("studioCopy.s4eac9c93b8ee") },
];

const statusOptions: Array<{ value: StyleAssetStatus; label: string }> = [
    { value: "draft", label: translateStudio("studioCopy.s76a2e875d985") },
    { value: "validated", label: translateStudio("studioCopy.s0a1b6f1b57f5") },
    { value: "unavailable", label: translateStudio("studioCopy.s460b3574e4bd") },
];

const policyOptions: Array<{ value: NonNullable<StyleProfileSnapshot["executionPolicy"]>; label: string }> = [
    { value: "compatible-fallback", label: translateStudio("studioCopy.s45bb4420caaf") },
    { value: "strict-assets", label: translateStudio("studioCopy.sc82277565c58") },
];

const emptyAsset = (): StyleAssetBinding => ({
    id: nanoid(),
    kind: "lora",
    provider: "liblib",
    title: "",
    enabled: false,
    weight: 0.8,
    status: "draft",
});

type StyleAssetBindingModalProps = {
    open: boolean;
    profile: StyleProfileSnapshot | null;
    onClose: () => void;
    onApply: (profile: StyleProfileSnapshot) => void;
};

export function StyleAssetBindingModal({ open, profile, onClose, onApply }: StyleAssetBindingModalProps) {
    const [draft, setDraft] = useState<StyleProfileSnapshot | null>(profile);
    const [editingId, setEditingId] = useState("");

    useEffect(() => {
        if (!open) return;
        setDraft(profile ? createStyleProfileSnapshot(profile) : null);
        setEditingId(profile?.assets[0]?.id || "");
    }, [open, profile]);

    const editing = useMemo(() => draft?.assets.find((asset) => asset.id === editingId), [draft, editingId]);
    const issues = useMemo(() => draft?.assets.map((asset) => ({ id: asset.id, message: styleAssetValidationMessage(asset) })).filter((issue) => issue.message) || [], [draft]);
    if (!draft) return null;

    const updateAsset = (patch: Partial<StyleAssetBinding>) => {
        setDraft((current) => (current ? { ...current, assets: current.assets.map((asset) => (asset.id === editingId ? { ...asset, ...patch } : asset)) } : current));
    };
    const addAsset = () => {
        const asset = emptyAsset();
        setDraft((current) => (current ? { ...current, assets: [...current.assets, asset] } : current));
        setEditingId(asset.id);
    };
    const deleteAsset = (id: string) => {
        setDraft((current) => (current ? { ...current, assets: current.assets.filter((asset) => asset.id !== id) } : current));
        setEditingId((current) => (current === id ? draft.assets.find((asset) => asset.id !== id)?.id || "" : current));
    };

    return (
        <AppModal rootClassName="style-asset-binding-modal" open={open} title={null} footer={null} centered width="min(980px, calc(100vw - 24px))" onCancel={onClose} flush>
            <div className="flex max-h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground">
                <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 pr-12 sm:items-center sm:px-5">
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold">{translateStudio("studioCopy.sa20230def80a")}</h2>
                        <p className="mt-0.5 text-[var(--fs-label)] text-foreground/45">{translateStudio("studioCopy.see969f683121")}</p>
                    </div>
                    <Button
                        className="shrink-0"
                        icon={<Plus className="size-3.5" />}
                        disabled={draft.assets.length >= MAX_STYLE_ASSETS}
                        title={draft.assets.length >= MAX_STYLE_ASSETS ? translateStudio("studioCopy.s54820c639c3e", { p0: MAX_STYLE_ASSETS }) : undefined}
                        onClick={addAsset}
                    >
                        {translateStudio("studioCopy.s68ee4adaa3f0")}
                    </Button>
                </header>

                <div className="grid min-h-0 flex-1 md:grid-cols-3">
                    <aside className="thin-scrollbar max-h-52 min-h-0 overflow-y-auto border-b border-border md:col-span-1 md:max-h-none md:border-b-0 md:border-r">
                        <div className="sticky top-0 z-10 border-b border-border bg-background px-4 py-3">
                            <label className="flex items-center justify-between gap-3 text-xs">
                                <span className="min-w-0">
                                    <span className="block font-medium">{translateStudio("studioCopy.scee427c39b2e")}</span>
                                    <span className="mt-0.5 block text-[var(--fs-tiny)] text-foreground/42">{translateStudio("studioCopy.s78dd97724dd3")}</span>
                                </span>
                                <Select<NonNullable<StyleProfileSnapshot["executionPolicy"]>>
                                    className="shrink-0"
                                    size="small"
                                    value={draft.executionPolicy || "compatible-fallback"}
                                    options={policyOptions}
                                    onChange={(executionPolicy) => setDraft({ ...draft, executionPolicy })}
                                />
                            </label>
                        </div>

                        {draft.assets.length ? (
                            <div className="divide-y divide-border">
                                {draft.assets.map((asset) => {
                                    const issue = styleAssetValidationMessage(asset);
                                    return (
                                        <button
                                            key={asset.id}
                                            type="button"
                                            className={`flex w-full items-start gap-3 px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset ${editingId === asset.id ? "bg-foreground/10" : "hover:bg-foreground/5"}`}
                                            onClick={() => setEditingId(asset.id)}
                                        >
                                            <AssetKindIcon kind={asset.kind} />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-xs font-medium">{asset.title || translateStudio("studioCopy.sb8380ce5fd24")}</span>
                                                <span className="mt-1 block truncate text-[var(--fs-tiny)] text-foreground/42">
                                                    {assetKindLabel(asset.kind)} · {assetStatusLabel(asset.status)}
                                                </span>
                                            </span>
                                            <span className={`mt-1 size-1.5 shrink-0 rounded-full ${issue ? "bg-red-500" : asset.enabled ? (asset.status === "validated" ? "bg-emerald-500" : "bg-amber-500") : "bg-foreground/20"}`} />
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <EmptyAssetList />
                        )}
                    </aside>

                    <main className="thin-scrollbar min-h-0 overflow-y-auto p-4 sm:p-5 md:col-span-2">
                        {editing ? (
                            <AssetEditor asset={editing} onChange={updateAsset} onDelete={() => deleteAsset(editing.id)} />
                        ) : (
                            <div className="grid min-h-72 place-items-center text-center">
                                <div>
                                    <Plus className="mx-auto size-5 text-foreground/25" />
                                    <p className="mt-2 text-xs text-foreground/50">{translateStudio("studioCopy.s1c126dc7a05d")}</p>
                                </div>
                            </div>
                        )}
                    </main>
                </div>

                <footer className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="flex min-w-0 items-start gap-2 text-[var(--fs-tiny)] text-foreground/45">
                        {issues.length ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-red-500" /> : <Check className="mt-0.5 size-3.5 shrink-0" />}
                        <span className="min-w-0 leading-5">
                            {issues.length
                                ? translateStudio("studioCopy.s3f49570e0949", { p0: issues.length, p1: issues[0].message })
                                : translateStudio("studioCopy.s69eb2c891b36", { p0: draft.assets.length, p1: draft.assets.filter((asset) => asset.enabled).length })}
                        </span>
                    </div>
                    <div className="flex shrink-0 justify-end gap-2">
                        <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                        <Button type="primary" icon={<Save className="size-3.5" />} disabled={issues.length > 0} onClick={() => onApply(createStyleProfileSnapshot({ ...draft, source: "user", revision: draft.revision + 1 }))}>
                            {translateStudio("studioCopy.s670f0a1d31c0")}
                        </Button>
                    </div>
                </footer>
            </div>
        </AppModal>
    );
}

function AssetEditor({ asset, onChange, onDelete }: { asset: StyleAssetBinding; onChange: (patch: Partial<StyleAssetBinding>) => void; onDelete: () => void }) {
    const validationMessage = styleAssetValidationMessage(asset);
    return (
        <div className="space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
                <div>
                    <h3 className="text-sm font-semibold">{translateStudio("studioCopy.s0c21d3d99a14")}</h3>
                    <p className="mt-1 text-[var(--fs-label)] text-foreground/45">{translateStudio("studioCopy.sf99be1b1c89a")}</p>
                </div>
                <Button danger type="text" icon={<Trash2 className="size-3.5" />} onClick={onDelete}>
                    {translateStudio("studioCopy.s2f9daa828907")}
                </Button>
            </div>

            {validationMessage ? (
                <div className="flex gap-2 rounded-md bg-red-500/8 px-3 py-2 text-[var(--fs-label)] leading-5 text-foreground/65">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-red-500" />
                    <span>{validationMessage}</span>
                </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
                <Field label={translateStudio("studioCopy.s0cb05c0d0234")}>
                    <Select<StyleAssetKind> value={asset.kind} options={kindOptions} onChange={(kind) => onChange({ kind })} />
                </Field>
                <Field label={translateStudio("studioCopy.sd334c402ead1")}>
                    <div className="flex h-8 items-center justify-between border-b border-border">
                        <span className="text-xs text-foreground/55">{translateStudio("studioCopy.s5e77db320f29")}</span>
                        <Switch size="sm" checked={asset.enabled !== false} onChange={(enabled) => onChange({ enabled })} />
                    </div>
                </Field>
                <Field label={translateStudio("studioCopy.s0a5602acf307")}>
                    <Input value={asset.title} placeholder={translateStudio("studioCopy.s1d4bb55df8d6")} onChange={(event) => onChange({ title: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.s6a2176d9e5d9")}>
                    <Select<StyleAssetStatus> value={asset.status} options={statusOptions} onChange={(status) => onChange({ status })} />
                </Field>
                <Field label={translateStudio("studioCopy.s69bafe05eedf")}>
                    <Input value={asset.provider} placeholder={translateStudio("studioCopy.sefea67c3ca56")} onChange={(event) => onChange({ provider: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.se992bcee2f15")}>
                    <Input value={asset.sourceId} placeholder={translateStudio("studioCopy.s1b986c1a2e29")} onChange={(event) => onChange({ sourceId: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.sbdcd18694398")} className="sm:col-span-2">
                    <Input value={asset.sourceUrl} placeholder={translateStudio("studioCopy.sce7e83b45e14")} onChange={(event) => onChange({ sourceUrl: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.s0161c02560d1")}>
                    <Input value={asset.model} placeholder={translateStudio("studioCopy.s24993c8d235a")} onChange={(event) => onChange({ model: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.sb5a7476294e6")}>
                    <Input value={asset.version} placeholder={translateStudio("studioCopy.s3a452f440d95")} onChange={(event) => onChange({ version: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.s9640a7ed948c")} className="sm:col-span-2">
                    <Select<string[]> mode="tags" value={asset.baseModels || []} tokenSeparators={[","]} placeholder={translateStudio("studioCopy.s8271a2b83599")} onChange={(baseModels) => onChange({ baseModels })} />
                </Field>
            </div>

            {asset.kind === "lora" ? <LoraFields asset={asset} onChange={onChange} /> : null}
            {asset.kind === "reference" ? <ReferenceFields asset={asset} onChange={onChange} /> : null}
            {asset.kind === "prompt" || asset.kind === "template" ? <PromptFields asset={asset} onChange={onChange} /> : null}

            <GenerationParameterFields asset={asset} onChange={onChange} />
            <LicenseFields asset={asset} onChange={onChange} />

            {asset.enabled !== false && (asset.kind === "lora" || asset.kind === "reference") ? (
                <div className="flex gap-2 rounded-md bg-amber-500/8 px-3 py-2 text-[var(--fs-label)] leading-5 text-foreground/60">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                    <span>
                        {translateStudio("studioCopy.sb90d937c41b4")}
                        {asset.kind === "lora" ? " LoRA" : translateStudio("studioCopy.s8e76b5794583")}
                        {translateStudio("studioCopy.sacba575d27f0")}
                    </span>
                </div>
            ) : null}
        </div>
    );
}

function LoraFields({ asset, onChange }: AssetFieldProps) {
    return (
        <section className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <Field label={translateStudio("studioCopy.sb961dc83e40f")}>
                <InputNumber className="w-full" min={0} max={2} step={0.05} value={asset.weight} onChange={(weight) => onChange({ weight: weight ?? undefined })} />
            </Field>
            <Field label={translateStudio("studioCopy.s05d811660803")}>
                <Select<string[]> mode="tags" value={asset.triggerWords || []} tokenSeparators={[","]} placeholder={translateStudio("studioCopy.s254fb43985f5")} onChange={(triggerWords) => onChange({ triggerWords })} />
            </Field>
        </section>
    );
}

function ReferenceFields({ asset, onChange }: AssetFieldProps) {
    return (
        <section className="grid gap-4 border-t border-border pt-4">
            <Field label={translateStudio("studioCopy.s1dedf6575d21")}>
                <Select<string[]> mode="tags" value={asset.referenceUrls || []} tokenSeparators={[","]} placeholder={translateStudio("studioCopy.s4a3d415e0f34")} onChange={(referenceUrls) => onChange({ referenceUrls })} />
            </Field>
            <Field label={translateStudio("studioCopy.s5ec552c43327")}>
                <Select<string[]> mode="tags" value={asset.referenceResourceIds || []} tokenSeparators={[","]} placeholder={translateStudio("studioCopy.sdb8581870490")} onChange={(referenceResourceIds) => onChange({ referenceResourceIds })} />
            </Field>
        </section>
    );
}

function PromptFields({ asset, onChange }: AssetFieldProps) {
    return (
        <section className="border-t border-border pt-4">
            <Field label={translateStudio("studioCopy.s4eac9c93b8ee")}>
                <Input.TextArea autoSize={{ minRows: 4, maxRows: 8 }} value={asset.promptFragment} placeholder={translateStudio("studioCopy.sd6a51608d05e")} onChange={(event) => onChange({ promptFragment: event.target.value })} />
            </Field>
        </section>
    );
}

function GenerationParameterFields({ asset, onChange }: AssetFieldProps) {
    const parameters = asset.parameters || {};
    const updateParameters = (patch: NonNullable<StyleAssetBinding["parameters"]>) => onChange({ parameters: { ...parameters, ...patch } });
    return (
        <section className="border-t border-border pt-4">
            <h4 className="mb-3 text-xs font-semibold">{translateStudio("studioCopy.s2504cfebf3bc")}</h4>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Sampler">
                    <Input value={parameters.sampler} placeholder={translateStudio("studioCopy.s537352400c49")} onChange={(event) => updateParameters({ sampler: event.target.value })} />
                </Field>
                <Field label="Steps">
                    <InputNumber className="w-full" min={1} max={200} value={parameters.steps} onChange={(steps) => updateParameters({ steps: steps ?? undefined })} />
                </Field>
                <Field label="CFG">
                    <InputNumber className="w-full" min={0} max={50} step={0.5} value={parameters.cfg} onChange={(cfg) => updateParameters({ cfg: cfg ?? undefined })} />
                </Field>
                <Field label={translateStudio("studioCopy.sb96febd27fd3")}>
                    <Input value={parameters.size} placeholder={translateStudio("studioCopy.sc539d5147090")} onChange={(event) => updateParameters({ size: event.target.value })} />
                </Field>
            </div>
        </section>
    );
}

function LicenseFields({ asset, onChange }: AssetFieldProps) {
    return (
        <section className="border-t border-border pt-4">
            <h4 className="mb-3 text-xs font-semibold">{translateStudio("studioCopy.s0cb2a313d809")}</h4>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label={translateStudio("studioCopy.s73dec0192e2e")}>
                    <Select
                        value={asset.license?.commercial === true ? "yes" : asset.license?.commercial === false ? "no" : "unknown"}
                        options={[
                            { value: "unknown", label: translateStudio("studioCopy.s10e9fccc034f") },
                            { value: "yes", label: translateStudio("studioCopy.s5382c46c0d30") },
                            { value: "no", label: translateStudio("studioCopy.s8920eb116639") },
                        ]}
                        onChange={(value: "unknown" | "yes" | "no") => onChange({ license: { ...asset.license, commercial: value === "unknown" ? undefined : value === "yes" } })}
                    />
                </Field>
                <Field label={translateStudio("studioCopy.se098e3347438")}>
                    <Input value={asset.license?.source} placeholder={translateStudio("studioCopy.s5c2266c51a12")} onChange={(event) => onChange({ license: { ...asset.license, source: event.target.value } })} />
                </Field>
                <Field label={translateStudio("studioCopy.s2a5828b7538d")} className="sm:col-span-2">
                    <Input value={asset.license?.note} placeholder={translateStudio("studioCopy.sed1aeefd19ea")} onChange={(event) => onChange({ license: { ...asset.license, note: event.target.value } })} />
                </Field>
            </div>
        </section>
    );
}

type AssetFieldProps = {
    asset: StyleAssetBinding;
    onChange: (patch: Partial<StyleAssetBinding>) => void;
};

function AssetKindIcon({ kind }: { kind: StyleAssetKind }) {
    return (
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded bg-foreground/5 text-foreground/55">
            {kind === "lora" ? <SlidersHorizontal className="size-3.5" /> : kind === "reference" ? <FileImage className="size-3.5" /> : kind === "template" ? <Box className="size-3.5" /> : <Link2 className="size-3.5" />}
        </span>
    );
}

function EmptyAssetList() {
    return (
        <div className="grid min-h-52 place-items-center px-6 text-center">
            <div>
                <Box className="mx-auto size-5 text-foreground/25" />
                <p className="mt-2 text-xs font-medium">{translateStudio("studioCopy.sc41e07eab7db")}</p>
                <p className="mt-1 text-[var(--fs-tiny)] leading-5 text-foreground/42">{translateStudio("studioCopy.sba5715dba5c9")}</p>
            </div>
        </div>
    );
}

function assetKindLabel(kind: StyleAssetKind) {
    return kindOptions.find((item) => item.value === kind)?.label || kind;
}

function assetStatusLabel(status: StyleAssetStatus) {
    return statusOptions.find((item) => item.value === status)?.label || status;
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
    return (
        <label className={`grid gap-2 text-xs ${className}`}>
            <span className="font-medium text-foreground/60">{label}</span>
            {children}
        </label>
    );
}
