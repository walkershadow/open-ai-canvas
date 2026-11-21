import { translate as translateStudio } from "@/i18n";
import { Check, Minus, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { EcommerceDraft } from "@/services/api/ecommerce";
import { imageSizeLabel } from "./catalog";
import { CommerceHint } from "./commerce-hint";
import { automaticMarketingSelections, marketingCategories, marketingMaterialById, marketingMaterials, parseMarketingSelections, recommendMarketingSelections, type MarketingSelection } from "./marketing-materials";

export function MarketingMaterialPicker({ draft, ratios, onChange, onClose }: { draft: EcommerceDraft; ratios: string[]; onChange: (selections: MarketingSelection[]) => void; onClose: () => void }) {
    const [category, setCategory] = useState<string>(() => marketingMaterialById.get(parseMarketingSelections(draft)[0]?.id)?.category || marketingCategories[0]);
    const available = ratios.length ? ratios : [draft.ratio];
    const savedSelections = parseMarketingSelections(draft);
    const selections = automaticMarketingSelections(savedSelections, available, draft.ratio);
    const selected = new Map(selections.map((item) => [item.id, item]));
    const count = selections.reduce((sum, item) => sum + item.count, 0);
    useEffect(() => {
        if ((draft.typeOptions?.materialPlan || "[]") !== JSON.stringify(selections)) onChange(selections);
    }, [draft.typeOptions?.materialPlan, available.join("|"), draft.ratio]);
    const update = (id: string, change: (entry: MarketingSelection | undefined) => MarketingSelection | undefined) => {
        const next = change(selected.get(id));
        onChange([...selections.filter((item) => item.id !== id), ...(next ? [next] : [])]);
    };
    return (
        <div className="commerce-material-picker" aria-label={translateStudio("studioCopy.s5a0a00142ce4")}>
            <nav className="commerce-material-categories" aria-label={translateStudio("studioCopy.sd97d22cf3754")}>
                {marketingCategories.map((name) => {
                    const selectedCount = selections.filter((entry) => marketingMaterialById.get(entry.id)?.category === name).reduce((sum, entry) => sum + entry.count, 0);
                    return (
                        <CommerceHint key={name} text={category === name ? translateStudio("studioCopy.s5e7c034e94d2", { p0: name }) : translateStudio("studioCopy.sfbeec5779ce9", { p0: name })} placement="right">
                            <button
                                type="button"
                                aria-current={category === name ? "true" : undefined}
                                onClick={() => {
                                    if (category !== name) {
                                        setCategory(name);
                                        if (count) onChange([]);
                                    }
                                }}
                            >
                                {name}
                                {selectedCount ? ` (${selectedCount})` : ""}
                            </button>
                        </CommerceHint>
                    );
                })}
            </nav>
            <div className="commerce-material-main">
                <header>
                    <div className="commerce-material-actions">
                        <CommerceHint text={translateStudio("studioCopy.s79dc1e12dbc6")}>
                            <button type="button" onClick={() => onChange(recommendMarketingSelections([draft.instruction, draft.productName, draft.scene].join(" "), category, available))}>
                                <Sparkles size={14} />
                                {translateStudio("studioCopy.s564149c74897")}
                            </button>
                        </CommerceHint>
                        <CommerceHint text={translateStudio("studioCopy.s654be86b738b")}>
                            <button type="button" onClick={() => onChange([])} disabled={!count}>
                                <RotateCcw size={14} />
                                {translateStudio("studioCopy.scb5d682bac3d")}
                            </button>
                        </CommerceHint>
                        <span>
                            {translateStudio("studioCopy.s7ecf1cde6486")} {count}
                            <i> / 15</i>
                        </span>
                    </div>
                    <CommerceHint text={translateStudio("studioCopy.s071d4d91038e")}>
                        <button type="button" className="commerce-material-close" aria-label={translateStudio("studioCopy.s50d5c619568e")} onClick={onClose}>
                            <X size={15} />
                        </button>
                    </CommerceHint>
                </header>
                <div className="commerce-material-grid">
                    {marketingMaterials
                        .filter((item) => item.category === category)
                        .map((item) => {
                            const choice = selected.get(item.id);
                            const active = Boolean(choice);
                            const autoSelection = automaticMarketingSelections([{ id: item.id, count: 1, ratio: item.ratio }], available, draft.ratio)[0];
                            const visibleRatio = imageSizeLabel(choice?.ratio || autoSelection.ratio);
                            return (
                                <div key={item.id} className={`commerce-material-tile${active ? " is-selected" : ""}`}>
                                    <CommerceHint text={active ? translateStudio("studioCopy.s163c15f0c9b6", { p0: item.name }) : count >= 15 ? translateStudio("studioCopy.sd3bf0b4ff53e") : translateStudio("studioCopy.s228610a5bc3b", { p0: item.name })}>
                                        <button
                                            type="button"
                                            className="commerce-material-select"
                                            aria-pressed={active}
                                            aria-label={`${active ? translateStudio("studioCopy.s2cd0f3be8738") : translateStudio("studioCopy.sc11330b85234")}${item.name}`}
                                            disabled={!active && count >= 15}
                                            onClick={() => update(item.id, (entry) => (entry ? undefined : autoSelection))}
                                        >
                                            <span className="commerce-material-check">{active ? <Check size={13} strokeWidth={2.6} /> : null}</span>
                                            <span>{item.name}</span>
                                        </button>
                                    </CommerceHint>
                                    {active ? (
                                        <div className="commerce-material-controls">
                                            <CommerceHint text={translateStudio("studioCopy.sdefd38ec296d", { p0: item.name, p1: Math.max(1, choice!.count - 1) })}>
                                                <button
                                                    type="button"
                                                    aria-label={translateStudio("studioCopy.s29d22f9270dd", { p0: item.name })}
                                                    disabled={choice!.count <= 1}
                                                    onClick={() => update(item.id, (entry) => (entry && entry.count > 1 ? { ...entry, count: entry.count - 1 } : entry))}
                                                >
                                                    <Minus size={13} />
                                                </button>
                                            </CommerceHint>
                                            <span>{choice!.count}</span>
                                            <CommerceHint text={count >= 15 ? translateStudio("studioCopy.sd603272eb97a") : translateStudio("studioCopy.s951b1f171f08", { p0: item.name })}>
                                                <button
                                                    type="button"
                                                    aria-label={translateStudio("studioCopy.s325ebef6a85f", { p0: item.name })}
                                                    disabled={count >= 15}
                                                    onClick={() => update(item.id, (entry) => (entry ? { ...entry, count: entry.count + 1 } : undefined))}
                                                >
                                                    <Plus size={13} />
                                                </button>
                                            </CommerceHint>
                                        </div>
                                    ) : null}
                                    <span className="commerce-material-ratio" aria-label={translateStudio("studioCopy.saf14bc9c12e0", { p0: item.name, p1: visibleRatio })}>
                                        {visibleRatio}
                                    </span>
                                </div>
                            );
                        })}
                </div>
                <p>{translateStudio("studioCopy.s0784565a29b6")}</p>
            </div>
        </div>
    );
}
