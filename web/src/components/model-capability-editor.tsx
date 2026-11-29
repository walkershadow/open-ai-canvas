import { translate as translateStudio } from "@/i18n";
import { ImageSizePresetsEditor } from "./image-size-presets-editor";
import { imageSizeConfigWithPresets, imageSizePresets } from "@/lib/image-size-presets";
import { Input, InputNumber } from "antd";
import { Switch } from "@/components/ui/base/switch";
import { Checkbox } from "@/components/ui/base/checkbox";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import type { ReactNode } from "react";
import {
    THINKING_LEVELS,
    THINKING_LEVEL_LABELS,
    THINKING_PRESETS,
    thinkingLevelsFor,
    thinkingPresetConfig,
    withThinkingLevels,
    type TextThinkingConfig,
    type ThinkingLevel,
    type ThinkingMode,
    type ThinkingSwitchKind,
    type ThinkingIntensityKind,
} from "@/lib/text-thinking";

import {
    DEFAULT_VIDEO_PROCESSING_MAX_SOURCE_SECONDS,
    MEDIAKIT_DEPTH_MAX_SOURCE_SECONDS,
    defaultImageCapabilityConfig,
    defaultModelCapabilityConfig,
    normalizeModelCapabilityConfig,
    officialVideoCapabilityPreset,
    type ImageCapabilityConfig,
    type ImageResponseFormat,
    type ModelCapabilityConfig,
    type TextCapabilityConfig,
    type VideoCapabilityConfig,
} from "@/lib/model-capabilities";
import type { ModelProtocol, ModelProtocolDefinition, ModelProtocolWorkflow } from "@/lib/model-protocols";
import { ImageParameterChoices, ImageParameterSchemaEditor, ImageParameterSizeEditor } from "@/components/image-parameter-fields";
import { updateImageParameterSchema, resolveImageParameters, type ImageParameter } from "@/lib/image-parameters";
import { cleanVideoScreenSpecValues, findProtocolWorkflow, resolveWorkflowVideoScreenSpec, updateWorkflowVideoScreenSpec } from "@/lib/video-screen-specs";
import { VideoCapabilityOptions, VideoCapabilityPreview, VideoDurationOptions, VideoOperationOptions } from "./video-capability-options";
import { ModelCapabilityPreview } from "./model-capability-preview";
import { ImageProfileControls } from "./image-settings-panel";
import { Select } from "@/components/ui/base/select";

function ImageSizeHelp() {
    return <p className="text-[var(--fs-label)] leading-relaxed text-foreground/60">{translateStudio("studioCopy.sc2cbbf8cb4d5")}</p>;
}

type Props = {
    value?: ModelCapabilityConfig;
    onChange?: (value: ModelCapabilityConfig) => void;
    protocol?: ModelProtocol;
    definition?: ModelProtocolDefinition;
    capability?: "text" | "image" | "video";
    model?: string;
    workflows?: ModelProtocolWorkflow[];
    imageParameters?: ImageParameter[];
    disabled?: boolean;
    templateEditing?: boolean;
    section?: "all" | "protocol" | "references";
};

