import { translate as translateStudio } from "@/i18n";
import { workspacePath } from "@/lib/workspace-routes";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { Clapperboard, CloudDownload, CopyPlus, Focus, FolderKanban, Home, LayoutGrid, Workflow, LoaderCircle, Menu, PanelsLeftBottom, Pencil, Plus, Redo2, Save, Search, Share2, Trash2, Undo2, Upload } from "lucide-react";
import { Button, Dropdown } from "antd";
import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";

import { WorkspaceCreditGiftMark } from "@/components/layout/workspace-credit-gift-mark";
import { useWalletBalance } from "@/hooks/use-wallet-balance";
import { openWorkspaceWallet } from "@/lib/workspace-wallet";
import { canvasDockStyle } from "@/lib/canvas/canvas-aceternity-style";
import type { CanvasContextSummary } from "@/lib/canvas/canvas-context-summary";
import type { CanvasShortDramaProgress } from "@/lib/canvas/canvas-short-drama";
import { canvasThemes, type CanvasTheme } from "@/lib/canvas-theme";
import { useCanvasThemeStore } from "@/stores/canvas/use-canvas-theme-store";
import { useUserStore } from "@/stores/use-user-store";
import { CanvasShortcutsModal } from "./canvas-shortcuts-modal";

export type CanvasProjectView = "canvas" | "assets";

type CanvasProjectHeadingProps = {
    view: CanvasProjectView;
    onViewChange: (view: CanvasProjectView) => void;
    title: string;
    titleDraft: string;
    isTitleEditing: boolean;
    onTitleDraftChange: (value: string) => void;
    onStartTitleEditing: () => void;
    onFinishTitleEditing: () => void;
    onCancelTitleEditing: () => void;
    canUndo: boolean;
    canRedo: boolean;
    onCreateProject: () => void;
    onDeleteProject: () => void;
    onSave: () => void | Promise<void>;
    onImportImage: () => void;
    onUndo: () => void;
    onRedo: () => void;
    syncIcon?: ReactNode;
    onOpenSearch: () => void;
    /** kind=drama 表示关联的是自动制作短剧，链接回短剧制作台。 */
    projectContext?: CanvasContextSummary & { projectId: string; projectName: string; kind?: "drama" };
};

type CanvasTopBarProps = Pick<CanvasProjectHeadingProps, "view" | "onViewChange" | "onOpenSearch"> & {
    projectHeading?: ReactNode;
    onImportLibTV: () => void;
    onImportTapNow: () => void;
    onShare?: () => void;
    shortcutRequestNonce: number;
    onEnterFocusMode: () => void;
    shortDramaGuide?: { progress: CanvasShortDramaProgress; collapsed: boolean; onToggle: () => void };
};

