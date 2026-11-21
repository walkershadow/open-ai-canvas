import { translate as translateStudio } from "@/i18n";
import { ArrowLeft, ChevronDown, ChevronUp, Download, FileAudio, FileBox, FileImage, FileVideo, FolderOpen, FolderPlus, RefreshCw, Search, Settings2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { App, Button, Drawer, Input, Spin, Tag, Tree, Typography } from "antd";
import { IconButton } from "@/components/ui/base/buttons";
import { EmptyState } from "@/components/ui/product/empty-state";
import type { DataNode } from "antd/es/tree";
import { useNavigate } from "react-router";

import { createEagleAssetSource, EAGLE_DEFAULT_BASE_URL, eagleAssetPlugin } from "@/lib/plugins/builtin/eagle";
import type { ExternalAssetFolder, ExternalAssetItem } from "@/lib/plugins/plugin-types";
import type { Asset } from "@/stores/use-asset-store";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { useUserStore } from "@/stores/use-user-store";
import { usePluginStore } from "@/stores/use-plugin-store";
import { CollectionGrid, ListToolbar, PageHeader, PaginationBar, WorkspacePage } from "@/components/layout/workspace-page";
import { AssetLibraryCard, AssetLibraryCardMedia } from "@/components/assets/asset-library-card";
import "./eagle.css";

export default function EagleLibraryPage() {
    const navigate = useNavigate();
    const { message } = App.useApp();
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const installations = usePluginStore((state) => state.installations);
    const hydrated = usePluginStore((state) => state.hydrated);
    const ensurePlugin = usePluginStore((state) => state.ensurePlugin);
    const installation = installations.find((item) => item.manifest.id === eagleAssetPlugin.manifest.id);
    const enabled = usePluginStore(
        (state) =>
            state.pluginStates[eagleAssetPlugin.manifest.id]?.effectiveEnabled ??
            (eagleAssetPlugin.manifest.id in state.runtimeStatuses ? state.runtimeStatuses[eagleAssetPlugin.manifest.id] === "enabled" : Boolean(state.installations.find((item) => item.manifest.id === eagleAssetPlugin.manifest.id)?.enabled)),
    );
    const savedBaseUrl = installation?.config.baseUrl;
    const baseUrl = typeof savedBaseUrl === "string" && savedBaseUrl.trim() ? savedBaseUrl.trim() : EAGLE_DEFAULT_BASE_URL;
    const userId = useUserStore((state) => state.user?.id);
    const provider = useMemo(() => createEagleAssetSource(baseUrl), [baseUrl, userId]);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const loadController = useRef<AbortController | null>(null);
    const [folders, setFolders] = useState<ExternalAssetFolder[]>([]);
    const [items, setItems] = useState<ExternalAssetItem[]>([]);
    const [selectedFolder, setSelectedFolder] = useState("");
    const [keyword, setKeyword] = useState("");
    const [folderName, setFolderName] = useState("");
    const [creatingFolder, setCreatingFolder] = useState(false);
    const [loading, setLoading] = useState(false);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState("");
    const [progress, setProgress] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(40);
    const [previewItem, setPreviewItem] = useState<ExternalAssetItem | null>(null);
    const [foldersExpanded, setFoldersExpanded] = useState(true);

    const treeData = useMemo<DataNode[]>(() => renderFolderNodes(folders), [folders]);
    const folderPath = useMemo(() => externalFolderPath(folders, selectedFolder), [folders, selectedFolder]);
    const currentFolder = folders.find((folder) => folder.id === selectedFolder);
    const visibleItems = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page, pageSize]);
    const totalBytes = useMemo(() => items.reduce((total, item) => total + (item.bytes || 0), 0), [items]);

    useEffect(() => {
        ensurePlugin(eagleAssetPlugin.manifest);
    }, [ensurePlugin]);

    const load = async (folderId = selectedFolder, search = keyword) => {
        if (!enabled) return;
        loadController.current?.abort();
        const controller = new AbortController();
        loadController.current = controller;
        setLoading(true);
        setError("");
        try {
            const [nextFolders, nextItems] = await Promise.all([provider.listFolders?.(controller.signal), provider.list?.({ folderId: folderId || undefined, keyword: search.trim() || undefined, limit: 100, offset: 0, signal: controller.signal })]);
            if (controller.signal.aborted) return;
            setFolders(nextFolders || []);
            setItems(nextItems || []);
            setPage(1);
        } catch (reason) {
            if (controller.signal.aborted) return;
            setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.s58a1cf6ce549"));
            setItems([]);
        } finally {
            if (!controller.signal.aborted) setLoading(false);
        }
    };

    useEffect(() => {
        setFolders([]);
        setItems([]);
        setPreviewItem(null);
        setLoading(false);
        if (!enabled) return;
        setSelectedFolder("");
        setKeyword("");
        void load("", "");
        return () => loadController.current?.abort();
        // provider 随本机 API 地址变化；页面进入或配置变化时重新读取 Eagle。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, provider]);

    const handleFolderSelect = (nextFolder: string) => {
        const folderId = nextFolder === "root" ? "" : nextFolder;
        setSelectedFolder(folderId);
        setKeyword("");
        setPreviewItem(null);
        setPage(1);
        void load(folderId, "");
    };

    const handleCreateFolder = async () => {
        const name = folderName.trim();
        if (!name || !provider.createFolder || creatingFolder) return;
        setCreatingFolder(true);
        setError("");
        try {
            await provider.createFolder(name, selectedFolder || undefined);
            setFolderName("");
            message.success("已在" + (currentFolder?.name || translateStudio("library.assets.page.eagle")) + "中新建文件夹");
            await load();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.sfd18444db760"));
        } finally {
            setCreatingFolder(false);
        }
    };

    const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files || []);
        event.target.value = "";
        if (!files.length || !provider.uploadFile || working) return;
        setWorking(true);
        setError("");
        let uploaded = 0;
        try {
            for (const [index, file] of files.entries()) {
                setProgress("正在写入 " + (index + 1) + "/" + files.length + "：" + file.name);
                await provider.uploadFile(file, selectedFolder || undefined);
                uploaded += 1;
            }
            message.success("已写入 Eagle " + uploaded + " 个文件");
            await load();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.sc733d6fdd71c"));
            if (uploaded) message.warning("已写入 " + uploaded + " 个文件，剩余文件未完成");
        } finally {
            setProgress("");
            setWorking(false);
        }
    };

    if (hydrated && !enabled) {
        return (
            <WorkspacePage grid className="library-page eagle-library-page">
                <PageHeader
                    title={translateStudio("library.assets.page.eagle")}
                    description={translateStudio("studioCopy.s3e11a919de1e", { p0: brandName })}
                    actions={
                        <Button icon={<ArrowLeft className="size-3.5" />} onClick={() => navigate("/assets")}>
                            {translateStudio("studioCopy.s572cf45ba436")}
                            {brandName}
                            {translateStudio("library.assets.page.title")}
                        </Button>
                    }
                />
                <section className="mt-4 library-card-surface flex min-h-72 flex-col items-center justify-center rounded-[var(--r-xl)] px-6 py-10 text-center">
                    <span className="grid size-14 place-items-center rounded-[var(--r-lg)] bg-[var(--workspace-accent-soft)] text-[var(--workspace-accent)]">
                        <FolderOpen className="size-7" aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 text-base font-semibold">{translateStudio("studioCopy.s283c631b890b")}</h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-foreground/55">
                        {translateStudio("studioCopy.sea7e4bd32c36")}
                        {brandName}
                        {translateStudio("studioCopy.sd67edc88cbe6")}
                    </p>
                    <Button type="primary" className="mt-5" icon={<Settings2 className="size-4" />} onClick={() => navigate("/plugins")}>
                        {translateStudio("studioCopy.s2d2dad7bc8e8")}
                    </Button>
                </section>
            </WorkspacePage>
        );
    }

    return (
        <>
            <WorkspacePage grid className="library-page assets-library-page canvas-library-page eagle-library-page">
                <div className="studio-band">
                    <PageHeader
                        title={translateStudio("library.assets.page.eagle")}
                        description={translateStudio("studioCopy.sd12dc9298f21", { p0: brandName, p1: brandName })}
                        meta={<span className="app-projects-header-meta assets-header-meta">{error ? translateStudio("studioCopy.see4d3ba0835a") : translateStudio("studioCopy.s4ab75e9ebd12")}</span>}
                        actions={
                            <div className="assets-header-actions">
                                <div className="assets-header-action-buttons">
                                    <Button className="library-primary-action" type="primary" icon={<Upload className="size-3.5" />} onClick={() => fileInputRef.current?.click()} disabled={working}>
                                        {translateStudio("studioCopy.s0b467e0d65c5")}
                                    </Button>
                                    <Button icon={<ArrowLeft className="size-3.5" />} onClick={() => navigate("/assets")}>
                                        {brandName}
                                        {translateStudio("library.assets.page.title")}
                                    </Button>
                                    <Button icon={<Settings2 className="size-3.5" />} onClick={() => navigate("/plugins")}>
                                        {translateStudio("studioCopy.sb1bc554af446")}
                                    </Button>
                                </div>
                            </div>
                        }
                    />
                    <ListToolbar
                        className="library-toolbar"
                        active={Boolean(keyword)}
                        onReset={() => {
                            setKeyword("");
                            setPage(1);
                            void load(selectedFolder, "");
                        }}
                        trailing={
                            <Button icon={<RefreshCw className="size-3.5" />} loading={loading} onClick={() => void load()}>
                                {translateStudio("common.refresh")}
                            </Button>
                        }
                    >
                        <Input
                            allowClear
                            className="w-full sm:w-80"
                            prefix={<Search className="size-4 text-foreground/40" />}
                            value={keyword}
                            placeholder={translateStudio("studioCopy.sefbf8cc45415")}
                            onChange={(event) => {
                                setPage(1);
                                setKeyword(event.target.value);
                            }}
                            onPressEnter={() => void load()}
                        />
                    </ListToolbar>
                </div>

                {error ? (
                    <div className="mt-3 flex items-start justify-between gap-3 rounded-[var(--r-lg)] bg-danger/[.08] px-4 py-3 text-sm text-danger" role="alert">
                        <span>{error}</span>
                        <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={() => void load()}>
                            {translateStudio("studioCopy.sb8784c8dd563")}
                        </Button>
                    </div>
                ) : null}

                <div className="canvas-library-frame assets-library-frame eagle-library-frame mt-4">
                    <div className="grid min-h-0 gap-4 lg:grid-cols-[176px_minmax(0,1fr)]">
                        <aside className="eagle-folder-sidebar thin-scrollbar flex gap-2 overflow-x-auto py-3 lg:sticky lg:top-0 lg:block lg:max-h-[calc(100vh-190px)] lg:overflow-y-auto lg:pr-3">
                            <div className="eagle-folder-sidebar-header">
                                <span className="text-[var(--fs-label)] font-semibold">{translateStudio("studioCopy.s3caa70d06ff0")}</span>
                                <IconButton size="sm" variant="ghost" icon={RefreshCw} aria-label={translateStudio("studioCopy.s7c1fa8d4d055")} loading={loading} onClick={() => void load()} />
                            </div>
                            <button type="button" className={"assets-filter-item " + (selectedFolder === "" ? "is-active" : "")} aria-pressed={selectedFolder === ""} onClick={() => handleFolderSelect("root")}>
                                <span className="assets-filter-item-label">{translateStudio("studioCopy.s7970c42596b5")}</span>
                                <span className="assets-filter-count">{items.length}</span>
                            </button>
                            <div className="eagle-folder-sidebar-label">
                                <span>{translateStudio("library.picker.folders")}</span>
                                <button type="button" className="eagle-folder-collapse" aria-expanded={foldersExpanded} aria-controls="eagle-folder-tree" onClick={() => setFoldersExpanded((expanded) => !expanded)}>
                                    {foldersExpanded ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
                                    <span className="sr-only">{foldersExpanded ? translateStudio("studioCopy.s7fbdacd70129") : translateStudio("studioCopy.s3453215277f7")}</span>
                                </button>
                            </div>
                            {foldersExpanded ? (
                                treeData.length ? (
                                    <div id="eagle-folder-tree">
                                        <Tree className="eagle-folder-tree" blockNode selectable selectedKeys={selectedFolder ? [selectedFolder] : []} treeData={treeData} onSelect={(keys) => handleFolderSelect(String(keys[0] || "root"))} />
                                    </div>
                                ) : (
                                    <div className="eagle-folder-empty">{translateStudio("studioCopy.s31ad57c83e60")}</div>
                                )
                            ) : null}
                            <Button className="eagle-folder-create" icon={<FolderPlus className="size-3.5" />} onClick={() => setFolderName((value) => (value ? "" : translateStudio("studioCopy.s97b6518a5a2f")))}>
                                {translateStudio("library.workbench.explorer.newFolder")}
                            </Button>
                        </aside>

                        <section className="min-w-0">
                            <nav aria-label={translateStudio("studioCopy.s434e39fbecbb")} className="mb-3 flex min-w-0 items-center gap-1 text-xs text-foreground/48">
                                <button type="button" className="truncate rounded px-2 py-1 hover:bg-surface-hover" onClick={() => handleFolderSelect("root")}>
                                    {translateStudio("library.assets.page.eagle")}
                                </button>
                                {folderPath.map((folder) => (
                                    <span key={folder.id} className="contents">
                                        <span aria-hidden="true">/</span>
                                        <button type="button" className="truncate rounded px-2 py-1 font-medium text-foreground hover:bg-surface-hover" onClick={() => handleFolderSelect(folder.id)}>
                                            {folder.name}
                                        </button>
                                    </span>
                                ))}
                            </nav>

                            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="text-base font-semibold">{currentFolder?.name || translateStudio("studioCopy.s7970c42596b5")}</h2>
                                        <span className="app-projects-header-meta">
                                            {items.length}
                                            {translateStudio("studioCopy.sd793e973b616")}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-xs text-foreground/48">{currentFolder ? translateStudio("studioCopy.s3739d8f63f03", { p0: brandName }) : translateStudio("studioCopy.sb8b16434db35")}</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button icon={<FolderPlus className="size-3.5" />} onClick={() => setFolderName((value) => (value ? "" : translateStudio("studioCopy.s97b6518a5a2f")))}>
                                        {translateStudio("library.workbench.explorer.newFolder")}
                                    </Button>
                                    <Button
                                        icon={<Download className="size-3.5" />}
                                        onClick={() => {
                                            const firstFile = visibleItems.find((item) => item.fileUrl);
                                            if (firstFile?.fileUrl) window.open(firstFile.fileUrl, "_blank", "noopener,noreferrer");
                                        }}
                                    >
                                        {translateStudio("studioCopy.s53450817d7c1")}
                                    </Button>
                                </div>
                            </div>

                            {folderName ? (
                                <div className="mb-4 flex flex-wrap items-center gap-2 rounded-[var(--r-lg)] bg-surface-secondary p-3">
                                    <Input
                                        autoFocus
                                        value={folderName}
                                        onChange={(event) => setFolderName(event.target.value)}
                                        onPressEnter={() => void handleCreateFolder()}
                                        placeholder={translateStudio("studioCopy.s0e37bff91e72")}
                                        className="min-w-48 flex-1"
                                        aria-label={translateStudio("library.workbench.explorer.newFolderName")}
                                    />
                                    <Button type="primary" loading={creatingFolder} onClick={() => void handleCreateFolder()}>
                                        {translateStudio("canvasA.characterLibrary.create")}
                                    </Button>
                                    <Button onClick={() => setFolderName("")}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                                </div>
                            ) : null}

                            {loading ? (
                                <div className="library-loading-grid grid min-h-64 place-items-center">
                                    <Spin tip={translateStudio("studioCopy.sddbda53e15ff")} />
                                </div>
                            ) : items.length ? (
                                <>
                                    <CollectionGrid className="library-grid assets-library-grid eagle-assets-grid">
                                        {visibleItems.map((item) => (
                                            <EagleItemCard key={item.id} item={item} selected={previewItem?.id === item.id} onOpen={() => setPreviewItem(item)} />
                                        ))}
                                    </CollectionGrid>
                                    <PaginationBar
                                        current={page}
                                        pageSize={pageSize}
                                        total={items.length}
                                        pageSizeOptions={[20, 40, 80]}
                                        onChange={(nextPage, nextPageSize) => {
                                            setPage(nextPageSize !== pageSize ? 1 : nextPage);
                                            setPageSize(nextPageSize);
                                        }}
                                    />
                                </>
                            ) : (
                                <div className="eagle-empty-state">
                                    <EmptyState size="compact" title={translateStudio("studioCopy.se97cb01e6940")} />
                                </div>
                            )}
                        </section>
                    </div>
                </div>

                <input ref={fileInputRef} type="file" accept="image/*,video/*,audio/*" multiple className="hidden" onChange={(event) => void handleUpload(event)} />
            </WorkspacePage>
            <EagleAssetDrawer item={previewItem} onClose={() => setPreviewItem(null)} totalBytes={totalBytes} />
        </>
    );
}

