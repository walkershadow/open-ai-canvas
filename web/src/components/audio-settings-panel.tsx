import { translate as translateStudio } from "@/i18n";
import { useId } from "react";
import { Input, InputNumber, Radio, Select } from "antd";
import { ImageSettingsTheme } from "@/components/image-settings-panel";
import {
    audioFormatOptionsForConfig,
    audioSpeedLabel,
    audioVoiceOptionsForConfig,
    isDoubaoAudioConfig,
    isEvoLinkSeedAudioConfig,
    isEvoLinkQwenAudioConfig,
    isMiniMaxSpeechConfig,
    normalizeAudioFormatForConfig,
    normalizeAudioSpeedValue,
    normalizeAudioVoiceForConfig,
} from "@/lib/audio-generation";
import type { CanvasTheme } from "@/lib/canvas-theme";
import type { AiConfig } from "@/stores/use-config-store";
import type { CanvasAudioSettingKey } from "@/components/canvas/canvas-audio-settings-popover";
import { canvasReferenceDisplayName, type CanvasResourceReference } from "@/lib/canvas/canvas-resource-references";
import type { CanvasAudioVoiceBinding } from "@/lib/canvas/canvas-audio-voice-bindings";
import { CanvasReferenceAudioPreview } from "@/components/canvas/canvas-reference-audio-preview";

type AudioSettingsPanelProps = {
    config: AiConfig & { audioVoiceBindings?: CanvasAudioVoiceBinding[] };
    referenceAudioLabels?: string[];
    references?: CanvasResourceReference[];
    onBindingsChange?: (bindings: CanvasAudioVoiceBinding[]) => void;
    onConfigChange: (key: CanvasAudioSettingKey, value: string) => void;
    theme: CanvasTheme;
    showTitle?: boolean;
    className?: string;
};

