import { translate as translateStudio } from "@/i18n";
// 当前镜头的媒体核查与引用来源；复用画布媒体、批次和 AntD 控件，明暗样式由 workspace/text/status token 提供。
import { Button } from "antd";
import { ArrowUpRight, Film, Image as ImageIcon, Link2, Play, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { CachedResourceImage } from "@/components/cached-resource-image";
import { AppModal } from "@/components/ui/product/app-modal";
import { getGenerationResourceNodes } from "@/lib/canvas/canvas-resource-references";
import { storyboardAssetRoleForNode } from "@/lib/canvas/canvas-storyboard-assets";
import { isStoryboardPreviewAsset, storyboardRowReferenceNodeIds } from "@/lib/canvas/canvas-storyboard-materializer";
import { generationErrorMessage } from "@/lib/generation-error";
import { getActiveUserScope } from "@/lib/user-scope";
import { resolveMediaUrl, resolveVideoMediaUrl } from "@/services/file-storage";
import { CanvasNodeType, type CanvasConnection, type CanvasGenerationBatch, type CanvasGenerationBatchItem, type CanvasNodeData, type StoryboardRow } from "@/types/canvas";
import { storyboardGenerationTargets } from "./canvas-script-editor-model";
import { generationBatchItemLabel } from "./canvas-script-node-parts";
import { CanvasVideoPreviewImage } from "./canvas-video-preview-image";
import { AssetThumbnail, STORYBOARD_ASSET_ROLE_LABELS } from "./storyboard-assets-cell";
import "./canvas-script-editor-production.css";

type StoryboardShotProductionProps = {
    script: CanvasNodeData;
    row: StoryboardRow;
    nodes: CanvasNodeData[];
    connections: CanvasConnection[];
    batch?: CanvasGenerationBatch;
    readOnly: boolean;
    onEditAssets: () => void;
    onFocusOutput: (nodeId: string) => void;
    onGenerateImages: () => void;
    onGenerateVideos: () => void;
    onRetryBatchItem?: (batchId: string, itemId: string) => void;
};

type ShotBatchItem = { batch: CanvasGenerationBatch; item: CanvasGenerationBatchItem };

const ACTIVE_ITEM_STATUSES = new Set<CanvasGenerationBatchItem["status"]>(["waiting", "submitting", "queued", "running"]);

export function StoryboardShotProduction({ script, row, nodes, connections, batch, readOnly, onEditAssets, onFocusOutput, onGenerateImages, onGenerateVideos, onRetryBatchItem }: StoryboardShotProductionProps) {
    const [preview, setPreview] = useState<{ scriptId: string; rowId: string; nodeId: string } | null>(null);
    const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
    const imageNode = row.imageNodeId ? nodeById.get(row.imageNodeId) : undefined;
    const videoNode = row.videoNodeId ? nodeById.get(row.videoNodeId) : undefined;
    const keyframeMode = script.metadata?.storyboardVideoInputMode === "keyframe";
    const locked = readOnly || Boolean(script.metadata?.locked);
    const targets = storyboardGenerationTargets(script, [row], nodes);
    const imageBatch = shotBatchItem(script, row, "storyboard_image", row.imageNodeId, batch);
    const videoBatch = shotBatchItem(script, row, "storyboard_video", row.videoNodeId, batch);
    const originalVideoInputIssue = videoNode && videoBatch?.item.costUncertain ? originalVideoFrameIssue(videoNode, nodes, connections) : "";
    const references = useMemo(() => shotReferences(script, row, nodes, connections), [script, row, nodes, connections]);
    const previewNode = preview?.scriptId === script.id && preview.rowId === row.id ? nodeById.get(preview.nodeId) : undefined;

    useEffect(() => setPreview(null), [script.id, row.id]);

    const openPreview = (nodeId: string) => setPreview({ scriptId: script.id, rowId: row.id, nodeId });
    return (
        <section className="storyboard-shot-production" aria-label={translateStudio("studioCopy.s12e3894ba25f", { p0: row.shotNumber })} data-slot="storyboard-shot-production">
            {imageNode?.metadata?.content || imageNode?.metadata?.storageKey || videoNode?.metadata?.content || videoNode?.metadata?.storageKey ? <p className="canvas-script-editor-detail-note">{translateStudio("studioCopy.s27e7eecfefc2")}</p> : null}
            <ShotOutput
                label={translateStudio("studioCopy.s94b80192a925")}
                kind="video"
                shotNumber={row.shotNumber}
                node={videoNode?.type === CanvasNodeType.Video ? videoNode : undefined}
                batchItem={videoBatch}
                readOnly={locked}
                canGenerate={targets.videoIds.includes(row.id) || targets.uncertainVideoIds.includes(row.id)}
                originalInputIssue={originalVideoInputIssue}
                emptyHint={!(row.videoMotionPrompt || row.plotDescription).trim() ? translateStudio("studioCopy.scb5ecc922946") : targets.missingKeyframeCount ? translateStudio("studioCopy.sb51e721262cc") : translateStudio("studioCopy.s6edf06234c4b")}
                onGenerate={onGenerateVideos}
                onPreview={openPreview}
                onFocusOutput={onFocusOutput}
                onRetryBatchItem={onRetryBatchItem}
            />
            <ShotOutput
                label={keyframeMode ? translateStudio("studioCopy.sc433c60f66b9") : translateStudio("studioCopy.s97f8a573d07f")}
                kind="image"
                shotNumber={row.shotNumber}
                node={imageNode?.type === CanvasNodeType.Image ? imageNode : undefined}
                batchItem={imageBatch}
                readOnly={locked}
                canGenerate={targets.imageIds.includes(row.id) || targets.uncertainImageIds.includes(row.id)}
                emptyHint={!(row.imageGenerationPrompt || row.plotDescription).trim() ? translateStudio("studioCopy.s9f8a388dc717") : keyframeMode ? translateStudio("studioCopy.se205e7cf1a51") : translateStudio("studioCopy.s2312a4e81640")}
                onGenerate={onGenerateImages}
                onPreview={openPreview}
                onFocusOutput={onFocusOutput}
                onRetryBatchItem={onRetryBatchItem}
            />
            <section className="storyboard-shot-production-section" aria-label={translateStudio("studioCopy.s082a4558597e")}>
                <div className="storyboard-shot-production-heading">
                    <h3>
                        {translateStudio("studioCopy.s056613d031c5")}
                        <span>{references.length}</span>
                    </h3>
                    <Button size="small" type="text" onClick={onEditAssets} disabled={locked}>
                        {translateStudio("studioCopy.s36155a4b2ffb")}
                    </Button>
                </div>
                {references.length ? (
                    <>
                        <p className="storyboard-shot-production-hint">{translateStudio("studioCopy.s3d765d2f89b1")}</p>
                        <ul className="storyboard-shot-production-references">
                            {references.map((reference) => (
                                <li key={reference.id} className="storyboard-shot-production-reference" data-missing={!reference.node || undefined}>
                                    {reference.node && isStoryboardPreviewAsset(reference.node) ? (
                                        <button
                                            type="button"
                                            className="storyboard-shot-production-thumbnail"
                                            onClick={() => openPreview(reference.id)}
                                            aria-label={translateStudio("studioCopy.s1b08beda52e2", { p0: reference.node.title || translateStudio("studioCopy.sb8380ce5fd24") })}
                                        >
                                            <AssetThumbnail node={reference.node} />
                                        </button>
                                    ) : (
                                        <span className="storyboard-shot-production-thumbnail" aria-hidden="true">
                                            <Link2 />
                                        </span>
                                    )}
                                    <div className="storyboard-shot-production-reference-copy">
                                        <strong>{reference.node?.title || (reference.node ? translateStudio("studioCopy.sb8380ce5fd24") : translateStudio("studioCopy.s3d4db19062ad"))}</strong>
                                        <span>
                                            {reference.role}
                                            {reference.targets.length ? translateStudio("studioCopy.saf41b3860e2a", { p0: reference.targets.join("、") }) : translateStudio("studioCopy.s6c719958001b")}
                                        </span>
                                        <span className="storyboard-shot-production-reference-source">{reference.sources.join(" · ")}</span>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                ) : (
                    <p className="storyboard-shot-production-hint">{translateStudio("studioCopy.s9e5476807a7b")}</p>
                )}
            </section>
            <AppModal
                title={previewNode?.title || translateStudio("studioCopy.se1ba9b6ac773")}
                open={Boolean(previewNode)}
                onCancel={() => setPreview(null)}
                footer={null}
                width="min(960px, calc(100vw - 32px))"
                centered
                rootClassName="storyboard-shot-production-preview-modal"
            >
                {previewNode ? <ShotMediaPreview key={previewNode.id} node={previewNode} /> : null}
            </AppModal>
        </section>
    );
}

function ShotOutput({
    label,
    kind,
    shotNumber,
    node,
    batchItem,
    readOnly,
    canGenerate,
    originalInputIssue = "",
    emptyHint,
    onGenerate,
    onPreview,
    onFocusOutput,
    onRetryBatchItem,
}: {
    label: string;
    kind: "image" | "video";
    shotNumber: number;
    node?: CanvasNodeData;
    batchItem?: ShotBatchItem;
    readOnly: boolean;
    canGenerate: boolean;
    originalInputIssue?: string;
    emptyHint: string;
    onGenerate: () => void;
    onPreview: (nodeId: string) => void;
    onFocusOutput: (nodeId: string) => void;
    onRetryBatchItem?: (batchId: string, itemId: string) => void;
}) {
    const hasResult = Boolean(node?.metadata?.content || node?.metadata?.storageKey);
    const activeBatchItem = batchItem && ACTIVE_ITEM_STATUSES.has(batchItem.item.status) ? batchItem.item : undefined;
    const busy = node?.metadata?.status === "loading" || Boolean(activeBatchItem);
    const failed = !busy && (node?.metadata?.status === "error" || (!hasResult && batchItem?.item.status === "failed"));
    const error = failed ? generationErrorMessage(batchItem?.item.status === "failed" ? batchItem.item.errorDetails || node?.metadata?.errorDetails : node?.metadata?.errorDetails) : "";
    const costUncertain = Boolean(batchItem?.item.costUncertain);
    const retryOriginal = node && batchItem?.item.status === "failed" && onRetryBatchItem ? () => onRetryBatchItem(batchItem.batch.id, batchItem.item.id) : undefined;
    const status = busy
        ? activeBatchItem
            ? generationBatchItemLabel(activeBatchItem)
            : translateStudio("studioCopy.s969ef41f7e5b")
        : failed
          ? translateStudio("studioCopy.s470f92db3d64")
          : hasResult
            ? translateStudio("studioCopy.s75cdea59dddd")
            : batchItem?.item.status === "cancelled"
              ? translateStudio("studioCopy.sf006455e3baf")
              : batchItem?.item.status === "succeeded"
                ? translateStudio("studioCopy.s4f7287365780")
                : translateStudio("studioCopy.sd5638d161f8f");
    const Icon = kind === "video" ? Film : ImageIcon;
    return (
        <section className="storyboard-shot-production-section" aria-label={label}>
            <div className="storyboard-shot-production-heading">
                <h3>
                    <Icon />
                    {label}
                </h3>
                <span className="storyboard-shot-production-status" data-tone={failed ? "error" : busy ? "loading" : hasResult ? "success" : "idle"} role="status">
                    {status}
                </span>
            </div>
            {hasResult && node ? (
                <button type="button" className={`storyboard-shot-production-result is-${kind}`} onClick={() => onPreview(node.id)} aria-label={translateStudio("studioCopy.s4523e9c27936", { p0: shotNumber, p1: label })}>
                    {kind === "video" ? (
                        <>
                            <CanvasVideoPreviewImage
                                node={node}
                                alt={translateStudio("studioCopy.s702c0b976c49", { p0: shotNumber })}
                                fallback={
                                    <span className="storyboard-shot-production-result-fallback">
                                        <Film />
                                        {translateStudio("studioCopy.sc1ab8f4f586e")}
                                    </span>
                                }
                            />
                            <span className="storyboard-shot-production-play">
                                <Play />
                            </span>
                        </>
                    ) : (
                        <CachedResourceImage
                            storageKey={node.metadata?.storageKey}
                            src={node.metadata?.content}
                            alt={translateStudio("studioCopy.s221f5fb2317c", { p0: shotNumber, p1: label })}
                            loading="lazy"
                            loadingFallback={<span className="storyboard-shot-production-result-fallback">{translateStudio("studioCopy.s7b1a80e9e8bf")}</span>}
                            fallback={<span className="storyboard-shot-production-result-fallback">{translateStudio("studioCopy.s83d040ab1e42")}</span>}
                        />
                    )}
                </button>
            ) : (
                <p className="storyboard-shot-production-hint">
                    {busy ? translateStudio("studioCopy.sa5dfcc851398") : failed ? translateStudio("studioCopy.s644ca2b3787d") : batchItem?.item.status === "succeeded" ? translateStudio("studioCopy.s7e4693b8e5a8") : emptyHint}
                </p>
            )}
            {error ? (
                <p className="storyboard-shot-production-error" role="status">
                    {error}
                </p>
            ) : null}
            {failed && !canGenerate ? <p className="storyboard-shot-production-hint">{emptyHint}</p> : null}
            {failed && costUncertain ? <p className="storyboard-shot-production-hint">{translateStudio("studioCopy.sc6356ddb8c97")}</p> : null}
            {failed && costUncertain && originalInputIssue ? <p className="storyboard-shot-production-error">{originalInputIssue}</p> : null}
            <div className="storyboard-shot-production-actions">
                {!hasResult ? (
                    costUncertain ? (
                        <Button size="small" icon={<RefreshCw />} onClick={retryOriginal} disabled={readOnly || busy || !canGenerate || !retryOriginal || Boolean(originalInputIssue)}>
                            {translateStudio("studioCopy.s22900249d8de")}
                        </Button>
                    ) : (
                        <Button size="small" type={kind === "video" ? "primary" : "default"} icon={failed ? <RefreshCw /> : <Icon />} onClick={onGenerate} disabled={readOnly || busy || !canGenerate}>
                            {failed ? translateStudio("studioCopy.s490d75a2c172") : kind === "video" ? translateStudio("studioCopy.s6ea975ade065") : translateStudio("studioCopy.sdbc749463231", { p0: label })}
                        </Button>
                    )
                ) : null}
                {node ? (
                    <Button size="small" type="text" icon={<ArrowUpRight />} onClick={() => onFocusOutput(node.id)}>
                        {readOnly ? translateStudio("studioCopy.s539348b0f2f0") : hasResult ? translateStudio("studioCopy.s785b6c612d9d") : translateStudio("studioCopy.s05a8afdaad94")}
                    </Button>
                ) : null}
            </div>
        </section>
    );
}

function originalVideoFrameIssue(node: CanvasNodeData, nodes: CanvasNodeData[], connections: CanvasConnection[]) {
    const frames = [
        [node.metadata?.videoStartFrameNodeId, translateStudio("studioCopy.s0eee51419641")],
        [node.metadata?.videoEndFrameNodeId, translateStudio("studioCopy.s8a07f2e0a84c")],
    ] as const;
    const inputs = getGenerationResourceNodes(node.id, nodes, connections);
    for (const [id, label] of frames) {
        if (id && !inputs.some((input) => input.id === id && (input.type === CanvasNodeType.Image || input.type === CanvasNodeType.Drawing) && Boolean(input.metadata?.content || input.metadata?.storageKey || input.metadata?.drawingPreviewUrl))) {
            return translateStudio("studioCopy.s69b3c30f6097", { p0: label });
        }
    }
    return "";
}

function shotBatchItem(script: CanvasNodeData, row: StoryboardRow, mode: CanvasGenerationBatch["mode"], outputNodeId: string | undefined, supplied?: CanvasGenerationBatch): ShotBatchItem | undefined {
    const batches = [...(script.metadata?.generationBatches || [])];
    if (supplied) {
        const index = batches.findIndex((batch) => batch.id === supplied.id);
        if (index < 0) batches.push(supplied);
        else batches[index] = supplied;
    }
    let latest: ShotBatchItem | undefined;
    for (let index = batches.length - 1; index >= 0; index -= 1) {
        const batch = batches[index];
        if (batch.sourceNodeId !== script.id || batch.mode !== mode) continue;
        const item = batch.items.find((candidate) => candidate.rowId === row.id && (!outputNodeId || candidate.nodeId === outputNodeId));
        if (!item) continue;
        latest ??= { batch, item };
        if (ACTIVE_ITEM_STATUSES.has(item.status)) return { batch, item };
    }
    return latest;
}

function shotReferences(script: CanvasNodeData, row: StoryboardRow, nodes: CanvasNodeData[], connections: CanvasConnection[]) {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const imageIds = new Set(storyboardRowReferenceNodeIds(script, row, nodes, connections, false, row.imageNodeId));
    const keyframeMode = script.metadata?.storyboardVideoInputMode === "keyframe";
    const videoIds = new Set(storyboardRowReferenceNodeIds(script, row, nodes, connections, keyframeMode, row.videoNodeId));
    const sharedIds = new Set(script.metadata?.storyboard?.referenceNodeIds || []);
    const bindings = new Map((row.assetBindings || []).map((binding) => [binding.nodeId, binding]));
    const rowInputIds = new Set(connections.filter((connection) => connection.toNodeId === script.id && connection.toHandleId === `row:${row.id}`).map((connection) => connection.fromNodeId));
    const imageInputIds = new Set(connections.filter((connection) => !connection.relation && connection.toNodeId === row.imageNodeId).map((connection) => connection.fromNodeId));
    const videoInputIds = new Set(connections.filter((connection) => !connection.relation && connection.toNodeId === row.videoNodeId).map((connection) => connection.fromNodeId));
    const characterIds = new Set((row.characters || []).map((character) => character.characterAssetId).filter(Boolean));
    const explicitlyBoundCharacters = new Set(
        nodes
            .filter((node) => bindings.has(node.id))
            .map((node) => node.metadata?.characterAssetId)
            .filter(Boolean),
    );
    const configuredIds = new Set([...sharedIds, ...bindings.keys(), ...rowInputIds, ...imageInputIds, ...videoInputIds]);
    const missingIds = [...configuredIds].filter((id) => !nodeById.has(id));
    const referenceIds = [...new Set([...imageIds, ...videoIds, ...missingIds])].filter((id) => id !== script.id);
    return referenceIds.map((id) => {
        const node = nodeById.get(id);
        const binding = bindings.get(id);
        const role = binding?.role || (node ? storyboardAssetRoleForNode(node) : null);
        const sources: string[] = [];
        if (sharedIds.has(id)) sources.push(translateStudio("studioCopy.s9ff759045fce"));
        if (binding) sources.push(translateStudio("studioCopy.s7ad0adefb660"));
        if (node?.metadata?.workflowKind === "character" && characterIds.has(node.metadata.characterAssetId) && !explicitlyBoundCharacters.has(node.metadata.characterAssetId)) sources.push(translateStudio("studioCopy.s76753dd485a2"));
        if (rowInputIds.has(id)) sources.push(translateStudio("studioCopy.sfe6c99ab8d4e"));
        if (imageInputIds.has(id)) sources.push(translateStudio("studioCopy.sefb67d7832c9"));
        if (videoInputIds.has(id)) sources.push(translateStudio("studioCopy.s8beacd896a0e"));
        if (keyframeMode && id === row.imageNodeId) sources.push(translateStudio("studioCopy.sc433c60f66b9"));
        return {
            id,
            node,
            role: role ? STORYBOARD_ASSET_ROLE_LABELS[role] : translateStudio("studioCopy.s2ce6edaf49f2"),
            sources,
            targets: [imageIds.has(id) ? translateStudio("studioCopy.s97f8a573d07f") : "", videoIds.has(id) ? translateStudio("studioCopy.sc20f7618d330") : ""].filter(Boolean),
        };
    });
}

function ShotMediaPreview({ node }: { node: CanvasNodeData }) {
    if (node.type === CanvasNodeType.Video || node.type === CanvasNodeType.Audio) return <PlayableShotMedia node={node} />;
    const src = node.metadata?.workflowKind === "character" ? node.metadata.characterCoverUrl : node.type === CanvasNodeType.Drawing ? node.metadata?.drawingPreviewUrl || node.metadata?.content : node.metadata?.content;
    return (
        <div className="storyboard-shot-production-media" data-canvas-no-zoom data-canvas-wheel-scroll>
            {src || node.metadata?.storageKey ? (
                <CachedResourceImage
                    storageKey={node.metadata?.storageKey}
                    src={src}
                    eager
                    alt={node.title || translateStudio("studioCopy.sd39ebfb762ee")}
                    loadingFallback={
                        <p className="storyboard-shot-production-hint" role="status">
                            {translateStudio("studioCopy.s7b1a80e9e8bf")}
                        </p>
                    }
                    fallback={<p className="storyboard-shot-production-hint">{translateStudio("studioCopy.s858260d57f4e")}</p>}
                />
            ) : (
                <p className="storyboard-shot-production-hint">{translateStudio("studioCopy.s44e91bc28022")}</p>
            )}
        </div>
    );
}

function PlayableShotMedia({ node }: { node: CanvasNodeData }) {
    const scope = getActiveUserScope();
    const storageKey = node.metadata?.storageKey;
    const fallback = node.metadata?.content || "";
    const video = node.type === CanvasNodeType.Video;
    const identity = `${scope}:${node.id}:${storageKey || ""}:${fallback}`;
    const [media, setMedia] = useState({ identity: "", url: "", error: "" });
    useEffect(() => {
        let cancelled = false;
        const resolve = video ? resolveVideoMediaUrl : resolveMediaUrl;
        void resolve(storageKey, fallback)
            .then((url) => {
                if (!cancelled && getActiveUserScope() === scope) setMedia({ identity, url, error: url ? "" : translateStudio("studioCopy.s295eba732b11") });
            })
            .catch(() => {
                if (!cancelled && getActiveUserScope() === scope) setMedia({ identity, url: "", error: translateStudio("studioCopy.sd72b546c8fc6") });
            });
        return () => {
            cancelled = true;
        };
    }, [scope, identity, storageKey, fallback, video]);
    const current = media.identity === identity ? media : undefined;
    const onError = () => setMedia({ identity, url: "", error: translateStudio("studioCopy.s0147860e3fd6") });
    return (
        <div className="storyboard-shot-production-media" data-canvas-no-zoom data-canvas-wheel-scroll>
            {current?.error ? (
                <p className="storyboard-shot-production-error" role="status">
                    {current.error}
                </p>
            ) : current?.url ? (
                video ? (
                    <video src={current.url} controls autoPlay playsInline preload="metadata" aria-label={node.title || translateStudio("studioCopy.s94b80192a925")} onError={onError} />
                ) : (
                    <audio src={current.url} controls autoPlay preload="metadata" aria-label={node.title || translateStudio("studioCopy.s2ceec4d8d656")} onError={onError} />
                )
            ) : (
                <p className="storyboard-shot-production-hint" role="status">
                    {translateStudio("studioCopy.s0cb810053f0a")}
                </p>
            )}
        </div>
    );
}
