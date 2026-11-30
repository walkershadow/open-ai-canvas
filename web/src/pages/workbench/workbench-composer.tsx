import { studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { Button, Dropdown, Progress, Select, Switch } from "antd";
import { ArrowRight, ArrowUp, Check, ChevronDown, ChevronUp, Clapperboard, FolderOpen, ImagePlus, Images, LayoutGrid, Megaphone, Mic, Palette, PenLine, ScanSearch, ShoppingBag, UserRound, X } from "lucide-react";
import { useEffect, useState, type DragEvent, type ReactNode } from "react";

import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { promptHasPhrase } from "@/lib/prompt-phrases";
import { cn } from "@/lib/utils";
import type { WorkbenchKind, WorkbenchPromptPreset, WorkbenchReferenceSlot, WorkbenchTool } from "@/services/api/workbench";

import { workbenchMediaLabel } from "./workbench-catalog";
import { workbenchRatioUsage, workbenchSceneTone, workbenchToolSubtitle, type InspirationGroup, type SceneTone } from "./workbench-presets";

export type WorkbenchReference = {
    id: string;
    name: string;
    kind: "image" | "video" | "audio";
    resourceId?: string;
    previewUrl: string;
    progress: number;
    uploading: boolean;
    error?: string;
    role: "reference" | "first_frame" | "last_frame";
    slotKey?: string;
};

const TONE_ICONS: Record<SceneTone, typeof ShoppingBag> = {
    product: ShoppingBag,
    people: UserRound,
    scene: Images,
    detail: ScanSearch,
    marketing: Megaphone,
    video: Clapperboard,
    creative: Palette,
};

export function SceneGlyph({ tool, kind, size = "md" }: { tool: WorkbenchTool | null; kind: WorkbenchKind; size?: "sm" | "md" | "lg" }) {
    const tone = workbenchSceneTone(tool, kind);
    const Icon = tool ? TONE_ICONS[tone] : PenLine;
    const image = tool?.coverUrl || tool?.iconUrl;
    return (
        <span className={cn("wb-scene-glyph", `is-${size}`)} data-tone={tool ? tone : "free"} aria-hidden>
            {image ? <img src={image} alt="" loading="lazy" /> : <Icon />}
        </span>
    );
}

export function ComposerSection({ title, hint, aside, children, className }: { title: string; hint?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <section className={cn("wb-section", className)} aria-label={title}>
            <header className="wb-section-head">
                <div className="wb-section-title">
                    <h3>{title}</h3>
                    {hint ? <span>{hint}</span> : null}
                </div>
                {aside ? <div className="wb-section-aside">{aside}</div> : null}
            </header>
            {children}
        </section>
    );
}

export function SceneSection({
    kind,
    tool,
    quickTools,
    loading,
    error,
    onOpenLibrary,
    onChoose,
    onRetry,
}: {
    kind: WorkbenchKind;
    tool: WorkbenchTool | null;
    quickTools: WorkbenchTool[];
    loading: boolean;
    error: string;
    onOpenLibrary: () => void;
    onChoose: (tool: WorkbenchTool | null) => void;
    onRetry: () => void;
}) {
    const subtitle = tool ? workbenchToolSubtitle(tool) : kind === "image" ? translateStudio("studioCopy.sb6599df04dcd") : translateStudio("studioCopy.se5d0b157940f");
    return (
        <ComposerSection
            title={translateStudio("studioCopy.sa6f0c7ec1072")}
            hint={tool ? undefined : translateStudio("studioCopy.sd377f1acabe3")}
            aside={
                <Button size="small" type="text" className="wb-text-action" onClick={onOpenLibrary}>
                    {translateStudio("studioCopy.s17d6876cdbc4")}
                    <ArrowRight className="size-3.5" />
                </Button>
            }
        >
            <button type="button" className="wb-scene-current" onClick={onOpenLibrary} aria-haspopup="dialog" title={tool ? `${studioDisplayText(tool.name)}\n${subtitle}` : translateStudio("studioCopy.s3136f874fa08")}>
                <SceneGlyph tool={tool} kind={kind} size="lg" />
                <span className="wb-scene-current-copy">
                    <strong>{studioDisplayText(tool?.name) || translateStudio("studioCopy.s370ea69e2728")}</strong>
                    <small>{subtitle}</small>
                </span>
                <span className="wb-scene-current-switch">{translateStudio("studioCopy.s916afcd85322")}</span>
            </button>
            {error ? (
                <div className="wb-inline-error" role="alert">
                    <span>{error}</span>
                    <Button size="small" onClick={onRetry}>
                        {translateStudio("studioCopy.sb8784c8dd563")}
                    </Button>
                </div>
            ) : loading ? (
                <div className="wb-scene-chips is-loading" aria-hidden>
                    {Array.from({ length: 4 }, (_, index) => (
                        <span key={index} className="wb-skeleton-chip" />
                    ))}
                </div>
            ) : quickTools.length ? (
                <div className="wb-scene-chips" role="group" aria-label={translateStudio("studioCopy.s572529ddec9f")}>
                    {quickTools.map((item) => (
                        <button key={item.id} type="button" className="wb-chip" aria-pressed={item.id === tool?.id} title={workbenchToolSubtitle(item) || item.name} onClick={() => onChoose(item.id === tool?.id ? null : item)}>
                            {studioDisplayText(item.name)}
                        </button>
                    ))}
                </div>
            ) : null}
        </ComposerSection>
    );
}

function slotRequirementText(slot: WorkbenchReferenceSlot) {
    const media = slot.mediaTypes.map(workbenchMediaLabel).join(" / ");
    return slot.required || slot.minCount > 0 ? translateStudio("studioCopy.s4961c300307a", { p0: media }) : translateStudio("studioCopy.s0c1e08c830bb", { p0: media });
}

function roleLabel(role: WorkbenchReference["role"]) {
    return role === "first_frame" ? translateStudio("studioCopy.s0eee51419641") : role === "last_frame" ? translateStudio("studioCopy.s8a07f2e0a84c") : translateStudio("studioCopy.sc6f305e9b180");
}

function ReferenceThumb({ reference, kind, onRemove, onRetry, onRoleChange }: { reference: WorkbenchReference; kind: WorkbenchKind; onRemove: () => void; onRetry?: () => void; onRoleChange: (role: WorkbenchReference["role"]) => void }) {
    const canChooseRole = kind === "video" && reference.kind === "image";
    return (
        <div className={cn("wb-ref", reference.error && "is-error")} title={reference.error || reference.name}>
            <span className="wb-ref-media">
                {reference.kind === "video" ? (
                    <video src={reference.previewUrl} muted playsInline preload="metadata" />
                ) : reference.kind === "audio" ? (
                    <span className="wb-ref-audio">
                        <Mic />
                    </span>
                ) : reference.previewUrl ? (
                    <img src={reference.previewUrl} alt={reference.name} loading="lazy" />
                ) : (
                    <span className="wb-ref-audio">
                        <ImagePlus />
                    </span>
                )}
                {reference.uploading ? (
                    <span className="wb-ref-progress">
                        <Progress type="circle" percent={Math.round(reference.progress)} size={30} strokeWidth={10} showInfo={false} />
                    </span>
                ) : null}
                {reference.error ? (
                    <button type="button" className="wb-ref-error" onClick={onRetry} disabled={!onRetry || reference.uploading} aria-label={`${translateStudio("common.retry")}: ${reference.name}`}>
                        {translateStudio("common.retry")} ↻
                    </button>
                ) : null}
            </span>
            <button type="button" className="wb-ref-remove" data-icon-only aria-label={translateStudio("studioCopy.s0d508490efdc", { p0: reference.name })} onClick={onRemove}>
                <X />
            </button>
            {canChooseRole ? (
                <Dropdown
                    trigger={["click"]}
                    menu={{
                        selectable: true,
                        selectedKeys: [reference.role],
                        items: [
                            { key: "first_frame", label: translateStudio("studioCopy.s675db9911df6") },
                            { key: "last_frame", label: translateStudio("studioCopy.sa0c63f5c38e9") },
                            { key: "reference", label: translateStudio("studioCopy.sa0354ee24751") },
                        ],
                        onClick: ({ key }) => onRoleChange(key as WorkbenchReference["role"]),
                    }}
                >
                    <button type="button" className="wb-ref-role" aria-label={translateStudio("studioCopy.s44a29230cdb7", { p0: roleLabel(reference.role) })}>
                        {roleLabel(reference.role)}
                        <ChevronDown />
                    </button>
                </Dropdown>
            ) : null}
        </div>
    );
}

function hasDraggedFiles(event: DragEvent) {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
}

/** 一组素材（一个输入槽位或无槽位的参考区）：整行都可以拖入文件。 */
function ReferenceGroup({
    kind,
    items,
    limit,
    label,
    detail,
    onPick,
    onDrop,
    onOpenLibrary,
    onRemove,
    onRetry,
    onRoleChange,
}: {
    kind: WorkbenchKind;
    items: WorkbenchReference[];
    limit: number;
    label: string;
    detail: string;
    onPick: () => void;
    onDrop: (files: File[]) => void;
    onOpenLibrary: () => void;
    onRemove: (reference: WorkbenchReference) => void;
    onRetry?: (reference: WorkbenchReference) => void;
    onRoleChange: (reference: WorkbenchReference, role: WorkbenchReference["role"]) => void;
}) {
    const [dragging, setDragging] = useState(false);
    const full = items.length >= limit;
    return (
        <div
            className={cn("wb-ref-row", dragging && "is-dragging")}
            onDragOver={(event) => {
                if (full || !hasDraggedFiles(event)) return;
                event.preventDefault();
                setDragging(true);
            }}
            onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={(event) => {
                if (!hasDraggedFiles(event)) return;
                event.preventDefault();
                setDragging(false);
                if (!full) onDrop(Array.from(event.dataTransfer.files));
            }}
        >
            {items.map((reference) => (
                <ReferenceThumb key={reference.id} reference={reference} kind={kind} onRemove={() => onRemove(reference)} onRetry={onRetry ? () => onRetry(reference) : undefined} onRoleChange={(role) => onRoleChange(reference, role)} />
            ))}
            {full ? null : items.length ? (
                <Tooltip title={label}>
                    <button type="button" className="wb-ref-add" data-icon-only aria-label={label} onClick={onPick}>
                        <ImagePlus />
                    </button>
                </Tooltip>
            ) : (
                <button type="button" className="wb-drop" onClick={onPick}>
                    <span className="wb-drop-icon">
                        <ImagePlus />
                    </span>
                    <span className="wb-drop-copy">
                        <strong>{label}</strong>
                        <small>{detail}</small>
                    </span>
                </button>
            )}
            <button
                type="button"
                className="wb-ref-library"
                aria-label={translateStudio("studioCopy.sc76d0fc89f48")}
                title={full ? translateStudio("studioCopy.s0b41595b5348") : translateStudio("studioCopy.sc76d0fc89f48")}
                disabled={full}
                onClick={onOpenLibrary}
            >
                <FolderOpen />
                <small>{translateStudio("studioCopy.s89e906481e9f")}</small>
            </button>
        </div>
    );
}

export function ReferenceSection({
    kind,
    tool,
    references,
    unslottedLimit,
    onPick,
    onDropFiles,
    onOpenLibrary,
    onRemove,
    onRetry,
    onRoleChange,
    onClear,
}: {
    kind: WorkbenchKind;
    tool: WorkbenchTool | null;
    references: WorkbenchReference[];
    unslottedLimit: number;
    onPick: (slotKey?: string) => void;
    onDropFiles: (files: File[], slotKey?: string) => void;
    onOpenLibrary: (slotKey?: string) => void;
    onRemove: (reference: WorkbenchReference) => void;
    onRetry?: (reference: WorkbenchReference) => void;
    onRoleChange: (reference: WorkbenchReference, role: WorkbenchReference["role"]) => void;
    onClear: () => void;
}) {
    const slots = tool?.inputContract?.slots || [];
    const mediaHint = kind === "image" ? translateStudio("studioCopy.sbfd3dfb180eb") : translateStudio("studioCopy.s262d1205e7b7");
    const clearAction = references.length ? (
        <Button size="small" type="text" className="wb-text-action" onClick={onClear}>
            {translateStudio("studioCopy.s1ef3de06b32e")}
        </Button>
    ) : null;
    const renderGroup = (items: WorkbenchReference[], options: { slotKey?: string; limit: number; label: string; detail: string }) => (
        <ReferenceGroup
            kind={kind}
            items={items}
            limit={options.limit}
            label={options.label}
            detail={options.detail}
            onPick={() => onPick(options.slotKey)}
            onDrop={(files) => onDropFiles(files, options.slotKey)}
            onOpenLibrary={() => onOpenLibrary(options.slotKey)}
            onRemove={onRemove}
            onRetry={onRetry}
            onRoleChange={onRoleChange}
        />
    );
    if (!slots.length) {
        if (unslottedLimit <= 0) {
            return (
                <ComposerSection title={kind === "image" ? translateStudio("studioCopy.s95ac7db7cd68") : translateStudio("studioCopy.s2ce6edaf49f2")} hint={translateStudio("studioCopy.s1b0a857916de")}>
                    <p className="wb-muted-note">{translateStudio("studioCopy.s22e5090f8aa5")}</p>
                </ComposerSection>
            );
        }
        return (
            <ComposerSection title={kind === "image" ? translateStudio("studioCopy.s95ac7db7cd68") : translateStudio("studioCopy.s2ce6edaf49f2")} hint={`${references.length} / ${unslottedLimit} · ${mediaHint}`} aside={clearAction}>
                {renderGroup(references, {
                    limit: unslottedLimit,
                    label: kind === "image" ? translateStudio("studioCopy.s1c8aa376972e") : translateStudio("studioCopy.s92d1ce77d724"),
                    detail: kind === "image" ? translateStudio("studioCopy.s548e1cb5f297") : translateStudio("studioCopy.s9089647f1d3d"),
                })}
            </ComposerSection>
        );
    }
    return (
        <ComposerSection title={translateStudio("studioCopy.s95ac7db7cd68")} hint={mediaHint} aside={clearAction}>
            <div className="wb-slot-list">
                {slots.map((slot) => {
                    const items = references.filter((reference) => reference.slotKey === slot.key);
                    const required = slot.required || slot.minCount > 0;
                    const missing = required && !items.some((item) => item.resourceId && !item.uploading && !item.error);
                    return (
                        <div key={slot.key} className={cn("wb-slot", missing && "is-missing")}>
                            <div className="wb-slot-head">
                                <strong>{studioDisplayText(slot.name) || translateStudio("studioCopy.s2ce6edaf49f2")}</strong>
                                <span className={cn("wb-badge", required && "is-required")}>{required ? translateStudio("studioCopy.s11da9dc44285") : translateStudio("studioCopy.s537352400c49")}</span>
                                <small>
                                    {items.length} / {slot.maxCount}
                                </small>
                            </div>
                            {renderGroup(items, {
                                slotKey: slot.key,
                                limit: slot.maxCount,
                                label: translateStudio("studioCopy.se8cade180dc9", { p0: studioDisplayText(slot.name) || translateStudio("studioCopy.s9af69965f173") }),
                                detail: slotRequirementText(slot),
                            })}
                        </div>
                    );
                })}
            </div>
        </ComposerSection>
    );
}

export function PromptSection({
    kind,
    tool,
    preset,
    prompt,
    maxChars,
    inspirations,
    editor,
    onChoosePreset,
    onTogglePhrase,
    onClear,
}: {
    kind: WorkbenchKind;
    tool: WorkbenchTool | null;
    preset: WorkbenchPromptPreset | null;
    prompt: string;
    maxChars: number;
    inspirations: InspirationGroup[];
    editor: ReactNode;
    onChoosePreset: (preset: WorkbenchPromptPreset) => void;
    onTogglePhrase: (phrase: string) => void;
    onClear: () => void;
}) {
    const [group, setGroup] = useState(inspirations[0]?.key || "");
    const activeGroup = inspirations.find((item) => item.key === group) || inspirations[0];
    return (
        <ComposerSection
            title={translateStudio("studioCopy.se85f0c1ba153")}
            hint={kind === "image" ? translateStudio("studioCopy.safdaf634ce36") : translateStudio("studioCopy.s4cb44f986814")}
            aside={
                prompt ? (
                    <Button size="small" type="text" className="wb-text-action" onClick={onClear}>
                        {translateStudio("studioCopy.s1ef3de06b32e")}
                    </Button>
                ) : null
            }
        >
            {tool?.presets.length ? (
                <div className="wb-preset-row" role="group" aria-label={translateStudio("studioCopy.sdd8f72a04403")}>
                    {tool.presets.slice(0, 5).map((item) => (
                        <button key={item.id} type="button" className="wb-preset" aria-pressed={preset?.id === item.id} title={studioDisplayText(item.summary || item.name)} onClick={() => onChoosePreset(item)}>
                            {preset?.id === item.id ? <Check /> : null}
                            <span>{studioDisplayText(item.name)}</span>
                        </button>
                    ))}
                </div>
            ) : null}
            <div className="wb-prompt">
                {editor}
                <div className="wb-prompt-meta">
                    <span className={cn(prompt.length > maxChars * 0.9 && "is-warning")}>
                        {prompt.length.toLocaleString("zh-CN")} / {maxChars.toLocaleString("zh-CN")}
                    </span>
                    <span>{translateStudio("studioCopy.se7010dd88b67")}</span>
                </div>
            </div>
            {activeGroup ? (
                <div className="wb-inspire">
                    <div className="wb-inspire-tabs" role="tablist" aria-label={translateStudio("studioCopy.sf4d9a9a73034")}>
                        {inspirations.map((item) => (
                            <button key={item.key} type="button" role="tab" aria-selected={item.key === activeGroup.key} className={item.key === activeGroup.key ? "is-active" : ""} onClick={() => setGroup(item.key)}>
                                {studioDisplayText(item.label)}
                            </button>
                        ))}
                    </div>
                    <div className="wb-inspire-chips" role="group" aria-label={translateStudio("studioCopy.s31c011ab5b21", { p0: studioDisplayText(activeGroup.label) })}>
                        {activeGroup.phrases.map((phrase) => {
                            const active = promptHasPhrase(prompt, studioDisplayText(phrase));
                            return (
                                <button key={phrase} type="button" className="wb-chip is-soft" aria-pressed={active} onClick={() => onTogglePhrase(studioDisplayText(phrase))}>
                                    {active ? <Check /> : null}
                                    {studioDisplayText(phrase)}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ) : null}
        </ComposerSection>
    );
}

export function ChoiceChips({
    label,
    value,
    options,
    onChange,
    columns,
}: {
    label: string;
    value: string;
    options: Array<{ value: string; label: string; caption?: string; title?: string; ratio?: number }>;
    onChange: (value: string) => void;
    columns?: number;
}) {
    if (options.length > 8) {
        return (
            <label className="wb-field">
                <span className="wb-field-label">{label}</span>
                <Select aria-label={label} value={value} onChange={onChange} options={options.map((option) => ({ value: option.value, label: option.caption ? `${option.label} · ${option.caption}` : option.label }))} />
            </label>
        );
    }
    return (
        <div className="wb-field">
            <span className="wb-field-label">{label}</span>
            <div className={cn("wb-choice-grid", options.some((option) => option.caption) && "has-caption")} role="radiogroup" aria-label={label} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
                {options.map((option) => (
                    <button key={option.value} type="button" role="radio" aria-checked={value === option.value} className={cn("wb-choice", value === option.value && "is-active")} title={option.title} onClick={() => onChange(option.value)}>
                        {option.ratio ? <RatioIcon ratio={option.ratio} /> : null}
                        <span>{option.label}</span>
                        {option.caption ? <small>{option.caption}</small> : null}
                    </button>
                ))}
            </div>
        </div>
    );
}

function RatioIcon({ ratio }: { ratio: number }) {
    const width = 18 * Math.min(1, ratio);
    const height = 18 * Math.min(1, 1 / ratio);
    return <span className="wb-ratio-icon" style={{ width, height }} aria-hidden />;
}

export function videoRatioOptions(ratios: string[]) {
    return ratios.map((value) => {
        const usage = workbenchRatioUsage("video", value);
        const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value.trim());
        return {
            value,
            label: value === "adaptive" ? translateStudio("studioCopy.s8f1f75950e38") : value,
            ...(usage ? { caption: studioDisplayText(usage.label), title: studioDisplayText(usage.title) } : {}),
            ...(match ? { ratio: Number(match[1]) / Number(match[2]) } : {}),
        };
    });
}

export function SwitchRow({ items }: { items: Array<{ key: string; label: string; detail?: string; checked: boolean; onChange: (checked: boolean) => void }> }) {
    if (!items.length) return null;
    return (
        <div className="wb-switches">
            {items.map((item) => (
                <label key={item.key} className="wb-switch">
                    <span>
                        <strong>{studioDisplayText(item.label)}</strong>
                        {item.detail ? <small>{item.detail}</small> : null}
                    </span>
                    <Switch size="small" checked={item.checked} onChange={item.onChange} />
                </label>
            ))}
        </div>
    );
}

/** 生成数量沿用全站“[1][2][3][4▲▼]”四格规范：前三格直选，第四格为可输入的微调框。 */
export function CountStepper({ kind, value, max, onChange }: { kind: WorkbenchKind; value: number; max: number; onChange: (value: number) => void }) {
    const limit = Math.max(1, max);
    const current = Math.min(limit, Math.max(1, Math.floor(value) || 1));
    const unit = kind === "image" ? translateStudio("studioCopy.sf56a049fcc23") : translateStudio("studio.videoUnit");
    const stepperActive = current >= 4;
    const [draft, setDraft] = useState(String(Math.max(4, current)));
    useEffect(() => {
        if (current >= 4) setDraft(String(current));
    }, [current]);
    const commit = (next: number) => {
        const clamped = Math.min(limit, Math.max(1, Math.floor(next) || 1));
        setDraft(String(Math.max(4, clamped)));
        onChange(clamped);
    };
    const base = stepperActive ? current : Number(draft) || 4;
    return (
        <div className="wb-count" role="group" aria-label={translateStudio("studioCopy.sadcba0535ac1", { p0: limit, p1: unit })}>
            {Array.from({ length: Math.min(3, limit) }, (_, index) => index + 1).map((item) => (
                <button key={item} type="button" className={cn("wb-count-cell", current === item && "is-active")} aria-pressed={current === item} onClick={() => onChange(item)}>
                    {item}
                </button>
            ))}
            {limit >= 4 ? (
                <div className={cn("wb-count-cell wb-count-stepper", stepperActive && "is-active")} onClick={() => !stepperActive && commit(base)}>
                    <input
                        type="text"
                        inputMode="numeric"
                        aria-label={translateStudio("studioCopy.sdff816e363fb", { p0: limit, p1: unit })}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 2))}
                        onFocus={(event) => {
                            event.currentTarget.select();
                            if (!stepperActive) commit(base);
                        }}
                        onBlur={() => commit(Number(draft) || 4)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                                event.preventDefault();
                                commit(base + (event.key === "ArrowUp" ? 1 : -1));
                            }
                        }}
                    />
                    <span className="wb-count-steps">
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-label={translateStudio("studio.addOutput")}
                            disabled={stepperActive && current >= limit}
                            onClick={(event) => {
                                event.stopPropagation();
                                commit(base + 1);
                            }}
                        >
                            <ChevronUp />
                        </button>
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-label={translateStudio("studio.removeOutput")}
                            disabled={stepperActive && current <= 1}
                            onClick={(event) => {
                                event.stopPropagation();
                                commit(base - 1);
                            }}
                        >
                            <ChevronDown />
                        </button>
                    </span>
                </div>
            ) : null}
        </div>
    );
}

