import { studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { useEffect } from "react";
import { App, Button } from "antd";
import { Check, ChevronLeft, ChevronRight, Copy, Flame, X } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { DRAMA_STYLE_CATEGORIES, DRAMA_STYLE_FORMS, findDramaStyle, parseDramaStyleId, styleCoverBackground } from "@/lib/drama/drama-styles";

const DETAIL_ROWS = [
    { key: "medium", label: translateStudio("studioCopy.sabe1932c891a") },
    { key: "world", label: translateStudio("studioCopy.s6f11c3c440f3") },
    { key: "look", label: translateStudio("studioCopy.s9f04ffe7d5cb") },
    { key: "wardrobe", label: translateStudio("studioCopy.s711a39c960b0") },
    { key: "forbid", label: translateStudio("studioCopy.se395dbf1c8dd") },
] as const;

/** 风格详情：大图 + 分项美术基线 + 完整提示词；左右键在当前筛选结果里切换。 */
export function DramaStyleDetailModal({
    styleId,
    selectedId,
    navigationIds,
    onNavigate,
    onUse,
    onClose,
    disabled = false,
}: {
    styleId: string | null;
    selectedId: string;
    navigationIds: string[];
    onNavigate: (id: string) => void;
    onUse: (id: string) => void;
    onClose: () => void;
    disabled?: boolean;
}) {
    const { message } = App.useApp();
    const style = styleId ? findDramaStyle(styleId) : undefined;
    const index = styleId ? navigationIds.indexOf(styleId) : -1;
    const prevId = index > 0 ? navigationIds[index - 1] : undefined;
    const nextId = index >= 0 && index < navigationIds.length - 1 ? navigationIds[index + 1] : undefined;

    useEffect(() => {
        if (!style) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
            if (event.key === "ArrowLeft" && prevId) onNavigate(prevId);
            if (event.key === "ArrowRight" && nextId) onNavigate(nextId);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [style, prevId, nextId, onNavigate]);

    const copyPrompt = async () => {
        if (!style) return;
        try {
            await navigator.clipboard.writeText(style.prompt);
            message.success(translateStudio("studioCopy.s94f453738703"));
        } catch {
            message.error(translateStudio("studioCopy.sc883084221db"));
        }
    };

    const active = style?.id === selectedId;
    const composition = style ? parseDramaStyleId(style.id) : undefined;
    const categoryLabel = composition ? translateStudio("studioCopy.sc41eca61a128", { p0: DRAMA_STYLE_FORMS.find((form) => form.id === composition.formId)?.name }) : style ? DRAMA_STYLE_CATEGORIES.find((item) => item.key === style.category)?.label : "";

    return (
        <AppModal open={Boolean(style)} onCancel={onClose} footer={null} title={null} closable={false} flush centered width="min(880px, calc(100vw - 48px))" rootClassName="drama-root" aria-label={translateStudio("studioCopy.s8218914b5112")}>
            {style ? (
                <div className="drama-style-detail">
                    <div className="drama-style-detail-cover" style={{ background: styleCoverBackground(style) }}>
                        {!style.cover ? (
                            <span className="drama-style-detail-glyph" aria-hidden>
                                {studioDisplayText(style.name)
                                    .replace(/^3D\s*/, "")
                                    .slice(0, 2)}
                            </span>
                        ) : null}
                        <div className="drama-style-detail-palette" aria-label={translateStudio("studioCopy.s11979c5c7acc")}>
                            {style.palette.map((color) => (
                                <span key={color} style={{ background: color }} title={color} />
                            ))}
                        </div>
                    </div>
                    <div className="drama-style-detail-body">
                        <header className="drama-style-detail-head">
                            <div className="min-w-0">
                                <div className="drama-style-detail-meta">
                                    <span>{categoryLabel}</span>
                                    {style.hot ? (
                                        <span className="is-hot">
                                            <Flame className="size-3" />
                                            {translateStudio("studioCopy.s71aeddefe9d2")}
                                        </span>
                                    ) : null}
                                    {index >= 0 ? (
                                        <span className="drama-style-detail-index">
                                            {index + 1} / {navigationIds.length}
                                        </span>
                                    ) : null}
                                </div>
                                <h3>{studioDisplayText(style.name)}</h3>
                                <p>{studioDisplayText(style.description)}</p>
                            </div>
                            <Button type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s3fd47edce45b")} onClick={onClose} />
                        </header>
                        <div className="drama-style-detail-tags">
                            {style.tags.map((tag) => (
                                <span key={studioDisplayText(tag)}>{studioDisplayText(tag)}</span>
                            ))}
                        </div>
                        <dl className="drama-style-detail-rows thin-scrollbar">
                            {DETAIL_ROWS.map((row) => (
                                <div key={row.key}>
                                    <dt>{row.label}</dt>
                                    <dd>{style.detail[row.key]}</dd>
                                </div>
                            ))}
                            <div>
                                <dt>
                                    {translateStudio("studioCopy.s1ae0d6d3e41b")}
                                    <button type="button" className="drama-style-detail-copy" onClick={() => void copyPrompt()}>
                                        <Copy className="size-3" />
                                        {translateStudio("studioCopy.s63d90d977348")}
                                    </button>
                                </dt>
                                <dd className="is-prompt">{style.prompt}</dd>
                            </div>
                        </dl>
                        <p className="drama-style-detail-note">
                            {translateStudio("studioCopy.s54ce99dfe7a6")}
                            {style.cover ? "" : translateStudio("studioCopy.s033e36a23686")}
                        </p>
                        <footer className="drama-style-detail-foot">
                            <Button icon={<ChevronLeft className="size-4" />} disabled={!prevId} onClick={() => prevId && onNavigate(prevId)} aria-label={translateStudio("studioCopy.s9895a228c11e")} />
                            <Button icon={<ChevronRight className="size-4" />} disabled={!nextId} onClick={() => nextId && onNavigate(nextId)} aria-label={translateStudio("studioCopy.sa37b8e3472ca")} />
                            <span className="flex-1" />
                            <Button onClick={onClose}>{translateStudio("studioCopy.s3fd47edce45b")}</Button>
                            <Button type="primary" icon={active ? <Check className="size-4" /> : undefined} disabled={active || disabled} title={disabled ? translateStudio("studioCopy.sbe6a3f45d1eb") : undefined} onClick={() => onUse(style.id)}>
                                {active ? translateStudio("studioCopy.s6266b6f08df5") : translateStudio("studioCopy.sbeed03981f91")}
                            </Button>
                        </footer>
                    </div>
                </div>
            ) : null}
        </AppModal>
    );
}
