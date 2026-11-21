import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo } from "react";
import { useSkillLibraryAccess } from "@/lib/skill-access";
import { useUserStore } from "@/stores/use-user-store";
import { Button, Select } from "antd";
import { TriangleAlert } from "lucide-react";

import { dramaChoiceKey, dramaVideoResolutionTiers, dramaVideoResolutionValue } from "@/lib/drama/model-choice";
import { formatVideoResolutionLabel, videoResolutionComparisonKey } from "@/lib/video-generation-options";
import type { DramaAssetSettings, DramaCastKind, DramaModelChoice, DramaModelOption, DramaModelOverride, DramaModels, DramaSkillRef, DramaTextThinking } from "@/services/api/drama";
import { THINKING_REQUEST_OPTIONS, type ThinkingRequest } from "@/lib/text-thinking";

import { DramaModelPicker, useDramaModelCatalog } from "./drama-model-picker";
import { PromptSkillField, type DramaSkillStep } from "./prompt-skill";

// 制作步骤的模型与技能：每个文字步骤一行（文本模型 + 写作技能），每类参考图一行（图片模型 + 分辨率）。
// 单独指定的模型为空时沿用“制作模型”里的默认模型，行内显示实际会用哪个。

const TEXT_STEPS: Array<{ step: DramaSkillStep; override: DramaModelOverride; label: string; hint: string }> = [
    { step: "bible", override: "bibleText", label: translateStudio("studioCopy.sb1f4e6fff0a5"), hint: translateStudio("studioCopy.sbdc796cd0886") },
    { step: "script", override: "scriptText", label: translateStudio("studioCopy.s76335ad50b98"), hint: translateStudio("studioCopy.s54dc9515ae86") },
    { step: "prompt", override: "promptText", label: translateStudio("studioCopy.s44cb4aae5051"), hint: translateStudio("studioCopy.s3630b6f8bc2f") },
];

const IMAGE_KINDS: Array<{ kind: DramaCastKind; override: DramaModelOverride; resolution: "resolution" | "propResolution" | "sceneResolution"; label: string; hint: string }> = [
    { kind: "character", override: "characterImage", resolution: "resolution", label: translateStudio("studioCopy.sc47b54e84e79"), hint: translateStudio("studioCopy.s1fac7b5b8f2e") },
    { kind: "prop", override: "propImage", resolution: "propResolution", label: translateStudio("studioCopy.s7483f8ec95d8"), hint: translateStudio("studioCopy.sde88979e5254") },
    { kind: "scene", override: "sceneImage", resolution: "sceneResolution", label: translateStudio("studioCopy.s7f72f06a8877"), hint: translateStudio("studioCopy.sa4e16c0e07c0") },
];

export type DramaStepSkills = { bible?: DramaSkillRef; script?: DramaSkillRef; prompt?: DramaSkillRef };
type DramaTextStep = keyof NonNullable<DramaTextThinking>;

const SKILL_FIELD: Record<DramaSkillStep, keyof DramaStepSkills> = { bible: "bible", script: "script", prompt: "prompt" };

function overrideOf(models: Partial<DramaModels> | undefined, key: DramaModelOverride) {
    const choice = models?.[key];
    return dramaChoiceKey(choice) ? choice : undefined;
}

function tierLabel(tier: string) {
    return tier.toUpperCase();
}

/** 一行里的模型选择：未单独指定时占位显示默认模型，指定后可一键恢复跟随默认。 */
function OverridePicker({ capability, value, fallback, onChange }: { capability: "text" | "image"; value?: DramaModelChoice; fallback?: DramaModelChoice; onChange: (choice?: DramaModelChoice) => void }) {
    return (
        <div className="drama-step-model">
            <DramaModelPicker capability={capability} size="sm" showPrice={false} value={value} placeholder={translateStudio("studioCopy.sfd65674432c1", { p0: fallback?.label ? ` · ${fallback.label}` : "" })} onChange={onChange} />
            {value ? (
                <Button size="small" type="text" onClick={() => onChange(undefined)}>
                    {translateStudio("studioCopy.sa44f9f9fcaca")}
                </Button>
            ) : null}
        </div>
    );
}

