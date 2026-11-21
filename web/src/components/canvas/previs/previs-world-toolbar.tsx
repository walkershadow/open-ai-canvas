import { translate as translateStudio } from "@/i18n";
import { Building2, Camera, Clapperboard, Film, Globe2, Keyboard, Layers, ListTree, Map as MapIcon, Shapes, Trees, UserRound, Video, type LucideIcon } from "lucide-react";

/**
 * 世界引擎左侧悬浮工具条：按工作流分组「搭世界 → 拍戏 → 出片」，每个入口直达对应面板或添加页。
 * 只负责触发，不持有状态；激活态由工作台传入。
 */
export type PrevisWorldToolbarAction = "world" | "building" | "nature" | "base" | "layout" | "actor" | "camera" | "shot" | "animate" | "clay" | "depth" | "list" | "shortcuts";

type ToolbarItem = { action: PrevisWorldToolbarAction; label: string; icon: LucideIcon; hint: string };

const GROUPS: Array<{ title: string; items: ToolbarItem[] }> = [
    {
        title: translateStudio("studioCopy.s11c4567c4aed"),
        items: [
            { action: "world", label: translateStudio("studioCopy.s4d947325473f"), icon: Globe2, hint: translateStudio("studioCopy.s0affc9344195") },
            { action: "layout", label: translateStudio("studioCopy.s625110a576fa"), icon: MapIcon, hint: translateStudio("studioCopy.sc3239818cb63") },
            { action: "building", label: translateStudio("studioCopy.s5b46860a8e8b"), icon: Building2, hint: translateStudio("studioCopy.s7f65ec9ba3b5") },
            { action: "nature", label: translateStudio("studioCopy.sf8dfe5cfd405"), icon: Trees, hint: translateStudio("studioCopy.s527064af69f8") },
            { action: "base", label: translateStudio("studioCopy.s783d638053ea"), icon: Shapes, hint: translateStudio("studioCopy.s98779f90c087") },
            { action: "actor", label: translateStudio("studioCopy.sc47b54e84e79"), icon: UserRound, hint: translateStudio("studioCopy.s3c53ed715f1e") },
        ],
    },
    {
        title: translateStudio("studioCopy.s43a8319a0246"),
        items: [
            { action: "camera", label: translateStudio("studioCopy.sf43578c9ee0f"), icon: Camera, hint: translateStudio("studioCopy.s3acf74bfb49b") },
            { action: "shot", label: translateStudio("studioCopy.sbec5dd6e9068"), icon: Clapperboard, hint: translateStudio("studioCopy.sfe1b84743309") },
            { action: "animate", label: translateStudio("studioCopy.sb15435ced2c9"), icon: Film, hint: translateStudio("studioCopy.sf00efb805fd7") },
        ],
    },
    {
        title: translateStudio("studioCopy.s50e053846ec8"),
        items: [
            { action: "clay", label: translateStudio("studioCopy.s708f37fda7c0"), icon: Video, hint: translateStudio("studioCopy.s1a70fb5652be") },
            { action: "depth", label: translateStudio("studioCopy.sd1b31cf84bae"), icon: Layers, hint: translateStudio("studioCopy.s6fdcc535143e") },
        ],
    },
];

export function PrevisWorldToolbar({ active, busy, onAction }: { active: Partial<Record<PrevisWorldToolbarAction, boolean>>; busy?: boolean; onAction: (action: PrevisWorldToolbarAction) => void }) {
    return (
        <nav className="pv-world-toolbar" aria-label={translateStudio("studioCopy.s19a857adae1f")} data-canvas-no-zoom>
            {GROUPS.map((group) => (
                <div key={group.title} className="pv-world-toolbar__group" role="group" aria-label={group.title}>
                    <span className="pv-world-toolbar__title">{group.title}</span>
                    {group.items.map((item) => (
                        <button
                            key={item.action}
                            type="button"
                            className={`pv-world-toolbar__item ${active[item.action] ? "is-active" : ""}`}
                            aria-pressed={active[item.action] ? true : undefined}
                            title={item.hint}
                            disabled={busy && (item.action === "clay" || item.action === "depth")}
                            onClick={() => onAction(item.action)}
                        >
                            <item.icon className="size-[18px]" aria-hidden />
                            <span>{item.label}</span>
                        </button>
                    ))}
                </div>
            ))}
            <div className="pv-world-toolbar__group pv-world-toolbar__group--footer" role="group" aria-label={translateStudio("studioCopy.s1c5c06713870")}>
                <button
                    type="button"
                    className={`pv-world-toolbar__item is-compact ${active.list ? "is-active" : ""}`}
                    aria-label={translateStudio("studioCopy.sede31603fb30")}
                    aria-pressed={Boolean(active.list)}
                    title={translateStudio("studioCopy.sede31603fb30")}
                    onClick={() => onAction("list")}
                >
                    <ListTree className="size-4" aria-hidden />
                </button>
                <button
                    type="button"
                    className={`pv-world-toolbar__item is-compact ${active.shortcuts ? "is-active" : ""}`}
                    aria-pressed={Boolean(active.shortcuts)}
                    title={translateStudio("studioCopy.see2638183d3e")}
                    onClick={() => onAction("shortcuts")}
                >
                    <Keyboard className="size-4" aria-hidden />
                </button>
            </div>
        </nav>
    );
}