export function ModelCapabilityEditor({ value, onChange, protocol, definition, capability = "video", model = "", workflows = [], imageParameters, disabled = false, templateEditing = false, section = "all" }: Props) {
    if (capability === "text") {
        return <TextCapabilityEditor value={value} onChange={onChange} protocol={protocol} disabled={disabled} section={section} />;
    }
    if (capability === "image") {
        return <ImageCapabilityEditor value={value} onChange={onChange} protocol={protocol} model={model} imageParameters={imageParameters} disabled={disabled} templateEditing={templateEditing} section={section} />;
    }
    const workflow = findProtocolWorkflow(workflows, protocol, model);
    const storedProfile = normalizeModelCapabilityConfig(value || defaultModelCapabilityConfig(protocol, model)).video!;
    const autoDL = protocol === "autodl-comfyui";
    const profile = autoDL ? resolveWorkflowVideoScreenSpec(storedProfile, workflow) : definition ? { ...storedProfile, modeLimits: definition.videoModes?.[model.trim()] } : storedProfile;
    const output = definition?.videoOutputs?.[model.trim()];
    const modes = Object.values(profile.modeLimits ?? {});
    const supportsAudioInput = !modes.length || modes.some((mode) => !mode.inputRoles || mode.inputRoles.includes("reference_audio"));
    const minSeconds = output?.minSeconds ?? 1;
    const maxSeconds = output?.maxSeconds;
    const update = (patch: Partial<VideoCapabilityConfig>) => onChange?.({ version: 1, video: { ...profile, ...patch } });
    const updateReferences = (patch: Partial<VideoCapabilityConfig["references"]>) => update({ references: { ...profile.references, ...patch } });
    const updateDuration = (patch: Partial<VideoCapabilityConfig["duration"]>) => update({ duration: { ...profile.duration, ...patch } });
    const fixedDurationFields = <VideoDurationOptions duration={profile.duration} output={output} disabled={disabled} update={updateDuration} />;
    const preset = model.trim() ? officialVideoCapabilityPreset(protocol, model, definition) : undefined;
    const operationFields = <VideoOperationOptions profile={profile} suggested={preset?.operations} disabled={disabled} update={update} />;
    const applyPreset =
        preset && !disabled ? (
            <button type="button" className="text-xs font-medium underline underline-offset-2 focus-visible:ring-2" onClick={() => onChange?.({ ...value, version: 1, video: preset })}>
                {translateStudio("studioCopy.s63c73c4730f4")} {model} {translateStudio("studioCopy.s169564264418")}
            </button>
        ) : null;
    const autoDLSpecFields = <AutoDLScreenSpecFields profile={profile} workflow={workflow} disabled={disabled} onChange={(video) => onChange?.({ version: 1, video })} />;
    const screenFields = autoDL ? autoDLSpecFields : <VideoCapabilityOptions profile={profile} preset={preset} output={output} disabled={disabled} update={update} />;
    const outputFields = (
        <div className="grid gap-3 sm:grid-cols-2">
            {output?.generateAudio !== false || profile.generateAudio.supported ? (
                <BooleanField
                    label={output?.generateAudio === false ? translateStudio("studioCopy.s4d75dd2d837a") : translateStudio("studioCopy.sf1037c591a9e")}
                    value={profile.generateAudio}
                    disabled={disabled}
                    onChange={(generateAudio) => update({ generateAudio })}
                />
            ) : (
                <p className="self-center text-sm text-muted-foreground">{translateStudio("studioCopy.s40e93864aa08")}</p>
            )}
            <BooleanField label={translateStudio("studioCopy.saa9f217c8186")} value={profile.watermark} disabled={disabled} onChange={(watermark) => update({ watermark })} />
        </div>
    );
    // 视频处理模型（画质增强等）：帧率策略与源视频时长上限；生成模型不显示。
    const processing = profile.processing;
    const depthProcessing = profile.defaultOperation === "depth";
    const maxProcessingSeconds = depthProcessing ? MEDIAKIT_DEPTH_MAX_SOURCE_SECONDS : DEFAULT_VIDEO_PROCESSING_MAX_SOURCE_SECONDS;
    const processingFields = processing ? (
        <div className="grid gap-3 sm:grid-cols-2">
            {depthProcessing ? (
                <p className="text-sm text-muted-foreground">{translateStudio("studioCopy.s76fd5c948419")}</p>
            ) : (
                <Field label={translateStudio("studioCopy.s00768bad63b0")}>
                    <Select
                        className="w-full"
                        disabled={disabled}
                        value={processing.fpsPolicy}
                        options={[
                            { label: translateStudio("studioCopy.s14f81833552d"), value: "keep_source" },
                            { label: translateStudio("studioCopy.sb685f95e4e83"), value: "user_select" },
                        ]}
                        onChange={(fpsPolicy) =>
                            update({ processing: fpsPolicy === "user_select" ? { ...processing, fpsPolicy, fpsOptions: processing.fpsOptions?.length ? processing.fpsOptions : [30, 60] } : { fpsPolicy, maxSourceSeconds: processing.maxSourceSeconds } })
                        }
                    />
                </Field>
            )}
            {processing.fpsPolicy === "user_select" ? (
                <Field label={translateStudio("studioCopy.s041b946febac")}>
                    <Input
                        disabled={disabled}
                        value={(processing.fpsOptions || []).join(",")}
                        placeholder={translateStudio("studioCopy.s13a1888d60b6")}
                        onChange={(event) => update({ processing: { ...processing, fpsOptions: parseIntegerList(event.target.value) } })}
                    />
                </Field>
            ) : null}
            <NumberField
                label={translateStudio("studioCopy.sb2680c36807a", { p0: maxProcessingSeconds })}
                value={processing.maxSourceSeconds || maxProcessingSeconds}
                min={1}
                max={maxProcessingSeconds}
                disabled={disabled}
                onChange={(value) => update({ processing: { ...processing, maxSourceSeconds: value || maxProcessingSeconds } })}
            />
        </div>
    ) : null;

    if (section === "references") {
        return (
            <div className="admin-capability-reference-editor">
                <div className="admin-capability-reference-grid">
                    <ReferenceCard title={translateStudio("studioCopy.s90a1cb9a0997")} description={translateStudio("studioCopy.s3d0958169670")}>
                        <NumberField
                            label={translateStudio("studioCopy.sbf766d7a017c")}
                            value={profile.references.minImages}
                            min={0}
                            max={profile.references.maxImages}
                            disabled={disabled}
                            onChange={(value) => updateReferences({ minImages: value || 0 })}
                        />
                        <NumberField
                            label={translateStudio("studioCopy.s0767b5e62011")}
                            value={profile.references.maxImages}
                            min={0}
                            disabled={disabled}
                            onChange={(value) => {
                                const maxImages = value || 0;
                                updateReferences({ maxImages, minImages: Math.min(profile.references.minImages, maxImages) });
                            }}
                        />
                        <NumberField label={translateStudio("studioCopy.s5bfbbddabcd4")} value={bytesToMB(profile.references.maxImageBytes)} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxImageBytes: mbToBytes(value) })} />
                    </ReferenceCard>
                    <ReferenceCard
                        title={translateStudio("studioCopy.s7f8063736cf4")}
                        description={supportsAudioInput ? translateStudio("studioCopy.sb449046d5f4f") : modes.some((mode) => mode.inputRoles?.includes("voice")) ? translateStudio("studioCopy.s85a69e99e019") : translateStudio("studioCopy.s02cb8f56ecef")}
                    >
                        {supportsAudioInput || profile.references.maxAudios > 0 ? (
                            <>
                                <NumberField label={translateStudio("studioCopy.s05282a7dd2af")} value={profile.references.maxAudios} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxAudios: value || 0 })} />
                                <NumberField label={translateStudio("studioCopy.s7e6421d49753")} value={bytesToMB(profile.references.maxAudioBytes)} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxAudioBytes: mbToBytes(value) })} />
                                <NumberField
                                    label={translateStudio("studio.totalReferenceAudioSeconds")}
                                    value={profile.references.maxTotalAudioDurationSeconds ?? 0}
                                    min={0}
                                    disabled={disabled}
                                    onChange={(value) => updateReferences({ maxTotalAudioDurationSeconds: value ?? 0 })}
                                />
                            </>
                        ) : null}
                    </ReferenceCard>
                    <ReferenceCard title={translateStudio("studioCopy.sf41a0fc8cb79")} description={translateStudio("studioCopy.se35f0be081db")}>
                        <NumberField label={translateStudio("studioCopy.sdbe5dfd81aa1")} value={profile.references.maxVideos} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxVideos: value || 0 })} />
                        <NumberField label={translateStudio("studioCopy.s9d43d70bd28d")} value={bytesToMB(profile.references.maxVideoBytes)} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxVideoBytes: mbToBytes(value) })} />
                        <NumberField
                            label={translateStudio("studio.totalReferenceVideoSeconds")}
                            value={profile.references.maxTotalVideoDurationSeconds ?? 0}
                            min={0}
                            disabled={disabled}
                            onChange={(value) => updateReferences({ maxTotalVideoDurationSeconds: value ?? 0 })}
                        />
                    </ReferenceCard>
                    <ReferenceCard title={translateStudio("studioCopy.sbaba2dff96dd")} description={translateStudio("studioCopy.s2a6c7568baa2")}>
                        <NumberField label={translateStudio("studioCopy.sd2d4b0d990d2")} value={profile.references.promptMaxChars} min={1} disabled={disabled} onChange={(value) => updateReferences({ promptMaxChars: value || 1 })} />
                    </ReferenceCard>
                </div>
            </div>
        );
    }

    if (section === "protocol") {
        return (
            <div className={!autoDL && !processing ? "grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,3fr)_minmax(260px,2fr)]" : "min-w-0"}>
                <div className="grid min-w-0 gap-4">
                    {operationFields}
                    <section aria-label={translateStudio("studioCopy.sa4dfb67e0246")} className="min-w-0 space-y-3 border-t border-border pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">{translateStudio("studioCopy.sa4dfb67e0246")}</h3>
                            {applyPreset}
                        </div>
                        {screenFields}
                    </section>
                    <section className="grid min-w-0 gap-3 border-t border-border pt-4" aria-label={translateStudio("studioCopy.s271665640dc3")}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">
                                {translateStudio("studioCopy.s271665640dc3")} <code className="ml-1 font-normal text-foreground/55">duration</code>
                            </h3>
                            <SegmentedControl
                                disabled={disabled}
                                value={profile.duration.selection}
                                options={[
                                    { label: translateStudio("studioCopy.sae72b532f4b8"), value: "range" },
                                    { label: translateStudio("studioCopy.sa92a585d1fbf"), value: "enum" },
                                ]}
                                onChange={(value) =>
                                    updateDuration(
                                        value === "enum"
                                            ? { selection: "enum", values: profile.duration.values?.length ? profile.duration.values : [profile.duration.default] }
                                            : { selection: "range", min: profile.duration.min || 1, max: profile.duration.max || 15, step: profile.duration.step || 1 },
                                    )
                                }
                            />
                        </div>
                        {profile.duration.selection === "enum" ? (
                            fixedDurationFields
                        ) : (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                <NumberField label={translateStudio("studioCopy.s1b1374381a20")} value={profile.duration.min} min={minSeconds} max={maxSeconds} disabled={disabled} onChange={(value) => updateDuration({ min: value ?? minSeconds })} />
                                <NumberField
                                    label={translateStudio("studioCopy.sbabdf49fdc28")}
                                    value={profile.duration.max}
                                    min={minSeconds}
                                    max={maxSeconds}
                                    disabled={disabled}
                                    onChange={(value) => updateDuration({ max: value ?? maxSeconds ?? minSeconds })}
                                />
                                <NumberField label={translateStudio("studioCopy.sdc2d1f25aeec")} value={profile.duration.step} min={1} disabled={disabled} onChange={(value) => updateDuration({ step: value || 1 })} />
                                <NumberField
                                    label={translateStudio("studioCopy.s8194818514de")}
                                    value={profile.duration.default}
                                    min={profile.duration.min ?? minSeconds}
                                    max={profile.duration.max ?? maxSeconds}
                                    disabled={disabled}
                                    onChange={(value) => updateDuration({ default: value ?? minSeconds })}
                                />
                            </div>
                        )}
                    </section>
                    <section className="space-y-3 border-t border-border pt-4" aria-label={translateStudio("studioCopy.s40658ba37204")}>
                        <h3 className="text-sm font-semibold">{translateStudio("studioCopy.s40658ba37204")}</h3>
                        {outputFields}
                    </section>
                    {processingFields ? (
                        <section className="space-y-3 border-t border-border pt-4" aria-label={translateStudio("studioCopy.s72552773cb5d")}>
                            <h3 className="text-sm font-semibold">{translateStudio("studioCopy.s72552773cb5d")}</h3>
                            {processingFields}
                        </section>
                    ) : null}
                </div>
                {!autoDL && !processing && <VideoCapabilityPreview profile={profile} model={model} protocol={protocol} />}
            </div>
        );
    }

    return (
        <div className="admin-capability-editor space-y-3 rounded-md bg-muted/10 p-3">
            <div className="admin-capability-editor-heading flex flex-wrap items-start justify-between gap-2">
                <div>
                    <div className="text-sm font-medium">{translateStudio("studioCopy.s4e51e4903cae")}</div>
                    <div className="mt-0.5 text-[var(--fs-tiny)] text-foreground/48">{translateStudio("studioCopy.s96dddf2ea202")}</div>
                </div>
                {applyPreset}
            </div>

            <CapabilityGroup title={translateStudio("studioCopy.sc20f7618d330")} description={translateStudio("studioCopy.sc9586ae49b74")}>
                <CapabilityBlock title={translateStudio("studioCopy.saf40652cd54b")}>{operationFields}</CapabilityBlock>
                <CapabilityBlock title={translateStudio("studioCopy.s4495e672ff5d")}>
                    <SegmentedControl
                        block
                        disabled={disabled}
                        value={profile.duration.selection}
                        options={[
                            { label: translateStudio("studioCopy.sae72b532f4b8"), value: "range" },
                            { label: translateStudio("studioCopy.sa92a585d1fbf"), value: "enum" },
                        ]}
                        onChange={(value) =>
                            updateDuration(
                                value === "enum"
                                    ? { selection: "enum", values: profile.duration.values?.length ? profile.duration.values : [profile.duration.default] }
                                    : { selection: "range", min: profile.duration.min || 1, max: profile.duration.max || 15, step: profile.duration.step || 1 },
                            )
                        }
                    />
                    {profile.duration.selection === "enum" ? (
                        fixedDurationFields
                    ) : (
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <NumberField label={translateStudio("studioCopy.s4f36c06802ea")} value={profile.duration.min} min={1} disabled={disabled} onChange={(value) => updateDuration({ min: value || 1 })} />
                            <NumberField label={translateStudio("studioCopy.s31456eced9b6")} value={profile.duration.max} min={1} disabled={disabled} onChange={(value) => updateDuration({ max: value || 1 })} />
                            <NumberField label={translateStudio("studioCopy.s362b2d5a104a")} value={profile.duration.step} min={1} disabled={disabled} onChange={(value) => updateDuration({ step: value || 1 })} />
                            <NumberField label={translateStudio("studioCopy.s844b8cc8dff7")} value={profile.duration.default} min={1} disabled={disabled} onChange={(value) => updateDuration({ default: value || 1 })} />
                        </div>
                    )}
                </CapabilityBlock>
                <CapabilityBlock title={translateStudio("studioCopy.sa4dfb67e0246")}>
                    {screenFields}
                    {outputFields}
                </CapabilityBlock>
                {processingFields ? <CapabilityBlock title={translateStudio("studioCopy.s72552773cb5d")}>{processingFields}</CapabilityBlock> : null}
                {section === "all" ? (
                    <CapabilityBlock title={translateStudio("studioCopy.sf41a0fc8cb79")}>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            <NumberField label={translateStudio("studioCopy.sdbe5dfd81aa1")} value={profile.references.maxVideos} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxVideos: value || 0 })} />
                            <NumberField label={translateStudio("studioCopy.s9d43d70bd28d")} value={bytesToMB(profile.references.maxVideoBytes)} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxVideoBytes: mbToBytes(value) })} />
                            <NumberField
                                label={translateStudio("studio.totalReferenceVideoSeconds")}
                                value={profile.references.maxTotalVideoDurationSeconds ?? 0}
                                min={0}
                                disabled={disabled}
                                onChange={(value) => updateReferences({ maxTotalVideoDurationSeconds: value ?? 0 })}
                            />
                        </div>
                    </CapabilityBlock>
                ) : null}
            </CapabilityGroup>

            {section === "all" ? (
                <>
                    <CapabilityGroup title={translateStudio("studioCopy.sd24c10d37db0")} description={translateStudio("studioCopy.s3ded13c237db")}>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            <NumberField
                                label={translateStudio("studioCopy.sbf766d7a017c")}
                                value={profile.references.minImages}
                                min={0}
                                max={profile.references.maxImages}
                                disabled={disabled}
                                onChange={(value) => updateReferences({ minImages: value || 0 })}
                            />
                            <NumberField
                                label={translateStudio("studioCopy.s0767b5e62011")}
                                value={profile.references.maxImages}
                                min={0}
                                disabled={disabled}
                                onChange={(value) => {
                                    const maxImages = value || 0;
                                    updateReferences({ maxImages, minImages: Math.min(profile.references.minImages, maxImages) });
                                }}
                            />
                            <NumberField label={translateStudio("studioCopy.s5bfbbddabcd4")} value={bytesToMB(profile.references.maxImageBytes)} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxImageBytes: mbToBytes(value) })} />
                        </div>
                    </CapabilityGroup>

                    <CapabilityGroup title={translateStudio("studioCopy.s296c632ec857")} description={translateStudio("studioCopy.sb449046d5f4f")}>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            <NumberField label={translateStudio("studioCopy.s05282a7dd2af")} value={profile.references.maxAudios} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxAudios: value || 0 })} />
                            <NumberField label={translateStudio("studioCopy.s7e6421d49753")} value={bytesToMB(profile.references.maxAudioBytes)} min={0} disabled={disabled} onChange={(value) => updateReferences({ maxAudioBytes: mbToBytes(value) })} />
                            <NumberField
                                label={translateStudio("studio.totalReferenceAudioSeconds")}
                                value={profile.references.maxTotalAudioDurationSeconds ?? 0}
                                min={0}
                                disabled={disabled}
                                onChange={(value) => updateReferences({ maxTotalAudioDurationSeconds: value ?? 0 })}
                            />
                        </div>
                    </CapabilityGroup>

                    <CapabilityGroup title={translateStudio("studioCopy.sbaba2dff96dd")} description={translateStudio("studioCopy.scadebb0e2750")}>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <NumberField label={translateStudio("studioCopy.sd2d4b0d990d2")} value={profile.references.promptMaxChars} min={1} disabled={disabled} onChange={(value) => updateReferences({ promptMaxChars: value || 1 })} />
                        </div>
                    </CapabilityGroup>
                </>
            ) : null}
        </div>
    );
}

