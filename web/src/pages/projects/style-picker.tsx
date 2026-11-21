import { studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { useMemo, useState } from "react";
import { Check, Flame, Info, Search, X } from "lucide-react";

import {
    DRAMA_STYLE_CATEGORIES,
    DRAMA_STYLE_FORMS,
    DRAMA_STYLE_THEMES,
    filterDramaStyles,
    findDramaStyle,
    getDramaStyleComposition,
    parseDramaStyleId,
    styleCoverBackground,
    updateDramaStyleComposition,
    type DramaStyleCategory,
    type DramaStyleFormId,
    type DramaStyleThemeId,
} from "@/lib/drama/drama-styles";

import { DramaStyleDetailModal } from "./style-detail-modal";
import "./style-composition.css";

type CategoryKey = "all" | "hot" | DramaStyleCategory;
export type StyleCompositionPickerProps = { value: string; onChange: (id: string) => void; disabled?: boolean; compact?: boolean };

/** 紧凑模式供造型编辑复用；受控值仍是可持久化的 styleId，不保存额外的轴状态。 */
export function StyleCompositionPicker({ value, onChange, disabled = false, compact = true }: StyleCompositionPickerProps) {
    const composition = getDramaStyleComposition(value);
    const selected = findDramaStyle(value);
    const preset = Boolean(selected && !parseDramaStyleId(value));
    const disabledReason = disabled ? translateStudio("studioCopy.sce2226a0ed1c") : undefined;
    const selectForm = (formId: DramaStyleFormId) => onChange(updateDramaStyleComposition(value, { formId }));
    const selectTheme = (themeId: DramaStyleThemeId) => onChange(updateDramaStyleComposition(value, { themeId }));

    return (
        <div className={`drama-style-composition${compact ? " is-compact" : ""}`}>
            {preset ? (
                <p className="drama-style-composition-note">
                    {translateStudio("studioCopy.sc4533f29c5af")}
                    {studioDisplayText(selected?.name)}
                    {translateStudio("studioCopy.sbd7314555766")}
                </p>
            ) : null}
            {compact ? (
                <div className="drama-style-composition-fields">
                    <label className="drama-style-composition-field" title={disabledReason}>
                        <span>{translateStudio("studioCopy.s7b36f7c84582")}</span>
                        <select aria-label={translateStudio("studioCopy.s7b36f7c84582")} value={composition?.formId || ""} disabled={disabled} onChange={(event) => selectForm(event.target.value as DramaStyleFormId)}>
                            <option value="" disabled>
                                {translateStudio("studioCopy.sb807a447efee")}
                            </option>
                            {DRAMA_STYLE_FORMS.map((form) => (
                                <option key={form.id} value={form.id}>
                                    {studioDisplayText(form.name)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="drama-style-composition-field" title={disabledReason}>
                        <span>{translateStudio("studioCopy.secf11c156b87")}</span>
                        <select aria-label={translateStudio("studioCopy.secf11c156b87")} value={composition?.themeId || ""} disabled={disabled} onChange={(event) => selectTheme(event.target.value as DramaStyleThemeId)}>
                            <option value="" disabled>
                                {translateStudio("studioCopy.sa7df865716dc")}
                            </option>
                            {DRAMA_STYLE_THEMES.map((theme) => (
                                <option key={theme.id} value={theme.id}>
                                    {studioDisplayText(theme.name)}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            ) : (
                <>
                    <fieldset className="drama-style-composition-axis" disabled={disabled}>
                        <legend>
                            {translateStudio("studioCopy.s7b36f7c84582")}
                            <span>{translateStudio("studioCopy.s5a9e7ef608d7")}</span>
                        </legend>
                        <div className="drama-style-composition-forms" role="group" aria-label={translateStudio("studioCopy.s7b36f7c84582")}>
                            {DRAMA_STYLE_FORMS.map((form) => (
                                <button
                                    key={form.id}
                                    type="button"
                                    className="drama-style-composition-form"
                                    aria-pressed={composition?.formId === form.id}
                                    disabled={disabled}
                                    title={disabledReason || studioDisplayText(form.description)}
                                    onClick={() => selectForm(form.id)}
                                >
                                    <strong>{studioDisplayText(form.name)}</strong>
                                    <span>{studioDisplayText(form.description)}</span>
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    <fieldset className="drama-style-composition-axis" disabled={disabled}>
                        <legend>
                            {translateStudio("studioCopy.secf11c156b87")}
                            <span>{translateStudio("studioCopy.s32481b5684d0")}</span>
                        </legend>
                        <div className="drama-style-composition-themes" role="group" aria-label={translateStudio("studioCopy.secf11c156b87")}>
                            {DRAMA_STYLE_THEMES.map((theme) => (
                                <button
                                    key={theme.id}
                                    type="button"
                                    className="drama-style-composition-theme"
                                    aria-pressed={composition?.themeId === theme.id}
                                    disabled={disabled}
                                    title={disabledReason || studioDisplayText(theme.description)}
                                    onClick={() => selectTheme(theme.id)}
                                >
                                    {studioDisplayText(theme.name)}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                </>
            )}
            <p className="drama-style-composition-selection" role="status">
                {selected ? (
                    <>
                        {translateStudio("canvasB.mediaVersion.current")}
                        {preset ? translateStudio("canvasB.nineGrid.presets") : translateStudio("studioCopy.sce3df931927b")} <strong>{studioDisplayText(selected.name)}</strong>
                    </>
                ) : (
                    translateStudio("studioCopy.se97e0196eb9d")
                )}
            </p>
        </div>
    );
}

/** 自由组合是主入口，预设库保留为折叠的快捷入口。 */
export function DramaStylePicker({ value, onChange, disabled = false }: Omit<StyleCompositionPickerProps, "compact">) {
    const [category, setCategory] = useState<CategoryKey>("hot");
    const [query, setQuery] = useState("");
    const styles = useMemo(() => filterDramaStyles(query ? "all" : category, query), [category, query]);
    const selected = findDramaStyle(value);
    const [detailId, setDetailId] = useState<string | null>(null);
    const counts = useMemo(() => Object.fromEntries(DRAMA_STYLE_CATEGORIES.map((item) => [item.key, filterDramaStyles(item.key, "").length])), []);
    return (
        <section className="drama-styles">
            <div className="drama-styles-head">
                <div className="min-w-0">
                    <h2>{translateStudio("studioCopy.s106de8b95d02")}</h2>
                    <p>{translateStudio("studioCopy.s48520ad1af21")}</p>
                </div>
                {selected ? (
                    <button type="button" className="drama-styles-detail-link" onClick={() => setDetailId(selected.id)}>
                        {translateStudio("studioCopy.sa2e7fd64d177")}
                    </button>
                ) : null}
            </div>
            <StyleCompositionPicker value={value} onChange={onChange} disabled={disabled} compact={false} />
            <details className="drama-style-presets">
                <summary>
                    {translateStudio("studioCopy.sb15b137a495e")}
                    <span>{translateStudio("studioCopy.sf843817d2108")}</span>
                </summary>
                <div className="drama-style-presets-body">
                    <label className="drama-search drama-styles-search">
                        <Search className="size-3.5 shrink-0 opacity-40" />
                        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={translateStudio("studioCopy.se1fcc27e61d0")} aria-label={translateStudio("studioCopy.s5b22cbe06624")} />
                        {query ? (
                            <button type="button" onClick={() => setQuery("")} aria-label={translateStudio("canvasPage.shortcuts.clearSearch")}>
                                <X className="size-3.5 opacity-40" />
                            </button>
                        ) : null}
                    </label>
                    <div className="drama-styles-tabs" role="tablist" aria-label={translateStudio("studioCopy.sa7fce591acb7")}>
                        {DRAMA_STYLE_CATEGORIES.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                role="tab"
                                aria-selected={!query && category === item.key}
                                className="drama-styles-tab"
                                onClick={() => {
                                    setQuery("");
                                    setCategory(item.key);
                                }}
                            >
                                {item.key === "hot" ? <Flame className="size-3.5" /> : null}
                                {studioDisplayText(item.label)}
                                <span>{counts[item.key]}</span>
                            </button>
                        ))}
                    </div>
                    <div className="drama-style-grid thin-scrollbar" role="group" aria-label={translateStudio("studioCopy.sb15b137a495e")}>
                        {styles.map((style) => {
                            const active = style.id === value;
                            return (
                                <div key={style.id} className="drama-style" data-active={active || undefined}>
                                    <button
                                        type="button"
                                        aria-pressed={active}
                                        className="drama-style-pick"
                                        disabled={disabled}
                                        onClick={() => onChange(style.id)}
                                        title={disabled ? translateStudio("studioCopy.sbe6a3f45d1eb") : studioDisplayText(style.description)}
                                    >
                                        <span className="drama-style-swatch" style={{ background: styleCoverBackground(style) }}>
                                            {!style.cover ? (
                                                <span className="drama-style-glyph" aria-hidden>
                                                    {studioDisplayText(style.name)
                                                        .replace(/^3D\s*/, "")
                                                        .slice(0, 2)}
                                                </span>
                                            ) : null}
                                            {style.hot ? (
                                                <span className="drama-style-hot" title={translateStudio("studioCopy.s71aeddefe9d2")}>
                                                    <Flame className="size-2.5" />
                                                </span>
                                            ) : null}
                                            {active ? (
                                                <span className="drama-style-check">
                                                    <Check className="size-3" />
                                                </span>
                                            ) : null}
                                            <span className="drama-style-overlay">
                                                <span className="drama-style-name">{studioDisplayText(style.name)}</span>
                                                <span className="drama-style-tags">{style.tags.join(" · ")}</span>
                                            </span>
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        className="drama-style-info"
                                        aria-label={translateStudio("studioCopy.sdeb481d8b66f", { p0: studioDisplayText(style.name) })}
                                        title={translateStudio("library.tasks.row.viewDetail")}
                                        onClick={() => setDetailId(style.id)}
                                    >
                                        <Info className="size-3" />
                                    </button>
                                </div>
                            );
                        })}
                        {!styles.length ? (
                            <div className="col-span-full py-10 text-center text-[var(--fs-label)] text-foreground/45">
                                {translateStudio("studioCopy.s7d2cccee07bb")}
                                {query}
                                {translateStudio("studioCopy.sa4dab237c005")}
                            </div>
                        ) : null}
                    </div>
                </div>
            </details>
            <DramaStyleDetailModal
                styleId={detailId}
                selectedId={value}
                onClose={() => setDetailId(null)}
                onNavigate={setDetailId}
                navigationIds={styles.map((style) => style.id)}
                disabled={disabled}
                onUse={(id) => {
                    onChange(id);
                    setDetailId(null);
                }}
            />
        </section>
    );
}
