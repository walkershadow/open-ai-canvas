import { translate as translateStudio } from "@/i18n";
import { Modal } from "antd";
import { ArrowUpRight, Check, LoaderCircle, PencilLine, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { EcommerceCreativeDirection, EcommerceStyleRewrite } from "@/services/api/ecommerce";
import { DirectionEditor, directionDescription, directionSwatches, rewriteDirection } from "./direction-cards";
import "./style-picker.css";

const RECOMMENDED = "recommended";
const CUSTOM = "custom";
const UNGROUPED = translateStudio("studioCopy.s18095af6c9cd");

/** Starting points for a typed style; clicking one fills the form. */
const inspirations: EcommerceStyleRewrite[] = [
    { name: translateStudio("studioCopy.s87fde05ce734"), description: translateStudio("studioCopy.s728bd25a9d71") },
    { name: translateStudio("studioCopy.s2b448df48004"), description: translateStudio("studioCopy.s4665fdd2744a") },
    { name: translateStudio("studioCopy.s8ac143a5d6c7"), description: translateStudio("studioCopy.s624fbf3d169c") },
    { name: translateStudio("studioCopy.s768b9a247075"), description: translateStudio("studioCopy.s3e01ead4a952") },
    { name: translateStudio("studioCopy.s9f35d91acc0e"), description: translateStudio("studioCopy.s8d268cad681e") },
    { name: translateStudio("studioCopy.s64d6cb04753a"), description: translateStudio("studioCopy.s789de18c464d") },
];

function cardStyle(direction: EcommerceCreativeDirection, index: number): CSSProperties {
    const colors = directionSwatches(direction).flatMap((swatch) => (swatch.color ? [swatch.color] : []));
    const style: Record<string, string | number> = { "--i": index };
    const typography = direction.visual?.typography ?? "";
    style["--style-font"] = /宋|衬线/.test(typography) ? '"Noto Serif SC", "Songti SC", SimSun, serif' : /圆/.test(typography) ? '"Yuanti SC", "Microsoft YaHei", sans-serif' : '"Noto Sans SC", "Microsoft YaHei", sans-serif';
    if (colors.length) Object.assign(style, { "--c1": colors[0], "--c2": colors[1] ?? colors[0], "--c3": colors[2] ?? colors[1] ?? colors[0] });
    return style as CSSProperties;
}

function StyleCard({ direction, index, chosen, disabled, onSelect, onEdit }: { direction: EcommerceCreativeDirection; index: number; chosen: boolean; disabled: boolean; onSelect: () => void; onEdit: () => void }) {
    const swatches = directionSwatches(direction).filter((swatch) => swatch.color);
    const typography = direction.visual?.typography?.trim();
    return (
        <div className={`commerce-style-card${chosen ? " is-chosen" : ""}`} style={cardStyle(direction, index)}>
            <button type="button" className="commerce-style-card-select" aria-pressed={chosen} disabled={disabled} onClick={onSelect}>
                <span className="commerce-style-card-art">
                    {swatches.length ? (
                        <span className="commerce-style-card-swatches" aria-hidden="true">
                            {swatches.map((swatch) => (
                                <i key={swatch.label + swatch.color} style={{ background: swatch.color }} />
                            ))}
                        </span>
                    ) : null}
                    <b>{direction.name}</b>
                </span>
                <span className="commerce-style-card-body">
                    <span className="commerce-style-card-desc">{directionDescription(direction)}</span>
                    {typography ? (
                        <span className="commerce-style-card-meta">
                            <em>{translateStudio("studioCopy.s078838da4218")}</em>
                            <span>{typography}</span>
                        </span>
                    ) : null}
                    {swatches.length ? (
                        <span className="commerce-style-card-palette">
                            {swatches.map((swatch) => (
                                <small key={swatch.label + swatch.color}>
                                    <i style={{ background: swatch.color }} aria-hidden="true" />
                                    {swatch.label}
                                </small>
                            ))}
                        </span>
                    ) : null}
                </span>
            </button>
            <span className="commerce-style-card-check" aria-hidden="true">
                <Check size={14} />
            </span>
            <button type="button" className="commerce-style-card-edit" aria-label={translateStudio("studioCopy.sbd4cc7d38b02", { p0: direction.name })} title={translateStudio("studioCopy.sa2c333402e07")} disabled={disabled} onClick={onEdit}>
                <PencilLine size={14} />
            </button>
        </div>
    );
}

/**
 * Style picker shown after the product analysis: the four recommended
 * directions, the style library by category, and the user's own style.
 * Any style can be rewritten before it is confirmed.
 */
export function CommerceStylePicker({
    open,
    directions,
    library,
    disabled,
    degraded,
    onClose,
    onConfirm,
}: {
    open: boolean;
    directions: EcommerceCreativeDirection[];
    library: EcommerceCreativeDirection[];
    disabled: boolean;
    degraded: boolean;
    onClose: () => void;
    onConfirm: (direction: EcommerceCreativeDirection) => void;
}) {
    const groups = useMemo(() => [...new Set(library.map((item) => item.group || UNGROUPED))], [library]);
    const [tab, setTab] = useState(RECOMMENDED);
    const [selectedId, setSelectedId] = useState<string>();
    const [rewrites, setRewrites] = useState<Record<string, EcommerceStyleRewrite>>({});
    const [editing, setEditing] = useState<{ id: string; value: EcommerceStyleRewrite }>();
    const [custom, setCustom] = useState<EcommerceStyleRewrite>({ name: "", description: "" });
    const [confirming, setConfirming] = useState(false);
    useEffect(() => {
        setTab(RECOMMENDED);
        setSelectedId(undefined);
        setRewrites({});
        setEditing(undefined);
        setCustom({ name: "", description: "" });
        setConfirming(false);
    }, [directions]);
    useEffect(() => {
        if (!disabled) setConfirming(false);
    }, [disabled]);
    const resolve = (item: EcommerceCreativeDirection) => (rewrites[item.id] ? rewriteDirection(item, rewrites[item.id]) : item);
    const all = [...directions, ...library];
    const visible = tab === RECOMMENDED ? directions : library.filter((item) => (item.group || UNGROUPED) === tab);
    const customReady = Boolean(custom.name.trim() || custom.description.trim());
    const picked = selectedId === CUSTOM ? undefined : all.find((entry) => entry.id === selectedId);
    const chosen =
        selectedId === CUSTOM
            ? customReady
                ? { name: custom.name.trim() || translateStudio("studioCopy.sc14de5fd9459"), group: translateStudio("studioCopy.s4eafa9e925b3") }
                : undefined
            : picked
              ? { name: resolve(picked).name, group: picked.group || translateStudio("studioCopy.s1795a8edfa43") }
              : undefined;
    const tabs = [
        { id: RECOMMENDED, label: translateStudio("studioCopy.s1795a8edfa43"), count: directions.length },
        ...groups.map((group) => ({ id: group, label: group, count: library.filter((item) => (item.group || UNGROUPED) === group).length })),
        { id: CUSTOM, label: translateStudio("studioCopy.s4eafa9e925b3"), count: 0 },
    ];
    const confirm = () => {
        if (disabled || degraded || editing || !chosen) return;
        const direction = selectedId === CUSTOM ? { id: "custom", name: custom.name.trim() || translateStudio("studioCopy.sc14de5fd9459"), summary: custom.description.trim(), tags: [] } : picked ? resolve(picked) : undefined;
        if (!direction) return;
        setConfirming(true);
        onConfirm(direction);
    };
    const saveEdit = () => {
        if (!editing) return;
        setRewrites((current) => ({ ...current, [editing.id]: editing.value }));
        setSelectedId(editing.id);
        setEditing(undefined);
    };
    const editCustom = (value: EcommerceStyleRewrite) => {
        setCustom(value);
        setSelectedId(CUSTOM);
    };
    const total = directions.length + library.length;
    return (
        <Modal open={open} onCancel={onClose} footer={null} width={1120} centered destroyOnHidden title={translateStudio("studioCopy.s4e982299f3fc")} className="commerce-style-picker-modal" rootClassName="commerce-style-picker-root">
            <div className="commerce-style-picker">
                <header className="commerce-style-picker-head">
                    <span className="commerce-style-picker-avatar" aria-hidden="true">
                        <Sparkles size={22} />
                    </span>
                    <div>
                        <small>
                            <Sparkles size={12} />
                            STYLE STUDIO · {total} {translateStudio("studioCopy.s7d4fd03b89c5")}
                        </small>
                        <h2>{translateStudio("studioCopy.s1b7855135d70")}</h2>
                        <p>
                            {translateStudio("studioCopy.s87b7f6643755")} {total} {translateStudio("studioCopy.s61d757e20527")}
                        </p>
                    </div>
                </header>
                <nav className="commerce-style-picker-tabs" role="tablist" aria-label={translateStudio("studioCopy.se563381aba3a")}>
                    {tabs.map((entry) => (
                        <button
                            key={entry.id}
                            type="button"
                            role="tab"
                            aria-selected={tab === entry.id}
                            className={tab === entry.id ? "is-active" : undefined}
                            onClick={() => {
                                setTab(entry.id);
                                setEditing(undefined);
                            }}
                        >
                            {entry.id === RECOMMENDED ? <Sparkles size={13} aria-hidden="true" /> : entry.id === CUSTOM ? <Wand2 size={13} aria-hidden="true" /> : null}
                            <span>{entry.label}</span>
                            {entry.count ? <small>{entry.count}</small> : null}
                        </button>
                    ))}
                </nav>
                {tab === CUSTOM ? (
                    <div className="commerce-style-custom" role="tabpanel" aria-label={translateStudio("studioCopy.sc14de5fd9459")}>
                        <div className="commerce-style-custom-form">
                            <label>
                                <span>{translateStudio("studioCopy.sd389412eaadb")}</span>
                                <input value={custom.name} maxLength={40} placeholder={translateStudio("studioCopy.s9cc93df55f34")} onChange={(event) => editCustom({ ...custom, name: event.target.value })} />
                            </label>
                            <label>
                                <span>{translateStudio("studioCopy.sa2d8639591bb")}</span>
                                <textarea value={custom.description} maxLength={500} rows={5} placeholder={translateStudio("studioCopy.sca2f99103bdc")} onChange={(event) => editCustom({ ...custom, description: event.target.value })} />
                            </label>
                            <p>{translateStudio("studioCopy.sd94e6b77a9b3")}</p>
                        </div>
                        <div className="commerce-style-inspirations">
                            <span>{translateStudio("studioCopy.se8df678bd460")}</span>
                            {inspirations.map((entry, index) => (
                                <button key={entry.name} type="button" style={{ "--i": index } as CSSProperties} onClick={() => editCustom(entry)}>
                                    <b>{entry.name}</b>
                                    <small>{entry.description}</small>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="commerce-style-grid" role="tabpanel" aria-label={tab === RECOMMENDED ? translateStudio("studioCopy.s1795a8edfa43") : tab} key={tab}>
                        {visible.map((item, index) =>
                            editing?.id === item.id ? (
                                <DirectionEditor
                                    key={item.id}
                                    className="commerce-style-card is-editing"
                                    index={index}
                                    value={editing.value}
                                    onChange={(value) => setEditing({ id: item.id, value })}
                                    onCancel={() => setEditing(undefined)}
                                    onSave={saveEdit}
                                />
                            ) : (
                                <StyleCard
                                    key={item.id}
                                    direction={resolve(item)}
                                    index={index}
                                    chosen={selectedId === item.id}
                                    disabled={disabled || degraded}
                                    onSelect={() => setSelectedId(item.id)}
                                    onEdit={() => {
                                        const current = resolve(item);
                                        setEditing({ id: item.id, value: { name: current.name, description: directionDescription(current) } });
                                    }}
                                />
                            ),
                        )}
                    </div>
                )}
                <footer className="commerce-style-picker-footer">
                    <span>
                        {chosen ? (
                            <>
                                {translateStudio("studioCopy.s7ecf1cde6486")}
                                <b>{chosen.name}</b>
                                <em>{chosen.group}</em>
                            </>
                        ) : degraded ? (
                            translateStudio("studioCopy.sacc5bbe8a78d")
                        ) : (
                            translateStudio("studioCopy.se8aa81730a7f")
                        )}
                    </span>
                    <div>
                        <button type="button" className="commerce-style-picker-later" onClick={onClose}>
                            {translateStudio("studioCopy.s776bea908399")}
                        </button>
                        <button type="button" className="commerce-style-picker-confirm" disabled={!chosen || disabled || degraded || Boolean(editing)} onClick={confirm}>
                            {confirming && disabled ? (
                                <>
                                    <LoaderCircle size={15} className="is-spinning" aria-hidden="true" />
                                    {translateStudio("studioCopy.s06af5abb1385")}
                                </>
                            ) : (
                                <>
                                    {translateStudio("studioCopy.sf874d90e76f4")}
                                    <ArrowUpRight size={15} aria-hidden="true" />
                                </>
                            )}
                        </button>
                    </div>
                </footer>
            </div>
        </Modal>
    );
}
