import { translate as translateStudio } from "@/i18n";
import { Tooltip } from "@/components/ui/base/tooltip";

import { Bone, Box, Camera, Compass, Crosshair, Layers, Lightbulb, Move3D, Palette, Rotate3D, Scaling, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import { releasePrevisFocusAfterPointer } from "@/lib/canvas/previs/previs-shortcuts";
import type { PrevisRenderMode } from "@/types/previs";

type PrevisViewportDockProps = {
    transformMode: "select" | "translate" | "rotate" | "scale";
    renderMode: PrevisRenderMode;
    /** 当前模式允许的渲染视图。dock 只展示这些，避免成为绕过模式门控的第二条路径。 */
    renderModes: PrevisRenderMode[];
    onTransformModeChange: (mode: PrevisViewportDockProps["transformMode"]) => void;
    onRenderModeChange: (mode: PrevisRenderMode) => void;
    onAddActor: () => void;
    onAddBox: () => void;
    onAddLight: () => void;
    onAddCamera: () => void;
    onAlignCamera: () => void;
};

/** 渲染视图按钮的展示顺序与图标。实际可见项由 renderModes 过滤。 */
const RENDER_VIEW_BUTTONS: Array<{ mode: PrevisRenderMode; label: string; icon: ReactNode }> = [
    { mode: "beauty", label: translateStudio("studioCopy.se9390531974f"), icon: <Camera /> },
    { mode: "clay", label: translateStudio("studioCopy.sf1dc19a5d72b"), icon: <Palette /> },
    { mode: "pose", label: translateStudio("studioCopy.sbf4e8994943c"), icon: <Bone /> },
    { mode: "depth", label: translateStudio("studioCopy.sf0d600dc7d21"), icon: <Layers /> },
    { mode: "normal", label: translateStudio("studioCopy.s52a3201d8e85"), icon: <Compass /> },
];

export function PrevisViewportDock({ transformMode, renderMode, renderModes, onTransformModeChange, onRenderModeChange, onAddActor, onAddBox, onAddLight, onAddCamera, onAlignCamera }: PrevisViewportDockProps) {
    return (
        <nav className="previs-viewport-dock" aria-label={translateStudio("studioCopy.s5f39c943e7ec")}>
            <DockButton label={translateStudio("studioCopy.s71fadd2e63a2")} active={transformMode === "translate"} onClick={() => onTransformModeChange("translate")}>
                <Move3D />
            </DockButton>
            <DockButton label={translateStudio("studioCopy.s7f46912cdf9d")} active={transformMode === "rotate"} onClick={() => onTransformModeChange("rotate")}>
                <Rotate3D />
            </DockButton>
            <DockButton label={translateStudio("studioCopy.sc6bf9f63edd5")} active={transformMode === "scale"} onClick={() => onTransformModeChange("scale")}>
                <Scaling />
            </DockButton>
            <DockDivider />
            <DockButton label={translateStudio("studioCopy.s5fe2c7162ed0")} onClick={onAddActor}>
                <UserRound />
            </DockButton>
            <DockButton label={translateStudio("studioCopy.s9f08e1002c62")} onClick={onAddBox}>
                <Box />
            </DockButton>
            <DockButton label={translateStudio("studioCopy.s8ffd49a5b1b9")} onClick={onAddLight}>
                <Lightbulb />
            </DockButton>
            <DockButton label={translateStudio("studioCopy.sbd4846606532")} onClick={onAddCamera}>
                <Camera />
            </DockButton>
            <DockButton label={translateStudio("studioCopy.sc7bd4e634c75")} onClick={onAlignCamera}>
                <Crosshair />
            </DockButton>
            <DockDivider />
            {RENDER_VIEW_BUTTONS.filter((item) => renderModes.includes(item.mode)).map((item) => (
                <DockButton key={item.mode} label={item.label} active={renderMode === item.mode} onClick={() => onRenderModeChange(item.mode)}>
                    {item.icon}
                </DockButton>
            ))}
        </nav>
    );
}

/**
 * Dock 按钮。
 *
 * 鼠标点完后释放焦点：这个 dock 承载 W/E/R 变换工具，焦点留在按钮上会让
 * 交互控件守卫吃掉这三个键。规则集中在 releasePrevisFocusAfterPointer。
 */
function DockButton({ label, active, children, onClick }: { label: string; active?: boolean; children: ReactNode; onClick: () => void }) {
    return (
        <Tooltip title={label} placement="top">
            <button
                type="button"
                className={`previs-viewport-dock-button ${active ? "is-active" : ""}`}
                aria-label={label}
                aria-pressed={active}
                onClick={(event) => {
                    onClick();
                    releasePrevisFocusAfterPointer(event);
                }}
            >
                {children}
            </button>
        </Tooltip>
    );
}

function DockDivider() {
    return <span className="previs-viewport-dock-divider" aria-hidden />;
}