function TextCapabilityEditor({ value, onChange, protocol, disabled, section }: Pick<Props, "value" | "onChange" | "protocol" | "disabled" | "section">) {
    const profile = normalizeModelCapabilityConfig(value || defaultModelCapabilityConfig(protocol)).text!;
    const update = (patch: Partial<TextCapabilityConfig>) => {
        onChange?.({ version: 1, text: { ...profile, ...patch } });
    };
    const updateReferences = (patch: Partial<TextCapabilityConfig["references"]>) => {
        update({ references: { ...profile.references, ...patch } });
    };
    // 视频识别是否开启只看 maxVideos > 0：路由、能力校验和模型标签都读这一个值，不再另存布尔值。
    const videoUnderstanding = profile.references.maxVideos > 0;
    const videoFields = (
        <>
            <Checkbox
                className="admin-capability-video-toggle items-start"
                checked={videoUnderstanding}
                disabled={Boolean(disabled)}
                onChange={(event) => updateReferences({ maxVideos: event.target.checked ? Math.max(1, profile.references.maxVideos) : 0 })}
            >
                <span className="grid gap-0.5">
                    <span className="text-xs font-medium">{translateStudio("studioCopy.s469ac6c48004")}</span>
                    <span className="text-[var(--fs-tiny)] leading-5 text-foreground/45">{translateStudio("studioCopy.sbefd3564fc11")}</span>
                </span>
            </Checkbox>
            {videoUnderstanding ? (
                <>
                    <NumberField label={translateStudio("studioCopy.s34404b125716")} value={profile.references.maxVideos} min={1} max={100} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ maxVideos: Math.max(1, next || 1) })} />
                    <NumberField label={translateStudio("studioCopy.s9d43d70bd28d")} value={bytesToMB(profile.references.maxVideoBytes)} min={0} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ maxVideoBytes: mbToBytes(next) })} />
                </>
            ) : null}
        </>
    );

    if (section === "protocol") {
        return (
            <div className="admin-capability-editor space-y-3 rounded-md bg-muted/20 p-3">
                <CapabilityGroup title={translateStudio("studioCopy.se32e26e1a3aa")} description={translateStudio("studioCopy.s3102cf6d5373")}>
                    <ParameterField
                        label={translateStudio("studioCopy.s56062030e374")}
                        description={translateStudio("studioCopy.s01d979f52e8f")}
                        supported={profile.streaming !== false}
                        disabled={Boolean(disabled)}
                        onChange={(streaming) => update({ streaming })}
                    />
                </CapabilityGroup>
                <TextThinkingEditor value={profile.thinking} disabled={Boolean(disabled)} onChange={(thinking) => update({ thinking })} />
            </div>
        );
    }

    if (section === "references") {
        const contextWindowFields = (
            <CapabilityGroup title={translateStudio("studioCopy.s5c4ed9e89f9b")} description={translateStudio("studioCopy.sf3baef43107d")}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <NumberField label={translateStudio("studioCopy.s499c729eb09a")} value={profile.contextWindowTokens} min={4_096} max={10_000_000} disabled={Boolean(disabled)} onChange={(next) => update({ contextWindowTokens: next || 4_096 })} />
                    <NumberField label={translateStudio("studioCopy.s56627c94a9de")} value={profile.maxOutputTokens} min={256} max={1_000_000} disabled={Boolean(disabled)} onChange={(next) => update({ maxOutputTokens: next || 256 })} />
                </div>
            </CapabilityGroup>
        );
        return (
            <div className="admin-capability-reference-editor">
                {contextWindowFields}
                <div className="admin-capability-reference-grid is-three">
                    <ReferenceCard title={translateStudio("studioCopy.se6bcfb3bc67d")} description={translateStudio("studioCopy.sf5460795df29")}>
                        <NumberField label={translateStudio("studioCopy.saa0985f27aed")} value={profile.references.maxImages} min={0} max={100} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ maxImages: next || 0 })} />
                        <NumberField label={translateStudio("studioCopy.s5bfbbddabcd4")} value={bytesToMB(profile.references.maxImageBytes)} min={0} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ maxImageBytes: mbToBytes(next) })} />
                    </ReferenceCard>
                    <ReferenceCard title={translateStudio("studioCopy.s8a453e4bc918")} description={translateStudio("studioCopy.sdc8bab108dc1")}>
                        {videoFields}
                    </ReferenceCard>
                    <ReferenceCard title={translateStudio("studioCopy.sbaba2dff96dd")} description={translateStudio("studioCopy.s93cc55474c27")}>
                        <NumberField label={translateStudio("studioCopy.sd2d4b0d990d2")} value={profile.references.promptMaxChars} min={1} max={1_000_000} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ promptMaxChars: next || 1 })} />
                    </ReferenceCard>
                </div>
            </div>
        );
    }

    return (
        <div className="admin-capability-editor space-y-3 rounded-md bg-muted/20 p-3">
            <div>
                <div className="text-sm font-medium">{translateStudio("studioCopy.s28be2cc909af")}</div>
                <div className="mt-0.5 text-[var(--fs-tiny)] text-foreground/48">{translateStudio("studioCopy.sfa26e4ab86af")}</div>
            </div>
            <CapabilityGroup title={translateStudio("studioCopy.s5c4ed9e89f9b")} description={translateStudio("studioCopy.sf3baef43107d")}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <NumberField label={translateStudio("studioCopy.s499c729eb09a")} value={profile.contextWindowTokens} min={4_096} max={10_000_000} disabled={Boolean(disabled)} onChange={(next) => update({ contextWindowTokens: next || 4_096 })} />
                    <NumberField label={translateStudio("studioCopy.s56627c94a9de")} value={profile.maxOutputTokens} min={256} max={1_000_000} disabled={Boolean(disabled)} onChange={(next) => update({ maxOutputTokens: next || 256 })} />
                </div>
            </CapabilityGroup>
            <CapabilityGroup title={translateStudio("studioCopy.se6bcfb3bc67d")} description={translateStudio("studioCopy.sf5460795df29")}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <NumberField label={translateStudio("studioCopy.saa0985f27aed")} value={profile.references.maxImages} min={0} max={100} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ maxImages: next || 0 })} />
                    <NumberField label={translateStudio("studioCopy.s5bfbbddabcd4")} value={bytesToMB(profile.references.maxImageBytes)} min={0} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ maxImageBytes: mbToBytes(next) })} />
                </div>
            </CapabilityGroup>
            <CapabilityGroup title={translateStudio("studioCopy.s8a453e4bc918")} description={translateStudio("studioCopy.sdc8bab108dc1")}>
                <div className="grid gap-3 sm:grid-cols-2">{videoFields}</div>
            </CapabilityGroup>
            <CapabilityGroup title={translateStudio("studioCopy.sbaba2dff96dd")} description={translateStudio("studioCopy.s93cc55474c27")}>
                <NumberField label={translateStudio("studioCopy.sd2d4b0d990d2")} value={profile.references.promptMaxChars} min={1} max={1_000_000} disabled={Boolean(disabled)} onChange={(next) => updateReferences({ promptMaxChars: next || 1 })} />
            </CapabilityGroup>
        </div>
    );
}