function EagleItemCard({ item, selected, onOpen }: { item: ExternalAssetItem; selected: boolean; onOpen: () => void }) {
    return (
        <AssetLibraryCard selected={selected}>
            <AssetLibraryCardMedia className={item.kind === "image" || item.kind === "video" ? "assets-cover" : "assets-cover is-light"}>
                <button type="button" className="assets-cover-link" onClick={onOpen} aria-label={"查看 Eagle 素材：" + item.title}>
                    {item.thumbnailUrl ? (
                        <img src={item.thumbnailUrl} alt={item.title} loading="lazy" decoding="async" className="assets-cover-media" />
                    ) : (
                        <div className="assets-cover-fallback">
                            <AssetKindIcon kind={item.kind} size="size-7" />
                        </div>
                    )}
                    <span className="assets-cover-vignette" aria-hidden="true" />
                </button>
                <span className="assets-cover-badges">
                    <span className="assets-cover-badge is-kind">
                        <AssetKindIcon kind={item.kind} size="size-3" />
                        {assetKindLabel(item.kind)}
                    </span>
                    <span className="assets-cover-badge is-category">Eagle</span>
                </span>
                {item.fileUrl ? (
                    <a href={item.fileUrl} download={item.title} target="_blank" rel="noreferrer" className="eagle-cover-download" aria-label={"下载原文件：" + item.title}>
                        <Download className="size-3.5" aria-hidden="true" />
                    </a>
                ) : null}
            </AssetLibraryCardMedia>
            <button type="button" className="block w-full px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--workspace-accent)]" onClick={onOpen}>
                <div className="flex min-w-0 items-center justify-between gap-2">
                    <h2 className="truncate text-[var(--fs-body)] font-semibold text-foreground" title={item.title}>
                        {item.title}
                    </h2>
                    <span className="shrink-0 text-[var(--fs-tiny)] tabular-nums text-foreground/38">{formatBytes(item.bytes || 0)}</span>
                </div>
                <div className="mt-1 truncate text-[var(--fs-label)] text-foreground/52" title={item.folderPath?.join(" / ") || translateStudio("studioCopy.sdf150f904860")}>
                    {item.folderPath?.join(" / ") || translateStudio("studioCopy.sdf150f904860")}
                </div>
                <div className="mt-1 flex min-w-0 items-center gap-2 text-[var(--fs-tiny)] text-foreground/38">
                    <span className="truncate">{formatDimensions(item)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{translateStudio("studioCopy.s8f4f16e0de5c")}</span>
                </div>
            </button>
        </AssetLibraryCard>
    );
}

function EagleAssetDrawer({ item, onClose, totalBytes }: { item: ExternalAssetItem | null; onClose: () => void; totalBytes: number }) {
    return (
        <Drawer className="library-drawer" title={translateStudio("studioCopy.s1d01c46e7ad1")} open={Boolean(item)} size="large" onClose={onClose}>
            {item ? (
                <div className="space-y-4">
                    <div className="asset-archive-header">
                        <span className="asset-archive-header-icon">
                            <AssetKindIcon kind={item.kind} size="size-5" />
                        </span>
                        <div className="min-w-0">
                            <h2 className="asset-archive-title">{item.title}</h2>
                            <p className="asset-archive-subtitle">
                                {translateStudio("studioCopy.s18ef4adf3e72")}
                                {item.folderPath?.join(" / ") || translateStudio("studioCopy.s42ee2863b6d7")}
                            </p>
                        </div>
                    </div>
                    <div className="eagle-drawer-preview">{item.thumbnailUrl ? <img src={item.thumbnailUrl} alt={item.title} loading="lazy" decoding="async" /> : <AssetKindIcon kind={item.kind} size="size-9" />}</div>
                    <div className="grid gap-2">
                        <EagleFact label={translateStudio("studioCopy.sba40014ff496")} value={assetKindLabel(item.kind)} />
                        <EagleFact label={translateStudio("canvasA.assetView.size")} value={formatDimensions(item)} />
                        <EagleFact label={translateStudio("canvasB.mediaVersion.rowFileSize")} value={formatBytes(item.bytes || 0)} />
                        <EagleFact label={translateStudio("studioCopy.sd318dcefcb45")} value={item.folderPath?.join(" / ") || translateStudio("studioCopy.sdf150f904860")} />
                        <EagleFact label={translateStudio("studioCopy.s0cf7d80cd052")} value={formatBytes(totalBytes)} />
                    </div>
                    {item.tags?.length ? (
                        <div>
                            <Typography.Text strong className="text-xs">
                                {translateStudio("studioCopy.s1d0fd5f9336d")}
                            </Typography.Text>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {item.tags.map((tag) => (
                                    <Tag key={tag} className="m-0">
                                        {tag}
                                    </Tag>
                                ))}
                            </div>
                        </div>
                    ) : null}
                    {item.description ? (
                        <div>
                            <Typography.Text strong className="text-xs">
                                {translateStudio("library.assets.form.note")}
                            </Typography.Text>
                            <p className="mt-2 text-sm leading-6 text-foreground/65">{item.description}</p>
                        </div>
                    ) : null}
                    {item.fileUrl ? (
                        <a href={item.fileUrl} download={item.title} target="_blank" rel="noreferrer" className="eagle-drawer-download inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium">
                            <Download className="size-4" aria-hidden="true" />
                            {translateStudio("studioCopy.s3101ff9068f4")}
                        </a>
                    ) : null}
                </div>
            ) : null}
        </Drawer>
    );
}

function EagleFact({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between gap-3 rounded-md bg-surface-secondary px-3 py-2 text-sm">
            <span className="text-foreground/48">{label}</span>
            <span className="max-w-[65%] truncate text-right font-medium" title={value}>
                {value}
            </span>
        </div>
    );
}

function AssetKindIcon({ kind, size = "size-5" }: { kind: Asset["kind"]; size?: string }) {
    if (kind === "image") return <FileImage className={size + " text-foreground/48"} aria-hidden="true" />;
    if (kind === "video") return <FileVideo className={size + " text-foreground/48"} aria-hidden="true" />;
    if (kind === "audio") return <FileAudio className={size + " text-foreground/48"} aria-hidden="true" />;
    return <FileBox className={size + " text-foreground/48"} aria-hidden="true" />;
}

function assetKindLabel(kind: Asset["kind"]) {
    if (kind === "image") return translateStudio("studioCopy.sd24c10d37db0");
    if (kind === "video") return translateStudio("studioCopy.sc20f7618d330");
    if (kind === "audio") return translateStudio("studioCopy.s296c632ec857");
    if (kind === "model") return translateStudio("library.tasks.detail.model");
    return translateStudio("studioCopy.s39932f24fe11");
}

function formatBytes(bytes: number) {
    if (!bytes) return "—";
    if (bytes < 1024) return String(bytes) + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function formatDimensions(item: ExternalAssetItem) {
    if (item.width && item.height) return item.width + " × " + item.height;
    return item.mimeType || assetKindLabel(item.kind);
}

function renderFolderNodes(folders: ExternalAssetFolder[], parentId = ""): DataNode[] {
    return folders
        .filter((folder) => (folder.parentId || "") === parentId)
        .map((folder) => ({
            key: folder.id,
            title: (
                <span className="eagle-folder-tree-title" title={folder.name}>
                    {folder.name}
                </span>
            ),
            children: renderFolderNodes(folders, folder.id),
        }));
}

function externalFolderPath(folders: ExternalAssetFolder[], folderId: string) {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const result: ExternalAssetFolder[] = [];
    const seen = new Set<string>();
    let current = byId.get(folderId);
    while (current && !seen.has(current.id)) {
        seen.add(current.id);
        result.unshift(current);
        current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return result;
}