/** 文字步骤：资产提取、分镜拆分、视频提示词各自的文本模型与写作技能。 */
export function DramaTextSteps({
    models,
    onModelsChange,
    skills,
    onSkillChange,
    textThinking,
    onThinkingChange,
}: {
    models?: Partial<DramaModels>;
    onModelsChange: (patch: Partial<DramaModels>) => void;
    skills: DramaStepSkills;
    onSkillChange: (step: DramaSkillStep, value?: DramaSkillRef) => void;
    textThinking: DramaTextThinking;
    onThinkingChange: (step: DramaTextStep, value: ThinkingRequest) => void;
}) {
    const canUseSkills = useSkillLibraryAccess();
    const hydrated = useUserStore((state) => state.hydrated);
    useEffect(() => {
        if (!hydrated || canUseSkills) return;
        const selected = TEXT_STEPS.find((item) => skills[SKILL_FIELD[item.step]]);
        if (selected) onSkillChange(selected.step, undefined);
    }, [canUseSkills, hydrated, skills, onSkillChange]);
    return (
        <div className="drama-steps" role="list" aria-label={translateStudio("studioCopy.sf074a508d315")}>
            <div className="drama-step-row" role="listitem">
                <div className="drama-step-label">
                    <strong>{translateStudio("studioCopy.sea9cc0590e2b")}</strong>
                    <small>{translateStudio("studioCopy.s820f28522f34")}</small>
                </div>
                <div className="drama-step-field">
                    <span className="drama-step-caption">{translateStudio("studioCopy.sd027815844af")}</span>
                    <small className="drama-step-note">
                        {translateStudio("studioCopy.s03f1ed062a80")}
                        {models?.text?.label ? ` · ${models.text.label}` : ""}
                    </small>
                </div>
                {canUseSkills && (
                    <div className="drama-step-field">
                        <span className="drama-step-caption">{translateStudio("nav.sidebar.skills")}</span>
                        <small className="drama-step-note">{translateStudio("studioCopy.s9866388fd74e")}</small>
                    </div>
                )}
                <div className="drama-step-field">
                    <span className="drama-step-caption">{translateStudio("studioCopy.sa431bcd0ae89")}</span>
                    <Select aria-label={translateStudio("studioCopy.s2dc50a9b8d85")} value={textThinking.plan || "auto"} options={THINKING_REQUEST_OPTIONS} onChange={(value) => onThinkingChange("plan", value)} />
                </div>
            </div>
            {TEXT_STEPS.map((item) => (
                <div key={item.step} className="drama-step-row" role="listitem">
                    <div className="drama-step-label">
                        <strong>{item.label}</strong>
                        <small>{item.hint}</small>
                    </div>
                    <div className="drama-step-field">
                        <span className="drama-step-caption">{translateStudio("studioCopy.sd027815844af")}</span>
                        <OverridePicker capability="text" value={overrideOf(models, item.override)} fallback={models?.text} onChange={(choice) => onModelsChange({ [item.override]: choice || {} })} />
                    </div>
                    {canUseSkills && (
                        <div className="drama-step-field">
                            <span className="drama-step-caption">{translateStudio("nav.sidebar.skills")}</span>
                            <PromptSkillField compact step={item.step} value={skills[SKILL_FIELD[item.step]]} onChange={(value) => onSkillChange(item.step, value)} />
                        </div>
                    )}
                    <div className="drama-step-field">
                        <span className="drama-step-caption">{translateStudio("studioCopy.sa431bcd0ae89")}</span>
                        <Select aria-label={translateStudio("studioCopy.s048958d477f7", { p0: item.label })} value={textThinking[item.step] || "auto"} options={THINKING_REQUEST_OPTIONS} onChange={(value) => onThinkingChange(item.step, value)} />
                    </div>
                </div>
            ))}
        </div>
    );
}

