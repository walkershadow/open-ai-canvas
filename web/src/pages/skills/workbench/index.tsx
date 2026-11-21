import { translate as translateStudio } from "@/i18n";
import { App, Button } from "antd";
import { ArrowLeft, Code2, Columns2, Command, ExternalLink, Eye, FileWarning, Info, LoaderCircle, Lock, PanelLeft, Plus, RefreshCw, Save, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useBlocker, useNavigate, useParams } from "react-router";

import { WorkspacePage } from "@/components/layout/workspace-page";
import { WorkspaceErrorState } from "@/components/layout/workspace-state";
import { Kbd } from "@/components/ui/base/kbd";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import { Tooltip } from "@/components/ui/base/tooltip";
import { EmptyState } from "@/components/ui/product/empty-state";
import { getActiveUserScope } from "@/lib/user-scope";
import {
    SKILL_ENTRY_PATH,
    SKILL_MAX_FILES,
    SKILL_TEXT_LIMIT_BYTES,
    baseName,
    buildFileTree,
    buildSaveOperations,
    collectFolders,
    flattenTree,
    formatSkillBytes,
    isDescendantPath,
    isEntryDirty,
    isImagePath,
    isMarkdownPath,
    isTextEditablePath,
    joinPath,
    languageLabel,
    parentPath,
    pathConflict,
    utf8ByteLength,
    validateSkillPath,
    type SkillFileOperation,
    type WorkbenchEntry,
} from "@/lib/skills/skill-workbench-model";
import { SkillMarkdown } from "@/pages/skills/skill-detail-drawer";
import { SkillEditorDrawer, type SkillInfoInput } from "@/pages/skills/skill-editor-drawer";
import { SkillCodeEditor, type SkillCodeEditorHandle } from "@/pages/skills/workbench/skill-code-editor";
import { SkillQuickOpen } from "@/pages/skills/workbench/skill-quick-open";
import { SkillWorkbenchExplorer, fileIconFor, type ExplorerInput } from "@/pages/skills/workbench/skill-workbench-explorer";
import { ApiError } from "@/services/api/request";
import {
    SKILL_VERSION_CONFLICT_REASON,
    addSkill,
    getSkill,
    getSkillFile,
    listSkillFiles,
    saveSkillFiles,
    skillFileRawURL,
    syncSkill,
    type SaveSkillFilesInput,
    type SaveSkillFilesResult,
    type Skill,
    type SkillPackageFile,
    type SkillPackageFileContent,
} from "@/services/api/skills";
import { useActiveTheme } from "@/stores/canvas/use-canvas-theme-store";

import "./skill-workbench.css";

type Tab = { path: string; preview: boolean };
type MarkdownMode = "edit" | "split" | "preview";
type FileState = { status: "loading" } | { status: "binary" } | { status: "error"; message: string };

const MIN_EXPLORER = 180;
const MAX_EXPLORER = 520;
const DEFAULT_EXPLORER = 264;
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const modKey = isMac ? "⌘" : "Ctrl";

function layoutKey() {
    return `yingce:skill-workbench:${getActiveUserScope()}:layout`;
}

function expandedKey(skillId: string) {
    return `yingce:skill-workbench:${getActiveUserScope()}:expanded:${skillId}`;
}

function readLayout(): { width: number; markdownMode: MarkdownMode } {
    try {
        const raw = JSON.parse(window.localStorage.getItem(layoutKey()) || "{}") as { width?: number; markdownMode?: MarkdownMode };
        const width = typeof raw.width === "number" ? Math.min(MAX_EXPLORER, Math.max(MIN_EXPLORER, raw.width)) : DEFAULT_EXPLORER;
        const markdownMode = raw.markdownMode === "edit" || raw.markdownMode === "preview" || raw.markdownMode === "split" ? raw.markdownMode : "split";
        return { width, markdownMode };
    } catch {
        return { width: DEFAULT_EXPLORER, markdownMode: "split" };
    }
}

function writeLayout(value: { width: number; markdownMode: MarkdownMode }) {
    try {
        window.localStorage.setItem(layoutKey(), JSON.stringify(value));
    } catch {
        // 隐私模式或配额已满时仅放弃记忆布局，不影响编辑。
    }
}

function readExpanded(skillId: string): Set<string> | null {
    try {
        const raw = window.localStorage.getItem(expandedKey(skillId));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === "string")) : null;
    } catch {
        return null;
    }
}

function sourceLabel(source: string) {
    if (source === "github") return "GitHub";
    if (source === "zip") return translateStudio("studioCopy.s82fcfca406fd");
    if (source === "builtin") return translateStudio("studioCopy.s08e36c69825d");
    return "Markdown";
}

function errorMessage(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
}

/** 工作台读写技能文件的接口；用户端走作者接口，后台走管理员接口。 */
export type SkillWorkbenchApi = {
    getSkill: (id: string) => Promise<{ skill: Skill }>;
    listFiles: (id: string) => Promise<{ files: SkillPackageFile[] }>;
    getFile: (id: string, path: string) => Promise<{ file: SkillPackageFileContent }>;
    saveFiles: (id: string, input: SaveSkillFilesInput) => Promise<SaveSkillFilesResult>;
    rawURL: (id: string, path: string) => string;
};

export type SkillWorkbenchProps = {
    skillId: string;
    api: SkillWorkbenchApi;
    back: { to: string; label: string };
    /** 后台模式：可编辑所有非 GitHub 技能的内容和全部技能的基本信息；没有加入、同步等用户动作。 */
    admin?: { saveInfo: (skillId: string, input: SkillInfoInput) => Promise<{ skill: Skill }> };
};

const userWorkbenchApi: SkillWorkbenchApi = { getSkill, listFiles: listSkillFiles, getFile: getSkillFile, saveFiles: saveSkillFiles, rawURL: skillFileRawURL };