function ImageCapabilityEditor({
    value,
    onChange,
    protocol,
    model,
    imageParameters,
    disabled,
    templateEditing,
    section,
}: Required<Pick<Props, "model" | "disabled">> & Pick<Props, "value" | "onChange" | "protocol" | "section" | "imageParameters" | "templateEditing">) {
    const stored = normalizeModelCapabilityConfig(value || { version: 1, image: defaultImageCapabilityConfig(protocol, model) }).image!;
    const profile = imageParameters ? resolveImageParameters(stored, imageParameters, model, protocol) : stored;
    const update = (patch: Partial<ImageCapabilityConfig>) => onChange?.({ version: 1, image: { ...profile, ...patch } });
    const updateReferences = (patch: Partial<ImageCapabilityConfig["references"]>) => update({ references: { ...profile.references, ...patch } });
    const updateSize = (patch: Partial<ImageCapabilityConfig["size"]>) => update({ size: { ...profile.size, ...patch } });
    const updateQuality = (patch: Partial<ImageCapabilityConfig["quality"]>) => update({ quality: { ...profile.quality, ...patch } });
    const qualityDefinition: ImageParameter = { name: "quality", label: translateStudio("studioCopy.s0ab5629be565"), type: "string", required: true };
    const qualityChoices = profile.quality.supported && (
        <ImageParameterChoices
            field={{ ...qualityDefinition, values: profile.quality.values, default: profile.quality.default }}
            definition={qualityDefinition}
            suggestions={[]}
            disabled={disabled}
            update={({ values, default: selected }) => updateQuality({ values: values?.map(String) ?? profile.quality.values, default: String(selected ?? "auto") })}
        />
    );

    const withPreview = (fields: ReactNode) =>
        section === "protocol" && !templateEditing ? (
            <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,3fr)_minmax(260px,2fr)]">
                <div className="min-w-0">{fields}</div>
                <ModelCapabilityPreview capability="image" model={model}>
                    {(theme) => <ImageProfileControls profile={profile} protocol={protocol} config={{}} theme={theme} showTitle={false} className="min-w-0 space-y-3" onConfigChange={() => {}} />}
                </ModelCapabilityPreview>
            </div>
        ) : (
            fields
        );

    if (section !== "references" && profile.parameters) {
        // 模板声明的是可编辑范围，不能反过来成为编辑器的固定上限。
        // 只使用参数身份和类型；实际协议的约束留到目标模型应用/保存时检查。
        const definitions = templateEditing ? profile.parameters.map(({ name, label, type, binding, encoding, pricing, description }) => ({ name, label, type, binding, encoding, pricing, description })) : imageParameters || profile.parameters;
        const size = profile.parameters.find((p) => p.name === "size");
        const specs = profile.parameters.filter((field) => field.name === "imageResolution" || field.name === "quality");
        const outputs = profile.parameters.filter((field) => field !== size && !specs.includes(field));
        const changeParameters = (changed: ImageParameter[]) => {
            const parameters = profile.parameters!.map((field) => changed.find((next) => next.name === field.name) || field);
            onChange?.({ version: 1, image: updateImageParameterSchema(profile, parameters, definitions, protocol) });
        };
        return withPreview(
            <div className="grid min-w-0 gap-4">
                {(specs.length > 0 || size) && (
                    <section aria-label={translateStudio("studioCopy.sa4dfb67e0246")} className="min-w-0 space-y-3">
                        <h3 className="text-sm font-semibold">{translateStudio("studioCopy.sa4dfb67e0246")}</h3>
                        <p className="text-xs text-muted-foreground">{translateStudio("studioCopy.sa52d2bf1307e")}</p>
                        <ImageParameterSchemaEditor definitions={definitions} parameters={specs} disabled={disabled} onChange={changeParameters} />
                        {size && <ImageParameterSizeEditor profile={profile} protocol={protocol} definition={definitions.find((field) => field.name === "size") || size} disabled={disabled} onChange={(image) => onChange?.({ version: 1, image })} />}
                    </section>
                )}
                {outputs.length > 0 && (
                    <section aria-label={translateStudio("studioCopy.sa43956d66add")} className="space-y-3">
                        <h3 className="text-sm font-semibold">{translateStudio("studioCopy.sa43956d66add")}</h3>
                        <ImageParameterSchemaEditor definitions={definitions} parameters={outputs} disabled={disabled} onChange={changeParameters} />
                    </section>
                )}
                <ImageResponseFormatEditor value={profile.responseFormat} disabled={disabled} onChange={(responseFormat) => update({ responseFormat })} />
            </div>,
        );
    }

    if (section === "references") {
        return (
            <div className="admin-capability-reference-editor">
                <div className="admin-capability-reference-grid is-two">
                    <ReferenceCard title={translateStudio("studioCopy.s90a1cb9a0997")} description={translateStudio("studioCopy.sc50de5618eba")}>
                        <NumberField label={translateStudio("studioCopy.s7ed9a435489c")} value={profile.references.maxImages} min={0} disabled={disabled} onChange={(maxImages) => updateReferences({ maxImages: maxImages || 0 })} />
                        <NumberField
                            label={translateStudio("studioCopy.s7f87208e522d")}
                            value={bytesToMB(profile.references.maxImageBytes)}
                            min={0}
                            disabled={disabled}
                            onChange={(maxImageBytes) => updateReferences({ maxImageBytes: mbToBytes(maxImageBytes) })}
                        />
                        <ParameterField
                            label={translateStudio("studioCopy.s446cd3a8c944")}
                            description={translateStudio("studioCopy.s861d82525c2c")}
                            supported={profile.references.maskSupported}
                            disabled={disabled}
                            onChange={(maskSupported) => updateReferences({ maskSupported })}
                        />
                    </ReferenceCard>
                    <ReferenceCard title={translateStudio("studioCopy.sbaba2dff96dd")} description={translateStudio("studioCopy.s7ece2193660a")}>
                        <NumberField label={translateStudio("studioCopy.sd2d4b0d990d2")} value={profile.references.promptMaxChars} min={1} disabled={disabled} onChange={(promptMaxChars) => updateReferences({ promptMaxChars: promptMaxChars || 1 })} />
                    </ReferenceCard>
                </div>
            </div>
        );
    }

    if (section === "protocol") {
        return withPreview(
            <div className="admin-capability-protocol-editor admin-image-protocol-editor">
                <div className="admin-capability-protocol-grid admin-image-protocol-grid">
                    <ProtocolParameterCard step="01" title={translateStudio("studioCopy.s61047278399b")} description={translateStudio("studioCopy.sa5e949214eeb")} className="admin-image-size-card">
                        <div className="admin-image-size-intro">
                            <SegmentedControl
                                block
                                disabled={disabled}
                                value={profile.size.parameter}
                                options={[
                                    { label: translateStudio("studioCopy.sb7321d609dcf"), value: "none" },
                                    { label: "size", value: "size" },
                                    { label: "aspect_ratio", value: "aspect_ratio" },
                                ]}
                                onChange={(value) => {
                                    const parameter = value as ImageCapabilityConfig["size"]["parameter"];
                                    updateSize(
                                        parameter === "none"
                                            ? { parameter, values: [], presets: undefined, default: "auto", allowCustom: false }
                                            : imageSizeConfigWithPresets({ ...profile, size: { ...profile.size, parameter } }, imageSizePresets(profile)),
                                    );
                                }}
                            />
                            <ImageSizeHelp />
                        </div>
                        {profile.size.parameter !== "none" ? (
                            <>
                                <ImageSizePresetsEditor profile={profile} disabled={disabled} onChange={updateSize} />
                                <ParameterField
                                    label={translateStudio("studioCopy.s07798bfd5280")}
                                    description={translateStudio("studioCopy.sa506055f0463")}
                                    supported={profile.size.allowCustom}
                                    disabled={disabled}
                                    onChange={(allowCustom) => updateSize({ allowCustom })}
                                />
                            </>
                        ) : null}
                    </ProtocolParameterCard>
                    <ProtocolParameterCard step="02" title={translateStudio("studioCopy.sf7cef5f3b8b5")} description={translateStudio("studioCopy.sc2b51adcf26f")}>
                        <NumberField label={translateStudio("studioCopy.sb910c4a05df6")} value={profile.maxOutputs} min={1} disabled={disabled} onChange={(maxOutputs) => update({ maxOutputs: maxOutputs || 1 })} />
                    </ProtocolParameterCard>
                    <ProtocolParameterCard step="03" title={translateStudio("studioCopy.s79d058197c11")} description={translateStudio("studioCopy.s5a5933e1d7b4")}>
                        <ParameterField
                            label={translateStudio("studioCopy.s0ab5629be565")}
                            description={translateStudio("studioCopy.s119d3f417026")}
                            supported={profile.quality.supported}
                            disabled={disabled}
                            onChange={(supported) => updateQuality({ supported })}
                        />
                        {qualityChoices}
                        <BooleanField label={translateStudio("studioCopy.sccaf5558456e")} value={profile.transparentBackground} disabled={disabled} onChange={(transparentBackground) => update({ transparentBackground })} />
                        <ImageResponseFormatEditor value={profile.responseFormat} disabled={disabled} onChange={(responseFormat) => update({ responseFormat })} />
                        <ParameterField label="output_format" description={translateStudio("studioCopy.s71ccedb275f6")} supported={profile.outputFormat.supported} disabled={disabled} onChange={(supported) => update({ outputFormat: { supported } })} />
                    </ProtocolParameterCard>
                </div>
            </div>,
        );
    }

    return (
        <div className="admin-capability-editor space-y-3 rounded-md bg-muted/10 p-3">
            <div className="admin-capability-editor-heading flex flex-wrap items-start justify-between gap-2">
                <div>
                    <div className="text-sm font-medium">{translateStudio("studioCopy.sdbfe005d7cce")}</div>
                    <div className="mt-0.5 text-[var(--fs-tiny)] text-foreground/48">{translateStudio("studioCopy.s49341fbc0e36")}</div>
                </div>
                <span className="text-[var(--fs-tiny)] text-foreground/40">{translateStudio("studioCopy.sd7ba5577a770")}</span>
            </div>

            <CapabilityGroup title={translateStudio("studioCopy.sd24c10d37db0")} description={translateStudio("studioCopy.s99f45625b553")}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <NumberField label={translateStudio("studioCopy.s7ed9a435489c")} value={profile.references.maxImages} min={0} disabled={disabled} onChange={(maxImages) => updateReferences({ maxImages: maxImages || 0 })} />
                    <NumberField
                        label={translateStudio("studioCopy.s7f87208e522d")}
                        value={bytesToMB(profile.references.maxImageBytes)}
                        min={0}
                        disabled={disabled}
                        onChange={(maxImageBytes) => updateReferences({ maxImageBytes: mbToBytes(maxImageBytes) })}
                    />
                </div>
                <ParameterField
                    label={translateStudio("studioCopy.s446cd3a8c944")}
                    description={translateStudio("studioCopy.sfe82a524f346")}
                    supported={profile.references.maskSupported}
                    disabled={disabled}
                    onChange={(maskSupported) => updateReferences({ maskSupported })}
                />
            </CapabilityGroup>

            <CapabilityGroup title={translateStudio("studioCopy.sf07b079a2d55")} description={translateStudio("studioCopy.sf59da95d67a7")}>
                <CapabilityBlock title={translateStudio("studioCopy.s1e3c56a9a4ca")}>
                    <NumberField label={translateStudio("studioCopy.sb910c4a05df6")} value={profile.maxOutputs} min={1} disabled={disabled} onChange={(maxOutputs) => update({ maxOutputs: maxOutputs || 1 })} />
                </CapabilityBlock>
                <CapabilityBlock title={translateStudio("studioCopy.s61047278399b")}>
                    <ImageSizeHelp />
                    <SegmentedControl
                        block
                        disabled={disabled}
                        value={profile.size.parameter}
                        options={[
                            { label: translateStudio("studioCopy.sb7321d609dcf"), value: "none" },
                            { label: "size", value: "size" },
                            { label: "aspect_ratio", value: "aspect_ratio" },
                        ]}
                        onChange={(value) => {
                            const parameter = value as ImageCapabilityConfig["size"]["parameter"];
                            updateSize(
                                parameter === "none" ? { parameter, values: [], presets: undefined, default: "auto", allowCustom: false } : imageSizeConfigWithPresets({ ...profile, size: { ...profile.size, parameter } }, imageSizePresets(profile)),
                            );
                        }}
                    />
                    {profile.size.parameter !== "none" ? (
                        <>
                            <ImageSizePresetsEditor profile={profile} disabled={disabled} onChange={updateSize} />
                            <ParameterField
                                label={translateStudio("studioCopy.s07798bfd5280")}
                                description={translateStudio("studioCopy.sadfbf0cf2773")}
                                supported={profile.size.allowCustom}
                                disabled={disabled}
                                onChange={(allowCustom) => updateSize({ allowCustom })}
                            />
                        </>
                    ) : null}
                </CapabilityBlock>
            </CapabilityGroup>

            <CapabilityGroup title={translateStudio("studioCopy.s79d058197c11")} description={translateStudio("studioCopy.s30a2e915b60f")}>
                <ParameterField
                    label={translateStudio("studioCopy.s0ab5629be565")}
                    description={translateStudio("studioCopy.s119d3f417026")}
                    supported={profile.quality.supported}
                    disabled={disabled}
                    onChange={(supported) => updateQuality({ supported })}
                />
                {qualityChoices}
                <BooleanField label={translateStudio("studioCopy.sccaf5558456e")} value={profile.transparentBackground} disabled={disabled} onChange={(transparentBackground) => update({ transparentBackground })} />
                <div className="grid gap-3 sm:grid-cols-2">
                    <ImageResponseFormatEditor value={profile.responseFormat} disabled={disabled} onChange={(responseFormat) => update({ responseFormat })} />
                    <ParameterField label="output_format" description={translateStudio("studioCopy.s71ccedb275f6")} supported={profile.outputFormat.supported} disabled={disabled} onChange={(supported) => update({ outputFormat: { supported } })} />
                </div>
            </CapabilityGroup>

            <CapabilityGroup title={translateStudio("studioCopy.sbaba2dff96dd")} description={translateStudio("studioCopy.s7ece2193660a")}>
                <NumberField label={translateStudio("studioCopy.sd2d4b0d990d2")} value={profile.references.promptMaxChars} min={1} disabled={disabled} onChange={(promptMaxChars) => updateReferences({ promptMaxChars: promptMaxChars || 1 })} />
            </CapabilityGroup>
        </div>
    );
}

