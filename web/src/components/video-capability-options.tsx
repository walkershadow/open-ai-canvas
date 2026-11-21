import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { Checkbox, Input } from "antd";
import { Plus, Star, X } from "lucide-react";
import { videoProfileForOperation, type VideoCapabilityConfig } from "@/lib/model-capabilities";
import type { VideoOutputLimit } from "@/lib/model-protocols";
import { formatVideoResolutionLabel, VIDEO_RESOLUTION_CAPABILITY_OPTIONS } from "@/lib/video-generation-options";
import { ModelCapabilityPreview } from "./model-capability-preview";
import { VideoProfileControls } from "./video-settings-panel";

const ratios = ["adaptive", "16:9", "4:3", "1:1", "3:4", "9:16", "21:9"];

const inputRoleLabels: Record<string, string> = {
    first_frame: translateStudio("studioCopy.s0eee51419641"),
    middle_frame: translateStudio("studioCopy.sbff377384ce4"),
    last_frame: translateStudio("studioCopy.s8a07f2e0a84c"),
    refer_image: translateStudio("studioCopy.se8a1ec993427"),
    feature_video: translateStudio("studioCopy.s8fbd715b020f"),
    base_video: translateStudio("studioCopy.s18dc1396316c"),
    element: translateStudio("studioCopy.sd6a7576b7962"),
    voice: translateStudio("studioCopy.sf32bd1f97d29"),
    reference_audio: translateStudio("studioCopy.s244b7fda3072"),
};

const operationLabels = new Map([
    ["text_to_video", translateStudio("studioCopy.s0ea604fc4a26")],
    ["image_to_video", translateStudio("studioCopy.s840231c9f408")],
    ["reference_to_video", translateStudio("studioCopy.s885f1a3a47c7")],
    ["audio_to_video", translateStudio("studioCopy.sce8c82b6b325")],
    ["extend", translateStudio("studioCopy.s6042c5e9e4e0")],
    ["inpaint", translateStudio("studioCopy.sa8785a41828d")],
    ["replace_element", translateStudio("studioCopy.s4189fcea4294")],
    ["camera_motion", translateStudio("studioCopy.sd3b5668bea7a")],
    ["style_transfer", translateStudio("studioCopy.s1eb36e02abf9")],
    ["enhance", translateStudio("studioCopy.sbf0717cb9ef8")],
    ["depth", translateStudio("studioCopy.sfa6e33ce696b")],
]);

