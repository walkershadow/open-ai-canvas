import { translate as translateStudio } from "@/i18n";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Camera, ChartGantt, Check, ChevronUp, Focus, MousePointer2, Move3d, Rotate3d, Route, Scale3d, Scan, SlidersHorizontal, type LucideIcon } from "lucide-react";

import type { CanvasTheme } from "@/lib/canvas-theme";
import { PREVIS_VIEW_MODES, type PrevisViewMode } from "@/lib/canvas/previs/previs-view-modes";
import { PREVIS_ASPECT_RATIOS, previsAspectOption } from "@/lib/canvas/previs/previs-optics";
import type { PrevisAspectRatio, PrevisCamera } from "@/types/previs";
import { PREVIS_TOOL_LABELS, type PrevisToolMode } from "@/lib/canvas/previs/previs-shortcuts";

type TransformMode = PrevisToolMode;

export type PrevisCanvasDockProps = {
    theme: CanvasTheme;
    transformMode: TransformMode;
    onTransformModeChange: (mode: TransformMode) => void;
    trajectoryDrawing: boolean;
    /** 当前选中、可以画轨迹的目标；null 时画下的是参考轨迹。 */
    trajectoryKind: "actor" | "object" | "camera" | null;
    onToggleTrajectory: () => void;
    viewMode: PrevisViewMode;
    onViewModeChange: (mode: PrevisViewMode) => void;
    /** 当前镜头画幅；选择后由宿主写入镜头并切到机位视图预览安全框。 */
    aspectRatio?: PrevisAspectRatio;
    onAspectRatioChange: (value: PrevisAspectRatio) => void;
    cameras: PrevisCamera[];
    viewedCameraId: string | null;
    onViewCamera: (id: string) => void;
    onFocusSelected: () => void;
    onFrameScene: () => void;
    onZoom: (factor: number) => void;
    timelineOpen: boolean;
    /** 时间轴开着时收起，否则进入动画模式并打开。 */
    onToggleTimeline: () => void;
    scenePanelOpen: boolean;
    onToggleScenePanel: () => void;
    inspectorOpen: boolean;
    onToggleInspector: () => void;
    shortcutHelpOpen: boolean;
    onToggleShortcutHelp: () => void;
};

const TOOLS: Array<{ mode: TransformMode; label: string; icon: LucideIcon }> = [
    { mode: "select", label: translateStudio("studioCopy.sc11330b85234"), icon: MousePointer2 },
    { mode: "translate", label: translateStudio("studioCopy.sfc6bb436b8ca"), icon: Move3d },
    { mode: "rotate", label: translateStudio("studioCopy.s68eb90fa809e"), icon: Rotate3d },
    { mode: "scale", label: translateStudio("studioCopy.sb762aec769a3"), icon: Scale3d },
];

/** 常用取景直接摆在工具条上，其余正交视图收进「更多」。 */
const QUICK_VIEWS: Array<{ mode: PrevisViewMode; label: string }> = [
    { mode: "free", label: "3D" },
    { mode: "camera", label: translateStudio("studioCopy.sf43578c9ee0f") },
    { mode: "top", label: translateStudio("studioCopy.s6bed5124a74b") },
];

/**
 * 世界引擎底部工具条：浅色、图标带文字，当前工具实心高亮，一眼看清在用什么。
 * 左到右：编辑工具 → 画路径 → 取景 → 导航 → 面板。场景列表与快捷键在左侧工具条。
 */
