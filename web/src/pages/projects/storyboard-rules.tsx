import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { Dropdown, Input, InputNumber, Slider } from "antd";
import { ChevronDown, Film, TriangleAlert } from "lucide-react";

import {
    averageShotSeconds,
    clampEpisodeSeconds,
    DIALOGUE_LIMITS,
    DIALOGUE_PRESETS,
    dialogueRule,
    DIRECTION_LEVEL_MAX,
    DIRECTION_LEVEL_MIN,
    EPISODE_PRESETS,
    formatEpisodeSeconds,
    lineTarget,
    longestLineSeconds,
    MAX_EPISODE_SECONDS,
    MAX_SEGMENT_SECONDS,
    MIN_EPISODE_SECONDS,
    MIN_SEGMENT_SECONDS,
    MIN_TRANSITION_MS,
    normalizeStoryboard,
    parseEpisodeSeconds,
    segmentLimits,
    segmentTargetSeconds,
    shotTarget,
    TRANSITION_LABEL,
    type DialogueRule,
    type SegmentLimits,
} from "@/lib/drama/storyboard";
import type { DramaDialogue, DramaPacing, DramaSegmentMode, DramaStoryboardSettings } from "@/services/api/drama";

/** 单集时长：可直接输入“5分钟 / 300 / 2:30”，也可点右侧从常用时长里选。 */
export function EpisodeDurationInput({ value, onChange }: { value: number; onChange: (seconds: number) => void }) {
    const [text, setText] = useState(formatEpisodeSeconds(value));
    const [error, setError] = useState("");
    const [open, setOpen] = useState(false);
    useEffect(() => setText(formatEpisodeSeconds(value)), [value]);
    const commit = (raw: string) => {
        const parsed = parseEpisodeSeconds(raw);
        if (parsed === null) {
            setError(translateStudio("studioCopy.s378bfda8671a"));
            setText(formatEpisodeSeconds(value));
            return;
        }
        const seconds = clampEpisodeSeconds(parsed);
        setError(seconds !== parsed ? translateStudio("studioCopy.sd4c68b73253f", { p0: formatEpisodeSeconds(MIN_EPISODE_SECONDS), p1: formatEpisodeSeconds(MAX_EPISODE_SECONDS) }) : "");
        onChange(seconds);
        setText(formatEpisodeSeconds(seconds));
    };
    return (
        <div className="drama-field">
            <Dropdown
                open={open}
                onOpenChange={setOpen}
                trigger={["click"]}
                placement="bottomLeft"
                menu={{
                    selectable: true,
                    selectedKeys: [String(value)],
                    items: EPISODE_PRESETS.map((seconds) => ({
                        key: String(seconds),
                        label: (
                            <span className="drama-duration-option">
                                <span>{formatEpisodeSeconds(seconds)}</span>
                                <small>
                                    {seconds}
                                    {translateStudio("studioCopy.s9dcdc2b289b9")}
                                </small>
                            </span>
                        ),
                    })),
                    onClick: ({ key }) => {
                        setOpen(false);
                        setError("");
                        onChange(Number(key));
                    },
                }}
            >
                <Input
                    value={text}
                    placeholder={translateStudio("studioCopy.sfa6540c1e4a3")}
                    aria-label={translateStudio("studioCopy.se2880b26fb73")}
                    onChange={(event) => {
                        setText(event.target.value);
                        setError("");
                    }}
                    onBlur={() => commit(text)}
                    onPressEnter={(event) => {
                        commit(text);
                        setOpen(false);
                        (event.target as HTMLInputElement).blur();
                    }}
                    suffix={<ChevronDown className={`size-3.5 opacity-50 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />}
                />
            </Dropdown>
            {error ? (
                <small className="drama-field-error">{error}</small>
            ) : (
                <small className="drama-field-hint">
                    {translateStudio("studioCopy.s5890c084b931")}
                    {Math.round((value / 60) * 10) / 10}
                    {translateStudio("studioCopy.sdc8837462638")}
                </small>
            )}
        </div>
    );
}

const SEGMENT_MODES: Array<{ value: DramaSegmentMode; label: string; detail: string }> = [
    { value: "auto", label: translateStudio("studioCopy.s8fffc40833fb"), detail: translateStudio("studioCopy.s5a5e82eccd7e") },
    { value: "fixed", label: translateStudio("studio.fixedDuration"), detail: translateStudio("studioCopy.s429d44ab4b33") },
    { value: "range", label: translateStudio("studioCopy.sae72b532f4b8"), detail: translateStudio("studioCopy.s4f9df3f5493e") },
];

/** 剧情段切法的一句话说明，分镜规则卡与剧本页共用。 */
export function segmentRuleLabel(limits: SegmentLimits) {
    if (limits.mode === "fixed") return translateStudio("studioCopy.s95db2bea3182", { p0: limits.max });
    if (limits.mode === "range") return translateStudio("studioCopy.sa7b9b5c423c1", { p0: limits.min, p1: limits.max });
    return limits.max ? translateStudio("studioCopy.sf22fe02ef83e", { p0: limits.max }) : translateStudio("studioCopy.s8e234c71a89e");
}
/** 与后端 production.pacingRules 一致，从快到慢。 */
const PACING: Array<{ value: DramaPacing; label: string; detail: string }> = [
    { value: "rapid", label: translateStudio("studioCopy.s2c5821027457"), detail: translateStudio("studioCopy.scb77c8988f63") },
    { value: "fast", label: translateStudio("studioCopy.s2846d6305575"), detail: translateStudio("studioCopy.sd235b4b59022") },
    { value: "standard", label: translateStudio("library.assets.density.standard"), detail: translateStudio("studioCopy.s7e0159a62c7a") },
    { value: "relaxed", label: translateStudio("studioCopy.s0e302b4b3338"), detail: translateStudio("studioCopy.s4665cf5a6af5") },
    { value: "slow", label: translateStudio("studioCopy.s42269e2627f4"), detail: translateStudio("studioCopy.s325e89b89236") },
];
/** 具体数值由 dialogueRule 给出，这里只写适用场景。 */
const DIALOGUE: Array<{ value: DramaDialogue; label: string; detail: string }> = [
    { value: "dense", label: translateStudio("studioCopy.s638668bac9d5"), detail: translateStudio("studioCopy.scb8b9c1af3a9") },
    { value: "standard", label: translateStudio("library.assets.density.standard"), detail: translateStudio("studioCopy.see448a506372") },
    { value: "sparse", label: translateStudio("studioCopy.s1228949e418e"), detail: translateStudio("studioCopy.s2e2430d12151") },
    { value: "custom", label: translateStudio("studioCopy.s4eafa9e925b3"), detail: translateStudio("studioCopy.s214d6e407515") },
];

/** 对白参数的一句话说明：直接写出语速，回答“这一档说多快”。 */
function dialogueRuleText(rule: DialogueRule) {
    return translateStudio("studioCopy.sfe11a90b68d2", { p0: rule.lineSeconds, p1: rule.lineMaxRunes, p2: rule.speechRate, p3: rule.linePauseMs / 1000 });
}
/** 1–10 档按五段说明，与后端 production.performanceBands / cameraBands 同一口径：1–2、3–4、5–6、7–8、9–10。 */
type LevelBand = { label: string; detail: string };
const PERFORMANCE_BANDS: LevelBand[] = [
    { label: translateStudio("studioCopy.sa7b19767290f"), detail: translateStudio("studioCopy.s7419f7d1088b") },
    { label: translateStudio("studioCopy.s1228949e418e"), detail: translateStudio("studioCopy.sb5bda19af64d") },
    { label: translateStudio("studioCopy.s4f1240839836"), detail: translateStudio("studioCopy.s5dbf91dfbfe8") },
    { label: translateStudio("studioCopy.sd4ca680ee711"), detail: translateStudio("studioCopy.sf34bccf8c98a") },
    { label: translateStudio("studioCopy.sb12534408af8"), detail: translateStudio("studioCopy.s2b6a60580b61") },
];
const CAMERA_BANDS: LevelBand[] = [
    { label: translateStudio("studioCopy.sbe98c07b13ac"), detail: translateStudio("studioCopy.seaaab8f001de") },
    { label: translateStudio("studioCopy.s8d972cf00664"), detail: translateStudio("studioCopy.sa77218ad9904") },
    { label: translateStudio("library.assets.density.standard"), detail: translateStudio("studioCopy.s7b212f3c6b3d") },
    { label: translateStudio("studioCopy.s5802bb2f6435"), detail: translateStudio("studioCopy.s9bdcf95f4269") },
    { label: translateStudio("studioCopy.sa2487774e713"), detail: translateStudio("studioCopy.sdad76141ad79") },
];
const TRANSITIONS: Array<{ value: DramaStoryboardSettings["transition"]; label: string; detail: string }> = [
    { value: "auto", label: translateStudio("studioCopy.s8fffc40833fb"), detail: translateStudio("studioCopy.sbba6a9d2c4b8") },
    { value: "cut", label: TRANSITION_LABEL.cut, detail: translateStudio("studioCopy.s58294e04010b") },
    { value: "fadeblack", label: TRANSITION_LABEL.fadeblack, detail: translateStudio("studioCopy.sb0f771db2ff3") },
    { value: "fadewhite", label: TRANSITION_LABEL.fadewhite, detail: translateStudio("studioCopy.s8b097fb2d0c5") },
];

/** 有限档位滑杆：每档一个刻度，只能停在刻度上，下方说明当前档位。 */
function ChoiceSlider<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: Array<{ value: V; label: string; detail: string }>; onChange: (value: V) => void }) {
    const index = Math.max(
        0,
        options.findIndex((item) => item.value === value),
    );
    const current = options[index];
    return (
        <div className="drama-sbrules-level">
            <Slider
                className="drama-sbrules-slider"
                min={0}
                max={options.length - 1}
                step={1}
                marks={Object.fromEntries(options.map((item, position) => [position, item.label]))}
                value={index}
                tooltip={{ open: false }}
                aria-label={label}
                aria-valuetext={current.label}
                onChange={(next) => onChange(options[Number(next)]?.value ?? current.value)}
            />
            <span className="drama-sbrules-hint">
                {current.label}：{current.detail}
            </span>
        </div>
    );
}

/** 1–10 档滑杆：刻度标出五段名称，右侧显示当前档位，下方说明这一段在提示词里意味着什么。 */
function LevelSlider({ label, value, bands, onChange }: { label: string; value: number; bands: LevelBand[]; onChange: (value: number) => void }) {
    const band = bands[Math.min(bands.length - 1, Math.floor((value - DIRECTION_LEVEL_MIN) / 2))];
    const marks = Object.fromEntries(bands.map((item, index) => [DIRECTION_LEVEL_MIN + index * 2 + (index === bands.length - 1 ? 1 : 0), item.label]));
    return (
        <div className="drama-sbrules-level">
            <div className="drama-sbrules-level-track">
                <Slider
                    className="drama-sbrules-slider"
                    min={DIRECTION_LEVEL_MIN}
                    max={DIRECTION_LEVEL_MAX}
                    step={1}
                    marks={marks}
                    value={value}
                    tooltip={{ formatter: (next) => `${next} · ${bands[Math.min(bands.length - 1, Math.floor(((next ?? value) - DIRECTION_LEVEL_MIN) / 2))].label}` }}
                    aria-label={label}
                    aria-valuetext={translateStudio("studioCopy.s3c5bc489d00e", { p0: value, p1: band.label })}
                    onChange={(next) => onChange(Number(next))}
                />
                <b className="drama-sbrules-level-value">
                    {value}
                    <small>/{DIRECTION_LEVEL_MAX}</small>
                </b>
            </div>
            <span className="drama-sbrules-hint">
                {band.label}：{band.detail}
            </span>
        </div>
    );
}

function Segmented<V extends string | number>({ label, value, options, onChange }: { label: string; value: V; options: Array<{ value: V; label: string; detail?: string }>; onChange: (value: V) => void }) {
    return (
        <div className="drama-tabs is-block" role="radiogroup" aria-label={label}>
            {options.map((item) => (
                <button key={String(item.value)} type="button" role="radio" className="drama-tab" aria-checked={value === item.value} title={item.detail} onClick={() => onChange(item.value)}>
                    {item.label}
                </button>
            ))}
        </div>
    );
}

/**
 * 分镜规则：决定剧情段多长、段内镜头节奏、台词密度与转场。改编剧本前设置，之后修改对新改编的集生效。
 * onEpisodeSecondsChange 有值时把“单集时长”作为第一行放进来；bare 用于已有外框的卡片内。
 */
export function StoryboardRules({
    value,
    onChange,
    episodeSeconds,
    onEpisodeSecondsChange,
    maxVideoSeconds,
    videoModelLabel,
    bare,
}: {
    value?: DramaStoryboardSettings;
    onChange: (value: DramaStoryboardSettings) => void;
    episodeSeconds: number;
    onEpisodeSecondsChange?: (seconds: number) => void;
    maxVideoSeconds?: number;
    videoModelLabel?: string;
    bare?: boolean;
}) {
    const rules = normalizeStoryboard(value);
    const set = (patch: Partial<DramaStoryboardSettings>) => onChange(normalizeStoryboard({ ...rules, ...patch }));
    const dialogue = dialogueRule(rules);
    const longest = longestLineSeconds(dialogue);
    // 第一次切到自定义时从当前档位的数值起步；填过的自定义值保留。
    const chooseDialogue = (next: DramaDialogue) => {
        if (next !== "custom" || rules.dialogue === "custom") return set({ dialogue: next });
        const base = DIALOGUE_PRESETS[rules.dialogue];
        set({ dialogue: next, speechRate: rules.speechRate || base.speechRate, lineSeconds: rules.lineSeconds || base.lineSeconds, lineMaxRunes: rules.lineMaxRunes || base.lineMaxRunes, linePauseMs: rules.linePauseMs || base.linePauseMs });
    };
    const dialogueNumber = (key: keyof DialogueRule, label: string, prefix: string, suffix: string, step: number, precision: number) => (
        <InputNumber
            className="drama-sbrules-number is-wide"
            size="small"
            min={DIALOGUE_LIMITS[key].min}
            max={DIALOGUE_LIMITS[key].max}
            step={step}
            precision={precision}
            value={dialogue[key]}
            prefix={prefix}
            suffix={suffix}
            aria-label={label}
            onChange={(next) => {
                if (typeof next === "number") set({ [key]: next } as Partial<DramaStoryboardSettings>);
            }}
        />
    );
    const limits = segmentLimits(rules, maxVideoSeconds);
    const target = segmentTargetSeconds(limits);
    const modelName = videoModelLabel || translateStudio("studioCopy.sa0afda31af33");
    // 用户填的秒数超过模型单次上限时按上限执行，明确告诉用户而不是静默改值。
    const requested = rules.segmentMode === "fixed" ? rules.segmentSeconds : rules.segmentMode === "range" ? rules.segmentMaxSeconds : 0;
    const capped = Boolean(maxVideoSeconds && requested > maxVideoSeconds);
    const number = (value: number, onValue: (seconds: number) => void, label: string, bounds: { min: number; max: number }) => (
        <InputNumber
            className="drama-sbrules-number"
            size="small"
            min={bounds.min}
            max={bounds.max}
            precision={0}
            value={value}
            suffix={translateStudio("studioCopy.s9dcdc2b289b9")}
            aria-label={label}
            onChange={(next) => {
                if (typeof next === "number") onValue(next);
            }}
        />
    );
    return (
        <div className={`drama-sbrules ${bare ? "is-bare" : ""}`}>
            {onEpisodeSecondsChange ? (
                <div className="drama-sbrules-row">
                    <span className="drama-sbrules-label">{translateStudio("studioCopy.se2880b26fb73")}</span>
                    <div className="drama-sbrules-duration">
                        <EpisodeDurationInput value={episodeSeconds} onChange={onEpisodeSecondsChange} />
                    </div>
                </div>
            ) : null}
            <div className="drama-sbrules-row">
                <span className="drama-sbrules-label">{translateStudio("canvasA.dramaAdopt.segment")}</span>
                <div className="drama-sbrules-segment">
                    <Segmented label={translateStudio("studioCopy.see80c1e84582")} value={rules.segmentMode} options={SEGMENT_MODES} onChange={(segmentMode) => set({ segmentMode })} />
                    {rules.segmentMode === "fixed" ? number(rules.segmentSeconds, (segmentSeconds) => set({ segmentSeconds }), translateStudio("studioCopy.s992592183e73"), { min: MIN_SEGMENT_SECONDS, max: MAX_SEGMENT_SECONDS }) : null}
                    {rules.segmentMode === "range" ? (
                        <>
                            {number(rules.segmentMinSeconds, (segmentMinSeconds) => set({ segmentMinSeconds }), translateStudio("studioCopy.sf3bb30c57a15"), { min: MIN_SEGMENT_SECONDS, max: rules.segmentMaxSeconds })}
                            <span className="drama-sbrules-dash">{translateStudio("studioCopy.s65edbf9f1c67")}</span>
                            {number(rules.segmentMaxSeconds, (segmentMaxSeconds) => set({ segmentMaxSeconds }), translateStudio("studioCopy.saa7d788f8743"), { min: rules.segmentMinSeconds, max: MAX_SEGMENT_SECONDS })}
                        </>
                    ) : null}
                    <span className="drama-sbrules-hint">
                        {rules.segmentMode === "auto"
                            ? maxVideoSeconds
                                ? translateStudio("studioCopy.sc762428c6e4b", { p0: maxVideoSeconds, p1: modelName })
                                : translateStudio("studioCopy.s2a5545c48755")
                            : SEGMENT_MODES.find((item) => item.value === rules.segmentMode)?.detail}
                    </span>
                </div>
            </div>
            <div className="drama-sbrules-row">
                <span className="drama-sbrules-label">{translateStudio("studioCopy.s71625b31c36d")}</span>
                <ChoiceSlider label={translateStudio("studioCopy.s71625b31c36d")} value={rules.pacing} options={PACING} onChange={(pacing) => set({ pacing })} />
            </div>
            <div className="drama-sbrules-row">
                <span className="drama-sbrules-label">{translateStudio("studioCopy.s6234ad6d635a")}</span>
                <div className="drama-sbrules-segment">
                    <Segmented label={translateStudio("studioCopy.s6234ad6d635a")} value={rules.dialogue} options={DIALOGUE} onChange={chooseDialogue} />
                    {rules.dialogue === "custom" ? (
                        <>
                            {dialogueNumber("speechRate", translateStudio("studioCopy.s6851d227f06e"), translateStudio("studioCopy.scd97a36868f3"), translateStudio("studioCopy.s8ec9d5f01129"), 0.1, 1)}
                            {dialogueNumber("lineSeconds", translateStudio("studioCopy.s5b72847d288d"), translateStudio("studioCopy.sd8b82d5765fa"), translateStudio("studioCopy.s87fd5ae55df9"), 0.5, 1)}
                            {dialogueNumber("lineMaxRunes", translateStudio("studioCopy.s71171ef83f33"), translateStudio("studioCopy.s950d1ba9674a"), translateStudio("studioCopy.sa691bed63016"), 1, 0)}
                            {dialogueNumber("linePauseMs", translateStudio("studioCopy.sb7d486c72ff9"), translateStudio("studioCopy.s3d148c1d7dc6"), translateStudio("studioCopy.s9659733917ec"), 50, 0)}
                        </>
                    ) : null}
                    <span className="drama-sbrules-hint">
                        {DIALOGUE.find((item) => item.value === rules.dialogue)?.label}：{dialogueRuleText(dialogue)}
                        {rules.dialogue === "custom" ? translateStudio("studioCopy.s6e13fa799f10", { p0: longest }) : `，${DIALOGUE.find((item) => item.value === rules.dialogue)?.detail}`}
                    </span>
                </div>
            </div>
            {rules.dialogue === "custom" && longest > dialogue.lineSeconds ? (
                <p className="drama-sbrules-warn">
                    <TriangleAlert className="size-3.5 shrink-0" />
                    {translateStudio("studioCopy.s950d1ba9674a")}
                    {dialogue.lineMaxRunes}
                    {translateStudio("studioCopy.sccb887da3b28")}
                    {dialogue.speechRate}
                    {translateStudio("studioCopy.s40e22546e7f7")}
                    {longest}
                    {translateStudio("studioCopy.sf4ed70ca8de7")}
                    {dialogue.lineSeconds}
                    {translateStudio("studioCopy.s35e089b8fc68")}
                </p>
            ) : null}
            <div className="drama-sbrules-row">
                <span className="drama-sbrules-label">{translateStudio("studioCopy.sb0afd784193e")}</span>
                <LevelSlider label={translateStudio("studioCopy.sb0afd784193e")} value={rules.performance} bands={PERFORMANCE_BANDS} onChange={(performance) => set({ performance })} />
            </div>
            <div className="drama-sbrules-row">
                <span className="drama-sbrules-label">{translateStudio("studioCopy.s99a9e3c565e0")}</span>
                <LevelSlider label={translateStudio("studioCopy.s99a9e3c565e0")} value={rules.cameraMotion} bands={CAMERA_BANDS} onChange={(cameraMotion) => set({ cameraMotion })} />
            </div>
            <div className="drama-sbrules-row">
                <span className="drama-sbrules-label">{translateStudio("studioCopy.s12bb64579c19")}</span>
                <Segmented label={translateStudio("studioCopy.sa4ecb36c2045")} value={rules.transition} options={TRANSITIONS} onChange={(transition) => set({ transition })} />
            </div>
            {rules.transition !== "cut" ? (
                <div className="drama-sbrules-row">
                    <span className="drama-sbrules-label">{translateStudio("studioCopy.s92ef24b9fb16")}</span>
                    <InputNumber
                        className="drama-sbrules-number"
                        min={MIN_TRANSITION_MS}
                        max={1500}
                        step={50}
                        value={rules.transitionMs}
                        onChange={(next) => set({ transitionMs: next || MIN_TRANSITION_MS })}
                        suffix={translateStudio("studioCopy.s9659733917ec")}
                        aria-label={translateStudio("studioCopy.s92ef24b9fb16")}
                    />
                    <span className="drama-sbrules-hint">{TRANSITIONS.find((item) => item.value === rules.transition)?.detail}</span>
                </div>
            ) : null}
            <div className="drama-sbrules-summary">
                <Film className="size-3.5" />
                <span>
                    {translateStudio("studioCopy.sa883fc832fe0")}
                    <b>{shotTarget(rules, episodeSeconds)}</b>
                    {translateStudio("studioCopy.s0dc04899cd12")}
                    <b>{lineTarget(rules, episodeSeconds)}</b>
                    {translateStudio("studioCopy.s97a4ad25d989")}
                    {target ? (
                        <>
                            {" "}
                            · {segmentRuleLabel(limits)}，{limits.mode === "auto" ? translateStudio("studioCopy.s7ef93a55e5a1") : translateStudio("studioCopy.s5890c084b931")} <b>{Math.max(1, Math.ceil(episodeSeconds / target))}</b>
                            {translateStudio("studioCopy.s31ccad0a64c8")}
                            <b>{Math.max(1, Math.round(target / averageShotSeconds(rules)))}</b>
                            {translateStudio("studioCopy.s601e41f3ade6")}
                        </>
                    ) : null}
                </span>
            </div>
            {capped ? (
                <p className="drama-sbrules-warn">
                    <TriangleAlert className="size-3.5 shrink-0" />
                    {modelName}
                    {translateStudio("studioCopy.s330efd08001d")}
                    {maxVideoSeconds}
                    {translateStudio("studioCopy.sbd795ea89bff")}
                    {rules.segmentMode === "fixed" ? translateStudio("studioCopy.s78b6c12aa970", { p0: maxVideoSeconds }) : translateStudio("studioCopy.s0eb72adbe83c", { p0: maxVideoSeconds })}。
                </p>
            ) : null}
        </div>
    );
}