const thinkingModeOptions: Array<{ label: string; value: ThinkingMode }> = [
    { label: translateStudio("studioCopy.s7c5378606570"), value: "none" },
    { label: translateStudio("studioCopy.s92d9be0a0e94"), value: "toggle" },
    { label: translateStudio("studioCopy.s751b037a1e6b"), value: "levels" },
    { label: translateStudio("studioCopy.s887894e0006c"), value: "always" },
];

const thinkingSwitchOptions: Array<{ label: string; value: ThinkingSwitchKind }> = [
    { label: translateStudio("studioCopy.s0a378ad8e142"), value: "none" },
    { label: translateStudio("studioCopy.s36fdb34cc202"), value: "omit" },
    { label: "effort = none", value: "effort-none" },
    { label: "enable_thinking = true / false", value: "enable-flag" },
    { label: translateStudio("studioCopy.sdf077de0d6e6"), value: "thinking-type" },
    { label: translateStudio("studioCopy.sf3685aa599a7"), value: "budget-zero" },
];
const thinkingIntensityOptions: Array<{ label: string; value: ThinkingIntensityKind }> = [
    { label: translateStudio("studioCopy.s156cd1c7eccb"), value: "none" },
    { label: translateStudio("studioCopy.s9b9e33740f6a"), value: "effort" },
    { label: translateStudio("studioCopy.sb58dd4cadc54"), value: "budget" },
    { label: "Gemini thinkingLevel", value: "gemini-level" },
    { label: translateStudio("studioCopy.s823646b0b7f2"), value: "model-suffix" },
];
const thinkingIntensityFields = {
    effort: ["reasoning_effort", "reasoning.effort", "output_config.effort"],
    budget: ["thinking_budget", "reasoning.max_tokens", "thinking.budget_tokens", "generationConfig.thinkingConfig.thinkingBudget"],
};

