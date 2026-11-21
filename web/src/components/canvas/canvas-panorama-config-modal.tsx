import { translate as translateStudio } from "@/i18n";
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Input, Switch } from "antd";
import { Check, Compass, Copy, Globe, Image as ImageIcon, Info, Plus, Search, X, PenLine } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

export type PanoramaProjection = "spherical" | "cylindrical";
export type PanoramaSourceMode = "ai" | "image";

export interface PanoramaReferenceImage {
    id: string;
    url: string;
    label: string;
    color?: string;
}

export interface PanoramaGenerateConfig {
    projection: PanoramaProjection;
    sourceMode: PanoramaSourceMode;
    referenceImages: PanoramaReferenceImage[];
    directImageUrl?: string | null;
    smartBase: boolean;
}

interface CanvasPanoramaConfigModalProps {
    open: boolean;
    onCancel: () => void;
    onConfirm: (composedPrompt: string, config: PanoramaGenerateConfig) => void;
    onCopyPrompt?: (prompt: string) => void;
    previewImageUrl?: string | null;
    initialProjection?: PanoramaProjection;
    initialSourceMode?: PanoramaSourceMode;
    initialSmartBase?: boolean;
    nodes: CanvasNodeData[];
}

const PANORAMA_COLORS = ["#60a5fa", "#34d399", "#fbbf24", "#f87171", "#a78bfa", "#fb7185", "#38bdf8", "#4ade80"];

function normalizeInitialSourceMode(mode: PanoramaSourceMode | undefined, hasPreview: boolean): PanoramaSourceMode {
    if (mode === "image") return "image";
    if (mode === "ai") return "ai";
    return hasPreview ? "image" : "ai";
}

function buildPanoramaPrompt(sourceMode: PanoramaSourceMode, projection: PanoramaProjection, userPrompt: string): string {
    const base = userPrompt.trim();

    const common = [
        "最终图像必须适合导入全景查看器，作为包裹场景的环境球内壁或水平环绕背景使用",
        "画面中不要出现摄影师、相机、镜头、三脚架、头显或任何拍摄设备",
        "不要分屏拼贴，不要多宫格，不要画中画，不要插入小图，只保留一个连续环境",
        "不要水印，不要文字，不要界面元素，不要边框，不要明显拼接线或接缝",
        "除非用户另有说明，保持真实摄影质感、电影级光影和自然空间纵深",
    ].join(", ");

    const ratio = projection === "spherical" ? "2:1" : "4:1";

    const fallbackText = `生成一张可用于全景查看器的完整沉浸式全景图，画面必须是比例${ratio}的等距柱状投影结构，宽度是高度的${projection === "spherical" ? "2倍" : "4倍"}，结合导入图片的主体、材质、色彩和风格，并根据文字描述补全四周环境、天空或天花板、地面或地板，让左右边缘自然衔接。${common}`;

    if (!base) {
        return fallbackText;
    }

    return `${base}。${fallbackText}`;
}