export function VideoOperationOptions({ profile, suggested, disabled, update }: { profile: VideoCapabilityConfig; suggested?: string[]; disabled: boolean; update: (patch: Partial<VideoCapabilityConfig>) => void }) {
    const [expanded, setExpanded] = useState(false);
    const offered = profile.modeLimits ? Object.keys(profile.modeLimits) : suggested && !expanded ? suggested : operationLabels.keys();
    const options = new Set([...offered, ...profile.operations]);
    return (
        <fieldset disabled={disabled} className="min-w-0">
            <legend className="mb-2 text-sm font-semibold">{translateStudio("studioCopy.s5b4d3a70ca6e")}</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-1.5">
                {Array.from(options, (operation) => {
                    const label = operationLabels.get(operation) ?? operation;
                    const checked = profile.operations.includes(operation);
                    const unsupported = Boolean(profile.modeLimits && !Object.hasOwn(profile.modeLimits, operation));
                    const mode = profile.modeLimits?.[operation];
                    const isDefault = profile.defaultOperation === operation;
                    const last = checked && profile.operations.length === 1;
                    return (
                        <div key={operation} className={`flex min-w-0 flex-wrap content-start items-center gap-x-1 rounded-md border px-2 ${checked ? "border-foreground/25 bg-muted/40" : "border-border"}`}>
                            <Checkbox
                                className="min-h-8 min-w-0 flex-1 text-sm"
                                checked={checked}
                                disabled={disabled || last}
                                title={last ? translateStudio("studioCopy.s7c4f8858649b") : undefined}
                                onChange={(event) => {
                                    const operations = event.target.checked ? [...profile.operations, operation] : profile.operations.filter((item) => item !== operation);
                                    update({ operations, defaultOperation: operations.includes(profile.defaultOperation) ? profile.defaultOperation : operations[0] });
                                }}
                            >
                                <span className="break-words">
                                    {label}
                                    {unsupported && translateStudio("studioCopy.s461a2098b1e5")}
                                </span>
                            </Checkbox>
                            {checked && !unsupported && (
                                <button
                                    type="button"
                                    className="shrink-0 rounded-sm p-1 focus-visible:ring-2"
                                    aria-label={translateStudio("studioCopy.s74f251873af6", { p0: label })}
                                    aria-pressed={isDefault}
                                    title={isDefault ? translateStudio("studioCopy.s6aaa3c0c8067", { p0: label }) : translateStudio("studioCopy.s74f251873af6", { p0: label })}
                                    onClick={() => !isDefault && update({ defaultOperation: operation })}
                                >
                                    <Star size={14} className={isDefault ? "fill-current text-[var(--control-selected-fg)]" : "text-muted-foreground"} />
                                </button>
                            )}
                            {mode?.inputRoles && (
                                <span className="w-full pb-2 text-xs leading-relaxed text-muted-foreground">
                                    {mode.inputRoles.length ? mode.inputRoles.map((role) => inputRoleLabels[role] ?? role).join("、") : translateStudio("studioCopy.s558b80b04b52")}
                                    {mode.maxImages === 1 ? translateStudio("studioCopy.s569c0d936c64") : ""}
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
            {suggested && !profile.modeLimits && (
                <button type="button" className="mt-2 text-xs text-muted-foreground underline underline-offset-2 focus-visible:ring-2" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                    {expanded ? translateStudio("studioCopy.sfeeb01a67fe6") : translateStudio("studioCopy.s69bfa2959056")}
                </button>
            )}
        </fieldset>
    );
}

function OptionSet({
    label,
    name,
    values,
    selected,
    suggestions,
    choices,
    allowedSeconds,
    disabled,
    onChange,
}: {
    label: string;
    name: string;
    values: string[];
    selected: string;
    suggestions: string[];
    choices?: string[];
    allowedSeconds?: VideoOutputLimit;
    disabled: boolean;
    onChange: (values: string[], selected: string) => void;
}) {
    const [draft, setDraft] = useState("");
    const format = (value: string) => (name === "resolution" ? formatVideoResolutionLabel(value) : value === "adaptive" ? translateStudio("studioCopy.s8f1f75950e38") : value);
    const supported = (value: string) => (!choices || choices.includes(value)) && (!allowedSeconds || (Number(value) >= allowedSeconds.minSeconds && Number(value) <= allowedSeconds.maxSeconds));
    const canAdd = (value: string) => Boolean(value && supported(value) && !values.some((item) => item.toLowerCase() === value.toLowerCase()) && (name !== "duration" || (/^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)))));
    const add = (value: string) => {
        value = value.trim();
        if (!canAdd(value)) return;
        onChange([...values, value], selected || value);
        setDraft("");
    };
    return (
        <fieldset className="min-w-0 space-y-2" disabled={disabled}>
            <legend className="text-sm font-medium">
                {label} <code className="text-xs text-muted-foreground">{name}</code>
            </legend>
            <div className="flex flex-wrap gap-1.5">
                {values.map((value) => (
                    <span key={value} className={`inline-flex items-center rounded-md border ${selected === value ? "border-foreground/50 bg-muted" : "border-border"}`}>
                        <button
                            type="button"
                            className="flex min-h-7 items-center gap-1 px-2 text-sm focus-visible:ring-2"
                            aria-label={translateStudio("studioCopy.s4e09c517c88c", { p0: label, p1: value })}
                            title={translateStudio("studioCopy.sf721be2028f9", { p0: value })}
                            aria-pressed={selected === value}
                            disabled={!supported(value)}
                            onClick={() => onChange(values, value)}
                        >
                            <Star size={14} className={selected === value ? "fill-current text-[var(--control-selected-fg)]" : "text-muted-foreground"} />
                            {format(value)}
                            {!supported(value) && translateStudio("studioCopy.s461a2098b1e5")}
                        </button>
                        <button
                            type="button"
                            className="px-1 py-1 text-muted-foreground focus-visible:ring-2"
                            aria-label={translateStudio("studioCopy.sd728e48ab12a", { p0: label, p1: value })}
                            title={translateStudio("studioCopy.sa02d3171f7fe", { p0: value })}
                            onClick={() => {
                                const remaining = values.filter((item) => item !== value);
                                onChange(remaining, selected === value ? remaining[0] || "" : selected);
                            }}
                        >
                            <X size={14} />
                        </button>
                    </span>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
                {!choices && (
                    <>
                        <Input
                            size="small"
                            className="max-w-36"
                            aria-label={translateStudio("studioCopy.s12e16b890d31", { p0: label })}
                            placeholder={translateStudio("studioCopy.secd298d53e40")}
                            value={draft}
                            disabled={disabled}
                            onChange={(event) => setDraft(event.target.value)}
                            onPressEnter={(event) => {
                                event.preventDefault();
                                if (!event.nativeEvent.isComposing) add(draft);
                            }}
                        />
                        <button
                            type="button"
                            className="p-1 focus-visible:ring-2"
                            aria-label={translateStudio("studioCopy.s189755996bd2", { p0: label })}
                            title={translateStudio("studioCopy.s189755996bd2", { p0: label })}
                            disabled={disabled || !canAdd(draft.trim())}
                            onClick={() => add(draft)}
                        >
                            <Plus size={15} />
                        </button>
                    </>
                )}
                {(choices ?? suggestions).filter(canAdd).map((value) => (
                    <button
                        key={value}
                        type="button"
                        className="flex items-center gap-0.5 px-1 py-0.5 text-xs text-muted-foreground focus-visible:ring-2"
                        aria-label={translateStudio("studioCopy.s8eea42a450e5", { p0: label, p1: value })}
                        onClick={() => add(value)}
                    >
                        <Plus size={12} />
                        {format(value)}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

export function VideoDurationOptions({ duration, output, disabled, update }: { duration: VideoCapabilityConfig["duration"]; output?: VideoOutputLimit; disabled: boolean; update: (patch: Partial<VideoCapabilityConfig["duration"]>) => void }) {
    return (
        <OptionSet
            label={translateStudio("studioCopy.s3b166e4e1918")}
            name="duration"
            values={duration.values?.map(String) ?? []}
            selected={duration.values?.length ? String(duration.default) : ""}
            suggestions={[]}
            allowedSeconds={output}
            disabled={disabled}
            onChange={(values, selected) => update({ values: values.map(Number), default: Number(selected) })}
        />
    );
}

export function VideoCapabilityOptions({
    profile,
    preset,
    output,
    disabled,
    update,
}: {
    profile: VideoCapabilityConfig;
    preset?: VideoCapabilityConfig;
    output?: VideoOutputLimit;
    disabled: boolean;
    update: (patch: Partial<VideoCapabilityConfig>) => void;
}) {
    const allowedRatios = profile.modeLimits && [...new Set(Object.values(profile.modeLimits).flatMap((limit) => limit.ratios))];
    return (
        <div className="grid gap-4 divide-y divide-border rounded-lg border border-border p-4 [&>fieldset+fieldset]:pt-4">
            <OptionSet
                label={translateStudio("studioCopy.s983680630ec2")}
                name="aspect_ratio"
                values={profile.ratios}
                selected={profile.defaultRatio}
                suggestions={preset?.ratios ?? ratios}
                choices={allowedRatios}
                disabled={disabled}
                onChange={(ratios, defaultRatio) => update({ ratios, defaultRatio })}
            />
            <OptionSet
                label={translateStudio("studioCopy.s248a33b7b353")}
                name="resolution"
                values={profile.resolutions}
                selected={profile.defaultResolution}
                suggestions={preset?.resolutions ?? VIDEO_RESOLUTION_CAPABILITY_OPTIONS}
                choices={output?.resolutions}
                disabled={disabled}
                onChange={(resolutions, defaultResolution) => update({ resolutions, defaultResolution })}
            />
        </div>
    );
}

export function VideoCapabilityPreview({ profile, model, protocol }: { profile: VideoCapabilityConfig; model: string; protocol?: string }) {
    const preview = videoProfileForOperation(profile);
    return (
        <ModelCapabilityPreview capability="video" model={model} detail={profile.defaultOperation ? translateStudio("studioCopy.sa4c587b6e3da", { p0: operationLabels.get(profile.defaultOperation) ?? profile.defaultOperation }) : undefined}>
            {(theme) => (
                <VideoProfileControls
                    profile={preview}
                    protocol={protocol}
                    config={{ size: preview.defaultRatio, vquality: preview.defaultResolution, videoSeconds: String(preview.duration.default) }}
                    theme={theme}
                    className="space-y-3"
                    onConfigChange={() => {}}
                />
            )}
        </ModelCapabilityPreview>
    );
}
