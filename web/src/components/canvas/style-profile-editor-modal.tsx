import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { App, Button, Input, Segmented } from "antd";
import { AppModal } from "@/components/ui/product/app-modal";
import { Braces, Image, Layers3, Save, Check, Palette } from "lucide-react";

import { StyleAssetBindingModal } from "@/components/canvas/style-asset-binding-modal";
import { createStyleProfileSnapshot, styleProfileValidationMessage, type StyleProfileSnapshot } from "@/lib/canvas/style-profile";
import { Select } from "@/components/ui/base/select";

type EditorSection = "identity" | "prompt" | "execution";

type StyleProfileEditorModalProps = {
    open: boolean;
    initialProfile: StyleProfileSnapshot | null;
    saving?: boolean;
    onClose: () => void;
    onSave: (profile: StyleProfileSnapshot, applyToProject: boolean) => void;
};

export function StyleProfileEditorModal({ open, initialProfile, saving = false, onClose, onSave }: StyleProfileEditorModalProps) {
    const { message, modal } = App.useApp();
    const [section, setSection] = useState<EditorSection>("identity");
    const [draft, setDraft] = useState<StyleProfileSnapshot | null>(initialProfile);
    const [baseline, setBaseline] = useState("");
    const [assetsOpen, setAssetsOpen] = useState(false);

    useEffect(() => {
        if (!open) return;
        const next = initialProfile ? createStyleProfileSnapshot(initialProfile) : null;
        setDraft(next);
        setBaseline(next ? JSON.stringify(next) : "");
        setSection("identity");
        setAssetsOpen(false);
    }, [initialProfile, open]);

    const validationMessage = useMemo(() => (draft ? styleProfileValidationMessage(draft) : translateStudio("studioCopy.s7a2c60fef203")), [draft]);
    if (!draft) return null;

    const update = (patch: Partial<StyleProfileSnapshot>) => setDraft((current) => (current ? { ...current, ...patch } : current));
    const requestClose = () => {
        if (JSON.stringify(draft) === baseline) {
            onClose();
            return;
        }
        modal.confirm({
            title: translateStudio("studioCopy.s1418b4132bb5"),
            content: translateStudio("studioCopy.s5d7a9f529259"),
            okText: translateStudio("studioCopy.s9b7824cefa1e"),
            cancelText: translateStudio("studioCopy.sfd4b9e3b6c68"),
            okButtonProps: { danger: true },
            onOk: onClose,
        });
    };
    const submit = (applyToProject: boolean) => {
        if (validationMessage) {
            message.error(validationMessage);
            return;
        }
        onSave(createStyleProfileSnapshot({ ...draft, source: "user" }), applyToProject);
    };

    return (
        <>
            <AppModal rootClassName="style-profile-editor-modal" open={open} title={null} footer={null} centered width="min(1120px, calc(100vw - 24px))" onCancel={requestClose} flush>
                <div className="flex max-h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground">
                    <header className="flex min-h-16 items-center border-b border-border px-4 pr-12 sm:px-5 sm:pr-14">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <span className="grid size-8 shrink-0 place-items-center rounded-md border border-border bg-foreground/5">
                                    <Palette className="size-3.5" />
                                </span>
                                <div>
                                    <h2 className="text-sm font-semibold">{translateStudio("studioCopy.s58c2f7766b0d")}</h2>
                                    <p className="mt-0.5 truncate text-[var(--fs-tiny)] text-foreground/45">
                                        {draft.title || translateStudio("studioCopy.s770db418b80a")}
                                        {translateStudio("studioCopy.sbc63fa4c0de9")}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </header>

                    <nav className="style-profile-editor-tabs grid shrink-0 grid-cols-3 border-b border-border px-2 sm:flex sm:px-4" role="tablist" aria-label={translateStudio("studioCopy.s0c7049cd9f82")}>
                        <EditorTab
                            id="style-profile-tab-identity"
                            panelId="style-profile-panel-identity"
                            active={section === "identity"}
                            icon={<Image className="size-3.5" />}
                            label={translateStudio("studioCopy.se8df05872569")}
                            onClick={() => setSection("identity")}
                        />
                        <EditorTab
                            id="style-profile-tab-prompt"
                            panelId="style-profile-panel-prompt"
                            active={section === "prompt"}
                            icon={<Braces className="size-3.5" />}
                            label={translateStudio("studioCopy.s58dd779ce9c7")}
                            onClick={() => setSection("prompt")}
                        />
                        <EditorTab
                            id="style-profile-tab-execution"
                            panelId="style-profile-panel-execution"
                            active={section === "execution"}
                            icon={<Layers3 className="size-3.5" />}
                            label={translateStudio("studioCopy.s90979262caff")}
                            onClick={() => setSection("execution")}
                        />
                    </nav>

                    <div className="style-profile-editor-workspace grid min-h-0 flex-1 lg:grid-cols-3">
                        <StylePreview profile={draft} />
                        <main id={`style-profile-panel-${section}`} className="thin-scrollbar min-h-0 overflow-y-auto p-4 sm:p-5 lg:col-span-2" role="tabpanel" aria-labelledby={`style-profile-tab-${section}`}>
                            {section === "identity" ? <IdentityFields profile={draft} onChange={update} /> : null}
                            {section === "prompt" ? <PromptFields profile={draft} onChange={update} /> : null}
                            {section === "execution" ? <ExecutionFields profile={draft} onChange={update} onEditAssets={() => setAssetsOpen(true)} /> : null}
                        </main>
                    </div>

                    <footer className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                        <p className={`text-[var(--fs-tiny)] ${validationMessage ? "text-red-500" : "text-foreground/45"}`}>{validationMessage || translateStudio("studioCopy.sf35ea20b1981")}</p>
                        <div className="flex shrink-0 flex-wrap justify-end gap-2">
                            <Button onClick={requestClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                            <Button icon={<Save className="size-3.5" />} disabled={Boolean(validationMessage)} loading={saving} onClick={() => submit(false)}>
                                {translateStudio("studioCopy.sa9b86c7b464a")}
                            </Button>
                            <Button type="primary" icon={<Check className="size-3.5" />} disabled={Boolean(validationMessage)} loading={saving} onClick={() => submit(true)}>
                                {translateStudio("studioCopy.sa7ec01a65f09")}
                            </Button>
                        </div>
                    </footer>
                </div>
            </AppModal>
            <StyleAssetBindingModal
                open={assetsOpen}
                profile={draft}
                onClose={() => setAssetsOpen(false)}
                onApply={(profile) => {
                    setDraft(profile);
                    setAssetsOpen(false);
                }}
            />
        </>
    );
}

function StylePreview({ profile }: { profile: StyleProfileSnapshot }) {
    return (
        <aside className="style-profile-editor-preview thin-scrollbar min-h-0 overflow-y-auto border-b border-border bg-foreground/5 lg:border-b-0 lg:border-r">
            <div className="relative aspect-video overflow-hidden border-b border-border bg-foreground/5">
                {profile.coverUrl ? (
                    <img src={profile.coverUrl} alt={translateStudio("studioCopy.se35eb54e650e", { p0: profile.title || translateStudio("studioCopy.s770db418b80a") })} className="h-full w-full object-cover" />
                ) : (
                    <div className="grid h-full place-items-center text-foreground/25">
                        <Image className="size-7" />
                    </div>
                )}
                <span className="absolute bottom-3 left-3 rounded bg-background/85 px-2 py-1 text-[var(--fs-tiny)] font-medium backdrop-blur">{translateStudio("studioCopy.s9a7fbf514da8")}</span>
            </div>
            <div className="p-4 sm:p-5">
                <h3 className="text-base font-semibold">{profile.title || translateStudio("studioCopy.s770db418b80a")}</h3>
                <p className="mt-2 text-xs leading-5 text-foreground/48">{profile.description || translateStudio("studioCopy.sb5a390ff9f91")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                    {profile.tags.length ? (
                        profile.tags.map((tag) => (
                            <span key={tag} className="rounded bg-foreground/10 px-2 py-1 text-[var(--fs-tiny)] text-foreground/58">
                                {tag}
                            </span>
                        ))
                    ) : (
                        <span className="text-[var(--fs-tiny)] text-foreground/35">{translateStudio("studioCopy.sedff85946b15")}</span>
                    )}
                </div>
                <dl className="mt-5 grid grid-cols-2 border-y border-border py-3 text-[var(--fs-tiny)]">
                    <Metric label="Prompt" value={translateStudio("studioCopy.s7a6f662977e7", { p0: profile.prompt.length })} />
                    <Metric label={translateStudio("studioCopy.sd39815e0ea91")} value={translateStudio("studioCopy.s7a6f662977e7", { p0: profile.negativePrompt?.length || 0 })} />
                    <Metric label={translateStudio("studioCopy.se19397b7a546")} value={translateStudio("studioCopy.s337122621469", { p0: profile.assets.length })} />
                    <Metric label={translateStudio("studioCopy.s9c8eb75c7e58")} value={profile.executionPolicy === "strict-assets" ? translateStudio("studioCopy.sc82277565c58") : translateStudio("studioCopy.s45bb4420caaf")} />
                </dl>
            </div>
        </aside>
    );
}

function IdentityFields({ profile, onChange }: EditorFieldsProps) {
    const selection = profile.selection || {};
    const setSelection = (key: string, value: string) => onChange({ selection: { ...selection, [key]: value } });
    return (
        <div className="space-y-5">
            <SectionHeading title={translateStudio("studioCopy.sd6e7180144de")} description={translateStudio("studioCopy.s2a24af589e4b")} />
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label={translateStudio("studioCopy.sd389412eaadb")} className="sm:col-span-2">
                    <Input maxLength={80} showCount value={profile.title} placeholder={translateStudio("studioCopy.s5730068b17e8")} onChange={(event) => onChange({ title: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.sd9324cd1dc49")} className="sm:col-span-2">
                    <Input.TextArea
                        maxLength={500}
                        showCount
                        autoSize={{ minRows: 3, maxRows: 6 }}
                        value={profile.description}
                        placeholder={translateStudio("studioCopy.s2dada43ebb13")}
                        onChange={(event) => onChange({ description: event.target.value })}
                    />
                </Field>
                <Field label={translateStudio("studioCopy.s83fe0538e186")} className="sm:col-span-2">
                    <Input value={profile.coverUrl} placeholder={translateStudio("studioCopy.se2baa3c49cf1")} onChange={(event) => onChange({ coverUrl: event.target.value })} />
                </Field>
                <Field label={translateStudio("studioCopy.s1d0fd5f9336d")} className="sm:col-span-2">
                    <Select mode="tags" maxCount={20} tokenSeparators={[",", "，"]} value={profile.tags} placeholder={translateStudio("studioCopy.s19e0d461309f")} onChange={(tags) => onChange({ tags })} />
                </Field>
            </div>
            <SectionHeading title={translateStudio("studioCopy.sdf641d104820")} description={translateStudio("studioCopy.s26f9311c2d9a")} />
            <div className="grid gap-4 sm:grid-cols-2">
                <Field label={translateStudio("studioCopy.s5d4b4ec65a50")}>
                    <Input value={selection.world || ""} placeholder={translateStudio("studioCopy.s3a4aba4668cd")} onChange={(event) => setSelection("world", event.target.value)} />
                </Field>
                <Field label={translateStudio("studioCopy.sac48fe67e8d2")}>
                    <Input value={selection.medium || ""} placeholder={translateStudio("studioCopy.sbe636ad8156a")} onChange={(event) => setSelection("medium", event.target.value)} />
                </Field>
                <Field label={translateStudio("studioCopy.sfd774b6d7770")}>
                    <Input value={selection.tone || ""} placeholder={translateStudio("studioCopy.s8821ecaad5d1")} onChange={(event) => setSelection("tone", event.target.value)} />
                </Field>
                <Field label={translateStudio("studioCopy.sb77f3fd8ff7e")}>
                    <Input value={selection.character || ""} placeholder={translateStudio("studioCopy.s50fa3c423904")} onChange={(event) => setSelection("character", event.target.value)} />
                </Field>
            </div>
        </div>
    );
}

function PromptFields({ profile, onChange }: EditorFieldsProps) {
    return (
        <div className="space-y-5">
            <SectionHeading title={translateStudio("studioCopy.s4bc631cf6de6")} description={translateStudio("studioCopy.sfc8a95e82815")} />
            <Field label={translateStudio("studioCopy.s8d7c724c0bef")}>
                <Input.TextArea value={profile.prompt} autoSize={{ minRows: 16, maxRows: 28 }} placeholder={translateStudio("studioCopy.sad260b5792bd")} onChange={(event) => onChange({ prompt: event.target.value })} />
            </Field>
            <Field label={translateStudio("studioCopy.scda3feca56fb")}>
                <Input.TextArea value={profile.negativePrompt} autoSize={{ minRows: 6, maxRows: 14 }} placeholder={translateStudio("studioCopy.s27d82e88d6de")} onChange={(event) => onChange({ negativePrompt: event.target.value })} />
            </Field>
        </div>
    );
}

function ExecutionFields({ profile, onChange, onEditAssets }: EditorFieldsProps & { onEditAssets: () => void }) {
    const enabled = profile.assets.filter((asset) => asset.enabled !== false);
    return (
        <div className="space-y-5">
            <SectionHeading title={translateStudio("studioCopy.s4817bae71a33")} description={translateStudio("studioCopy.s29919f91fefd")} />
            <Field label={translateStudio("studioCopy.scee427c39b2e")}>
                <Segmented
                    block
                    value={profile.executionPolicy || "compatible-fallback"}
                    options={[
                        { value: "compatible-fallback", label: translateStudio("studioCopy.s45bb4420caaf") },
                        { value: "strict-assets", label: translateStudio("studioCopy.sc82277565c58") },
                    ]}
                    onChange={(executionPolicy) => onChange({ executionPolicy: executionPolicy as StyleProfileSnapshot["executionPolicy"] })}
                />
            </Field>
            <div className="flex flex-col gap-3 border-y border-border py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h4 className="text-sm font-medium">{translateStudio("studioCopy.se19397b7a546")}</h4>
                    <p className="mt-1 text-[var(--fs-label)] text-foreground/45">
                        {profile.assets.length}
                        {translateStudio("studioCopy.s0fd9b2fc6c8c")}
                        {enabled.length}
                        {translateStudio("studioCopy.sfa1e3c6b656b")}
                    </p>
                </div>
                <Button icon={<Layers3 className="size-3.5" />} onClick={onEditAssets}>
                    {translateStudio("studioCopy.s8a8c121d58e7")}
                </Button>
            </div>
            {profile.assets.length ? (
                <div className="divide-y divide-border border-b border-border">
                    {profile.assets.map((asset) => (
                        <div key={asset.id} className="flex items-center gap-3 py-3 text-xs">
                            <span className={`size-1.5 shrink-0 rounded-full ${asset.enabled !== false && asset.status === "validated" ? "bg-emerald-500" : asset.status === "unavailable" ? "bg-red-500" : "bg-amber-500"}`} />
                            <span className="min-w-0 flex-1 truncate font-medium">{asset.title}</span>
                            <span className="shrink-0 text-foreground/40">
                                {asset.kind.toUpperCase()} ·{" "}
                                {asset.status === "validated" ? translateStudio("studioCopy.s0a1b6f1b57f5") : asset.status === "unavailable" ? translateStudio("studioCopy.s460b3574e4bd") : translateStudio("studioCopy.s76a2e875d985")}
                            </span>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid min-h-36 place-items-center border-b border-border text-center text-xs text-foreground/38">{translateStudio("studioCopy.s14af3bfc3f44")}</div>
            )}
            <p className="text-[var(--fs-tiny)] leading-5 text-foreground/42">{translateStudio("studioCopy.s4f2184e6c04e")}</p>
        </div>
    );
}

type EditorFieldsProps = { profile: StyleProfileSnapshot; onChange: (patch: Partial<StyleProfileSnapshot>) => void };

function SectionHeading({ title, description }: { title: string; description: string }) {
    return (
        <div className="border-b border-border pb-3">
            <h3 className="text-sm font-semibold">{title}</h3>
            <p className="mt-1 text-[var(--fs-label)] text-foreground/45">{description}</p>
        </div>
    );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
    return (
        <label className={`grid gap-2 text-xs ${className}`}>
            <span className="font-medium text-foreground/62">{label}</span>
            {children}
        </label>
    );
}

function Metric({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0 py-1">
            <dt className="text-foreground/38">{label}</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground/65">{value}</dd>
        </div>
    );
}

function EditorTab({ id, panelId, active, icon, label, onClick }: { id: string; panelId: string; active: boolean; icon: ReactNode; label: string; onClick: () => void }) {
    return (
        <button
            type="button"
            id={id}
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            className={`style-profile-editor-tab relative flex h-11 min-w-0 items-center justify-center gap-2 px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset sm:justify-start ${active ? "is-active text-foreground" : "text-foreground/45 hover:text-foreground/75"}`}
            onClick={onClick}
        >
            {icon}
            <span className="truncate">{label}</span>
        </button>
    );
}