export default function SkillWorkbenchPage() {
    const { skillId = "" } = useParams();
    return <SkillWorkbench skillId={skillId} api={userWorkbenchApi} back={{ to: "/skills", label: translateStudio("nav.tools.skills") }} />;
}

export function SkillWorkbench({ skillId, api, back, admin }: SkillWorkbenchProps) {
    const navigate = useNavigate();
    const { message, modal } = App.useApp();
    const theme = useActiveTheme();
    const editorRef = useRef<SkillCodeEditorHandle | null>(null);
    const generationRef = useRef(0);

    const [skill, setSkill] = useState<Skill | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    // 基线：最近一次从服务端读取或保存成功的版本。
    const [baseVersionId, setBaseVersionId] = useState("");
    const [baseFiles, setBaseFiles] = useState<Map<string, SkillPackageFile>>(() => new Map());
    const [baseContents, setBaseContents] = useState<Map<string, string>>(() => new Map());
    const [fileStates, setFileStates] = useState<Map<string, FileState>>(() => new Map());
    // 工作副本：路径变化、新建文件与文本缓冲，保存时折叠为一次批量操作。
    const [entries, setEntries] = useState<WorkbenchEntry[]>([]);
    const [buffers, setBuffers] = useState<Map<string, string>>(() => new Map());
    const [explicitFolders, setExplicitFolders] = useState<Set<string>>(() => new Set());

    const [tabs, setTabs] = useState<Tab[]>([]);
    const [activePath, setActivePath] = useState("");
    const [editorPath, setEditorPath] = useState("");
    const [focusedPath, setFocusedPath] = useState("");
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
    const [filter, setFilter] = useState("");
    const [explorerInput, setExplorerInput] = useState<ExplorerInput | null>(null);
    const [layout, setLayout] = useState(readLayout);
    const [explorerOpen, setExplorerOpen] = useState(() => typeof window === "undefined" || !window.matchMedia("(max-width: 767px)").matches);
    const [cursor, setCursor] = useState({ line: 1, column: 1 });
    const [saving, setSaving] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [adding, setAdding] = useState(false);
    const [quickOpen, setQuickOpen] = useState(false);
    const [infoOpen, setInfoOpen] = useState(false);

    const readOnly = !skill || skill.sourceType === "github" || (!admin && !skill.isOwner);
    const canEditInfo = Boolean(skill && (admin || skill.isOwner));

    // ---------- 加载 ----------
    useEffect(() => {
        if (!skillId) return;
        const generation = ++generationRef.current;
        setLoading(true);
        setLoadError("");
        Promise.all([api.getSkill(skillId), api.listFiles(skillId)])
            .then(([detail, list]) => {
                if (generation !== generationRef.current) return;
                const files = new Map(list.files.map((file) => [file.path, file]));
                setSkill(detail.skill);
                setBaseVersionId(detail.skill.versionId);
                setBaseFiles(files);
                setBaseContents(new Map());
                setFileStates(new Map());
                setEntries(list.files.map((file) => ({ path: file.path, origin: file.path })));
                setBuffers(new Map());
                setExplicitFolders(new Set());
                editorRef.current?.forgetAll();
                const stored = readExpanded(skillId);
                setExpanded(stored ?? new Set());
                setTabs((current) => {
                    const kept = current.filter((tab) => files.has(tab.path));
                    if (kept.length) return kept;
                    const entry = files.has(SKILL_ENTRY_PATH) ? SKILL_ENTRY_PATH : list.files[0]?.path;
                    return entry ? [{ path: entry, preview: false }] : [];
                });
                setActivePath((current) => (files.has(current) ? current : files.has(SKILL_ENTRY_PATH) ? SKILL_ENTRY_PATH : list.files[0]?.path || ""));
                setFocusedPath((current) => current || SKILL_ENTRY_PATH);
            })
            .catch((error) => {
                if (generation === generationRef.current) setLoadError(errorMessage(error, translateStudio("studioCopy.s45baf2c8c43a")));
            })
            .finally(() => {
                if (generation === generationRef.current) setLoading(false);
            });
    }, [api, skillId, reloadKey]);

    useEffect(() => {
        if (!skillId || loading) return;
        try {
            window.localStorage.setItem(expandedKey(skillId), JSON.stringify([...expanded]));
        } catch {
            // 忽略本地存储失败。
        }
    }, [expanded, loading, skillId]);

    useEffect(() => writeLayout(layout), [layout]);

    // ---------- 派生状态 ----------
    const entryByPath = useMemo(() => new Map(entries.map((entry) => [entry.path, entry])), [entries]);
    const filePaths = useMemo(() => new Set(entries.map((entry) => entry.path)), [entries]);
    const folders = useMemo(() => collectFolders(filePaths, explicitFolders), [explicitFolders, filePaths]);
    const tree = useMemo(() => buildFileTree(filePaths, explicitFolders), [explicitFolders, filePaths]);
    const rows = useMemo(() => flattenTree(tree, expanded, filter), [expanded, filter, tree]);
    const dirtyPaths = useMemo(() => new Set(entries.filter((entry) => isEntryDirty(entry, buffers, baseContents)).map((entry) => entry.path)), [baseContents, buffers, entries]);
    const deletedCount = useMemo(() => {
        const kept = new Set(entries.flatMap((entry) => (entry.origin ? [entry.origin] : [])));
        return [...baseFiles.keys()].filter((path) => !kept.has(path)).length;
    }, [baseFiles, entries]);
    const pendingCount = dirtyPaths.size + deletedCount;
    const sortedPaths = useMemo(() => [...filePaths].sort(), [filePaths]);

    const textFor = useCallback(
        (path: string): string | undefined => {
            const buffer = buffers.get(path);
            if (buffer !== undefined) return buffer;
            const entry = entryByPath.get(path);
            if (!entry) return undefined;
            if (!entry.origin) return "";
            return baseContents.get(entry.origin);
        },
        [baseContents, buffers, entryByPath],
    );

    const activeEntry = entryByPath.get(activePath);
    const activeOrigin = activeEntry?.origin ?? null;
    const activeState = activeOrigin ? fileStates.get(activeOrigin) : undefined;
    const activeText = activePath ? textFor(activePath) : undefined;
    const activeIsText = Boolean(activeEntry && activeText !== undefined && !activeState);
    const activeMeta = activeOrigin ? baseFiles.get(activeOrigin) : undefined;
    const activeSize = activeIsText && activeText !== undefined ? utf8ByteLength(activeText) : (activeMeta?.size ?? 0);
    const activeIsMarkdown = activeIsText && isMarkdownPath(activePath);
    const markdownMode: MarkdownMode = activeIsMarkdown ? layout.markdownMode : "edit";

    // 编辑器只在文本文件之间切换；图片/二进制标签不卸载编辑器，切回时撤销历史仍在。
    useEffect(() => {
        if (activeIsText && activePath !== editorPath) setEditorPath(activePath);
    }, [activeIsText, activePath, editorPath]);

    // ---------- 文件内容 ----------
    const ensureContent = useCallback(
        (path: string) => {
            const entry = entryByPath.get(path);
            if (!entry?.origin || !skill) return;
            const origin = entry.origin;
            if (baseContents.has(origin) || fileStates.has(origin)) return;
            const meta = baseFiles.get(origin);
            if (meta && (meta.kind === "image" || meta.kind === "video" || meta.kind === "audio")) {
                setFileStates((current) => new Map(current).set(origin, { status: "binary" }));
                return;
            }
            if (meta && meta.size > SKILL_TEXT_LIMIT_BYTES) {
                setFileStates((current) => new Map(current).set(origin, { status: "error", message: translateStudio("studioCopy.scd4020fcc0da") }));
                return;
            }
            const generation = generationRef.current;
            setFileStates((current) => new Map(current).set(origin, { status: "loading" }));
            api.getFile(skill.skillId, origin)
                .then((result) => {
                    if (generation !== generationRef.current) return;
                    if (result.file.binary) {
                        setFileStates((current) => new Map(current).set(origin, { status: "binary" }));
                        return;
                    }
                    setBaseContents((current) => new Map(current).set(origin, result.file.content));
                    setFileStates((current) => {
                        const next = new Map(current);
                        next.delete(origin);
                        return next;
                    });
                })
                .catch((error) => {
                    if (generation !== generationRef.current) return;
                    setFileStates((current) => new Map(current).set(origin, { status: "error", message: errorMessage(error, translateStudio("studioCopy.s3d943f807f07")) }));
                });
        },
        [api, baseContents, baseFiles, entryByPath, fileStates, skill],
    );

    useEffect(() => {
        if (activePath) ensureContent(activePath);
    }, [activePath, ensureContent]);

    // ---------- 标签与树 ----------
    const revealPath = useCallback((path: string) => {
        setExpanded((current) => {
            let changed = false;
            const next = new Set(current);
            for (let dir = parentPath(path); dir; dir = parentPath(dir)) {
                if (!next.has(dir)) {
                    next.add(dir);
                    changed = true;
                }
            }
            return changed ? next : current;
        });
    }, []);

    const openFile = useCallback(
        (path: string, options: { preview?: boolean } = {}) => {
            setTabs((current) => {
                const existing = current.find((tab) => tab.path === path);
                if (existing) return options.preview || !existing.preview ? current : current.map((tab) => (tab.path === path ? { ...tab, preview: false } : tab));
                // 单击打开为预览标签（会被下一次单击替换），双击或编辑后固定，和 VS Code 一致。
                if (options.preview) {
                    const previewIndex = current.findIndex((tab) => tab.preview);
                    if (previewIndex >= 0) return current.map((tab, index) => (index === previewIndex ? { path, preview: true } : tab));
                    return [...current, { path, preview: true }];
                }
                return [...current, { path, preview: false }];
            });
            setActivePath(path);
            setFocusedPath(path);
            revealPath(path);
            if (window.matchMedia("(max-width: 767px)").matches) setExplorerOpen(false);
        },
        [revealPath],
    );

    const closeTab = useCallback((path: string) => {
        setTabs((current) => {
            const index = current.findIndex((tab) => tab.path === path);
            if (index < 0) return current;
            const next = current.filter((tab) => tab.path !== path);
            setActivePath((active) => (active === path ? next[Math.min(index, next.length - 1)]?.path || "" : active));
            return next;
        });
    }, []);

    const toggleFolder = useCallback((path: string, force?: boolean) => {
        setExpanded((current) => {
            const next = new Set(current);
            const open = force ?? !next.has(path);
            if (open) next.add(path);
            else next.delete(path);
            return next;
        });
    }, []);

    const handleChange = useCallback((path: string, value: string) => {
        setBuffers((current) => new Map(current).set(path, value));
        setTabs((current) => (current.some((tab) => tab.path === path && tab.preview) ? current.map((tab) => (tab.path === path ? { ...tab, preview: false } : tab)) : current));
    }, []);

    // ---------- 结构操作（只改工作副本，保存时统一提交） ----------
    const renamePrefix = (from: string, to: string, folder: boolean) => {
        const map = (path: string) => (folder ? (isDescendantPath(path, from) ? to + path.slice(from.length) : path) : path === from ? to : path);
        const moved = entries.filter((entry) => (folder ? isDescendantPath(entry.path, from) : entry.path === from)).map((entry) => entry.path);
        setEntries((current) => current.map((entry) => ({ ...entry, path: map(entry.path) })));
        setBuffers((current) => new Map([...current].map(([path, value]) => [map(path), value])));
        setTabs((current) => current.map((tab) => ({ ...tab, path: map(tab.path) })));
        setActivePath((current) => map(current));
        setEditorPath((current) => map(current));
        setFocusedPath(to);
        if (folder) {
            setExplicitFolders((current) => new Set([...current].map((path) => (path === from || isDescendantPath(path, from) ? to + path.slice(from.length) : path))));
            setExpanded((current) => new Set([...current].map((path) => (path === from || isDescendantPath(path, from) ? to + path.slice(from.length) : path))));
        }
        for (const path of moved) editorRef.current?.moveState(path, map(path));
        revealPath(to);
    };

    const submitExplorerInput = (raw: string): string | null => {
        const input = explorerInput;
        if (!input) return null;
        if (input.mode === "rename") {
            const target = joinPath(parentPath(input.path), raw);
            const invalid = validateSkillPath(target);
            if (invalid) return invalid;
            if (target === SKILL_ENTRY_PATH) return translateStudio("studioCopy.sb86392180c81");
            const ignore = (path: string) => (input.type === "file" ? path === input.path : isDescendantPath(path, input.path));
            const conflict = pathConflict(target, filePaths, input.type === "folder" ? new Set([...folders].filter((path) => path !== input.path && !isDescendantPath(path, input.path))) : folders, ignore);
            if (conflict) return conflict;
            if (input.type === "folder" && isDescendantPath(target, input.path)) return translateStudio("studioCopy.sd181585fc1d9");
            if (input.type === "file" && isTextEditablePath(input.path) && !isTextEditablePath(target) && dirtyPaths.has(input.path)) return translateStudio("studioCopy.sda7bae220c00");
            renamePrefix(input.path, target, input.type === "folder");
            setExplorerInput(null);
            return null;
        }
        const target = joinPath(input.parent, raw);
        const invalid = validateSkillPath(target);
        if (invalid) return invalid;
        const conflict = pathConflict(target, filePaths, folders);
        if (conflict) return conflict;
        if (input.mode === "new-folder") {
            setExplicitFolders((current) => new Set(current).add(target));
            revealPath(joinPath(target, "_"));
            setFocusedPath(target);
            setExplorerInput(null);
            return null;
        }
        if (!isTextEditablePath(target)) return translateStudio("studioCopy.s4aff2dde2a6f");
        if (filePaths.size >= SKILL_MAX_FILES) return translateStudio("studioCopy.sbdd3d42feccc", { p0: SKILL_MAX_FILES });
        setEntries((current) => [...current, { path: target, origin: null }]);
        setBuffers((current) => new Map(current).set(target, ""));
        setExplorerInput(null);
        openFile(target);
        requestAnimationFrame(() => editorRef.current?.focus());
        return null;
    };

    const startExplorerInput = (input: ExplorerInput) => {
        if (readOnly) return;
        if (input.mode !== "rename" && input.parent) revealPath(joinPath(input.parent, "_"));
        if (!explorerOpen) setExplorerOpen(true);
        setFilter("");
        setExplorerInput(input);
    };

    const deleteRow = (row: { path: string; type: "file" | "folder" }) => {
        if (readOnly || row.path === SKILL_ENTRY_PATH) return;
        const affected = row.type === "file" ? [row.path] : entries.filter((entry) => isDescendantPath(entry.path, row.path)).map((entry) => entry.path);
        modal.confirm({
            title: row.type === "file" ? translateStudio("studioCopy.sc06f17a9467c", { p0: baseName(row.path) }) : translateStudio("studioCopy.se62f86be9350", { p0: baseName(row.path) }),
            content: row.type === "file" ? translateStudio("studioCopy.sfe1cdefa8132") : translateStudio("studioCopy.sfaea469dfeed", { p0: affected.length }),
            okText: translateStudio("studioCopy.s2f9daa828907"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            onOk: () => {
                const removed = new Set(affected);
                setEntries((current) => current.filter((entry) => !removed.has(entry.path)));
                setBuffers((current) => new Map([...current].filter(([path]) => !removed.has(path))));
                setTabs((current) => current.filter((tab) => !removed.has(tab.path)));
                setActivePath((current) => (removed.has(current) ? "" : current));
                if (row.type === "folder") setExplicitFolders((current) => new Set([...current].filter((path) => path !== row.path && !isDescendantPath(path, row.path))));
                for (const path of affected) editorRef.current?.forget(path);
                setFocusedPath(parentPath(row.path) || SKILL_ENTRY_PATH);
            },
        });
    };

    const revertFile = (path: string) => {
        const entry = entryByPath.get(path);
        if (!entry) return;
        setBuffers((current) => {
            const next = new Map(current);
            if (entry.origin) next.delete(path);
            else next.set(path, "");
            return next;
        });
    };

    const resetToBaseline = () => {
        setEntries([...baseFiles.keys()].map((path) => ({ path, origin: path })));
        setBuffers(new Map());
        setExplicitFolders(new Set());
        setTabs((current) => current.filter((tab) => baseFiles.has(tab.path)));
        setActivePath((current) => (baseFiles.has(current) ? current : baseFiles.has(SKILL_ENTRY_PATH) ? SKILL_ENTRY_PATH : ""));
        editorRef.current?.forgetAll();
    };

    const discardAll = () => {
        if (!pendingCount) return;
        modal.confirm({
            title: translateStudio("studioCopy.s6027c28560aa"),
            content: translateStudio("studioCopy.s471573a477c5", { p0: pendingCount }),
            okText: translateStudio("studioCopy.s9b7824cefa1e"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("account.settings.prompts.switchCancel"),
            onOk: resetToBaseline,
        });
    };

    // ---------- 保存 ----------
    const save = async () => {
        if (!skill || readOnly || saving) return;
        if (!pendingCount) {
            message.info(translateStudio("studioCopy.s6bc0667e35f2"));
            return;
        }
        for (const entry of entries) {
            const text = buffers.get(entry.path);
            if (text !== undefined && utf8ByteLength(text) > SKILL_TEXT_LIMIT_BYTES) {
                message.error(translateStudio("studioCopy.s9c2320ae3e55", { p0: entry.path }));
                return;
            }
        }
        const operations: SkillFileOperation[] = buildSaveOperations({ basePaths: baseFiles.keys(), entries, buffers, baseContents });
        if (!operations.length) {
            message.info(translateStudio("studioCopy.s6bc0667e35f2"));
            return;
        }
        setSaving(true);
        try {
            const result = await api.saveFiles(skill.skillId, { baseVersionId, operations });
            const nextContents = new Map<string, string>();
            const nextStates = new Map<string, FileState>();
            for (const entry of entries) {
                const text = textFor(entry.path);
                if (text !== undefined) nextContents.set(entry.path, text);
                const state = entry.origin ? fileStates.get(entry.origin) : undefined;
                if (state && state.status !== "loading") nextStates.set(entry.path, state);
            }
            const files = new Map(result.files.map((file) => [file.path, file]));
            generationRef.current += 1;
            setSkill(result.skill);
            setBaseVersionId(result.skill.versionId);
            setBaseFiles(files);
            setBaseContents(nextContents);
            setFileStates(nextStates);
            setEntries(result.files.map((file) => ({ path: file.path, origin: file.path })));
            setBuffers(new Map());
            setExplicitFolders((current) => new Set([...current].filter((folder) => ![...files.keys()].some((path) => isDescendantPath(path, folder)))));
            setTabs((current) => current.filter((tab) => files.has(tab.path)).map((tab) => ({ ...tab, preview: false })));
            message.success(result.changed ? translateStudio("studioCopy.s61280e82ced0", { p0: result.skill.version || "" }).trim() : translateStudio("studioCopy.s069ae3faf895"));
        } catch (error) {
            if (error instanceof ApiError && error.reason === SKILL_VERSION_CONFLICT_REASON) {
                modal.confirm({
                    title: translateStudio("studioCopy.s9fee9fe1fa57"),
                    content: translateStudio("studioCopy.sc0c07ff6cf22"),
                    okText: translateStudio("account.layout.state.reload"),
                    okButtonProps: { danger: true },
                    cancelText: translateStudio("account.settings.prompts.switchCancel"),
                    onOk: () => setReloadKey((value) => value + 1),
                });
                return;
            }
            const operationIndex = error instanceof ApiError ? Number(error.details?.operationIndex) : NaN;
            const target = Number.isInteger(operationIndex) ? operations[operationIndex]?.path : "";
            message.error(target ? `${errorMessage(error, translateStudio("account.settings.memory.saveFailed"))}（${target}）` : errorMessage(error, translateStudio("account.settings.memory.saveFailed")));
        } finally {
            setSaving(false);
        }
    };

    const saveRef = useRef(save);
    saveRef.current = save;

    // ---------- 全局快捷键 ----------
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const mod = isMac ? event.metaKey : event.ctrlKey;
            if (!mod || event.altKey) return;
            const key = event.key.toLowerCase();
            if (key === "s") {
                event.preventDefault();
                void saveRef.current();
            } else if (key === "p" && !event.shiftKey) {
                event.preventDefault();
                setQuickOpen(true);
            } else if (key === "b" && !event.shiftKey) {
                event.preventDefault();
                setExplorerOpen((value) => !value);
            }
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
    }, []);

    // ---------- 离开保护 ----------
    const guardActive = pendingCount > 0 && !saving;
    const blocker = useBlocker(({ currentLocation, nextLocation }) => guardActive && currentLocation.pathname !== nextLocation.pathname);
    useEffect(() => {
        if (!guardActive) return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [guardActive]);
    const blockerPromptRef = useRef(false);
    useEffect(() => {
        if (blocker.state !== "blocked" || blockerPromptRef.current) return;
        blockerPromptRef.current = true;
        modal.confirm({
            title: translateStudio("studioCopy.sa4668f7314d0"),
            content: translateStudio("studioCopy.sd670ac64e348", { p0: pendingCount }),
            okText: translateStudio("studioCopy.s2fca0cd37516"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("account.settings.prompts.switchCancel"),
            onOk: () => {
                blockerPromptRef.current = false;
                blocker.proceed();
            },
            onCancel: () => {
                blockerPromptRef.current = false;
                blocker.reset();
            },
        });
    }, [blocker, modal, pendingCount]);

    // ---------- 只读模式动作 ----------
    const joinSkill = async () => {
        if (!skill) return;
        setAdding(true);
        try {
            const result = await addSkill(skill.skillId);
            setSkill((current) => (current ? { ...current, ...result.skill } : result.skill));
            message.success(translateStudio("studioCopy.s1dad65ca1d3c"));
        } catch (error) {
            message.error(errorMessage(error, translateStudio("studioCopy.s4d3da1225173")));
        } finally {
            setAdding(false);
        }
    };

    const synchronize = async () => {
        if (!skill) return;
        setSyncing(true);
        try {
            const result = await syncSkill(skill.skillId);
            message.success(result.skill.versionId === skill.versionId ? translateStudio("studioCopy.sbc310480b4ce") : translateStudio("studioCopy.sc5fdc8836c50"));
            setReloadKey((value) => value + 1);
        } catch (error) {
            message.error(errorMessage(error, translateStudio("studioCopy.s1528893ea919")));
        } finally {
            setSyncing(false);
        }
    };

    // ---------- 资源管理器拖拽宽度 ----------
    const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null);
    const onResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        resizeRef.current = { startX: event.clientX, startWidth: layout.width };
    };
    const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        const start = resizeRef.current;
        if (!start) return;
        const width = Math.min(MAX_EXPLORER, Math.max(MIN_EXPLORER, start.startWidth + event.clientX - start.startX));
        setLayout((current) => (current.width === width ? current : { ...current, width }));
    };
    const onResizeEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
        resizeRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    };
    const onResizeKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? 48 : 16;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        setLayout((current) => ({ ...current, width: Math.min(MAX_EXPLORER, Math.max(MIN_EXPLORER, current.width + (event.key === "ArrowRight" ? step : -step))) }));
    };

    // ---------- 渲染 ----------
    if (loadError && !skill) {
        return (
            <WorkspacePage fluid scroll={false} className="skill-wb-page">
                <div className="skill-wb-center">
                    <WorkspaceErrorState description={loadError} onRetry={() => setReloadKey((value) => value + 1)} />
                </div>
            </WorkspacePage>
        );
    }

    if (!skill) {
        return (
            <WorkspacePage fluid scroll={false} className="skill-wb-page">
                <div className="skill-wb-center" role="status">
                    <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    <span>{translateStudio("studioCopy.s587f1831f39a")}</span>
                </div>
            </WorkspacePage>
        );
    }

    const breadcrumbs = activePath ? activePath.split("/") : [];
    const rawURL = activeOrigin ? api.rawURL(skill.skillId, activeOrigin) : "";
    const statusText = readOnly
        ? translateStudio("studioCopy.s3b5ec3533b0e")
        : saving
          ? translateStudio("studioCopy.s6bdb4435095e")
          : pendingCount
            ? translateStudio("studioCopy.sf4f67a5c69b6", { p0: pendingCount })
            : translateStudio("studioCopy.s1bd91a7d0c53");

    return (
        <WorkspacePage fluid scroll={false} className="skill-wb-page">
            <div className="skill-wb" style={{ "--skill-wb-explorer-width": `${layout.width}px` } as CSSProperties} data-explorer={explorerOpen ? "open" : "closed"}>
                <header className="skill-wb-header">
                    <Button type="text" className="skill-wb-back" icon={<ArrowLeft className="size-4" />} onClick={() => navigate(back.to)}>
                        {back.label}
                    </Button>
                    <span className="skill-wb-header-divider" aria-hidden="true" />
                    <button
                        type="button"
                        className="skill-wb-icon-button"
                        aria-label={explorerOpen ? translateStudio("studioCopy.sef9218e7785c") : translateStudio("studioCopy.sb0c09ff0df60")}
                        aria-pressed={explorerOpen}
                        title={translateStudio("studioCopy.scf2bb0d90ff4", { p0: modKey })}
                        onClick={() => setExplorerOpen((value) => !value)}
                    >
                        <PanelLeft className="size-4" />
                    </button>
                    <div className="skill-wb-title">
                        <h1>{skill.skillName}</h1>
                        <span className="skill-wb-chip">v{skill.version || "1"}</span>
                        <span className="skill-wb-chip">{sourceLabel(skill.sourceType)}</span>
                        {skill.status !== 1 ? <span className="skill-wb-chip is-readonly">{translateStudio("studioCopy.s88e7b1ccfff8")}</span> : null}
                        {readOnly ? (
                            <span className="skill-wb-chip is-readonly">
                                <Lock className="size-3" aria-hidden="true" />
                                {translateStudio("studioCopy.s3b5ec3533b0e")}
                            </span>
                        ) : null}
                    </div>
                    <div className="skill-wb-header-actions">
                        <Button className="skill-wb-quick-trigger" icon={<Command className="size-4" />} onClick={() => setQuickOpen(true)}>
                            <span>{translateStudio("studioCopy.s13e21519f8b9")}</span>
                            <Kbd>{modKey} P</Kbd>
                        </Button>
                        {canEditInfo ? (
                            <Button icon={<Info className="size-4" />} onClick={() => setInfoOpen(true)}>
                                {translateStudio("studioCopy.se17f2d2a06d2")}
                            </Button>
                        ) : null}
                        {!readOnly && pendingCount ? (
                            <Button icon={<Undo2 className="size-4" />} onClick={discardAll}>
                                {translateStudio("studioCopy.s9b7824cefa1e")}
                            </Button>
                        ) : null}
                        {!readOnly ? (
                            <Button type="primary" loading={saving} disabled={!pendingCount} icon={<Save className="size-4" />} onClick={() => void save()}>
                                {translateStudio("common.save")}
                                {pendingCount ? `（${pendingCount}）` : ""}
                            </Button>
                        ) : null}
                    </div>
                </header>

                {readOnly ? (
                    <div className="skill-wb-notice" role="note">
                        <Lock className="size-4 shrink-0" aria-hidden="true" />
                        {admin ? (
                            <span>{translateStudio("studioCopy.s92c42a9699e8")}</span>
                        ) : skill.isOwner && skill.sourceType === "github" ? (
                            <>
                                <span>{translateStudio("studioCopy.sce0aa64e0901")}</span>
                                <Button size="small" loading={syncing} icon={<RefreshCw className="size-3.5" />} onClick={() => void synchronize()}>
                                    {translateStudio("studioCopy.sdcfe516d1114")}
                                </Button>
                            </>
                        ) : (
                            <>
                                <span>
                                    {translateStudio("studioCopy.s6f5676e99243")}
                                    {skill.effectiveUser.name ? `“${skill.effectiveUser.name}”` : translateStudio("studioCopy.s79a08f6fbd24")}
                                    {translateStudio("studioCopy.s8af2350cfd65")}
                                    {skill.sourceType === "builtin" ? translateStudio("studioCopy.s95e35aabd9a9") : ""}
                                    {translateStudio("studioCopy.s40f248488546")}
                                </span>
                                {!skill.isAdded ? (
                                    <Button size="small" loading={adding} icon={<Plus className="size-3.5" />} onClick={() => void joinSkill()}>
                                        {translateStudio("studioCopy.s81b6fe07a221")}
                                    </Button>
                                ) : null}
                            </>
                        )}
                    </div>
                ) : admin && skill.sourceType === "builtin" ? (
                    <div className="skill-wb-notice" role="note">
                        <Info className="size-4 shrink-0" aria-hidden="true" />
                        <span>{translateStudio("studioCopy.s1f5903ee75d7")}</span>
                    </div>
                ) : null}

                <div className="skill-wb-body">
                    {explorerOpen ? (
                        <>
                            <aside className="skill-wb-sidebar">
                                <SkillWorkbenchExplorer
                                    rows={rows}
                                    filter={filter}
                                    activePath={activePath}
                                    focusedPath={focusedPath}
                                    dirtyPaths={dirtyPaths}
                                    readOnly={readOnly}
                                    input={explorerInput}
                                    fileCount={filePaths.size}
                                    onFilterChange={setFilter}
                                    onFocusPath={setFocusedPath}
                                    onToggleFolder={toggleFolder}
                                    onOpenFile={openFile}
                                    onCollapseAll={() => setExpanded(new Set())}
                                    onStartInput={startExplorerInput}
                                    onCancelInput={() => setExplorerInput(null)}
                                    onSubmitInput={submitExplorerInput}
                                    onDelete={deleteRow}
                                    onRevert={revertFile}
                                />
                            </aside>
                            <div
                                className="skill-wb-resizer"
                                role="separator"
                                aria-orientation="vertical"
                                aria-label={translateStudio("studioCopy.s7cf19ac20520")}
                                aria-valuemin={MIN_EXPLORER}
                                aria-valuemax={MAX_EXPLORER}
                                aria-valuenow={layout.width}
                                tabIndex={0}
                                onPointerDown={onResizeStart}
                                onPointerMove={onResizeMove}
                                onPointerUp={onResizeEnd}
                                onPointerCancel={onResizeEnd}
                                onDoubleClick={() => setLayout((current) => ({ ...current, width: DEFAULT_EXPLORER }))}
                                onKeyDown={onResizeKey}
                            />
                        </>
                    ) : null}

                    <main className="skill-wb-main">
                        <div className="skill-wb-tabs thin-scrollbar" role="tablist" aria-label={translateStudio("studioCopy.s7d0d4f1e85fa")}>
                            {tabs.map((tab) => {
                                const dirty = dirtyPaths.has(tab.path);
                                const active = tab.path === activePath;
                                return (
                                    <div
                                        key={tab.path}
                                        className={`skill-wb-tab${active ? " is-active" : ""}${tab.preview ? " is-preview" : ""}${dirty ? " is-dirty" : ""}`}
                                        onMouseDown={(event) => {
                                            if (event.button === 1) {
                                                event.preventDefault();
                                                closeTab(tab.path);
                                            }
                                        }}
                                    >
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            className="skill-wb-tab-main"
                                            title={tab.path}
                                            onClick={() => {
                                                setActivePath(tab.path);
                                                setFocusedPath(tab.path);
                                            }}
                                            onDoubleClick={() => openFile(tab.path)}
                                        >
                                            {fileIconFor(tab.path, "size-3.5")}
                                            <span>{baseName(tab.path)}</span>
                                        </button>
                                        <button
                                            type="button"
                                            className="skill-wb-tab-close"
                                            aria-label={dirty ? translateStudio("studioCopy.sff719aa1fbb7", { p0: baseName(tab.path) }) : translateStudio("studioCopy.see1db622be4f", { p0: baseName(tab.path) })}
                                            title={dirty ? translateStudio("studioCopy.sd59aca795b72") : translateStudio("studioCopy.s3fd47edce45b")}
                                            onClick={() => closeTab(tab.path)}
                                        >
                                            <span className="skill-wb-tab-dot" aria-hidden="true" />
                                            <X className="size-3.5" aria-hidden="true" />
                                        </button>
                                    </div>
                                );
                            })}
                        </div>

                        {activePath ? (
                            <div className="skill-wb-crumbs">
                                <nav className="skill-wb-crumb-list" aria-label={translateStudio("studioCopy.sc71200b5952e")}>
                                    {breadcrumbs.map((segment, index) => {
                                        const path = breadcrumbs.slice(0, index + 1).join("/");
                                        const last = index === breadcrumbs.length - 1;
                                        return (
                                            <span key={path} className="skill-wb-crumb">
                                                {index > 0 ? (
                                                    <span className="skill-wb-crumb-sep" aria-hidden="true">
                                                        /
                                                    </span>
                                                ) : null}
                                                {last ? (
                                                    <span aria-current="page">{segment}</span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setExplorerOpen(true);
                                                            revealPath(joinPath(path, "_"));
                                                            setFocusedPath(path);
                                                        }}
                                                    >
                                                        {segment}
                                                    </button>
                                                )}
                                            </span>
                                        );
                                    })}
                                    {dirtyPaths.has(activePath) ? <span className="skill-wb-crumb-dirty">{translateStudio("library.workbench.explorer.unsaved")}</span> : null}
                                </nav>
                                {activeIsMarkdown ? (
                                    <SegmentedControl
                                        size="sm"
                                        ariaLabel={translateStudio("studioCopy.sc0b6fe57e6a0")}
                                        value={markdownMode}
                                        onChange={(value) => setLayout((current) => ({ ...current, markdownMode: value }))}
                                        options={[
                                            { value: "edit", icon: <Code2 className="size-3.5" />, label: translateStudio("studioCopy.s051836569928") },
                                            { value: "split", icon: <Columns2 className="size-3.5" />, label: translateStudio("studioCopy.se02531a7e077") },
                                            { value: "preview", icon: <Eye className="size-3.5" />, label: translateStudio("library.assets.form.preview") },
                                        ]}
                                    />
                                ) : null}
                                {rawURL ? (
                                    <Tooltip title={translateStudio("studioCopy.s5f9a2f9bda03")}>
                                        <a className="skill-wb-icon-button" href={rawURL} target="_blank" rel="noreferrer" aria-label={translateStudio("studioCopy.s5f9a2f9bda03")}>
                                            <ExternalLink className="size-4" />
                                        </a>
                                    </Tooltip>
                                ) : null}
                            </div>
                        ) : null}

                        <div className={`skill-wb-content is-${markdownMode}`}>
                            <div className="skill-wb-editor-pane" hidden={!activeIsText || markdownMode === "preview"}>
                                <SkillCodeEditor
                                    ref={editorRef}
                                    path={editorPath}
                                    value={editorPath ? (textFor(editorPath) ?? "") : ""}
                                    readOnly={readOnly}
                                    theme={theme}
                                    onChange={handleChange}
                                    onCursor={(line, column) => setCursor((current) => (current.line === line && current.column === column ? current : { line, column }))}
                                />
                            </div>
                            {activeIsMarkdown && markdownMode !== "edit" ? (
                                <div className="skill-wb-preview-pane thin-scrollbar" aria-label={translateStudio("studioCopy.se1abc26412f5")}>
                                    <SkillMarkdown source={activeText ?? ""} currentPath={activePath} filePaths={filePaths} onNavigate={(path) => openFile(path)} />
                                </div>
                            ) : null}
                            {!activePath ? (
                                <div className="skill-wb-placeholder">
                                    <EmptyState
                                        icon={Code2}
                                        title={translateStudio("studioCopy.s4a752c51b3e1")}
                                        description={readOnly ? translateStudio("studioCopy.se85a93c22889") : translateStudio("studioCopy.sacfa3c31e22b")}
                                        action={
                                            <div className="skill-wb-shortcuts">
                                                <span>
                                                    <Kbd>{modKey} P</Kbd>
                                                    {translateStudio("studioCopy.s13e21519f8b9")}
                                                </span>
                                                {!readOnly ? (
                                                    <span>
                                                        <Kbd>{modKey} S</Kbd>
                                                        {translateStudio("common.save")}
                                                    </span>
                                                ) : null}
                                                <span>
                                                    <Kbd>{modKey} B</Kbd>
                                                    {translateStudio("library.workbench.explorer.title")}
                                                </span>
                                            </div>
                                        }
                                    />
                                </div>
                            ) : activeEntry && !activeIsText ? (
                                <div className="skill-wb-placeholder">
                                    {activeState?.status === "binary" && isImagePath(activePath) && rawURL ? (
                                        <figure className="skill-wb-media">
                                            <img src={rawURL} alt={activePath} />
                                        </figure>
                                    ) : activeState?.status === "binary" && activeMeta?.kind === "video" && rawURL ? (
                                        <figure className="skill-wb-media">
                                            <video src={rawURL} controls playsInline preload="metadata" />
                                        </figure>
                                    ) : activeState?.status === "binary" && activeMeta?.kind === "audio" && rawURL ? (
                                        <figure className="skill-wb-media">
                                            <audio src={rawURL} controls preload="metadata" />
                                        </figure>
                                    ) : activeState?.status === "binary" || activeState?.status === "error" ? (
                                        <EmptyState
                                            icon={FileWarning}
                                            title={activeState.status === "error" ? translateStudio("studioCopy.sbfa12df5657d") : translateStudio("studioCopy.s4e8c1baac23d")}
                                            description={activeState.status === "error" ? activeState.message : translateStudio("studioCopy.s465967bfaff4")}
                                            action={
                                                rawURL ? (
                                                    <a className="skill-wb-link" href={rawURL} target="_blank" rel="noreferrer">
                                                        {translateStudio("studioCopy.sc1db392c6b11")}
                                                        <ExternalLink className="size-3.5" aria-hidden="true" />
                                                    </a>
                                                ) : undefined
                                            }
                                        />
                                    ) : (
                                        <div className="skill-wb-center" role="status">
                                            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                            <span>
                                                {translateStudio("studioCopy.s2d1341db7717")}
                                                {baseName(activePath)}…
                                            </span>
                                        </div>
                                    )}
                                </div>
                            ) : null}
                        </div>

                        <footer className="skill-wb-status">
                            <span className={`skill-wb-status-item${pendingCount && !readOnly ? " is-dirty" : ""}`} role="status">
                                {readOnly ? <Lock className="size-3" aria-hidden="true" /> : null}
                                {statusText}
                            </span>
                            <span className="skill-wb-status-item" title={skill.versionId}>
                                {translateStudio("studioCopy.sb4b1256c272c")}
                                {skill.version || "1"}
                            </span>
                            {loading ? (
                                <span className="skill-wb-status-item">
                                    <LoaderCircle className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                    {translateStudio("studioCopy.sbb429d0227b7")}
                                </span>
                            ) : null}
                            <span className="skill-wb-status-spacer" />
                            {activeIsText ? (
                                <span className="skill-wb-status-item">
                                    {translateStudio("studioCopy.s4cc7b00050cb")}
                                    {cursor.line}
                                    {translateStudio("studioCopy.s6b409955b7b0")}
                                    {cursor.column}
                                </span>
                            ) : null}
                            {activeEntry ? <span className="skill-wb-status-item">{formatSkillBytes(activeSize)}</span> : null}
                            {activeIsText ? <span className="skill-wb-status-item">UTF-8</span> : null}
                            {activeIsText ? <span className="skill-wb-status-item">{translateStudio("studioCopy.sc0ecf80a9252")}</span> : null}
                            {activeEntry ? <span className="skill-wb-status-item">{activeIsText ? languageLabel(activePath) : activeMeta?.mimeType || translateStudio("studioCopy.sd9b89d613992")}</span> : null}
                        </footer>
                    </main>
                </div>
            </div>

            <SkillQuickOpen
                open={quickOpen}
                paths={sortedPaths}
                onClose={() => setQuickOpen(false)}
                onPick={(path) => {
                    openFile(path);
                    requestAnimationFrame(() => editorRef.current?.focus());
                }}
            />
            {canEditInfo ? (
                <SkillEditorDrawer
                    open={infoOpen}
                    skill={skill}
                    admin={admin ? { save: admin.saveInfo } : undefined}
                    onClose={() => setInfoOpen(false)}
                    onSaved={(next) => {
                        setInfoOpen(false);
                        // 单文件技能的抽屉会改写 SKILL.md 并生成新版本；有本地修改时保留工作副本，等待保存时由冲突检测兜底。
                        if (next.versionId !== skill.versionId && !pendingCount) setReloadKey((value) => value + 1);
                        else setSkill((current) => (current ? { ...current, ...next } : next));
                    }}
                />
            ) : null}
        </WorkspacePage>
    );
}
