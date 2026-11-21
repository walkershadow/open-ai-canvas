import { translate as translateStudio } from "@/i18n";
import { Button, Input, Popconfirm, Popover, Select } from "antd";
import { ArrowDownToLine, Crop, Images, Languages, Layers3, Maximize2, Paintbrush2, RotateCcw, RotateCw, Scissors, Sparkles, Trash2, Type, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ModelPicker } from "@/components/model-picker";
import { RollingCreditAmount } from "@/components/rolling-credit-text";
import { modelCapabilityConfigFor } from "@/lib/model-capabilities";
import { systemModelQuoteRequest } from "@/lib/model-pricing";
import { quoteModel } from "@/services/api/logical-models";
import { parseBackendGenerationResult } from "@/services/api/generation-task";
import { resolveResourceVariantUrl, resourceIdFromStorageKey } from "@/services/api/resources";
import type { GenerationTask } from "@/services/api/task-center";
import type { EcommerceDraft, EcommercePlan, EcommercePlanImage } from "@/services/api/ecommerce";
import type { AiConfig } from "@/stores/use-config-store";
import { imageSizeLabel, imageTypes, labelOf } from "./catalog";
import { commerceGenerationRatio, commerceImageReferences } from "./workflow";
import type { EcommerceExportItem } from "./export";
import { writeCommerceImageTransfer } from "./image-transfer";
import { commerceCanvasAspect } from "./canvas-layout";
import { CommerceGeneratingArtwork, CommerceResultImage } from "./result-image";
import { commerceCopyHasDirections } from "./consumer-copy";

export function imageResultAsset(task?: GenerationTask) {
    return task?.outputs?.find((output) => output.materializedAssetId)?.materializedAssetId;
}

const pendingImageTools = [
    { label: translateStudio("studioCopy.s184506303bf5"), icon: Crop },
    { label: translateStudio("studioCopy.sa51aeb51bed7"), icon: Layers3 },
    { label: translateStudio("studioCopy.s9c4113d3698f"), icon: Scissors },
    { label: translateStudio("studioCopy.s7fe1b7664ae9"), icon: Paintbrush2 },
    { label: translateStudio("studioCopy.s4f895cb27e0f"), icon: Maximize2 },
    { label: translateStudio("studioCopy.sf68c6b7cb45d"), icon: Maximize2 },
    { label: translateStudio("studioCopy.s0c84c73f4b24"), icon: Languages },
    { label: translateStudio("studioCopy.s4c36ef0f80dc"), icon: Sparkles },
    { label: translateStudio("studioCopy.sfe067a88a36d"), icon: Type },
    { label: translateStudio("studioCopy.s152412411eab"), icon: Images },
] as const;