export function AudioSettingsPanel({ config, referenceAudioLabels, references = [], onBindingsChange, onConfigChange, theme, showTitle = true, className = "w-[var(--panel-width-compact)] space-y-4" }: AudioSettingsPanelProps) {
    const listId = useId();
    const doubao = isDoubaoAudioConfig(config);
    const evoLinkSeed = isEvoLinkSeedAudioConfig(config);
    const qwenAudio = isEvoLinkQwenAudioConfig(config);
    const miniMax = isMiniMaxSpeechConfig(config);
    const voice = normalizeAudioVoiceForConfig(config, config.audioVoice);
    const voices = audioVoiceOptionsForConfig(config);
    const currentVoice = voices.some((item) => item.value === voice) ? voices : [{ value: voice, label: voice || translateStudio("studioCopy.s924e1bc4bcfe") }, ...voices];
    const formats = audioFormatOptionsForConfig(config);
    const format = normalizeAudioFormatForConfig(config, config.audioFormat);
    const speed = normalizeAudioSpeedValue(config.audioSpeed);
    const selectVoice = (value: string) => onConfigChange("audioVoice", value);
    const referenceVoice = config.audioMode === "unified_edit" && Boolean(referenceAudioLabels?.length);
    const audioReferences = references.filter((reference) => reference.active && reference.kind === "audio");
    const characterReferences = references.filter((reference) => reference.active && reference.kind === "character");
    return (
        <ImageSettingsTheme theme={theme}>
            <section className={className} style={{ color: theme.node.text }} onPointerDown={(event) => event.stopPropagation()} onMouseDown={(event) => event.stopPropagation()} aria-label={translateStudio("studioCopy.s0c1bf8deb2fe")}>
                {showTitle ? <h3 className="text-base font-semibold">{translateStudio("studioCopy.s24c267e226db")}</h3> : null}
                <Radio.Group
                    aria-label={translateStudio("studioCopy.scaf4cf65b6a2")}
                    value={config.audioMode === "tts" || config.audioMode === "unified_edit" ? config.audioMode : referenceAudioLabels?.length ? "unified_edit" : "tts"}
                    onChange={(event) => onConfigChange("audioMode", event.target.value)}
                    options={[
                        { label: translateStudio("studioCopy.s66b5db95688f"), value: "tts" },
                        { label: translateStudio("studioCopy.s41318cd30bbc"), value: "unified_edit" },
                    ]}
                />
                {referenceVoice && characterReferences.length && onBindingsChange ? (
                    <fieldset className="space-y-2">
                        <legend className="text-xs" style={{ color: theme.node.muted }}>
                            {translateStudio("studioCopy.s3af1cbdaf56c")}
                            <span className="opacity-70">{translateStudio("studioCopy.s1735005dd9c9")}</span>
                        </legend>
                        {characterReferences.map((character) => {
                            const audioNodeId = config.audioVoiceBindings?.find((binding) => binding.characterNodeId === character.nodeId)?.audioNodeId || "";
                            const boundAudio = audioReferences.find((audio) => audio.nodeId === audioNodeId);
                            return (
                                <div key={character.nodeId} className="grid grid-cols-[minmax(48px,96px)_28px_minmax(0,160px)] items-center gap-2 text-xs">
                                    <span className="truncate" title={character.title}>
                                        {character.title || character.label}
                                    </span>
                                    <div className="flex w-7 items-center justify-center">{boundAudio ? <CanvasReferenceAudioPreview reference={boundAudio} compact buttonOnly /> : null}</div>
                                    <Select
                                        aria-label={translateStudio("studioCopy.sa455be04697e", { p0: character.title || character.label })}
                                        size="small"
                                        className="min-w-0 w-full"
                                        value={boundAudio?.nodeId}
                                        placeholder={translateStudio("studioCopy.s0caed9e37277")}
                                        options={audioReferences.map((audio) => ({ value: audio.nodeId, label: canvasReferenceDisplayName(audio) }))}
                                        onChange={(value) => onBindingsChange([...(config.audioVoiceBindings || []).filter((binding) => binding.characterNodeId !== character.nodeId), { characterNodeId: character.nodeId, audioNodeId: value }])}
                                    />
                                    {!boundAudio && audioNodeId ? (
                                        <span role="alert" className="col-span-3 text-xs">
                                            {translateStudio("studioCopy.s59e39fa07c8d")}
                                        </span>
                                    ) : null}
                                </div>
                            );
                        })}
                    </fieldset>
                ) : null}
                <fieldset className="space-y-2">
                    <legend className="mb-2 text-xs" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.s6ab9d2bde92c")}
                    </legend>
                    {referenceVoice ? (
                        <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                            {translateStudio("studioCopy.s7cdd99c6e245")}
                            {referenceAudioLabels!.join("、")}
                            {translateStudio("studioCopy.s61cddeb284c6")}
                        </p>
                    ) : evoLinkSeed ? (
                        <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                            {translateStudio("studioCopy.s1e30f411fb90")}
                        </p>
                    ) : doubao ? (
                        <>
                            <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                                {translateStudio("studioCopy.s1f977e066c1f")}
                            </p>
                            <Input aria-label={translateStudio("studioCopy.s88119e94ac54")} value={voice} allowClear placeholder={translateStudio("studioCopy.s6b5ed6241b6f")} onChange={(event) => selectVoice(event.target.value.trim())} />
                            {referenceAudioLabels !== undefined ? (
                                <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                                    {config.audioMode === "unified_edit" ? translateStudio("studioCopy.se121f52fe272") : translateStudio("studioCopy.s861c0c7ebd25")}
                                </p>
                            ) : null}
                            <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                                {translateStudio("studioCopy.sb1334b1a6deb")}
                            </p>
                        </>
                    ) : (
                        <>
                            <Input
                                aria-label={translateStudio("studioCopy.se1f49db70dd1")}
                                value={qwenAudio ? voice : config.audioVoice || ""}
                                list={listId}
                                placeholder={translateStudio("studioCopy.sbc8dfb96b5b2")}
                                onChange={(event) => selectVoice(event.target.value)}
                            />
                            <datalist id={listId}>
                                {currentVoice.map((item) => (
                                    <option value={item.value} key={item.value}>
                                        {item.label}
                                    </option>
                                ))}
                            </datalist>
                            <Radio.Group aria-label={translateStudio("studioCopy.s4b0fca8d0658")} value={voice} onChange={(event) => selectVoice(event.target.value)} options={currentVoice} className="flex flex-wrap gap-2" />
                        </>
                    )}
                </fieldset>
                <fieldset>
                    <legend className="mb-2 text-xs" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.s13d2e4730757")}
                    </legend>
                    <Radio.Group aria-label={translateStudio("studioCopy.s13d2e4730757")} value={format} options={formats} onChange={(event) => onConfigChange("audioFormat", event.target.value)} className="flex flex-wrap gap-2" />
                </fieldset>
                <fieldset className="space-y-2">
                    <legend className="mb-2 text-xs" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.scd97a36868f3")}
                    </legend>
                    {referenceVoice ? (
                        <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                            {translateStudio("studioCopy.s04a101b17534")}
                        </p>
                    ) : (
                        <>
                            <Radio.Group
                                aria-label={translateStudio("studioCopy.sb508bd792306")}
                                value={speed}
                                options={["0.75", "1", "1.25", "1.5"].map((value) => ({ value, label: audioSpeedLabel(value) }))}
                                onChange={(event) => onConfigChange("audioSpeed", event.target.value)}
                            />
                            <InputNumber
                                aria-label={translateStudio("studioCopy.s4eb28b6e2916")}
                                min={miniMax || evoLinkSeed || qwenAudio ? 0.5 : 0.25}
                                max={miniMax || evoLinkSeed || qwenAudio ? 2 : 4}
                                step={0.05}
                                value={Number(speed)}
                                className="w-full"
                                onChange={(value) => {
                                    if (value !== null) onConfigChange("audioSpeed", normalizeAudioSpeedValue(String(value)));
                                }}
                            />
                            {doubao ? (
                                <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                                    {translateStudio("studioCopy.s836996dbba2e")}
                                </p>
                            ) : null}
                        </>
                    )}
                </fieldset>
                {evoLinkSeed ? (
                    <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.s577d57f74674")}
                    </p>
                ) : qwenAudio ? (
                    <label className="flex flex-col gap-2 text-xs" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.scc18c8146641")}
                        <Input.TextArea
                            aria-label={translateStudio("studioCopy.s22637f419d04")}
                            rows={3}
                            value={config.audioInstructions || ""}
                            placeholder={translateStudio("studioCopy.s59fe69e8da29")}
                            onChange={(event) => onConfigChange("audioInstructions", event.target.value)}
                        />
                        <span>{translateStudio("studioCopy.sd1cc0b2cc299")}</span>
                    </label>
                ) : doubao ? (
                    <details className="space-y-2 text-xs" style={{ color: theme.node.muted }}>
                        <summary className="cursor-pointer">{translateStudio("studioCopy.s59025c20ebc8")}</summary>
                        <p className="leading-5">{translateStudio("studioCopy.s73395e50647c")}</p>
                        <p className="leading-5">{translateStudio("studioCopy.s31ccfaa37aba")}</p>
                        <p className="leading-5">{translateStudio("studioCopy.s0788ceaeb220")}</p>
                        <p className="leading-5">{translateStudio("studioCopy.s0bcb23771882")}</p>
                        <p className="leading-5">{translateStudio("studioCopy.s123444a0cbd7")}</p>
                        <p className="leading-5">{translateStudio("studioCopy.sd0227c5460f9")}</p>
                    </details>
                ) : miniMax ? (
                    <p className="text-xs leading-5" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.s6d56dc030e89")}
                    </p>
                ) : (
                    <label className="flex flex-col gap-2 text-xs" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.s22637f419d04")}
                        <Input.TextArea
                            aria-label={translateStudio("studioCopy.s22637f419d04")}
                            rows={3}
                            value={config.audioInstructions || ""}
                            placeholder={translateStudio("studioCopy.s994d32e5f752")}
                            onChange={(event) => onConfigChange("audioInstructions", event.target.value)}
                        />
                    </label>
                )}
            </section>
        </ImageSettingsTheme>
    );
}
