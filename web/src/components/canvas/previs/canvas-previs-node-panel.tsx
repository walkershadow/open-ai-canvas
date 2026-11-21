import { translate as translateStudio } from "@/i18n";
import { useState, type ReactNode } from "react";
import { Box, Camera, Clapperboard, Lightbulb, LockKeyhole, Move3d, Timer, MousePointerClick } from "lucide-react";

import { CachedResourceImage } from "@/components/cached-resource-image";
import { canvasThemes, type CanvasTheme } from "@/lib/canvas-theme";
import { gatePrevisPreviewFailure, resolvePrevisActiveShot, resolvePrevisPreviewSource, type PrevisNodeContentReader } from "@/lib/canvas/previs/previs-preview";
import { useActiveTheme } from "@/stores/canvas/use-canvas-theme-store";
import type { CanvasNodeData } from "@/types/canvas";
import type { PrevisScene } from "@/types/previs";
import { PrevisMiniViewport } from "./previs-mini-viewport";
import "./canvas-previs-node-card.css";

export function CanvasPrevisNodePanel({ node, scene, readNodeContent, onOpen, professional = true }: { node: CanvasNodeData; scene: PrevisScene | null; readNodeContent: PrevisNodeContentReader; onOpen: () => void; professional?: boolean }) {
    const theme = canvasThemes[useActiveTheme()];
    const shot = resolvePrevisActiveShot(scene, node.metadata?.previsShotId);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const preview = gatePrevisPreviewFailure(resolvePrevisPreviewSource({ scene, shot, previewNodeId: node.metadata?.previsPreviewNodeId, readNodeContent }), failedUrl);
    const title = node.metadata?.workflowTitle || node.title;
    const objectCount = scene?.objects.filter((item) => item.visible !== false).length || 0;
    const cameraCount = scene?.cameras.length || 0;
    const lightCount = scene?.lights.length || 0;

    return (
        <div className="previs-node-card" style={{ color: theme.node.text }}>
            <header className="previs-node-card-header">
                <div className="previs-node-card-kicker">
                    <span className="previs-node-card-mark">
                        <Clapperboard className="size-3.5" />
                    </span>
                    <span>PREVIS / 3D</span>
                </div>
                <span className="previs-node-card-status">
                    <span className="size-1.5 rounded-full bg-emerald-400" />
                    {translateStudio("studioCopy.sf558463f1f3f")}
                </span>
            </header>
            <div className="previs-node-card-title-row">
                <div className="min-w-0">
                    <h3 className="previs-node-card-title" title={title}>
                        {title}
                    </h3>
                    <p className="previs-node-card-shot" title={shot?.name || translateStudio("studioCopy.s9955f6eb87d4")}>
                        {shot?.name || translateStudio("studioCopy.s9955f6eb87d4")}
                    </p>
                </div>
                <span className="previs-node-card-duration">
                    <Timer className="size-3" />
                    {shot?.duration ?? 0}s
                </span>
            </div>

            <button
                type="button"
                data-canvas-no-zoom
                className="previs-node-preview group"
                style={{ background: theme.node.fill, borderColor: theme.node.stroke }}
                title={professional ? translateStudio("studioCopy.s3bcfdd4959bd") : translateStudio("studioCopy.sd7ab01a7a32a")}
                disabled={!professional}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                    event.stopPropagation();
                    onOpen();
                }}
            >
                {preview.kind === "image" ? (
                    <CachedResourceImage
                        src={preview.url}
                        storageKey={preview.storageKey}
                        alt={translateStudio("studioCopy.sdbab725a70b3", { p0: title })}
                        className="previs-node-preview-image"
                        draggable={false}
                        eager
                        fallback={<PrevisPreviewState kind="empty" theme={theme} />}
                        onError={() => setFailedUrl(preview.url || preview.storageKey || "")}
                    />
                ) : scene && scene.objects.length > 0 ? (
                    <PrevisMiniViewport scene={scene} />
                ) : (
                    <PrevisPreviewState kind={preview.kind} theme={theme} />
                )}
                <span className={`previs-node-preview-cta ${professional ? "group-hover:opacity-100 group-focus-visible:opacity-100" : "opacity-100"}`} style={{ background: `${theme.toolbar.panel}e8`, color: theme.node.text }}>
                    {professional ? (
                        <>
                            <Move3d className="size-3.5" />
                            {translateStudio("studioCopy.sf9909b3b67e3")}
                        </>
                    ) : (
                        <>
                            <LockKeyhole className="size-3.5" />
                            {translateStudio("studioCopy.s45ec9805a5be")}
                        </>
                    )}
                </span>
            </button>

            <footer className="previs-node-card-footer" style={{ borderColor: theme.node.stroke, color: theme.node.muted }}>
                <Stat icon={<Box className="size-3" />} value={objectCount} label={translateStudio("studioCopy.s53f92c063963")} />
                <Stat icon={<Camera className="size-3" />} value={cameraCount} label={translateStudio("studioCopy.sf43578c9ee0f")} />
                <Stat icon={<Lightbulb className="size-3" />} value={lightCount} label={translateStudio("studioCopy.s3b579010a041")} />
                <span className="previs-node-card-footer-action">
                    <MousePointerClick className="size-3" />
                    {translateStudio("studioCopy.s1ad5776b3a1e")}
                </span>
            </footer>
        </div>
    );
}

function PrevisPreviewState({ kind, theme }: { kind: "loading" | "empty"; theme: CanvasTheme }) {
    const loading = kind === "loading";
    return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-3 text-center">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ background: theme.toolbar.activeBg }}>
                <Clapperboard className="size-4" style={{ color: theme.node.muted }} aria-hidden />
            </span>
            <span className="max-w-full truncate text-xs font-semibold" style={{ color: theme.node.text }}>
                {loading ? translateStudio("studioCopy.sfd1773e8a43d") : translateStudio("studioCopy.s8f26a410bcc5")}
            </span>
            <span className="max-w-full text-[var(--fs-label)] leading-4" style={{ color: theme.node.muted }}>
                {loading ? translateStudio("studioCopy.s35fd6ded75d4") : translateStudio("studioCopy.s38c4b2727d8a")}
            </span>
        </div>
    );
}

function Stat({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1" title={translateStudio("studioCopy.sfc15814fd272", { p0: value, p1: label })}>
            {icon}
            <b>{value}</b>
            <span>{label}</span>
        </span>
    );
}