export function SingleImageEditor({
    config,
    draft,
    image,
    imageModels,
    onClose,
    onGenerate,
}: {
    config: AiConfig;
    draft: EcommerceDraft;
    image: EcommercePlanImage;
    imageModels: string[];
    onClose: () => void;
    onGenerate: (image: EcommercePlanImage) => Promise<void>;
}) {
    const [edited, setEdited] = useState<EcommercePlanImage>(() => ({
        ...image,
        copy: "",
        manualPrompt: true,
        prompt: image.manualPrompt
            ? image.prompt
            : [image.prompt, image.copy?.trim() && !commerceCopyHasDirections(image.copy) ? `成品文案与位置：\n${image.copy}\n文字完整放在画幅内，按本提示词指定位置排版，不遮挡商品。` : ""].filter(Boolean).join("\n\n"),
    }));
    const [request, setRequest] = useState("");
    const [cost, setCost] = useState<number>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const lock = useRef(false);
    const profile = modelCapabilityConfigFor(config, edited.imageModel).image;
    const refs = commerceImageReferences(draft, edited, 0, false);
    // Quote the size the image is generated at (自动 resolves to the platform recommendation).
    const quotedRatio = commerceGenerationRatio(config, draft, edited);
    useEffect(() => {
        const controller = new AbortController();
        setCost(undefined);
        setError("");
        const request = systemModelQuoteRequest(config, edited.imageModel, "image", {
            capability: "image",
            input: { textCount: 1, imageCount: refs.length, referenceImageCount: refs.length, videoCount: 0, audioCount: 0, characterCount: 0 },
            imageSize: quotedRatio,
            options: { size: quotedRatio, imageResolution: edited.resolution, count: 1 },
        });
        if (request)
            void quoteModel(request, controller.signal)
                .then((value) => {
                    if (!controller.signal.aborted) setCost(value.quote.amountMicrocredits / 1_000_000);
                })
                .catch((cause) => {
                    if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s57e73d133f5f"));
                });
        else setError(translateStudio("studioCopy.sed896598373e"));
        return () => controller.abort();
    }, [config, edited.imageModel, quotedRatio, edited.resolution, refs.length]);
    return (
        <section className="ecommerce-image-editor" aria-label={translateStudio("studioCopy.s22845f845f14")}>
            <header>
                <div>
                    <Sparkles size={17} />
                    <strong>{translateStudio("studioCopy.se52afda12c21")}</strong>
                </div>
                <Button type="text" aria-label={translateStudio("studioCopy.s08d672e6df16")} icon={<X size={17} />} onClick={onClose} disabled={busy} />
            </header>
            <p>{translateStudio("studioCopy.s468b9686569e")}</p>
            <label className="ecommerce-field">
                <span>{translateStudio("studioCopy.s28c29060ccc3")}</span>
                <Input.TextArea
                    aria-label={translateStudio("studioCopy.sf54287590bfa")}
                    placeholder={translateStudio("studioCopy.s8f65c5113d4c")}
                    autoSize={{ minRows: 4, maxRows: 8 }}
                    value={request}
                    onChange={(event) => setRequest(event.target.value)}
                />
            </label>
            <label className="ecommerce-field">
                <span>{translateStudio("studioCopy.s48156e412e6b")}</span>
                <ModelPicker
                    config={config}
                    capability="image"
                    value={edited.imageModel}
                    modelFilter={(value) => imageModels.includes(value) && (modelCapabilityConfigFor(config, value).image?.references.maxImages || 0) >= refs.length}
                    requirements={{ input: { textCount: 1, imageCount: refs.length, referenceImageCount: refs.length, videoCount: 0, audioCount: 0, characterCount: 0 } }}
                    fullWidth
                    showOptionPrices
                    onChange={(value) => {
                        const next = modelCapabilityConfigFor(config, value).image;
                        setEdited({ ...edited, imageModel: value, ratio: next?.size.default || "1:1", resolution: next?.resolution.supported ? next.resolution.default : next?.quality.default || "auto" });
                    }}
                />
            </label>
            <div className="ecommerce-image-editor-parameters">
                <label className="ecommerce-field">
                    <span>{translateStudio("studioCopy.sf69028ee0d49")}</span>
                    <Select aria-label={translateStudio("studioCopy.sa9708836bf65")} value={edited.ratio} options={profile?.size.values.map((value) => ({ value, label: imageSizeLabel(value) }))} onChange={(ratio) => setEdited({ ...edited, ratio })} />
                </label>
                <label className="ecommerce-field">
                    <span>{translateStudio("studioCopy.s3074f9433e3c")}</span>
                    <Select
                        aria-label={translateStudio("studioCopy.s5bcd95a22232")}
                        value={edited.resolution}
                        options={(profile?.resolution.supported ? profile.resolution.values : [profile?.quality.default || "auto"]).map((value) => ({ value, label: value.toUpperCase() }))}
                        onChange={(resolution) => setEdited({ ...edited, resolution })}
                    />
                </label>
            </div>
            {error ? <p role="alert">{error}</p> : null}
            <footer>
                <span>
                    {translateStudio("studioCopy.s97a1cfb03b99")} {cost == null ? translateStudio("studioCopy.sc70908552e6c") : translateStudio("studioCopy.s535c45e22096")}
                    <RollingCreditAmount value={cost ?? null} />
                    {cost == null ? null : translateStudio("studioCopy.s10939f548645")}
                </span>
                <Button
                    type="primary"
                    icon={<Sparkles size={15} />}
                    loading={busy}
                    disabled={cost == null || !request.trim()}
                    onClick={async () => {
                        if (lock.current) return;
                        lock.current = true;
                        setBusy(true);
                        setError("");
                        try {
                            await onGenerate({ ...edited, prompt: `${edited.prompt}\n\n用户本轮修改要求（优先于原方案）：${request.trim()}` });
                            onClose();
                        } catch (cause) {
                            setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s7f8f9593f5c4"));
                        } finally {
                            lock.current = false;
                            setBusy(false);
                        }
                    }}
                >
                    {translateStudio("studioCopy.s3221a042ea36")}
                </Button>
            </footer>
        </section>
    );
}