export function CanvasProjectHeading({
    view,
    onViewChange,
    title,
    titleDraft,
    isTitleEditing,
    onTitleDraftChange,
    onStartTitleEditing,
    onFinishTitleEditing,
    onCancelTitleEditing,
    canUndo,
    canRedo,
    onCreateProject,
    onDeleteProject,
    onSave,
    onImportImage,
    onUndo,
    onRedo,
    syncIcon,
    onOpenSearch,
    projectContext,
}: CanvasProjectHeadingProps) {
    const theme = canvasThemes[useCanvasThemeStore((state) => state.theme)];
    const titleRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isTitleEditing) return;
        const close = (event: PointerEvent) => {
            if (!titleRef.current?.contains(event.target as Node)) onFinishTitleEditing();
        };
        document.addEventListener("pointerdown", close, true);
        return () => document.removeEventListener("pointerdown", close, true);
    }, [isTitleEditing, onFinishTitleEditing]);

    return (
        <header className="canvas-topbar-cluster canvas-topbar-project-cluster pointer-events-auto flex min-w-0 items-center gap-2 justify-self-start" style={{ color: theme.node.text, "--dock-command-hover": theme.toolbar.itemHover } as CSSProperties}>
            <CanvasTopBarTooltip label={translateStudio("studioCopy.sa4d39ee4f7b7")}>
                <Dropdown
                    trigger={["click"]}
                    menu={{
                        items: [
                            {
                                key: "view",
                                icon: view === "canvas" ? <PanelsLeftBottom className="size-4" /> : <Workflow className="size-4" />,
                                label: view === "canvas" ? translateStudio("studioCopy.s99f2db522d54") : translateStudio("studioCopy.s9bd2d885e6e1"),
                                onClick: () => onViewChange(view === "canvas" ? "assets" : "canvas"),
                            },
                            { type: "divider" },
                            { key: "home", icon: <Home className="size-4" />, label: <Link to={workspacePath("/")}>{translateStudio("studioCopy.s3e0d676d2d85")}</Link> },
                            { key: "projects", icon: <LayoutGrid className="size-4" />, label: <Link to={workspacePath("/canvas")}>{translateStudio("nav.tools.canvas")}</Link> },
                            { type: "divider" },
                            { key: "new", icon: <Plus className="size-4" />, label: translateStudio("studioCopy.s37a11f07f5c8"), onClick: onCreateProject },
                            { key: "delete", danger: true, icon: <Trash2 className="size-4" />, label: translateStudio("studioCopy.sac5626efa86d"), onClick: onDeleteProject },
                            { key: "save", icon: <Save className="size-4" />, label: <MenuLabel text={translateStudio("common.save")} shortcut="⌘ S" />, onClick: () => void onSave() },
                            { type: "divider" },
                            { key: "import", icon: <Upload className="size-4" />, label: translateStudio("studioCopy.s31e6150da2b3"), onClick: onImportImage },
                            { key: "search", icon: <Search className="size-4" />, label: <MenuLabel text={translateStudio("studioCopy.s1560801b3685")} shortcut="⌘ F" />, onClick: onOpenSearch },
                            { type: "divider" },
                            { key: "undo", disabled: !canUndo, icon: <Undo2 className="size-4" />, label: <MenuLabel text={translateStudio("account.settings.memory.actors.restore")} shortcut="⌘ Z" />, onClick: onUndo },
                            { key: "redo", disabled: !canRedo, icon: <Redo2 className="size-4" />, label: <MenuLabel text={translateStudio("studioCopy.s03717b6f1070")} shortcut="⌘ ⇧ Z / ⌘ Y" />, onClick: onRedo },
                        ],
                    }}
                >
                    <button type="button" className="canvas-topbar-action grid size-9 place-items-center rounded-full" style={{ color: theme.node.text }} aria-label={translateStudio("studioCopy.sa4d39ee4f7b7")}>
                        <Menu className="size-5" />
                    </button>
                </Dropdown>
            </CanvasTopBarTooltip>

            <div ref={titleRef} className="canvas-topbar-title-block flex min-w-0 flex-auto flex-col items-start overflow-hidden">
                {isTitleEditing ? (
                    <input
                        autoFocus
                        size={canvasTitleInputSize(titleDraft)}
                        value={titleDraft}
                        onChange={(event) => onTitleDraftChange(event.target.value)}
                        onBlur={onFinishTitleEditing}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") onFinishTitleEditing();
                            if (event.key === "Escape") onCancelTitleEditing();
                        }}
                        className="h-8 w-auto min-w-12 max-w-[min(280px,42vw)] appearance-none border-0 bg-transparent p-0 text-left text-base font-semibold tracking-normal outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
                        style={{ color: theme.node.text, caretColor: theme.accent.primary, border: 0, boxShadow: "none", outline: "none" }}
                        aria-label={translateStudio("library.tasks.detail.canvas")}
                    />
                ) : (
                    <div className="canvas-topbar-title-row flex min-w-0 items-center gap-0.5">
                        <button type="button" className="min-w-0 flex-1 truncate text-left text-base font-semibold tracking-normal transition-opacity hover:opacity-75" onClick={onStartTitleEditing} title={translateStudio("studioCopy.s592254bab36e")}>
                            {title}
                        </button>
                        <CanvasTopBarTooltip label={translateStudio("studioCopy.s68aeb8be01ac")}>
                            <button
                                type="button"
                                className="canvas-topbar-action grid size-7 shrink-0 place-items-center rounded-md opacity-60 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2"
                                style={{ color: theme.node.text }}
                                onClick={onStartTitleEditing}
                                aria-label={translateStudio("studioCopy.s68aeb8be01ac")}
                            >
                                <Pencil className="size-3.5" />
                            </button>
                        </CanvasTopBarTooltip>
                    </div>
                )}
                {projectContext && !isTitleEditing ? (
                    <div className="canvas-topbar-project-context mt-0.5 flex w-full min-w-0 items-center gap-2 overflow-hidden text-[var(--fs-tiny)]" style={{ color: theme.node.muted }}>
                        <Link
                            to={`/projects/${encodeURIComponent(projectContext.projectId)}`}
                            className="inline-flex min-w-0 items-center gap-1 hover:underline"
                            title={projectContext.kind === "drama" ? translateStudio("studioCopy.s5a2e1c2ecf75", { p0: projectContext.projectName }) : translateStudio("studioCopy.s7a46ebbd7893", { p0: projectContext.projectName })}
                        >
                            {projectContext.kind === "drama" ? <Clapperboard className="size-3 shrink-0" /> : <FolderKanban className="size-3 shrink-0" />}
                            <span className="max-w-[120px] truncate">{projectContext.projectName}</span>
                        </Link>
                        <span aria-hidden>·</span>
                        <button type="button" className="min-w-0 truncate hover:underline" onClick={onOpenSearch} title={translateStudio("studioCopy.sdda404d94095")}>
                            {projectContext.chapterLabel || translateStudio("studioCopy.sed08d392aebe", { p0: projectContext.nodeCount })}
                            {projectContext.shotLabel ? ` · ${projectContext.shotLabel}` : ""}
                            {projectContext.selectedCount ? translateStudio("studioCopy.s8a438a694e1b", { p0: projectContext.selectedCount }) : ""}
                        </button>
                    </div>
                ) : null}
            </div>
            {syncIcon}
        </header>
    );
}

