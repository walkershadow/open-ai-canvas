import { studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { Button } from "antd";
import { Check, ChevronDown, X } from "lucide-react";
import { GlobeIcon } from "@/components/ui/ecommerce-icons";
import { useState } from "react";
import { AppModal } from "@/components/ui/product/app-modal/app-modal";
import { commercePlatformGroups, labelOf, languageVisuals, languages, platforms } from "./catalog";
import { commerceKnowledgeFor, commercePlatformKnowledge } from "./platform-knowledge";
import "./market-picker.css";

export function PlatformMark({ platform }: { platform: string }) {
    return <img className="commerce-platform-logo" data-monochrome={["amazon", "tiktok", "douyin", "ozon", "dewu"].includes(platform)} src={`/commerce/platforms/${platform}.svg`} alt="" width={28} height={28} />;
}

export function LanguageFlag({ language }: { language: string }) {
    const flag = languageVisuals[language]?.flag;
    return flag ? <img className="commerce-language-flag" src={`/commerce/flags/${flag}.svg`} alt="" width={20} height={15} /> : <GlobeIcon size={16} />;
}

const groups = [
    ["domestic", translateStudio("studioCopy.s822e923354a3")],
    ["crossBorder", translateStudio("studioCopy.s332ec1710168")],
] as const;

/** 投放平台与输出语言：居中弹窗，单层表面，平台按分组平铺。 */
export function CommerceMarketPicker({
    platform,
    language,
    region,
    onPlatform,
    onLanguage,
    onRegion,
    onClose,
}: {
    platform: string;
    language: string;
    region: string;
    onPlatform: (value: string) => void;
    onLanguage: (value: string) => void;
    onRegion: (value: string) => void;
    onClose: () => void;
}) {
    const [languageOpen, setLanguageOpen] = useState(false);
    const knowledge = commerceKnowledgeFor(platform);
    return (
        <AppModal open flush closable={false} footer={null} width="min(680px, calc(100vw - 32px))" onCancel={onClose} centered className="commerce-market-modal">
            <section className="commerce-market" role="dialog" aria-label={translateStudio("studioCopy.s5683ce8c4416")} data-canvas-no-zoom>
                <header className="commerce-market-head">
                    <div>
                        <h2>{translateStudio("studioCopy.sd3d11d7a704d")}</h2>
                        <p>{translateStudio("studioCopy.se860ac192e19")}</p>
                    </div>
                    <button type="button" className="commerce-market-close" aria-label={translateStudio("studioCopy.s8ce67e096138")} onClick={onClose}>
                        <X size={16} />
                    </button>
                </header>
                <div className="commerce-market-body" data-canvas-wheel-scroll>
                    {groups.map(([group, title]) => (
                        <section key={group} className="commerce-market-group">
                            <h3>{title}</h3>
                            <div className="commerce-market-grid">
                                {commercePlatformGroups[group].map((id) => (
                                    <button type="button" key={id} className={platform === id ? "is-selected" : ""} aria-pressed={platform === id} title={studioDisplayText(labelOf(platforms, id))} onClick={() => onPlatform(id)}>
                                        <span className="commerce-market-logo" aria-hidden="true">
                                            <PlatformMark platform={id} />
                                        </span>
                                        <span className="commerce-market-name">{studioDisplayText(labelOf(platforms, id))}</span>
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))}
                    <div className="commerce-market-fields">
                        <div className="commerce-market-field">
                            <h3>{translateStudio("studioCopy.s0703309cb1bb")}</h3>
                            <button className="commerce-language-trigger" type="button" aria-expanded={languageOpen} aria-controls="commerce-language-options" onClick={() => setLanguageOpen((open) => !open)}>
                                <LanguageFlag language={language} />
                                <strong>{studioDisplayText(languageVisuals[language]?.label || labelOf(languages, language))}</strong>
                                <ChevronDown size={14} className={languageOpen ? "is-open" : ""} />
                            </button>
                        </div>
                        <label className="commerce-market-field">
                            <h3>{translateStudio("studioCopy.se8158f6de319")}</h3>
                            <input aria-label={translateStudio("studioCopy.s318fbb6693b2")} value={region} maxLength={80} placeholder={translateStudio("studioCopy.s18a48f66efb2")} onChange={(event) => onRegion(event.target.value)} />
                        </label>
                    </div>
                    {languageOpen ? (
                        <div id="commerce-language-options" className="commerce-language-options" role="listbox" aria-label={translateStudio("studioCopy.s0703309cb1bb")}>
                            {languages.map(([id, label]) => (
                                <button
                                    type="button"
                                    key={id}
                                    role="option"
                                    aria-selected={language === id}
                                    onClick={() => {
                                        onLanguage(id);
                                        setLanguageOpen(false);
                                    }}
                                >
                                    <LanguageFlag language={id} />
                                    <strong>{studioDisplayText(languageVisuals[id]?.label || label)}</strong>
                                    {language === id ? <Check size={14} /> : null}
                                </button>
                            ))}
                        </div>
                    ) : null}
                    {knowledge ? (
                        <details className="commerce-market-rules" aria-label={translateStudio("studioCopy.s7ffe78c55af5")}>
                            <summary>
                                {studioDisplayText(labelOf(platforms, platform))} {translateStudio("studioCopy.s39fec974c484")}
                            </summary>
                            <div>
                                {[knowledge.style, knowledge.risk, knowledge.scope].filter(Boolean).map((text) => (
                                    <p key={text}>{studioDisplayText(text)}</p>
                                ))}
                                {knowledge.officialRules.length ? (
                                    <ul>
                                        {knowledge.officialRules.map((rule) => (
                                            <li key={rule}>{studioDisplayText(rule)}</li>
                                        ))}
                                    </ul>
                                ) : null}
                                <p className="commerce-market-source">
                                    {knowledge.reviewStatus === "pending" ? translateStudio("studioCopy.secffaead5255") : translateStudio("studioCopy.s7ce5636e7beb", { p0: knowledge.checkedAt })}
                                    {knowledge.sources.map((url, index) => (
                                        <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                                            {translateStudio("studioCopy.sc8c1a2ef21d1")} {index + 1}
                                        </a>
                                    ))}
                                </p>
                                <p className="commerce-market-source">
                                    {translateStudio("studioCopy.sc4e92986e80a")}
                                    {commercePlatformKnowledge.restrictedPhrases.join("、")}
                                    {translateStudio("studioCopy.s508da44c129f")}
                                    {studioDisplayText(commercePlatformKnowledge.boundary)}
                                </p>
                            </div>
                        </details>
                    ) : null}
                </div>
                <footer className="commerce-market-foot">
                    <span>
                        {translateStudio("studioCopy.s660648805666")}
                        {studioDisplayText(labelOf(platforms, platform))} · {studioDisplayText(languageVisuals[language]?.label || labelOf(languages, language))}
                        {region.trim() ? ` · ${region.trim()}` : ""}
                    </span>
                    <Button type="primary" onClick={onClose}>
                        {translateStudio("studioCopy.sc0b3fbff51cc")}
                    </Button>
                </footer>
            </section>
        </AppModal>
    );
}