type ResizeDirection = "top-left" | "top-center" | "top-right" | "middle-left" | "middle-right" | "bottom-left" | "bottom-center" | "bottom-right";
const resizeDirections: ResizeDirection[] = ["top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"];

export function EcommerceResultGallery({
    config,
    draft,
    plan,
    tasks,
    selected,
    focused,
    imageModels,
    qualityIssues,
    onSelect,
    onFocus,
    onDownload,
    onCanvas,
    onRemove,
    onRegenerate,
    onRetry,
    regenerationPreviews = {},
    regeneratingIds = new Set<string>(),
    generationPending = false,
}: {
    config: AiConfig;
    draft: EcommerceDraft;
    plan: EcommercePlan;
    tasks: Record<string, GenerationTask>;
    selected: Set<string>;
    imageModels: string[];
    qualityIssues?: Record<string, string[]>;
    regenerationPreviews?: Record<string, string>;
    regeneratingIds?: Set<string>;
    generationPending?: boolean;
    focused?: string;
    onSelect: (id: string) => void;
    onFocus: (id?: string) => void;
    onDownload: (item: EcommerceExportItem) => void;
    onCanvas: (ids: string[]) => void;
    onRemove: (image: EcommercePlanImage) => Promise<void>;
    onRegenerate: (image: EcommercePlanImage) => Promise<void>;
    onRetry: (image: EcommercePlanImage) => void;
}) {
    const [editing, setEditing] = useState<string>();
    const [rotations, setRotations] = useState<Record<string, number>>({});
    const [dimensions, setDimensions] = useState<Record<string, string>>({});
    const [frameSizes, setFrameSizes] = useState<Record<string, { width: number; height: number; left: number; top: number }>>({});
    const resizing = useRef<{ id: string; pointerId: number; direction: ResizeDirection; x: number; y: number; width: number; height: number; left: number; top: number; scale: number } | null>(null);
    const startResize = (event: ReactPointerEvent<HTMLSpanElement>, id: string, direction: ResizeDirection) => {
        const frame = event.currentTarget.closest<HTMLElement>(".ecommerce-result");
        if (!frame) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        const world = frame.closest<HTMLElement>(".commerce-canvas-results");
        const scale = world && world.offsetWidth ? world.getBoundingClientRect().width / world.offsetWidth : 1;
        resizing.current = { id, pointerId: event.pointerId, direction, x: event.clientX, y: event.clientY, width: frame.offsetWidth, height: frame.offsetHeight, left: frameSizes[id]?.left || 0, top: frameSizes[id]?.top || 0, scale };
    };
    const moveResize = (event: ReactPointerEvent<HTMLSpanElement>) => {
        const state = resizing.current;
        if (!state || state.pointerId !== event.pointerId) return;
        const dx = (event.clientX - state.x) / state.scale;
        const dy = (event.clientY - state.y) / state.scale;
        const horizontal = state.direction.includes("left") ? -dx : state.direction.includes("right") ? dx : 0;
        const vertical = state.direction.includes("top") ? -dy : state.direction.includes("bottom") ? dy : 0;
        const width = Math.max(120, Math.min(1200, Math.round(state.width + horizontal)));
        const height = Math.max(120, Math.min(1600, Math.round(state.height + vertical)));
        setFrameSizes((current) => ({ ...current, [state.id]: { width, height, left: state.left + (state.direction.includes("left") ? state.width - width : 0), top: state.top + (state.direction.includes("top") ? state.height - height : 0) } }));
    };
    const endResize = (event: ReactPointerEvent<HTMLSpanElement>) => {
        if (resizing.current?.pointerId === event.pointerId) resizing.current = null;
    };
    const keyResize = (event: ReactKeyboardEvent<HTMLSpanElement>, id: string) => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        const frame = event.currentTarget.closest<HTMLElement>(".ecommerce-result");
        if (!frame) return;
        event.preventDefault();
        const current = frameSizes[id] || { width: frame.offsetWidth, height: frame.offsetHeight, left: 0, top: 0 };
        const step = event.shiftKey ? 20 : 5;
        setFrameSizes((sizes) => ({
            ...sizes,
            [id]: {
                ...current,
                width: Math.max(120, Math.min(1200, current.width + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0))),
                height: Math.max(120, Math.min(1600, current.height + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0))),
            },
        }));
    };
    return (
        <>
            <div className="ecommerce-result-grid">
                {plan.images.map((image) => {
                    const index = plan.images.indexOf(image);
                    const task = image.taskId ? tasks[image.taskId] : undefined;
                    const assetId = imageResultAsset(task);
                    const working = regeneratingIds.has(image.id) || Boolean(image.taskId && (!task || !["succeeded", "failed", "cancelled"].includes(task.status))) || (!image.taskId && generationPending);
                    const output = (() => {
                        try {
                            return task?.status === "succeeded" ? parseBackendGenerationResult(task)?.images?.[0] : undefined;
                        } catch {
                            return undefined;
                        }
                    })();
                    const resourceId = resourceIdFromStorageKey(output?.storageKey);
                    const src = output?.storageKey ? resolveResourceVariantUrl(output.storageKey, "thumbnail") : output?.dataUrl || task?.previewUrl;
                    const displaySrc = src || (working ? regenerationPreviews[image.id] : undefined);
                    const frameSize = frameSizes[image.id];
                    return (
                        <article
                            key={image.id}
                            data-ecommerce-image-id={image.id}
                            data-node-id={image.id}
                            data-resized={Boolean(frameSize)}
                            style={frameSize ? { width: frameSize.width, height: frameSize.height, left: frameSize.left, top: frameSize.top } : undefined}
                            className={`ecommerce-result${selected.has(image.id) ? " is-selected" : ""}${focused === image.id ? " is-focused" : ""}${editing === image.id ? " is-editing" : ""}${working ? " is-generating" : ""}`}
                            aria-label={translateStudio("studioCopy.s4c0e2e5db3fb", { p0: index + 1, p1: labelOf(imageTypes, image.imageType) })}
                        >
                            <div className="ecommerce-result-media">
                                {displaySrc ? (
                                    <button
                                        type="button"
                                        className="ecommerce-result-open"
                                        aria-label={translateStudio("studioCopy.s17f726fb1461", { p0: index + 1 })}
                                        aria-pressed={focused === image.id}
                                        title={translateStudio("studioCopy.sb6dae462990f")}
                                        onClick={(event) => {
                                            if (event.shiftKey || event.ctrlKey || event.metaKey) onSelect(image.id);
                                            else onFocus(focused === image.id ? undefined : image.id);
                                        }}
                                    >
                                        <CommerceResultImage
                                            key={displaySrc}
                                            ratio={commerceCanvasAspect(image.ratio)}
                                            src={displaySrc}
                                            alt={translateStudio("studioCopy.sdfda3cf2a2fd", { p0: index + 1 })}
                                            rotation={rotations[image.id] || 0}
                                            frameRatio={frameSize ? frameSize.width / frameSize.height : undefined}
                                            draggable={false}
                                            onPointerDown={(event) => {
                                                event.currentTarget.draggable = event.altKey && !working;
                                                if (event.altKey) event.stopPropagation();
                                            }}
                                            onLoad={(event) => {
                                                const { naturalWidth, naturalHeight } = event.currentTarget;
                                                if (naturalWidth && naturalHeight) setDimensions((current) => (current[image.id] === `${naturalWidth} × ${naturalHeight}` ? current : { ...current, [image.id]: `${naturalWidth} × ${naturalHeight}` }));
                                            }}
                                            onDragStart={(event) => writeCommerceImageTransfer(event.dataTransfer, { resourceId, name: translateStudio("studioCopy.s6366dd94aeba", { p0: index + 1 }), url: displaySrc })}
                                        />
                                    </button>
                                ) : (
                                    <div className="ecommerce-result-placeholder commerce-branded-placeholder" style={{ aspectRatio: commerceCanvasAspect(image.ratio) }} role="status">
                                        <div className="commerce-placeholder-brand">
                                            <img src="/commerce/agent-mark.svg" alt="" />
                                            <span>{translateStudio("studioCopy.sb932b2906738")}</span>
                                        </div>
                                        {working ? <CommerceGeneratingArtwork queued={!image.taskId || task?.status === "queued"} label={`${String(index + 1).padStart(2, "0")} · ${labelOf(imageTypes, image.imageType)}`} /> : <Images size={27} />}
                                        {!working ? (
                                            <strong>
                                                {task?.status === "failed" && task.canRecoverMedia
                                                    ? translateStudio("studioCopy.s57c925f72601")
                                                    : task?.status === "failed"
                                                      ? translateStudio("studioCopy.s470f92db3d64")
                                                      : task?.status === "cancelled"
                                                        ? translateStudio("studioCopy.s6f96c2add214")
                                                        : translateStudio("studioCopy.s6b63c92e5494")}
                                            </strong>
                                        ) : null}
                                        {!working ? (
                                            <span>
                                                {String(index + 1).padStart(2, "0")} · {labelOf(imageTypes, image.imageType)}
                                            </span>
                                        ) : null}
                                        {task?.error ? <p>{task.error}</p> : null}
                                        {task && ["failed", "cancelled"].includes(task.status) ? (
                                            <Button size="small" onClick={() => onRetry(image)}>
                                                {task.canRecoverMedia ? translateStudio("studioCopy.sf4d0e43e083c") : translateStudio("studioCopy.s353ec6bf7bb1")}
                                            </Button>
                                        ) : null}
                                    </div>
                                )}
                            </div>
                            {src && !working && focused === image.id && selected.size <= 1 ? (
                                <>
                                    {resizeDirections.map((direction) => {
                                        const vertical = direction === "top-center" || direction === "bottom-center";
                                        return (
                                            <span
                                                key={direction}
                                                role="slider"
                                                aria-label={translateStudio("studioCopy.sba27d86baee7", { p0: index + 1, p1: direction })}
                                                aria-valuemin={120}
                                                aria-valuemax={vertical ? 1600 : 1200}
                                                aria-valuenow={vertical ? frameSize?.height || Math.round(260 / commerceCanvasAspect(image.ratio)) : frameSize?.width || 260}
                                                tabIndex={0}
                                                className={`commerce-selection-handle ${direction}`}
                                                onPointerDown={(event) => startResize(event, image.id, direction)}
                                                onPointerMove={moveResize}
                                                onPointerUp={endResize}
                                                onLostPointerCapture={endResize}
                                                onKeyDown={(event) => keyResize(event, image.id)}
                                            />
                                        );
                                    })}
                                    {dimensions[image.id] ? <span className="commerce-selection-dimensions">{dimensions[image.id]}</span> : null}
                                    <button
                                        type="button"
                                        className="commerce-selection-rotate"
                                        title={translateStudio("studioCopy.s81ace10251ac")}
                                        aria-label={translateStudio("studioCopy.sdbdf59795cc8")}
                                        onClick={() => setRotations((current) => ({ ...current, [image.id]: ((current[image.id] || 0) + 90) % 360 }))}
                                    >
                                        <RotateCw size={15} />
                                    </button>
                                    <div className="commerce-selected-tools" role="group" aria-label={translateStudio("studioCopy.s3c568ab67894")} data-canvas-no-zoom>
                                        <div className="commerce-selected-tools-cost">
                                            {translateStudio("studioCopy.sd721fd5257b8")}
                                            <small>{translateStudio("studioCopy.sffa226897627")}</small>
                                        </div>
                                        {pendingImageTools.map(({ label, icon: Icon }) => (
                                            <button type="button" key={label} disabled title={translateStudio("studioCopy.sf3459dbe7df8", { p0: label })}>
                                                <Icon size={15} strokeWidth={1.8} />
                                                <span>{label}</span>
                                                <small>{translateStudio("studioCopy.s2126dc0b0c25")}</small>
                                            </button>
                                        ))}
                                        <div className="commerce-selected-tools-divider" />
                                        <button
                                            type="button"
                                            disabled={!assetId}
                                            title={rotations[image.id] ? translateStudio("studioCopy.s8960a816885e") : translateStudio("studioCopy.s480575b14b0e")}
                                            onClick={() => assetId && onDownload({ image, index, assetId })}
                                        >
                                            <ArrowDownToLine size={15} />
                                            <span>{translateStudio("studioCopy.s833d680fe5a9")}</span>
                                        </button>
                                        <button type="button" disabled={!assetId} onClick={() => assetId && onCanvas([assetId])}>
                                            <Images size={15} />
                                            <span>{translateStudio("studioCopy.sd430af0b12ad")}</span>
                                        </button>
                                        <Popover
                                            open={editing === image.id}
                                            onOpenChange={(open) => setEditing(open ? image.id : undefined)}
                                            trigger="click"
                                            placement="leftTop"
                                            destroyOnHidden
                                            content={
                                                <SingleImageEditor
                                                    key={`${image.id}:${image.taskId}`}
                                                    config={config}
                                                    draft={image.sourceDraft || draft}
                                                    image={image}
                                                    imageModels={imageModels}
                                                    onClose={() => setEditing(undefined)}
                                                    onGenerate={onRegenerate}
                                                />
                                            }
                                        >
                                            <button type="button" onClick={() => setEditing(image.id)}>
                                                <RotateCcw size={15} />
                                                <span>{translateStudio("studioCopy.s3221a042ea36")}</span>
                                            </button>
                                        </Popover>
                                        <Popconfirm title={translateStudio("studioCopy.sbb284f538eb6")} description={translateStudio("studioCopy.sbe35c35e3489")} onConfirm={() => onRemove(image)}>
                                            <button type="button">
                                                <Trash2 size={15} />
                                                <span>{translateStudio("studioCopy.s86d72aaba84d")}</span>
                                            </button>
                                        </Popconfirm>
                                    </div>
                                </>
                            ) : null}
                            {displaySrc && working ? (
                                <div className="ecommerce-result-regenerating" role="status">
                                    <img src="/commerce/agent-mark.svg" alt="" />
                                    <strong>{translateStudio("studioCopy.sfac1a7bdbc89")}</strong>
                                    <span>{translateStudio("studioCopy.sf38171e036d4")}</span>
                                </div>
                            ) : null}
                            {assetId && qualityIssues?.[assetId]?.length ? (
                                <div className="ecommerce-quality-warning" role="status" title={qualityIssues[assetId].join("；")}>
                                    {translateStudio("studioCopy.sae3c13f390db")}
                                    {qualityIssues[assetId].join("；")}
                                </div>
                            ) : null}
                        </article>
                    );
                })}
            </div>
        </>
    );
}