// 预设只是起点；管理员可按真实型号修改档位、开关、上游取值和预算。
// 保存时后端按接口格式校验，预设展开后的完整配置随模型保存。
function TextThinkingEditor({ value, disabled, onChange }: { value?: TextThinkingConfig; disabled: boolean; onChange: (value: TextThinkingConfig | undefined) => void }) {
    const preset = THINKING_PRESETS.find((item) => item.id === value?.preset);
    const levels = value ? thinkingLevelsFor(value) : [];
    const enabledLevels = value?.mode === "always" ? THINKING_LEVELS.filter((level) => level !== "off") : THINKING_LEVELS;
    const setLevels = (next: ThinkingLevel[]) => {
        if (!value) return;
        onChange(withThinkingLevels(value, next));
    };
    return (
        <CapabilityGroup title={translateStudio("studioCopy.sa431bcd0ae89")} description={translateStudio("studioCopy.s72428a49200f")}>
            <Field label={translateStudio("studioCopy.sf1de1e2621de")}>
                <Select
                    className="w-full"
                    allowClear
                    placeholder={translateStudio("studioCopy.saa8fcb70cd1e")}
                    disabled={disabled}
                    value={value?.preset || (value ? "custom" : undefined)}
                    options={[...THINKING_PRESETS.map((item) => ({ label: item.label, value: item.id })), { label: translateStudio("studioCopy.s4eafa9e925b3"), value: "custom" }]}
                    onChange={(id?: string) =>
                        onChange(!id ? undefined : id === "custom" ? { ...(value || { mode: "levels", levels: ["off", "low", "medium", "high"], switch: { kind: "omit" }, intensity: { kind: "effort" } }), preset: undefined } : thinkingPresetConfig(id))
                    }
                />
            </Field>
            {preset ? <p className="text-[var(--fs-tiny)] leading-5 text-foreground/45">{preset.hint}</p> : null}
            {value ? (
                <>
                    <Field label={translateStudio("studioCopy.s5e79904c5324")}>
                        <SegmentedControl
                            block
                            disabled={disabled}
                            value={value.mode}
                            options={thinkingModeOptions}
                            onChange={(mode) => {
                                const next = withThinkingLevels(value, mode === "always" ? levels.filter((level) => level !== "off") : levels);
                                onChange({ ...next, mode: mode as ThinkingMode, switch: mode === "always" && next.switch.kind === "omit" ? { kind: "none" } : next.switch });
                            }}
                        />
                    </Field>
                    {value.mode !== "none" ? (
                        <>
                            <Field label={translateStudio("studioCopy.s80d64b042fde")}>
                                <Select
                                    mode="multiple"
                                    className="w-full"
                                    disabled={disabled}
                                    value={levels}
                                    options={enabledLevels.map((level) => ({ label: THINKING_LEVEL_LABELS[level], value: level }))}
                                    onChange={(next: ThinkingLevel[]) => setLevels(next)}
                                />
                            </Field>
                            <Field label={translateStudio("studioCopy.s917d3b5982ed")}>
                                <Select
                                    className="w-full"
                                    disabled={disabled}
                                    value={value.default || ""}
                                    options={[{ label: translateStudio("studioCopy.sc022b81cb179"), value: "" }, ...levels.map((level) => ({ label: THINKING_LEVEL_LABELS[level], value: level }))]}
                                    onChange={(next: ThinkingLevel | "") => onChange({ ...value, default: next })}
                                />
                            </Field>
                            <details className="space-y-3">
                                <summary className="cursor-pointer text-xs text-foreground/60">{translateStudio("studioCopy.s8e76c0cb1459")}</summary>
                                <p className="text-[var(--fs-tiny)] leading-5 text-foreground/45">{translateStudio("studioCopy.sba61376cf9b3")}</p>
                                <Field label={translateStudio("studioCopy.sbcfd55f5e062")}>
                                    <Select className="w-full" disabled={disabled} value={value.switch.kind} options={thinkingSwitchOptions} onChange={(kind: ThinkingSwitchKind) => onChange({ ...value, switch: { kind } })} />
                                </Field>
                                {value.switch.kind === "thinking-type" ? (
                                    <Field label={translateStudio("studioCopy.s3a39b651f54e")}>
                                        <Select
                                            className="w-full"
                                            disabled={disabled}
                                            value={value.switch.onValue || "enabled"}
                                            options={["enabled", "auto", "adaptive"].map((item) => ({ label: item, value: item }))}
                                            onChange={(onValue: string) => onChange({ ...value, switch: { ...value.switch, onValue } })}
                                        />
                                    </Field>
                                ) : null}
                                <Field label={translateStudio("studioCopy.s13aff354e154")}>
                                    <Select className="w-full" disabled={disabled} value={value.intensity.kind} options={thinkingIntensityOptions} onChange={(kind: ThinkingIntensityKind) => onChange({ ...value, intensity: { kind } })} />
                                </Field>
                                {value.intensity.kind === "effort" || value.intensity.kind === "budget" ? (
                                    <Field label={translateStudio("studioCopy.saeb664a55a81")}>
                                        <Select
                                            className="w-full"
                                            disabled={disabled}
                                            value={value.intensity.field || ""}
                                            options={[{ label: translateStudio("studioCopy.s81e9fbf7ba00"), value: "" }, ...thinkingIntensityFields[value.intensity.kind].map((field) => ({ label: field, value: field }))]}
                                            onChange={(field: string) => onChange({ ...value, intensity: { ...value.intensity, field } })}
                                        />
                                    </Field>
                                ) : null}
                                {value.intensity.kind === "none"
                                    ? null
                                    : levels
                                          .filter((level) => level !== "off")
                                          .map((level) => (
                                              <Field
                                                  key={level}
                                                  label={`${THINKING_LEVEL_LABELS[level]} · ${value.intensity.kind === "budget" ? translateStudio("studioCopy.sb58dd4cadc54") : value.intensity.kind === "model-suffix" ? translateStudio("studioCopy.s823646b0b7f2") : translateStudio("studioCopy.s23adc0bc5816")}`}
                                              >
                                                  {value.intensity.kind === "budget" ? (
                                                      <InputNumber
                                                          className="w-full"
                                                          disabled={disabled}
                                                          min={1024}
                                                          precision={0}
                                                          placeholder={translateStudio("studioCopy.sb0de051942d0")}
                                                          value={value.intensity.budgets?.[level]}
                                                          onChange={(budget: number | null) => {
                                                              const budgets = { ...value.intensity.budgets };
                                                              if (budget === null) delete budgets[level];
                                                              else budgets[level] = budget;
                                                              onChange({ ...value, intensity: { ...value.intensity, budgets } });
                                                          }}
                                                      />
                                                  ) : (
                                                      <Input
                                                          disabled={disabled}
                                                          placeholder={value.intensity.kind === "model-suffix" ? translateStudio("studioCopy.s3dfad69d96c6") : level}
                                                          value={value.intensity.values?.[level] || ""}
                                                          onChange={(event) => {
                                                              const values = { ...value.intensity.values };
                                                              const wireValue = event.target.value.trim();
                                                              if (wireValue) values[level] = wireValue;
                                                              else delete values[level];
                                                              onChange({ ...value, intensity: { ...value.intensity, values } });
                                                          }}
                                                      />
                                                  )}
                                              </Field>
                                          ))}
                            </details>
                        </>
                    ) : null}
                </>
            ) : null}
        </CapabilityGroup>
    );
}