export function CanvasTopBar({ projectHeading, view, onViewChange, onOpenSearch, onImportLibTV, onImportTapNow, onShare, shortcutRequestNonce, onEnterFocusMode, shortDramaGuide }: CanvasTopBarProps) {
    const theme = canvasThemes[useCanvasThemeStore((state) => state.theme)];
    const dockStyle = canvasDockStyle(theme, theme.node.text);
    const user = useUserStore((state) => state.user);
    const creditsEnabled = useUserStore((state) => state.features.creditsEnabled);
    const { availableMicrocredits, refreshing } = useWalletBalance(user?.id, creditsEnabled);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const [importMenuOpen, setImportMenuOpen] = useState(false);

    useEffect(() => {
        if (shortcutRequestNonce > 0) setShortcutsOpen(true);
    }, [shortcutRequestNonce]);

    return (
        <>
            <div className="canvas-topbar pointer-events-none absolute inset-x-0 top-0 z-[var(--z-toolbar)] grid h-[var(--canvas-topbar-h)] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-4 sm:px-5">
                {projectHeading}

                <CanvasViewSwitch view={view} onChange={onViewChange} dockStyle={dockStyle} theme={theme} />

                <div className="canvas-topbar-cluster canvas-topbar-tools-cluster pointer-events-auto col-start-3 row-start-1 flex items-center gap-2 justify-self-end" style={dockStyle}>
                    {/* <CanvasTopBarTooltip label="搜索画布节点">
                        <Button
                            type="text"
                            className="canvas-topbar-action !hidden !h-10 !w-10 !min-w-10 !rounded-xl !p-0 lg:!inline-flex"
                            style={{ color: theme.node.text }}
                            icon={<Search className="size-4" />}
                            onClick={onOpenSearch}
                            aria-label="搜索画布节点"
                        />
                    </CanvasTopBarTooltip> */}
                    <CanvasTopBarTooltip label={translateStudio("studioCopy.s66781c4ff89d")} suppressed={importMenuOpen}>
                        <Dropdown
                            trigger={["click"]}
                            placement="bottomRight"
                            onOpenChange={setImportMenuOpen}
                            menu={{
                                items: [
                                    { key: "libtv", icon: <CopyPlus className="size-4" />, label: translateStudio("studioCopy.s0b48f7b8f383"), onClick: onImportLibTV },
                                    { key: "tapnow", icon: <CloudDownload className="size-4" />, label: translateStudio("studioCopy.s3b6137932999"), onClick: onImportTapNow },
                                ],
                            }}
                        >
                            <Button
                                type="text"
                                className="canvas-topbar-action canvas-topbar-import-button !h-10 !rounded-xl !px-2 !font-medium"
                                style={{ color: theme.node.text }}
                                icon={<CloudDownload className="size-4" />}
                                aria-label={translateStudio("studioCopy.s66781c4ff89d")}
                            >
                                <span className="hidden lg:inline">{translateStudio("studioCopy.sd430af0b12ad")}</span>
                            </Button>
                        </Dropdown>
                    </CanvasTopBarTooltip>
                    {user && creditsEnabled ? (
                        <CanvasTopBarTooltip label={translateStudio("studioCopy.s85988d01cd74")}>
                            <button
                                type="button"
                                className="canvas-topbar-action inline-flex h-9 min-w-[5.5rem] items-center justify-center gap-2 rounded-lg px-2 text-xs font-medium tabular-nums"
                                style={{ color: theme.node.text }}
                                aria-label={translateStudio("studioCopy.s85988d01cd74")}
                                onClick={() => openWorkspaceWallet()}
                            >
                                {refreshing && availableMicrocredits === null ? <LoaderCircle className="size-3.5 animate-spin opacity-60" style={{ color: theme.accent.primary }} /> : <WorkspaceCreditGiftMark className="is-compact" />}
                                <span>{availableMicrocredits === null ? "--" : (availableMicrocredits / 1_000_000).toLocaleString("zh-CN", { maximumFractionDigits: 3 })}</span>
                            </button>
                        </CanvasTopBarTooltip>
                    ) : null}
                    <CanvasTopBarTooltip label={translateStudio("studioCopy.s2d26604f1850")}>
                        <Button
                            type="text"
                            className="canvas-topbar-action !h-10 !w-10 !min-w-10 !rounded-xl !p-0"
                            style={{ color: theme.node.text }}
                            icon={<Focus className="size-4" />}
                            onClick={onEnterFocusMode}
                            aria-label={translateStudio("studioCopy.sb2c1df34356e")}
                        />
                    </CanvasTopBarTooltip>
                    {shortDramaGuide ? (
                        <CanvasTopBarTooltip label={shortDramaGuide.collapsed ? translateStudio("studioCopy.s311b776f12e3") : translateStudio("studioCopy.sbe5656009b44")}>
                            <Button
                                type="text"
                                className="canvas-topbar-action !h-10 !rounded-xl !px-2 !font-medium"
                                style={{ color: theme.node.text, background: shortDramaGuide.collapsed ? undefined : theme.toolbar.activeBg }}
                                icon={<Clapperboard className="size-4" />}
                                onClick={shortDramaGuide.onToggle}
                                aria-label={translateStudio("studioCopy.s7172387f20d0")}
                                aria-pressed={!shortDramaGuide.collapsed}
                            >
                                <span className="tabular-nums">{shortDramaGuide.progress.completedCount}/5</span>
                            </Button>
                        </CanvasTopBarTooltip>
                    ) : null}
                    {onShare && (
                        <CanvasTopBarTooltip label={translateStudio("studioCopy.s855d4256037c")}>
                            <Button
                                type="text"
                                className="canvas-topbar-action !h-10 !w-10 !min-w-10 !rounded-xl !p-0"
                                style={{ color: theme.node.text }}
                                icon={<Share2 className="size-4" />}
                                onClick={onShare}
                                aria-label={translateStudio("studioCopy.s855d4256037c")}
                            />
                        </CanvasTopBarTooltip>
                    )}
                </div>
            </div>
            <CanvasShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        </>
    );
}

