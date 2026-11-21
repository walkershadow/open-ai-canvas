import { translate as translateStudio } from "@/i18n";
import { Dropdown, type MenuProps } from "antd";
import { ChevronDown, Crop, Download, Images, Maximize2, Scissors, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { commerceArrangeMinimum, type CommerceArrangeKind } from "./canvas-arrange";

export type CommerceArrangeAction = CommerceArrangeKind | "reset";

const arrangeGroups: Array<{ label: string; items: Array<{ action: CommerceArrangeKind; label: string }> }> = [
    {
        label: translateStudio("studioCopy.sfd5fb78ba29c"),
        items: [
            { action: "align-left", label: translateStudio("studioCopy.s2bd74486069f") },
            { action: "align-center", label: translateStudio("studioCopy.s428bb5fc8d89") },
            { action: "align-right", label: translateStudio("studioCopy.s331c711e0660") },
            { action: "align-top", label: translateStudio("studioCopy.sa6648b5b7ad4") },
            { action: "align-middle", label: translateStudio("studioCopy.sf8e151e9f087") },
            { action: "align-bottom", label: translateStudio("studioCopy.sf809ff81a8ac") },
        ],
    },
    {
        label: translateStudio("studioCopy.s2af5889db487"),
        items: [
            { action: "distribute-horizontal", label: translateStudio("studioCopy.s588afd3fbbee") },
            { action: "distribute-vertical", label: translateStudio("studioCopy.s1275fa512a5b") },
        ],
    },
    {
        label: translateStudio("studioCopy.s70473d8ed97e"),
        items: [
            { action: "grid", label: translateStudio("studioCopy.s2c2f52fdded7") },
            { action: "masonry", label: translateStudio("studioCopy.s5672d3829708") },
            { action: "row", label: translateStudio("studioCopy.s4056b70bc179") },
            { action: "column", label: translateStudio("studioCopy.sfba2dc1d760c") },
        ],
    },
];

const EDGE = 12;
const GAP = 12;
const TOP_SAFE = 70;
const BOTTOM_SAFE = 96;

/**
 * 多选图片时悬浮在选区上方的“对齐排布”按钮，点击展开纯文字菜单。
 * 上方空间不足时移到选区下方，水平方向避开左侧 Agent 面板并限制在画布内。
 */
export function CommerceArrangeMenu({
    bounds,
    frame,
    leftInset,
    rightInset = 0,
    count,
    onArrange,
    onDownload,
    onClear,
}: {
    bounds: { x: number; y: number; width: number; height: number };
    frame: { width: number; height: number };
    leftInset: number;
    count: number;
    rightInset?: number;
    onArrange: (action: CommerceArrangeAction) => void;
    onDownload?: () => void;
    onClear?: () => void;
}) {
    const bar = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 120, height: 34 });
    useLayoutEffect(() => {
        const element = bar.current;
        if (element && (element.offsetWidth !== size.width || element.offsetHeight !== size.height)) setSize({ width: element.offsetWidth, height: element.offsetHeight });
    });
    const half = size.width / 2;
    const minCenter = leftInset + EDGE + half;
    const maxCenter = frame.width - rightInset - EDGE - half;
    const center = minCenter > maxCenter ? (leftInset + frame.width - rightInset) / 2 : Math.min(maxCenter, Math.max(minCenter, bounds.x + bounds.width / 2));
    const above = bounds.y - GAP - size.height;
    const below = bounds.y + bounds.height + GAP;
    const top = above >= TOP_SAFE ? above : below + size.height <= frame.height - BOTTOM_SAFE ? below : TOP_SAFE;
    const items: MenuProps["items"] = [
        ...arrangeGroups.map((group) => ({
            type: "group" as const,
            key: group.label,
            label: group.label,
            children: group.items.map(({ action, label }) => {
                const minimum = commerceArrangeMinimum(action);
                return { key: action, label: count < minimum ? translateStudio("studioCopy.s99135e037793", { p0: label, p1: minimum }) : label, disabled: count < minimum };
            }),
        })),
        { type: "divider" as const },
        { key: "reset", label: translateStudio("studioCopy.sdb96771fdccc") },
    ];
    const available = frame.width - leftInset - rightInset - EDGE * 2;
    return (
        <div
            ref={bar}
            className="commerce-arrange-bar"
            role="group"
            aria-label={translateStudio("studioCopy.s4140fc743ee5")}
            data-compact={available < 620 || undefined}
            data-canvas-no-zoom
            style={{ left: center, top, maxWidth: Math.max(180, available) }}
        >
            <span className="commerce-selection-count">
                {translateStudio("studioCopy.s7ecf1cde6486")} {count} {translateStudio("studioCopy.sf56a049fcc23")}
            </span>
            <Dropdown trigger={["click"]} placement="bottom" menu={{ items, onClick: ({ key }) => onArrange(key as CommerceArrangeAction) }}>
                <button type="button" aria-haspopup="menu" aria-label={translateStudio("studioCopy.s02f1315706a3", { p0: count })}>
                    {translateStudio("studioCopy.s8286175f5e68")}
                    <ChevronDown size={13} aria-hidden="true" />
                </button>
            </Dropdown>
            <button type="button" onClick={onDownload} disabled={!onDownload}>
                <Download size={14} />
                {translateStudio("studioCopy.s226c75227d0d")}
            </button>
            {[
                [translateStudio("studioCopy.s184506303bf5"), Crop],
                [translateStudio("studioCopy.s8ff863b1fda0"), Images],
                [translateStudio("studioCopy.s9c4113d3698f"), Scissors],
                [translateStudio("studioCopy.s4f895cb27e0f"), Maximize2],
            ].map(([label, Icon]) => {
                const ToolIcon = Icon as typeof Crop;
                return (
                    <button key={label as string} type="button" disabled title={translateStudio("studioCopy.s4cfad2ac930a", { p0: label })}>
                        <ToolIcon size={14} />
                        <span>{label as string}</span>
                    </button>
                );
            })}
            <button type="button" onClick={onClear} aria-label={translateStudio("studioCopy.s74966e20df2e")} title={translateStudio("studioCopy.s74966e20df2e")}>
                <X size={14} />
            </button>
        </div>
    );
}
