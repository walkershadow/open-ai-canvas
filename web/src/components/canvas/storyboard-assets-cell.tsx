import { translate as translateStudio } from "@/i18n";
import { Modal } from "antd";
import { Tooltip } from "@/components/ui/base/tooltip";
import { useEffect, useMemo, useState } from "react";

import { Image as ImageIcon, Music2, Play, Plus, UserRound } from "lucide-react";

import { CanvasVideoPreviewImage } from "@/components/canvas/canvas-video-preview-image";
import { isStoryboardPreviewAsset } from "@/lib/canvas/canvas-storyboard-materializer";
import { resolveMediaUrl } from "@/services/file-storage";
import { CanvasNodeType, type CanvasNodeData, type StoryboardAssetBinding } from "@/types/canvas";
import "./storyboard-assets-cell.css";

export const STORYBOARD_ASSET_ROLE_LABELS: Record<StoryboardAssetBinding["role"], string> = {
    character: translateStudio("studioCopy.sc47b54e84e79"),
    environment: translateStudio("studioCopy.s7f72f06a8877"),
    wardrobe: translateStudio("studioCopy.sbe24524d45a7"),
    prop: translateStudio("studioCopy.s7483f8ec95d8"),
    weapon: translateStudio("studioCopy.s4fe131173e23"),
    style: translateStudio("studioCopy.s1bfde6b7ea27"),
    motion: translateStudio("studioCopy.s780353e5a5b8"),
    audio: translateStudio("studioCopy.s296c632ec857"),
};