// 居中的视图切换：胶囊轨道里两个圆形图标按钮，当前视图用反色圆形标出；两项都是持久状态，用 aria-pressed 表达。
// 文字收进提示与 aria-label。窄屏两侧命令组占满时隐藏，入口保留在画布菜单里。
function CanvasViewSwitch({ view, onChange, dockStyle, theme }: { view: CanvasProjectView; onChange: (view: CanvasProjectView) => void; dockStyle: CSSProperties; theme: CanvasTheme }) {
    const items: Array<{ value: CanvasProjectView; label: string; icon: ReactNode }> = [
        { value: "canvas", label: translateStudio("nav.tools.canvas"), icon: <Workflow /> },
        { value: "assets", label: translateStudio("nav.sidebar.assets"), icon: <PanelsLeftBottom /> },
    ];
    const style = {
        ...dockStyle,
        "--view-switch-idle": theme.node.muted,
        "--view-switch-hover": theme.node.text,
        "--view-switch-active-bg": theme.node.text,
        "--view-switch-active-fg": theme.canvas.background,
    } as CSSProperties;
    return (
        <div role="group" aria-label={translateStudio("studioCopy.s3ce5fdacd1ab")} className="canvas-topbar-cluster canvas-topbar-view-switch pointer-events-auto col-start-2 row-start-1 hidden items-center justify-self-center xl:flex" style={style}>
            {items.map((item) => (
                <CanvasTopBarTooltip key={item.value} label={view === item.value ? translateStudio("studioCopy.s4d89a0e89ece", { p0: item.label }) : translateStudio("studioCopy.sa1b20b829e14", { p0: item.label })}>
                    {/* 未分层的 `button { color: inherit }` 会压过 @layer 里的颜色规则，颜色走行内变量，由样式表按状态切换。 */}
                    <button
                        type="button"
                        className="canvas-topbar-view-option"
                        style={{ color: "var(--view-switch-color)" }}
                        aria-label={translateStudio("studioCopy.sd572bb283442", { p0: item.label })}
                        aria-pressed={view === item.value}
                        onClick={() => onChange(item.value)}
                    >
                        {item.icon}
                    </button>
                </CanvasTopBarTooltip>
            ))}
        </div>
    );
}

