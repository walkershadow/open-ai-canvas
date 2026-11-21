import { translate as translateStudio } from "@/i18n";
import { Button, Popover } from "antd";
import { Check, Images, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";
import { useState } from "react";
import { parseBackendGenerationResult } from "@/services/api/generation-task";
import { resolveResourceVariantUrl, resourceIdFromStorageKey } from "@/services/api/resources";
import type { GenerationTask } from "@/services/api/task-center";
import type { EcommerceCreativeDirection, EcommerceDraft, EcommercePlan, EcommercePlanImage } from "@/services/api/ecommerce";
import type { AiConfig } from "@/stores/use-config-store";
import { imageTypes, labelOf } from "./catalog";
import { SingleImageEditor } from "./result-gallery";
import { commerceCopyHasDirections } from "./consumer-copy";
import { commerceCanvasImages } from "./continuation";
import { writeCommerceImageTransfer } from "./image-transfer";

function imageSource(task?: GenerationTask) {
    if (!task || task.status !== "succeeded") return undefined;
    try {
        const result = parseBackendGenerationResult(task)?.images?.[0];
        if (result?.storageKey) return resolveResourceVariantUrl(result.storageKey, "thumbnail");
        if (result?.dataUrl) return result.dataUrl;
    } catch {
        /* Persisted previews may be unavailable for older tasks. */
    }
    return task.previewUrl;
}

export function EcommerceAgentFeed({
    direction,
    plan,
    tasks,
    config,
    draft,
    imageModels,
    imageCost,
    onRegenerate,
    onRetry,
    onFocus,
}: {
    direction: EcommerceCreativeDirection | null;
    plan: EcommercePlan | null;
    tasks: Record<string, GenerationTask>;
    config: AiConfig;
    draft: EcommerceDraft;
    imageModels: string[];
    imageCost: number | null;
    onRegenerate: (image: EcommercePlanImage) => Promise<void>;
    onRetry: (image: EcommercePlanImage) => void;
    onFocus: (id: string) => void;
}) {
    const [editing, setEditing] = useState<string>();
    const [expanded, setExpanded] = useState<string>();
    const complete = plan?.images.filter((image) => image.taskId && imageSource(tasks[image.taskId])).length || 0;
    const total = commerceCanvasImages(plan).length;
    const submitted = plan?.images.some((image) => image.taskId);
    const active = submitted && plan?.images.some((image) => image.taskId && (!tasks[image.taskId] || !["succeeded", "failed", "cancelled"].includes(tasks[image.taskId].status)));
    return (
        <div className="commerce-agent-feed">
            {direction ? (
                <div className="commerce-direction-choice">
                    <small>{translateStudio("studio.selectedCreativeDirection")}</small>
                    <strong>{direction.name}</strong>
                    <span>{direction.summary.split(" 知识约束：{")[0]}</span>
                </div>
            ) : null}
            {plan && active ? (
                <section className="commerce-generation-message" role="status" aria-label={translateStudio("studioCopy.s17cd00dc4279")}>
                    <header>
                        <span className="commerce-generation-glyph">
                            <Sparkles size={17} />
                        </span>
                        <strong>{translateStudio("studioCopy.s2f98e1405bc5")}</strong>
                        <span>
                            {complete} / {total}
                        </span>
                    </header>
                    <div className="commerce-generation-visual">
                        <span className="commerce-yoru-glow" />
                        <Sparkles size={34} aria-label={translateStudio("studioCopy.se3e53287386b")} />
                        <span className="commerce-generation-particles" aria-hidden="true" />
                    </div>
                    <div className="commerce-generation-track" aria-label={translateStudio("studioCopy.s4fe96bd0cbd1", { p0: complete, p1: total })}>
                        <span style={{ width: `${total ? (complete / total) * 100 : 0}%` }} />
                    </div>
                    <p>
                        <LoaderCircle size={14} className="commerce-planning-spin" />
                        {translateStudio("studioCopy.sd51fce0ff153")}
                    </p>
                </section>
            ) : null}
            {commerceCanvasImages(plan).map((image, index) => {
                const task = image.taskId ? tasks[image.taskId] : undefined;
                const src = imageSource(task);
                let resourceId = image.resourceId;
                try {
                    resourceId ||= task ? resourceIdFromStorageKey(parseBackendGenerationResult(task)?.images?.[0]?.storageKey) : undefined;
                } catch {
                    /* Legacy previews still provide their URL. */
                }
                if (!src && task && ["failed", "cancelled"].includes(task.status))
                    return (
                        <section className="commerce-generated-card" key={image.id} role="alert">
                            <header>
                                <span className="commerce-generation-glyph">
                                    <Images size={16} />
                                </span>
                                <strong>
                                    {translateStudio("studioCopy.saf50a0fe2a50")} {index + 1} {translateStudio("studioCopy.s0c920f4a645b")}
                                </strong>
                            </header>
                            <p>{task.error || translateStudio("studioCopy.sd3da3bae8111")}</p>
                            <Button size="small" onClick={() => onRetry(image)}>
                                {task.canRecoverMedia ? translateStudio("studioCopy.sf4d0e43e083c") : translateStudio("studioCopy.s353ec6bf7bb1")}
                            </Button>
                        </section>
                    );
                if (!src) return null;
                return (
                    <section className="commerce-generated-card" key={`${image.id}:${image.taskId}`} aria-label={translateStudio("studioCopy.s6366dd94aeba", { p0: index + 1 })}>
                        <header>
                            <span className="commerce-generation-glyph">
                                <Check size={16} />
                            </span>
                            <strong>{translateStudio("studioCopy.s71c9cf3da9ea")}</strong>
                            <small>
                                {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
                            </small>
                        </header>
                        <p>
                            {labelOf(imageTypes, image.imageType)}
                            <span> · {image.ratio}</span>
                        </p>
                        <button type="button" className="commerce-generated-preview" onClick={() => onFocus(image.id)} aria-label={translateStudio("studioCopy.sf8a066b1a503", { p0: index + 1 })}>
                            <img
                                src={src}
                                alt={translateStudio("studioCopy.sf0522dabc4f7", { p0: index + 1 })}
                                draggable
                                onDragStart={(event) => writeCommerceImageTransfer(event.dataTransfer, { resourceId, name: translateStudio("studioCopy.s6366dd94aeba", { p0: index + 1 }), url: src })}
                            />
                        </button>
                        <footer>
                            <Popover
                                open={editing === image.id}
                                onOpenChange={(open) => setEditing(open ? image.id : undefined)}
                                trigger="click"
                                placement="rightTop"
                                destroyOnHidden
                                content={<SingleImageEditor key={`${image.id}:${image.taskId}`} config={config} draft={image.sourceDraft || draft} image={image} imageModels={imageModels} onClose={() => setEditing(undefined)} onGenerate={onRegenerate} />}
                            >
                                <Button size="small" icon={<RotateCcw size={14} />} onClick={() => setEditing(image.id)}>
                                    {translateStudio("studioCopy.s3221a042ea36")}
                                    {imageCost == null ? "" : translateStudio("studioCopy.sa30040937002", { p0: imageCost.toLocaleString("zh-CN", { maximumFractionDigits: 3 }) })}
                                </Button>
                            </Popover>
                            <Button size="small" icon={<Images size={14} />} onClick={() => setExpanded((id) => (id === image.id ? undefined : image.id))} aria-expanded={expanded === image.id}>
                                {translateStudio("studioCopy.s02fa591634a7")}
                            </Button>
                        </footer>
                        {expanded === image.id ? (
                            <div className="commerce-generated-plan">
                                <strong>{translateStudio("studioCopy.s5882ccf9684d")}</strong>
                                <p>{image.performanceAngle || translateStudio("studioCopy.scf4ba1e7dedc")}</p>
                                <strong>{translateStudio("studioCopy.s0a9fbf9514a9")}</strong>
                                <p>{image.informationComponent || translateStudio("studioCopy.sf1eb8b8b996d")}</p>
                                <strong>{translateStudio("studioCopy.sbe203d842d9d")}</strong>
                                <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{!image.copy || commerceCopyHasDirections(image.copy) ? translateStudio("studioCopy.sd954abe0b882") : image.copy}</p>
                            </div>
                        ) : null}
                    </section>
                );
            })}
        </div>
    );
}