export function PrevisCanvasDock(props: PrevisCanvasDockProps) {
    const rootRef = useRef<HTMLDivElement>(null);
    // 取景与画幅两个弹层互斥，同一时间只开一个。
    const [openMenu, setOpenMenu] = useState<"view" | "aspect" | null>(null);
    const toggleMenu = (menu: "view" | "aspect") => setOpenMenu((current) => (current === menu ? null : menu));
    useEffect(() => {
        if (!openMenu) return;
        const close = (event: PointerEvent) => {
            if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpenMenu(null);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpenMenu(null);
        };
        document.addEventListener("pointerdown", close, true);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("pointerdown", close, true);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [openMenu]);
    const trajectoryLabel = props.trajectoryDrawing
        ? translateStudio("studioCopy.s10e059962cc3")
        : props.trajectoryKind === "camera"
          ? translateStudio("studioCopy.sced924c239fc")
          : props.trajectoryKind === "actor"
            ? translateStudio("studioCopy.s0ebb11b0a3b8")
            : props.trajectoryKind === "object"
              ? translateStudio("studioCopy.sa0f4d74c00a0")
              : translateStudio("studioCopy.s01209c483927");
    const trajectoryTitle =
        props.trajectoryKind === "camera"
            ? translateStudio("studioCopy.s6f86e4fd35aa")
            : props.trajectoryKind === "actor"
              ? translateStudio("studioCopy.see38ed27f9f2")
              : props.trajectoryKind === "object"
                ? translateStudio("studioCopy.sd9de3f77db58")
                : translateStudio("studioCopy.s83d31c21b6cf");
    const quickActive = QUICK_VIEWS.some((item) => item.mode === props.viewMode);
    const moreLabel = quickActive ? translateStudio("studioCopy.s38844b135cf7") : (PREVIS_VIEW_MODES.find((item) => item.mode === props.viewMode)?.label ?? translateStudio("studioCopy.s38844b135cf7"));
    const currentAspect = previsAspectOption(props.aspectRatio);
    // 外层只负责定位和承载弹层；内层 .pv-dock 窄屏时横向滚动。
    // 滚动容器会把 overflow-y 一并算成 auto，弹层若放在里面会被裁掉、点不到。
    return (
        <div ref={rootRef} data-canvas-no-zoom className="pv-canvas-dock" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
            <AnimatePresence>
                {openMenu === "aspect" ? (
                    <motion.div
                        key="aspect"
                        role="dialog"
                        aria-label={translateStudio("studioCopy.s703c0bc5eb76")}
                        initial={{ opacity: 0, y: 10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.98 }}
                        transition={{ duration: 0.16 }}
                        className="pv-dock__menu pv-dock__menu--aspect"
                    >
                        <div className="pv-dock__menu-title">
                            <span>{translateStudio("studioCopy.s703c0bc5eb76")}</span>
                            <small>{translateStudio("studioCopy.s9f15c7b158ab")}</small>
                        </div>
                        <div className="pv-dock__aspect-grid" role="radiogroup" aria-label={translateStudio("studioCopy.s703c0bc5eb76")}>
                            {PREVIS_ASPECT_RATIOS.map((item) => {
                                const checked = item.value === currentAspect.value;
                                return (
                                    <button
                                        key={item.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={checked}
                                        aria-label={`${item.label} ${item.hint}`}
                                        title={item.hint}
                                        className={checked ? "is-active" : undefined}
                                        onClick={() => {
                                            props.onAspectRatioChange(item.value);
                                            setOpenMenu(null);
                                        }}
                                    >
                                        <PrevisAspectGlyph ratio={item.ratio} large />
                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </motion.div>
                ) : null}
                {openMenu === "view" ? (
                    <motion.div
                        key="view"
                        role="dialog"
                        aria-label={translateStudio("studioCopy.s26e27f54d1e5")}
                        initial={{ opacity: 0, y: 10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.98 }}
                        transition={{ duration: 0.16 }}
                        className="pv-dock__menu"
                    >
                        <div className="pv-dock__menu-title">
                            <span>{translateStudio("studioCopy.sa7fd182df020")}</span>
                            <small>{translateStudio("studioCopy.s744c08a02ab1")}</small>
                        </div>
                        <div className="pv-dock__view-grid" role="radiogroup" aria-label={translateStudio("studioCopy.s26e27f54d1e5")}>
                            {PREVIS_VIEW_MODES.map((item) => {
                                const checked = item.mode === props.viewMode;
                                return (
                                    <button
                                        key={item.mode}
                                        type="button"
                                        role="radio"
                                        aria-checked={checked}
                                        title={item.hint}
                                        className={checked ? "is-active" : undefined}
                                        onClick={() => {
                                            props.onViewModeChange(item.mode);
                                            setOpenMenu(null);
                                        }}
                                    >
                                        {item.label}
                                    </button>
                                );
                            })}
                        </div>
                        {props.cameras.length ? (
                            <>
                                <div className="pv-dock__menu-title is-sub">
                                    <span>{translateStudio("studioCopy.sf43578c9ee0f")}</span>
                                </div>
                                <div className="pv-dock__camera-list">
                                    {props.cameras.map((camera) => {
                                        const current = props.viewMode === "camera" && camera.id === props.viewedCameraId;
                                        return (
                                            <button
                                                key={camera.id}
                                                type="button"
                                                aria-pressed={current}
                                                className={current ? "is-active" : undefined}
                                                onClick={() => {
                                                    props.onViewCamera(camera.id);
                                                    setOpenMenu(null);
                                                }}
                                            >
                                                <Camera className="size-3.5" />
                                                <span>{camera.name}</span>
                                                <small>{camera.focalLength}mm</small>
                                                {current ? <Check className="size-3.5" /> : null}
                                            </button>
                                        );
                                    })}
                                </div>
                            </>
                        ) : null}
                    </motion.div>
                ) : null}
            </AnimatePresence>

            <div className="pv-dock" role="toolbar" aria-label={translateStudio("studioCopy.s5f39c943e7ec")}>
                <div className="pv-dock__group" role="radiogroup" aria-label={translateStudio("studioCopy.s8ed87e67db79")}>
                    {TOOLS.map((tool) => {
                        const active = props.transformMode === tool.mode;
                        return (
                            <button
                                key={tool.mode}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                aria-label={PREVIS_TOOL_LABELS[tool.mode]}
                                title={PREVIS_TOOL_LABELS[tool.mode]}
                                className={`pv-dock__tool ${active ? "is-active" : ""}`}
                                onClick={() => props.onTransformModeChange(tool.mode)}
                            >
                                <tool.icon aria-hidden />
                                <span>{tool.label}</span>
                            </button>
                        );
                    })}
                </div>
                <span className="pv-dock__divider" />
                <button type="button" aria-pressed={props.trajectoryDrawing} title={trajectoryTitle} className={`pv-dock__tool ${props.trajectoryDrawing ? "is-active is-accent" : ""}`} onClick={props.onToggleTrajectory}>
                    <Route aria-hidden />
                    <span>{trajectoryLabel}</span>
                </button>
                <span className="pv-dock__divider" />
                <div className="pv-dock__views" role="radiogroup" aria-label={translateStudio("studioCopy.sa7fd182df020")}>
                    {QUICK_VIEWS.map((item) => {
                        const active = props.viewMode === item.mode;
                        return (
                            <button
                                key={item.mode}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                title={PREVIS_VIEW_MODES.find((mode) => mode.mode === item.mode)?.hint}
                                className={active ? "is-active" : ""}
                                onClick={() => props.onViewModeChange(item.mode)}
                            >
                                {item.label}
                            </button>
                        );
                    })}
                    <button type="button" aria-expanded={openMenu === "view"} title={translateStudio("studioCopy.s504defd509cb")} className={!quickActive ? "is-active" : ""} onClick={() => toggleMenu("view")}>
                        {moreLabel}
                        <ChevronUp className={`size-3 transition-transform ${openMenu === "view" ? "" : "rotate-180"}`} aria-hidden />
                    </button>
                </div>
                <button
                    type="button"
                    aria-expanded={openMenu === "aspect"}
                    title={translateStudio("studioCopy.s508181df3ca8", { p0: currentAspect.label, p1: currentAspect.hint })}
                    className={`pv-dock__tool ${openMenu === "aspect" ? "is-active is-soft" : ""}`}
                    onClick={() => toggleMenu("aspect")}
                >
                    <PrevisAspectGlyph ratio={currentAspect.ratio} />
                    <span>{currentAspect.label}</span>
                </button>
                <span className="pv-dock__divider" />
                <button type="button" title={translateStudio("studioCopy.saab3aa2f85c5")} className="pv-dock__tool" onClick={props.onFocusSelected}>
                    <Focus aria-hidden />
                    <span>{translateStudio("studioCopy.sed19bd5e2620")}</span>
                </button>
                <button type="button" aria-label={translateStudio("studioCopy.sd73bbd1e76ac")} title={translateStudio("studioCopy.sd73bbd1e76ac")} className="pv-dock__tool" onClick={props.onFrameScene}>
                    <Scan aria-hidden />
                    <span>{translateStudio("studioCopy.s3daa593fc128")}</span>
                </button>
                <span className="pv-dock__divider" />
                <button
                    type="button"
                    aria-pressed={props.timelineOpen}
                    title={props.timelineOpen ? translateStudio("studioCopy.sff2fda82ef05") : translateStudio("studioCopy.s766565f75518")}
                    className={`pv-dock__tool ${props.timelineOpen ? "is-active" : ""}`}
                    onClick={props.onToggleTimeline}
                >
                    <ChartGantt aria-hidden />
                    <span>{translateStudio("studioCopy.s1de9cb58bf0b")}</span>
                </button>
                <button
                    type="button"
                    aria-pressed={props.inspectorOpen}
                    title={props.inspectorOpen ? translateStudio("studioCopy.sf38c502bb212") : translateStudio("studioCopy.s965ae7120f10")}
                    className={`pv-dock__tool ${props.inspectorOpen ? "is-active is-soft" : ""}`}
                    onClick={props.onToggleInspector}
                >
                    <SlidersHorizontal aria-hidden />
                    <span>{translateStudio("studioCopy.s86de52d17820")}</span>
                </button>
            </div>
        </div>
    );
}

/** 画幅示意：按比例画一个居中矩形；自适应（无固定比例）画四角取景框。 */
function PrevisAspectGlyph({ ratio, large = false }: { ratio?: number; large?: boolean }) {
    const box = 16;
    const max = 13;
    const width = ratio ? (ratio >= 1 ? max : Math.max(4, max * ratio)) : 13;
    const height = ratio ? (ratio >= 1 ? Math.max(4, max / ratio) : max) : 10;
    const x = (box - width) / 2;
    const y = (box - height) / 2;
    const corner = 3.5;
    return (
        <span className={`pv-aspect-glyph ${large ? "is-large" : ""}`} aria-hidden>
            <svg viewBox={`0 0 ${box} ${box}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                {ratio ? (
                    <rect x={x} y={y} width={width} height={height} rx={1.4} strokeWidth={1.4} />
                ) : (
                    <path
                        strokeWidth={1.4}
                        d={[
                            `M${x} ${y + corner}V${y}H${x + corner}`,
                            `M${x + width - corner} ${y}H${x + width}V${y + corner}`,
                            `M${x + width} ${y + height - corner}V${y + height}H${x + width - corner}`,
                            `M${x + corner} ${y + height}H${x}V${y + height - corner}`,
                        ].join("")}
                    />
                )}
            </svg>
        </span>
    );
}