// 顶栏是 --z-toolbar 上的绝对定位浮层，会为子元素建立层叠上下文。行内绝对定位的提示
// 无论 z-index 多高都无法越过它，会被顶栏下方 --z-panel-floating 的生成任务面板盖住，
// 因此提示必须走 portal 的浮层层级。
// 提示向下弹出会盖住顶栏下方的节点工具栏：离开立即消失，且提示本身不接收指针，避免截获下方按钮的点击。
// suppressed 用于对应菜单展开期间不再显示提示。
function CanvasTopBarTooltip({ label, suppressed = false, children }: { label: string; suppressed?: boolean; children: ReactNode }) {
    return (
        <Tooltip title={suppressed ? null : label} placement="bottom" mouseLeaveDelay={0} styles={{ root: { pointerEvents: "none" } }}>
            <span className="relative inline-flex">{children}</span>
        </Tooltip>
    );
}

function MenuLabel({ text, shortcut }: { text: string; shortcut: string }) {
    return (
        <span className="flex min-w-36 items-center justify-between gap-8">
            <span>{text}</span>
            <span className="text-xs opacity-45">{shortcut}</span>
        </span>
    );
}

function canvasTitleInputSize(value: string) {
    const visualLength = Array.from(value || translateStudio("library.tasks.detail.canvas")).reduce((length, character) => length + (character.codePointAt(0)! > 0xff ? 2 : 1), 0);
    return Math.min(30, Math.max(5, visualLength));
}