function CapabilityGroup({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
    return (
        <details open className="admin-capability-group rounded-lg bg-muted/10 p-3">
            <summary className="cursor-pointer list-none pr-5">
                <span className="admin-capability-group-title block text-xs font-semibold text-foreground/70">{title}</span>
                {description ? <span className="admin-capability-group-description mt-0.5 block text-[var(--fs-tiny)] font-normal text-foreground/45">{description}</span> : null}
            </summary>
            <div className="mt-3 space-y-2">{children}</div>
        </details>
    );
}

function CapabilityBlock({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="admin-capability-block">
            <div className="admin-capability-block-title">{title}</div>
            <div className="space-y-2">{children}</div>
        </section>
    );
}

function ReferenceCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
    return (
        <section className="admin-capability-reference-card">
            <header className="admin-capability-reference-card-heading">
                <h3>{title}</h3>
                <p>{description}</p>
            </header>
            <div className="admin-capability-reference-fields">{children}</div>
        </section>
    );
}

function ProtocolParameterCard({ step, title, description, children, className = "" }: { step: string; title: string; description: string; children: ReactNode; className?: string }) {
    return (
        <section className={`admin-capability-protocol-card ${className}`}>
            <header className="admin-capability-protocol-card-heading">
                <span>{step}</span>
                <div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                </div>
            </header>
            <div className="admin-capability-protocol-fields">{children}</div>
        </section>
    );
}