export function StoryboardAssetsCell({ bindings, nodes, limit = 4, onEdit, disabled = false }: { bindings: StoryboardAssetBinding[]; nodes: CanvasNodeData[]; limit?: number; onEdit?: () => void; disabled?: boolean }) {
    const [previewNode, setPreviewNode] = useState<CanvasNodeData | null>(null);
    const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
    const assets = bindings.map((binding) => ({ binding, node: nodeById.get(binding.nodeId) })).filter((item) => !item.node || isStoryboardPreviewAsset(item.node));
    const visible = assets.slice(0, onEdit ? Math.min(limit, 2) : limit);
    const hiddenCount = Math.max(0, assets.length - visible.length);

    if (!assets.length && !onEdit) return <span className="text-[var(--fs-caption)] text-foreground/35">{translateStudio("studioCopy.s6b75a3539312")}</span>;
    return (
        <>
            <div className="storyboard-assets-cell flex min-w-0 max-w-full items-center gap-2" aria-label={translateStudio("studioCopy.s6f5e5013434b", { p0: assets.length })}>
                {visible.map(({ binding, node }) => (
                    <Tooltip key={binding.nodeId} title={`${node?.title || translateStudio("studioCopy.s3d4db19062ad")} · ${STORYBOARD_ASSET_ROLE_LABELS[binding.role]}`}>
                        <button
                            type="button"
                            data-icon-only
                            disabled={!node}
                            className="storyboard-assets-cell-preview relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border border-foreground/10 bg-foreground/[0.035] text-foreground/45 outline-none transition enabled:hover:border-foreground/30 enabled:hover:text-foreground/70 focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] disabled:cursor-not-allowed"
                            aria-label={translateStudio("studioCopy.s08bba54cbca4", { p0: node?.title || translateStudio("studioCopy.scd3e22d68012") })}
                            onMouseDown={(event) => event.stopPropagation()}
                            onPointerDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                                event.stopPropagation();
                                if (node) setPreviewNode(node);
                            }}
                        >
                            {node ? <AssetThumbnail node={node} /> : <ImageIcon className="size-4" />}
                            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/65 px-1 text-[var(--fs-label)] leading-3 text-white">{STORYBOARD_ASSET_ROLE_LABELS[binding.role].slice(0, 1)}</span>
                        </button>
                    </Tooltip>
                ))}
                {hiddenCount ? <span className="shrink-0 text-[var(--fs-caption)] font-medium text-foreground/45">+{hiddenCount}</span> : null}
                {onEdit ? (
                    <button
                        type="button"
                        aria-label={assets.length ? translateStudio("studioCopy.s8cf91114e672") : translateStudio("studioCopy.se1306af4c147")}
                        disabled={disabled}
                        data-icon-only={assets.length ? true : undefined}
                        className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border border-dashed border-foreground/20 text-xs text-foreground/60 outline-none transition hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] disabled:opacity-40 ${assets.length ? "w-8 p-0" : "px-2"}`}
                        onMouseDown={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                            event.stopPropagation();
                            onEdit();
                        }}
                    >
                        <Plus className="size-3.5" />
                        {assets.length ? null : translateStudio("studioCopy.s1f861844bee9")}
                    </button>
                ) : null}
            </div>
            <AssetPreviewModal node={previewNode} onClose={() => setPreviewNode(null)} />
        </>
    );
}

export function AssetThumbnail({ node }: { node: CanvasNodeData }) {
    return (
        <span className="storyboard-asset-thumbnail">
            <AssetThumbnailContent node={node} />
        </span>
    );
}

function AssetThumbnailContent({ node }: { node: CanvasNodeData }) {
    const source = useNodeMediaSource(node.type === CanvasNodeType.Video ? null : node);
    if (node.type === CanvasNodeType.Audio) return <Music2 className="size-4" />;
    if (node.metadata?.workflowKind === "character" && !source) return <UserRound className="size-4" />;
    if (node.type === CanvasNodeType.Video) {
        return (
            <>
                <CanvasVideoPreviewImage node={node} alt="" loading="lazy" decoding="async" draggable={false} className="size-full object-cover" fallback={<Play className="size-4" />} />
                <span className="absolute inset-0 grid place-items-center bg-black/15">
                    <Play className="size-3.5 fill-white text-white" />
                </span>
            </>
        );
    }
    return source ? <img src={source} alt="" loading="lazy" decoding="async" draggable={false} className="size-full object-cover" /> : <ImageIcon className="size-4" />;
}

function AssetPreviewModal({ node, onClose }: { node: CanvasNodeData | null; onClose: () => void }) {
    const source = useNodeMediaSource(node);
    return (
        <Modal title={node?.title || translateStudio("studioCopy.sd39ebfb762ee")} open={Boolean(node)} onCancel={onClose} footer={null} width={880} centered destroyOnHidden>
            {node ? (
                <div className="grid min-h-56 place-items-center overflow-hidden rounded-lg bg-black/[0.035] p-3 dark:bg-white/[0.035]" data-canvas-no-zoom>
                    {node.type === CanvasNodeType.Video && source ? (
                        <video src={source} controls autoPlay playsInline className="max-h-[68vh] max-w-full rounded-md" />
                    ) : node.type === CanvasNodeType.Audio && source ? (
                        <audio src={source} controls autoPlay className="w-full max-w-xl" />
                    ) : source ? (
                        <img src={source} alt={node.title || translateStudio("studioCopy.sd39ebfb762ee")} className="max-h-[68vh] max-w-full object-contain" />
                    ) : (
                        <span className="text-sm text-foreground/45">{translateStudio("studioCopy.s226a42bbd1bb")}</span>
                    )}
                </div>
            ) : null}
        </Modal>
    );
}

function useNodeMediaSource(node: CanvasNodeData | null) {
    const fallback = node
        ? node.metadata?.workflowKind === "character"
            ? node.metadata.characterCoverUrl || ""
            : node.type === CanvasNodeType.Drawing
              ? node.metadata?.drawingPreviewUrl || node.metadata?.content || ""
              : node.metadata?.content || ""
        : "";
    const storageKey = node?.metadata?.storageKey;
    const [source, setSource] = useState(fallback);
    useEffect(() => {
        let cancelled = false;
        setSource(fallback);
        if (storageKey)
            void resolveMediaUrl(storageKey, fallback)
                .then((url) => {
                    if (!cancelled) setSource(url || fallback);
                })
                .catch(() => {
                    if (!cancelled) setSource(fallback);
                });
        return () => {
            cancelled = true;
        };
    }, [fallback, storageKey]);
    return source;
}