const PanoramaSetupForm = memo(
    ({
        onSubmit,
        onCancel,
        onCopyPrompt,
        previewImageUrl,
        initialProjection = "spherical",
        initialSourceMode,
        initialSmartBase = true,
        canvasNodes,
    }: {
        onSubmit: (composedPrompt: string, config: PanoramaGenerateConfig) => void;
        onCancel: () => void;
        onCopyPrompt?: (prompt: string) => void;
        previewImageUrl?: string | null;
        initialProjection?: PanoramaProjection;
        initialSourceMode?: PanoramaSourceMode;
        initialSmartBase?: boolean;
        canvasNodes: CanvasNodeData[];
    }) => {
        const [projection, setProjection] = useState<PanoramaProjection>(initialProjection);
        const [sourceMode, setSourceMode] = useState<PanoramaSourceMode>(normalizeInitialSourceMode(initialSourceMode, Boolean(previewImageUrl)));
        const [smartBase, setSmartBase] = useState(initialSmartBase);
        const [prompt, setPrompt] = useState("");
        const [assetQuery, setAssetQuery] = useState("");
        const [isAssetPickerOpen, setIsAssetPickerOpen] = useState(false);
        const [selectedIds, setSelectedIds] = useState<string[]>([]);
        const [draftSelectedIds, setDraftSelectedIds] = useState<string[]>([]);
        const [loadedImages, setLoadedImages] = useState<Record<string, boolean>>({});
        const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

        const canvasReferences = useMemo<PanoramaReferenceImage[]>(() => {
            const list: PanoramaReferenceImage[] = [];
            canvasNodes.forEach((node) => {
                if (node.type !== CanvasNodeType.Image && node.type !== CanvasNodeType.Video) return;
                const raw = node.metadata?.content;
                if (!raw) return;
                const label = (node.title || "").trim() || translateStudio("studioCopy.sd57a72087c1c", { p0: list.length + 1 });
                list.push({
                    id: node.id,
                    url: raw,
                    label,
                    color: PANORAMA_COLORS[list.length % PANORAMA_COLORS.length],
                });
            });
            return list;
        }, [canvasNodes]);

        const allReferences = useMemo<PanoramaReferenceImage[]>(() => {
            if (!previewImageUrl) return canvasReferences;
            const exists = canvasReferences.some((item) => item.url === previewImageUrl);
            if (exists) return canvasReferences;
            return [
                {
                    id: "selected-preview",
                    url: previewImageUrl,
                    label: translateStudio("studioCopy.sa95f9a85f0f2"),
                    color: PANORAMA_COLORS[0],
                },
                ...canvasReferences,
            ];
        }, [canvasReferences, previewImageUrl]);

        useEffect(() => {
            if (selectedIds.length > 0) {
                const available = new Set(allReferences.map((item) => item.id));
                setSelectedIds((current) => current.filter((id) => available.has(id)));
                return;
            }
            if (previewImageUrl) {
                const first = allReferences.find((item) => item.url === previewImageUrl) ?? allReferences[0];
                if (first) setSelectedIds([first.id]);
            }
        }, [allReferences, previewImageUrl, selectedIds.length]);

        useEffect(() => {
            if (sourceMode !== "image") return;
            setSelectedIds((current) => (current.length > 1 ? current.slice(0, 1) : current));
            setDraftSelectedIds((current) => (current.length > 1 ? current.slice(0, 1) : current));
        }, [sourceMode]);

        const selectedReferences = useMemo(() => {
            const byId = new Map(allReferences.map((item) => [item.id, item]));
            return selectedIds.map((id) => byId.get(id)).filter((item): item is PanoramaReferenceImage => Boolean(item));
        }, [allReferences, selectedIds]);

        const filteredReferences = useMemo(() => {
            const query = assetQuery.trim().toLowerCase();
            if (!query) return allReferences;
            return allReferences.filter((item) => `${item.label} ${item.id}`.toLowerCase().includes(query));
        }, [allReferences, assetQuery]);

        const defaultAiPrompt = translateStudio("studioCopy.s09612556c86a");
        const effectivePrompt = sourceMode === "image" ? prompt.trim() : prompt.trim() || defaultAiPrompt;
        const composed = sourceMode === "image" ? effectivePrompt : buildPanoramaPrompt(sourceMode, projection, effectivePrompt);
        const directReference = selectedReferences[0] ?? null;
        const outputRatio = projection === "spherical" ? "2:1" : "4:1";
        const canSubmit = sourceMode === "ai" || Boolean(directReference);

        const handleSubmit = useCallback(() => {
            if (sourceMode === "image" && !directReference) return;
            onSubmit(composed, {
                projection,
                sourceMode,
                smartBase,
                referenceImages: selectedReferences,
                directImageUrl: sourceMode === "image" ? (directReference?.url ?? null) : null,
            });
        }, [composed, directReference, onSubmit, projection, selectedReferences, smartBase, sourceMode]);

        useEffect(() => {
            const onKeyDown = (event: KeyboardEvent) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                    event.preventDefault();
                    handleSubmit();
                }
            };
            window.addEventListener("keydown", onKeyDown);
            return () => window.removeEventListener("keydown", onKeyDown);
        }, [handleSubmit]);

        const markImageLoaded = useCallback((id: string) => {
            setLoadedImages((current) => (current[id] ? current : { ...current, [id]: true }));
        }, []);

        const markImageFailed = useCallback((id: string) => {
            setFailedImages((current) => (current[id] ? current : { ...current, [id]: true }));
        }, []);

        const trackImageReady = useCallback(
            (id: string) => (element: HTMLImageElement | null) => {
                if (element?.complete && element.naturalWidth > 0) markImageLoaded(id);
            },
            [markImageLoaded],
        );

        const toggleDraftReference = (id: string) => {
            setDraftSelectedIds((current) => {
                if (sourceMode === "image") {
                    return current.includes(id) ? [] : [id];
                }
                return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
            });
        };

        const openAssetPicker = () => {
            setDraftSelectedIds(selectedIds);
            setIsAssetPickerOpen(true);
        };

        const confirmAssetPicker = () => {
            setSelectedIds(draftSelectedIds);
            setIsAssetPickerOpen(false);
        };

        const renderImageSurface = (image: PanoramaReferenceImage, surfaceClass: string) => {
            const loaded = loadedImages[image.id];
            const failed = failedImages[image.id];
            return (
                <div className={`relative overflow-hidden bg-foreground/5 ${surfaceClass}`}>
                    <img
                        src={image.url}
                        alt={image.label}
                        draggable={false}
                        ref={trackImageReady(image.id)}
                        onLoad={() => markImageLoaded(image.id)}
                        onError={() => markImageFailed(image.id)}
                        className={`h-full w-full object-cover transition-opacity duration-200 ${loaded && !failed ? "opacity-100" : "opacity-0"}`}
                    />
                    {!failed && !loaded && <div className="absolute inset-0 animate-pulse bg-foreground/5" />}
                    {failed && (
                        <div className="absolute inset-0 grid place-items-center">
                            <span className="px-2 text-center text-[var(--fs-label)] leading-4 text-foreground/40">{translateStudio("studioCopy.sd1d044826a45")}</span>
                        </div>
                    )}
                </div>
            );
        };

        const thumbSizeClass = sourceMode === "image" ? "w-[140px]" : "w-[100px]";

        const selectedThumb = (image: PanoramaReferenceImage, index: number) => (
            <div key={image.id} className={`group relative shrink-0 ${thumbSizeClass}`}>
                {renderImageSurface(image, "aspect-[4/3] rounded-[var(--r-md)]")}
                <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[var(--fs-label)] font-medium text-white backdrop-blur-sm">
                    <span className="size-1 rounded-full" style={{ backgroundColor: image.color }} />
                    {sourceMode === "image" ? translateStudio("studioCopy.s8733b23d8b5b") : `${index + 1}`}
                </span>
                <button
                    type="button"
                    onClick={() => setSelectedIds((current) => current.filter((id) => id !== image.id))}
                    aria-label={translateStudio("studioCopy.s0d508490efdc", { p0: image.label })}
                    className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                >
                    <X className="size-3" />
                </button>
            </div>
        );

        const addTile = (
            <button
                type="button"
                onClick={openAssetPicker}
                className={`flex shrink-0 flex-col items-center justify-center gap-2 rounded-[var(--r-md)] bg-foreground/5 text-[var(--fs-label)] font-medium text-foreground/45 transition-colors hover:bg-foreground/10 hover:text-foreground/65 ${thumbSizeClass} aspect-[4/3]`}
            >
                <Plus className="size-4" strokeWidth={1.8} />
                <span>{translateStudio("studioCopy.s7a8a11ead507")}</span>
            </button>
        );

        return (
            <>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
                    <header className="flex shrink-0 items-center gap-2 border-b border-border px-5 py-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-[var(--r-md)] bg-foreground/5 text-foreground/70">
                            <Globe className="size-3.5" strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0">
                            <h2 className="text-[var(--fs-ui)] font-semibold leading-tight">{translateStudio("studioCopy.s1cb62c4680a5")}</h2>
                            <p className="text-[var(--fs-label)] text-foreground/45">{translateStudio("studioCopy.s76b93cffaf9e")}</p>
                        </div>
                    </header>

                    <main className="ui-scrollbar nowheel min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-3">
                        <div className="space-y-3">
                            {/* 生成方式 */}
                            <div>
                                <div className="mb-2 text-[var(--fs-label)] font-semibold text-foreground">{translateStudio("studioCopy.saf40652cd54b")}</div>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        aria-pressed={sourceMode === "ai"}
                                        onClick={() => setSourceMode("ai")}
                                        className={`flex items-center gap-2 rounded-[var(--r-md)] px-2 py-2 text-left transition-colors duration-150 ${
                                            sourceMode === "ai" ? "bg-accent text-white" : "bg-foreground/5 text-foreground hover:bg-foreground/10"
                                        }`}
                                    >
                                        <PenLine className="size-4 shrink-0" />
                                        <div className="min-w-0">
                                            <div className="text-[var(--fs-label)] font-semibold">{translateStudio("studioCopy.s7714c1cdc14a")}</div>
                                            <div className="text-[var(--fs-label)] leading-tight opacity-75">{translateStudio("studioCopy.s8ab7918f70be")}</div>
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={sourceMode === "image"}
                                        onClick={() => setSourceMode("image")}
                                        className={`flex items-center gap-2 rounded-[var(--r-md)] px-2 py-2 text-left transition-colors duration-150 ${
                                            sourceMode === "image" ? "bg-accent text-white" : "bg-foreground/5 text-foreground hover:bg-foreground/10"
                                        }`}
                                    >
                                        <ImageIcon className="size-4 shrink-0" />
                                        <div className="min-w-0">
                                            <div className="text-[var(--fs-label)] font-semibold">{translateStudio("studioCopy.sb5a11dac65f2")}</div>
                                            <div className="text-[var(--fs-label)] leading-tight opacity-75">{translateStudio("studioCopy.s4c8b050da5e3")}</div>
                                        </div>
                                    </button>
                                </div>
                            </div>

                            {/* 参考图 / 源图 */}
                            <div>
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <div className="text-[var(--fs-label)] font-semibold text-foreground">{sourceMode === "image" ? translateStudio("studioCopy.sbc29da8829c5") : translateStudio("studioCopy.se8a1ec993427")}</div>
                                    <Button size="small" type="text" icon={<Plus className="size-3.5" />} onClick={openAssetPicker} className="!h-6 !px-2 !text-[var(--fs-label)]">
                                        {sourceMode === "image" && selectedReferences.length > 0 ? translateStudio("studioCopy.s131b13aa2659") : translateStudio("studioCopy.s7a8a11ead507")}
                                    </Button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {selectedReferences.map((image, index) => selectedThumb(image, index))}
                                    {sourceMode !== "image" && addTile}
                                    {sourceMode === "image" && selectedReferences.length === 0 && addTile}
                                </div>
                            </div>

                            {/* 场景描述 */}
                            {sourceMode === "ai" && (
                                <div>
                                    <div className="mb-2 text-[var(--fs-label)] font-semibold text-foreground">{translateStudio("studioCopy.s8c5ac473a0b1")}</div>
                                    <Input.TextArea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={translateStudio("studioCopy.s40fd1c560a56")} autoSize={{ minRows: 2, maxRows: 4 }} />
                                </div>
                            )}

                            {/* 全景类型 */}
                            <div>
                                <div className="mb-2 text-[var(--fs-label)] font-semibold text-foreground">{translateStudio("studioCopy.s416bc1e20d06")}</div>
                                <div className="grid grid-cols-2 gap-2">
                                    {(
                                        [
                                            { value: "spherical" as const, icon: Globe, title: translateStudio("studioCopy.sfba6ef41663c"), desc: translateStudio("studioCopy.sc467ddef0337"), ratio: "2:1" },
                                            { value: "cylindrical" as const, icon: Compass, title: translateStudio("studioCopy.s37cbbf2bf52d"), desc: translateStudio("studioCopy.sef8ea78a11e3"), ratio: "4:1" },
                                        ] as const
                                    ).map((option) => {
                                        const selected = projection === option.value;
                                        const Icon = option.icon;
                                        return (
                                            <button
                                                key={option.value}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => setProjection(option.value)}
                                                className={`flex items-center gap-2 rounded-[var(--r-md)] px-2 py-2 text-left transition-colors duration-150 ${selected ? "bg-accent text-white" : "bg-foreground/5 text-foreground hover:bg-foreground/10"}`}
                                            >
                                                <Icon className="size-4 shrink-0" />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[var(--fs-label)] font-semibold">{option.title}</span>
                                                        <span className={`rounded-sm px-1 py-px text-[var(--fs-label)] font-medium ${selected ? "bg-white/20" : "bg-foreground/8 text-foreground/55"}`}>{option.ratio}</span>
                                                    </div>
                                                    <div className={`text-[var(--fs-label)] leading-tight ${selected ? "opacity-80" : "text-foreground/50"}`}>{option.desc}</div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* 高级选项 */}
                            <div>
                                <div className="mb-2 text-[var(--fs-label)] font-semibold text-foreground">{translateStudio("studioCopy.s91a61fdde856")}</div>
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-3 rounded-[var(--r-md)] bg-foreground/5 px-2 py-2">
                                        <div className="min-w-0">
                                            <div className="text-[var(--fs-label)] font-semibold text-foreground">{translateStudio("studioCopy.s2d6a84595d97")}</div>
                                            <div className="text-[var(--fs-label)] leading-tight text-foreground/50">{translateStudio("studioCopy.sc104508d2e6e")}</div>
                                        </div>
                                        <Switch size="small" checked={smartBase} onChange={setSmartBase} />
                                    </div>
                                    {sourceMode === "ai" && (
                                        <Button size="small" type="text" icon={<Copy className="size-3.5" />} onClick={() => onCopyPrompt?.(composed)} className="!h-6 !px-2 !text-[var(--fs-label)]">
                                            {translateStudio("studioCopy.sb3c9dbdc874f")}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </main>

                    <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-2">
                        <span className={`truncate text-[var(--fs-label)] ${canSubmit ? "text-foreground/45" : "text-amber-500"}`}>
                            {sourceMode === "image"
                                ? directReference
                                    ? translateStudio("studioCopy.s99dbf414d3df")
                                    : translateStudio("studioCopy.s329173d907e1")
                                : selectedReferences.length > 0
                                  ? translateStudio("studioCopy.s6e1c028386aa", { p0: selectedReferences.length })
                                  : translateStudio("studioCopy.s8fa00656fbb7")}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                            <Button size="small" onClick={onCancel}>
                                {translateStudio("studioCopy.s2cd0f3be8738")}
                            </Button>
                            <Button size="small" type="primary" icon={sourceMode === "image" ? <ImageIcon className="size-3.5" /> : <PenLine className="size-3.5" />} disabled={!canSubmit} onClick={handleSubmit}>
                                {sourceMode === "image" ? translateStudio("studioCopy.s047c762fb9f3") : translateStudio("studioCopy.s1be53988cd43")}
                            </Button>
                        </div>
                    </footer>
                </div>

                {/* 选图面板 */}
                {isAssetPickerOpen && (
                    <div className="absolute inset-0 z-[var(--z-dialog)] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
                        <div className="flex max-h-full w-[500px] max-w-full flex-col overflow-hidden rounded-[var(--r-lg)] border border-border bg-background shadow-2xl">
                            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3">
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-foreground">{sourceMode === "image" ? translateStudio("studioCopy.s2d0ecdba4779") : translateStudio("studioCopy.s332ffff78a3a")}</div>
                                    <div className="mt-0.5 text-[var(--fs-label)] text-foreground/45">
                                        {sourceMode === "image" ? translateStudio("studioCopy.s751c3c16e156") : translateStudio("studioCopy.s7d2641f1bab5", { p0: draftSelectedIds.length })}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsAssetPickerOpen(false)}
                                    aria-label={translateStudio("studioCopy.s3fd47edce45b")}
                                    className="grid size-6 shrink-0 place-items-center rounded-[var(--r-md)] text-foreground/45 transition-colors hover:bg-foreground/5 hover:text-foreground"
                                >
                                    <X className="size-4" />
                                </button>
                            </div>
                            <div className="border-b border-border px-5 py-2">
                                <Input
                                    size="small"
                                    allowClear
                                    value={assetQuery}
                                    onChange={(event) => setAssetQuery(event.target.value)}
                                    placeholder={translateStudio("studioCopy.s4e5f61bc190d")}
                                    prefix={<Search className="size-3.5 text-foreground/35" />}
                                />
                            </div>
                            <div className="ui-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
                                {filteredReferences.length === 0 ? (
                                    <div className="rounded-[var(--r-md)] bg-foreground/5 px-4 py-8 text-center text-[var(--fs-label)] text-foreground/45">{translateStudio("studioCopy.sf0de8d262255")}</div>
                                ) : (
                                    <div className="grid grid-cols-5 gap-2">
                                        {filteredReferences.map((image) => {
                                            const selected = draftSelectedIds.includes(image.id);
                                            const failed = failedImages[image.id];
                                            const loaded = loadedImages[image.id];
                                            return (
                                                <button
                                                    key={image.id}
                                                    type="button"
                                                    onClick={() => toggleDraftReference(image.id)}
                                                    aria-pressed={selected}
                                                    className={`group relative overflow-hidden rounded-[var(--r-md)] transition-shadow ${selected ? "ring-2 ring-accent" : ""}`}
                                                >
                                                    {renderImageSurface(image, "aspect-square w-full")}
                                                    {selected && (
                                                        <span className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-accent text-white">
                                                            <Check className="size-2.5" />
                                                        </span>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
                                <Button size="small" onClick={() => setIsAssetPickerOpen(false)}>
                                    {translateStudio("studioCopy.s2cd0f3be8738")}
                                </Button>
                                <Button size="small" type="primary" disabled={sourceMode === "image" && draftSelectedIds.length === 0} onClick={confirmAssetPicker}>
                                    {sourceMode === "image" ? translateStudio("studioCopy.s8345a844dff7") : translateStudio("studioCopy.s58c60eca6f29", { p0: draftSelectedIds.length })}
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
            </>
        );
    },
);

PanoramaSetupForm.displayName = "PanoramaSetupForm";

export function CanvasPanoramaConfigModal({ open, onCancel, onConfirm, onCopyPrompt, previewImageUrl, initialProjection, initialSourceMode, initialSmartBase, nodes }: CanvasPanoramaConfigModalProps) {
    return (
        <AppModal open={open} centered footer={null} width={680} flush onCancel={onCancel}>
            <div className="flex min-h-0 flex-col overflow-hidden" style={{ maxHeight: "min(640px, calc(100vh - 100px))" }}>
                <div className="relative flex min-h-0 flex-1">
                    <PanoramaSetupForm
                        onSubmit={onConfirm}
                        onCancel={onCancel}
                        onCopyPrompt={onCopyPrompt}
                        previewImageUrl={previewImageUrl}
                        initialProjection={initialProjection}
                        initialSourceMode={initialSourceMode}
                        initialSmartBase={initialSmartBase}
                        canvasNodes={nodes}
                    />
                </div>
            </div>
        </AppModal>
    );
}