function AutoDLScreenSpecFields({ profile, workflow, disabled, onChange }: { profile: VideoCapabilityConfig; workflow?: ModelProtocolWorkflow; disabled: boolean; onChange: (profile: VideoCapabilityConfig) => void }) {
    if (!profile.fixedScreenSpec?.resolutions.length) {
        return <p className="text-[var(--fs-label)] text-foreground/60">{translateStudio("studioCopy.s2ba7f7b500ca")}</p>;
    }
    // 预设来自插件；管理员可输入上游工作流支持的其他分辨率标签。
    const options = cleanVideoScreenSpecValues([...profile.fixedScreenSpec.resolutions, ...profile.resolutions]);
    return (
        <div className="admin-capability-spec-grid">
            <Field label={translateStudio("studioCopy.s248a33b7b353")}>
                <Select
                    ariaLabel={translateStudio("studioCopy.s248a33b7b353")}
                    mode="tags"
                    className="admin-capability-tags w-full"
                    disabled={disabled}
                    value={profile.resolutions}
                    placeholder={translateStudio("studioCopy.s10de3cd1e5cd")}
                    tokenSeparators={[",", "，"]}
                    options={options.map((item) => ({ label: item, value: item }))}
                    onChange={(values: string[]) => {
                        const resolutions = cleanVideoScreenSpecValues(values);
                        const defaultResolution = resolutions.includes(profile.defaultResolution) ? profile.defaultResolution : resolutions[0] || "";
                        onChange(updateWorkflowVideoScreenSpec(profile, workflow, { resolutions, defaultResolution }));
                    }}
                />
            </Field>
            <Field label={translateStudio("studioCopy.s459fdf6b4664")}>
                <Select
                    ariaLabel={translateStudio("studioCopy.s459fdf6b4664")}
                    className="w-full"
                    disabled={disabled}
                    value={profile.defaultResolution || undefined}
                    options={profile.resolutions.map((item) => ({ label: item, value: item }))}
                    onChange={(defaultResolution: string) => onChange(updateWorkflowVideoScreenSpec(profile, workflow, { defaultResolution }))}
                />
            </Field>
        </div>
    );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="block min-w-0">
            <span className="mb-1 block text-[var(--fs-tiny)] text-foreground/48">{label}</span>
            {children}
        </label>
    );
}

function NumberField({ label, value, min, max, disabled, onChange }: { label: string; value?: number; min: number; max?: number; disabled: boolean; onChange: (value: number | null) => void }) {
    return (
        <label className="admin-capability-number-field block min-w-0">
            <span className="admin-capability-field-label mb-2 block text-xs text-foreground/62">{label}</span>
            <InputNumber className="w-full" disabled={disabled} min={min} max={max} precision={0} value={value} onChange={onChange} />
        </label>
    );
}

function BooleanField({ label, value, disabled, onChange }: { label: string; value: { supported: boolean; default: boolean }; disabled: boolean; onChange: (value: { supported: boolean; default: boolean }) => void }) {
    return (
        <div className="admin-capability-boolean-field flex items-center justify-between gap-3 rounded-md border border-border/60 px-3 py-2">
            <div className="min-w-0">
                <div className="text-xs font-medium">{label}</div>
                <div className="text-[var(--fs-tiny)] text-foreground/45">{translateStudio("studioCopy.sa174a08e2248")}</div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
                <label className="grid justify-items-center gap-1 text-[var(--fs-tiny)] text-foreground/45">
                    <span>{translateStudio("studioCopy.sd93373f81363")}</span>
                    <Switch aria-label={translateStudio("studioCopy.s833ef2a0abad", { p0: label })} size="sm" disabled={disabled} checked={value.supported} onChange={(supported) => onChange({ ...value, supported })} />
                </label>
                <label className="grid justify-items-center gap-1 text-[var(--fs-tiny)] text-foreground/45">
                    <span>{translateStudio("studioCopy.s844b8cc8dff7")}</span>
                    <Switch aria-label={translateStudio("studioCopy.s0e00bd88eb9a", { p0: label })} size="sm" disabled={disabled || !value.supported} checked={value.default} onChange={(defaultValue) => onChange({ ...value, default: defaultValue })} />
                </label>
            </div>
        </div>
    );
}

function ParameterField({ label, description, supported, disabled, onChange }: { label: string; description: string; supported: boolean; disabled: boolean; onChange: (supported: boolean) => void }) {
    return (
        <div className="admin-capability-parameter-field flex min-h-12 items-center justify-between gap-3 rounded-md border border-border/60 px-3 py-2">
            <div className="min-w-0">
                <div className="break-all text-xs font-medium">{label}</div>
                <div className="mt-0.5 text-[var(--fs-tiny)] leading-5 text-foreground/45">{description}</div>
            </div>
            <label className="grid shrink-0 justify-items-center gap-1 text-[var(--fs-tiny)] text-foreground/45">
                <span>{translateStudio("studioCopy.sd93373f81363")}</span>
                <Switch aria-label={translateStudio("studioCopy.s833ef2a0abad", { p0: label })} size="sm" disabled={disabled} checked={supported} onChange={onChange} />
            </label>
        </div>
    );
}

function ImageResponseFormatEditor({ value, disabled, onChange }: { value: ImageCapabilityConfig["responseFormat"]; disabled: boolean; onChange: (value: ImageCapabilityConfig["responseFormat"]) => void }) {
    const defaultValue: ImageResponseFormat = value.default || "auto";
    return (
        <div className="admin-image-response-format-editor space-y-2">
            <ParameterField label="response_format" description={translateStudio("studioCopy.s7bfa6522e655")} supported={value.supported} disabled={disabled} onChange={(supported) => onChange({ supported, default: supported ? defaultValue : "auto" })} />
            {value.supported ? (
                <Field label={translateStudio("studioCopy.s1625b580947a")}>
                    <SegmentedControl
                        block
                        disabled={disabled}
                        value={defaultValue}
                        options={[
                            { label: translateStudio("studioCopy.s7eb336e42cb5"), value: "auto" },
                            { label: "Base64", value: "b64_json" },
                            { label: "URL", value: "url" },
                        ]}
                        onChange={(next) => onChange({ supported: true, default: next as ImageResponseFormat })}
                    />
                </Field>
            ) : null}
        </div>
    );
}

function bytesToMB(value: number) {
    return value ? Math.round((value / (1024 * 1024)) * 10) / 10 : 0;
}

function mbToBytes(value: number | null) {
    return Math.max(0, Math.round(Number(value || 0) * 1024 * 1024));
}

function parseIntegerList(value: string) {
    return Array.from(
        new Set(
            value
                .split(",")
                .map((item) => Number(item.trim()))
                .filter((item) => Number.isInteger(item) && item > 0),
        ),
    ).sort((left, right) => left - right);
}