/** 参考图：角色、道具、场景各自的图片模型与分辨率。分辨率档位取自该类实际使用的图片模型。 */
export function DramaAssetImageModels({
    models,
    onModelsChange,
    assets,
    onAssetsChange,
}: {
    models?: Partial<DramaModels>;
    onModelsChange: (patch: Partial<DramaModels>) => void;
    assets?: DramaAssetSettings;
    onAssetsChange: (assets: DramaAssetSettings) => void;
}) {
    const catalog = useDramaModelCatalog().data;
    const optionFor = (choice?: DramaModelChoice) => catalog?.options.image?.find((option) => dramaChoiceKey(option.choice) === dramaChoiceKey(choice));
    return (
        <div className="drama-steps" role="list" aria-label={translateStudio("studioCopy.se3b7e2e088c0")}>
            {IMAGE_KINDS.map((item) => {
                const override = overrideOf(models, item.override);
                const option = optionFor(override || models?.image);
                const tiers = option?.imageResolutions || [];
                const value = assets?.[item.resolution] || "";
                return (
                    <div key={item.kind} className="drama-step-row is-image" role="listitem">
                        <div className="drama-step-label">
                            <strong>{item.label}</strong>
                            <small>{item.hint}</small>
                        </div>
                        <div className="drama-step-field">
                            <span className="drama-step-caption">{translateStudio("studioCopy.s48156e412e6b")}</span>
                            <OverridePicker capability="image" value={override} fallback={models?.image} onChange={(choice) => onModelsChange({ [item.override]: choice || {} })} />
                        </div>
                        <div className="drama-step-field">
                            <span className="drama-step-caption">{translateStudio("studioCopy.sb92421822c21")}</span>
                            {!option ? (
                                <small className="drama-step-note">{translateStudio("studioCopy.s63db60c10986")}</small>
                            ) : tiers.length ? (
                                <div className="drama-tabs drama-res-tabs" role="radiogroup" aria-label={translateStudio("studioCopy.scd60da91567f", { p0: item.label })}>
                                    <button type="button" role="radio" className="drama-tab" aria-checked={!value} disabled={!assets} onClick={() => assets && onAssetsChange({ ...assets, [item.resolution]: undefined })}>
                                        {translateStudio("library.skills.curation.icons.shapes")}
                                        {option.defaultImageResolution ? ` · ${tierLabel(option.defaultImageResolution)}` : ""}
                                    </button>
                                    {tiers.map((tier) => (
                                        <button key={tier} type="button" role="radio" className="drama-tab" aria-checked={value === tier} disabled={!assets} onClick={() => assets && onAssetsChange({ ...assets, [item.resolution]: tier })}>
                                            {tierLabel(tier)}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <small className="drama-step-note">{translateStudio("studioCopy.sc55b97ea31e1")}</small>
                            )}
                            {value && option && !tiers.includes(value) ? (
                                <p className="drama-step-warn" role="alert">
                                    <TriangleAlert className="size-3.5" />
                                    {translateStudio("studioCopy.s0444e91b43d2")}
                                    {tierLabel(value)}
                                    {translateStudio("studioCopy.s5e59b5b93383")}
                                </p>
                            ) : null}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

/**
 * 剧情段视频分辨率：候选档位取当前作用域所有视频模型声明档位的并集，当前模型给不出的置灰。
 * 换模型不需要先改分辨率；“模型默认”不发分辨率，由模型按默认档位出片。
 */
export function VideoResolutionField({ option, value, onChange, options }: { option?: DramaModelOption; value?: string; onChange: (value?: string) => void; options?: DramaModelOption[] }) {
    const catalog = useDramaModelCatalog().data;
    const scope = options || catalog?.options.video || [];
    const tiers = useMemo(() => dramaVideoResolutionTiers(scope, value), [scope, value]);
    const fallback = option?.defaultVideoResolution || "";
    const supported = dramaVideoResolutionValue(option, value);
    const ignored = Boolean(value) && Boolean(option) && !supported;
    return (
        <div className="drama-step-field">
            <div className="drama-tabs drama-res-tabs" role="radiogroup" aria-label={translateStudio("studioCopy.s458920ec58f7")}>
                <button type="button" role="radio" className="drama-tab" aria-checked={!value || ignored} onClick={() => onChange(undefined)}>
                    {translateStudio("library.skills.curation.icons.shapes")}
                    {fallback ? ` · ${formatVideoResolutionLabel(fallback)}` : ""}
                </button>
                {tiers.map((tier) => {
                    const actual = dramaVideoResolutionValue(option, tier);
                    const active = Boolean(value) && Boolean(supported) && videoResolutionComparisonKey(value) === videoResolutionComparisonKey(tier);
                    return (
                        <button
                            key={tier}
                            type="button"
                            role="radio"
                            className="drama-tab"
                            aria-checked={active}
                            disabled={!option || !actual}
                            title={!option ? translateStudio("studioCopy.se84358361c72") : !actual ? translateStudio("studioCopy.s81a1904b7828") : undefined}
                            onClick={() => actual && onChange(actual)}
                        >
                            {formatVideoResolutionLabel(tier)}
                        </button>
                    );
                })}
            </div>
            {!option ? (
                <small className="drama-step-note">{translateStudio("studioCopy.sdd7a28272f71")}</small>
            ) : ignored ? (
                <p className="drama-step-warn" role="alert">
                    <TriangleAlert className="size-3.5" />
                    {translateStudio("studioCopy.s57c4bee738d3")}
                    {formatVideoResolutionLabel(value)}
                    {translateStudio("studioCopy.s300ea4ba2ddb")}
                    {fallback ? ` ${formatVideoResolutionLabel(fallback)}` : ""}
                    {translateStudio("studioCopy.s50e053846ec8")}
                </p>
            ) : !(option.videoResolutions || []).length ? (
                <small className="drama-step-note">{translateStudio("studioCopy.s15ef9719dc8d")}</small>
            ) : !fallback ? (
                <small className="drama-step-note">{translateStudio("studioCopy.s13443c3adeb9")}</small>
            ) : (
                <small className="drama-step-note">{translateStudio("studioCopy.s43c6912a7a21")}</small>
            )}
        </div>
    );
}