export function ComposerFooter({
    kind,
    count,
    taskCount,
    estimate,
    estimateDetail,
    busy,
    disabledReason,
    onSubmit,
}: {
    kind: WorkbenchKind;
    count: number;
    taskCount: number;
    estimate: string;
    estimateDetail?: string;
    busy: boolean;
    disabledReason?: string;
    onSubmit: () => void;
}) {
    const unit = kind === "image" ? translateStudio("studioCopy.sf56a049fcc23") : translateStudio("studio.videoUnit");
    const label = count > 1 ? translateStudio("studioCopy.sf07a0154a6e8", { p0: count, p1: unit }) : kind === "image" ? translateStudio("studioCopy.s71c9cf3da9ea") : translateStudio("studioCopy.s56e56614fed0");
    const button = (
        <Button className="wb-submit" type="primary" size="large" loading={busy} disabled={Boolean(disabledReason)} onClick={onSubmit}>
            <ArrowUp />
            <span>{label}</span>
        </Button>
    );
    return (
        <footer className="wb-footer">
            <div className="wb-estimate" aria-live="polite">
                <strong>{estimate || `${count} ${unit}`}</strong>
                <span>
                    <LayoutGrid />
                    {estimate ? `${translateStudio(kind === "image" ? "studio.imageCount" : "studio.videoCount", { count })} · ` : ""}
                    {translateStudio("studio.workbenchTaskCount", { count: taskCount })}
                    {estimateDetail ? ` · ${estimateDetail}` : ""}
                </span>
            </div>
            {disabledReason ? (
                <Tooltip title={disabledReason}>
                    <span className="wb-submit-wrap">{button}</span>
                </Tooltip>
            ) : (
                button
            )}
        </footer>
    );
}
