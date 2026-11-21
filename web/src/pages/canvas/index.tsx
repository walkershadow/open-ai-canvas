import { translate as translateStudio } from "@/i18n";
import { workspacePath, workspaceTeamId } from "@/lib/workspace-routes";
import { translate } from "@/i18n";
import { migrateCanvasNodeModel } from "@/lib/canvas/migrate-canvas-node-model";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { App, Button, Dropdown, Modal } from "antd";
import { Select } from "@/components/ui/base/select";
import { ArrowDownAZ, Clock3, Download, FileUp, History, ListFilter, LoaderCircle, Plus, SlidersHorizontal } from "lucide-react";
import { ListSearchInput } from "@/components/ui/base/list-search-input";

import { CollectionGrid, PageHeader, WorkspacePage } from "@/components/layout/workspace-page";
import { CollectionToolbar } from "@/components/layout/collection-toolbar";
import { WorkspaceErrorState, WorkspaceLoadingState, WorkspaceNoResultsState, WorkspaceState } from "@/components/layout/workspace-state";

import { readZip } from "@/lib/zip";
import { setMediaBlob } from "@/services/file-storage";
import { setImageBlob } from "@/services/image-storage";
import { CanvasFolderCard } from "@/components/canvas/canvas-folder-card";
import { CanvasHistoryDrawer } from "@/components/canvas/canvas-history-drawer";
import type { CanvasExportFile } from "@/types/canvas-export";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { canvasDraftNavigationState, flushCanvasStorePersistence, useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useCanvasUiStore } from "@/stores/canvas/use-canvas-ui-store";
import { exportCanvasProjects } from "@/lib/canvas/canvas-export";
import { resetGenerationTaskMetadata } from "@/lib/canvas/canvas-task-state";
import { saveCanvasDrawing, type CanvasDrawingRenderDraft } from "@/lib/canvas/canvas-drawing-storage";
import { hasRemoteUserDataSyncSession, loadCanvasProjectForEditing, saveRemoteUserDataNow, scheduleRemoteUserDataSync } from "@/services/user-data-sync";
import { listRemoteCanvasProjectsPage, type CanvasLibrarySummary } from "@/services/api/user-data";
import { useUserStore } from "@/stores/use-user-store";
import { listProjects } from "@/services/api/projects";
import { loadCanvasProjectPage } from "@/lib/workspace-route-modules";
import { resourceFileUrl, resourceStorageKey, uploadResourceFile } from "@/services/api/resources";
import { primeResourceBlobCache } from "@/services/resource-blob-cache";
import { useSyncProgressStore } from "@/stores/use-sync-progress-store";
import { ensureCanvasNodeAsset } from "@/services/project-asset-sync";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { trackSiteTrafficAction } from "@/services/site-traffic";

const CanvasDeleteProjectsDialog = lazy(() => import("@/components/canvas/canvas-delete-projects-dialog").then((module) => ({ default: module.CanvasDeleteProjectsDialog })));

export default function CanvasPage() {
    const { message } = App.useApp();
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const inputRef = useRef<HTMLInputElement>(null);
    const autoOpenRef = useRef(false);
    const [keyword, setKeyword] = useState("");
    const [sort, setSort] = useState<"updated" | "name" | "nodes">("updated");
    const [projectFilter, setProjectFilter] = useState("all");
    const loadMoreRef = useRef<HTMLDivElement>(null);
    const [loadedProjectCount, setLoadedProjectCount] = useState(50);
    const [openingProjectId, setOpeningProjectId] = useState("");
    const openingProjectIdRef = useRef("");
    const hydrated = useCanvasStore((state) => state.hydrated);
    const localProjects = useCanvasStore((state) => state.projects);
    const userId = useUserStore((state) => state.user?.id);
    const sessionHydrated = useUserStore((state) => state.hydrated);
    const [debouncedKeyword, setDebouncedKeyword] = useState("");
    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedKeyword(keyword.trim()), 250);
        return () => window.clearTimeout(timer);
    }, [keyword]);
    const libraryQuery = useInfiniteQuery({
        queryKey: ["canvas-library", userId, projectFilter, sort, debouncedKeyword],
        queryFn: ({ pageParam, signal }) => listRemoteCanvasProjectsPage({ page: pageParam, pageSize: 40, projectId: projectFilter, sort, query: debouncedKeyword, signal }),
        initialPageParam: 1,
        getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
        placeholderData: (previousData, previousQuery) => (sessionHydrated && previousQuery?.queryKey[1] === userId ? keepPreviousData(previousData) : undefined),
        staleTime: 60_000,
        gcTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
        enabled: Boolean(userId) && sessionHydrated,
    });
    const localSummaries = useMemo<CanvasLibrarySummary[]>(() => {
        const list = localProjects.map((project) => ({
            ...project,
            nodeCount: project.nodes.length,
            previewNodes: project.nodes.filter((node) => node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Video).slice(0, 4),
        }));
        list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        return list;
    }, [localProjects]);
    const projects = useMemo<CanvasLibrarySummary[]>(() => {
        // 登录后的列表由服务端筛选和分页，本机缓存不能冒充查询结果。
        if (userId) return sessionHydrated ? (libraryQuery.data?.pages.flatMap((page) => page.projects) ?? []) : [];
        return sessionHydrated && hydrated ? localSummaries : [];
    }, [libraryQuery.data, localSummaries, userId, sessionHydrated, hydrated]);
    const totalProjects = userId ? (libraryQuery.data?.pages[0]?.total ?? 0) : projects.length;
    const importProject = useCanvasStore((state) => state.importProject);
    const selectedIds = useCanvasUiStore((state) => state.selectedProjectIds);
    const deleteDialogOpen = useCanvasUiStore((state) => state.deleteProjectIds.length > 0);
    const setDeleteIds = useCanvasUiStore((state) => state.setDeleteProjectIds);
    const updateProject = useCanvasStore((state) => state.updateProject);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [associationOpen, setAssociationOpen] = useState(false);
    const [associationProjectId, setAssociationProjectId] = useState("");
    const projectQuery = useQuery({ queryKey: ["projects"], queryFn: () => listProjects(), enabled: !workspaceTeamId });

    const mode = searchParams.get("mode");
    const agentMode = mode === "new" || mode === "recent" || mode === "choose";
    const handoffMode = mode === "handoff";
    const forwardedQuery = agentMode || handoffMode || searchParams.get("agent") === "1" ? `?${searchParams.toString()}` : "";
    const preloadProject = useCallback(() => {
        void loadCanvasProjectPage().catch(() => undefined);
    }, []);
    const enterProject = useCallback(
        (id: string) => {
            if (openingProjectIdRef.current) return;
            openingProjectIdRef.current = id;
            setOpeningProjectId(id);
            preloadProject();
            window.requestAnimationFrame(() => navigate(workspacePath(`/canvas/${id}${forwardedQuery}`), { state: canvasDraftNavigationState(id) }));
        },
        [forwardedQuery, navigate, preloadProject],
    );
    const createAndEnter = () => {
        trackSiteTrafficAction("new_canvas");
        const id = useCanvasStore.getState().createDraftProject(translateStudio("studioCopy.s9a9ef835c835", { p0: projects.length + 1 }));
        enterProject(id);
    };
    const filteredProjects = useMemo(() => {
        if (userId) return projects;
        const query = keyword.trim().toLowerCase();
        const scoped = projects.filter((project) => projectFilter === "all" || (projectFilter === "independent" ? !project.projectId : project.projectId === projectFilter));
        const values = query ? scoped.filter((project) => project.title.toLowerCase().includes(query)) : [...scoped];
        values.sort((a, b) => (sort === "name" ? a.title.localeCompare(b.title, "zh-CN") : sort === "nodes" ? b.nodeCount - a.nodeCount : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()));
        return values;
    }, [keyword, projectFilter, projects, sort, userId]);
    const projectNames = useMemo(() => new Map((projectQuery.data?.projects || []).map(({ project }) => [project.id, project.name])), [projectQuery.data]);
    const visibleProjects = userId ? filteredProjects : filteredProjects.slice(0, loadedProjectCount);
    const hasRenderableProjects = visibleProjects.length > 0;
    const hasMore = userId ? libraryQuery.hasNextPage : visibleProjects.length < filteredProjects.length;
    const selectedProjects = projects.filter((project) => selectedIds.includes(project.id));
    const projectFilterLabel =
        projectFilter === "all" ? translateStudio("studioCopy.sfde24b48fcd4") : projectFilter === "independent" ? translateStudio("studioCopy.se5bde6750622") : projectNames.get(projectFilter) || translateStudio("studioCopy.s81e8d642881c");
    const sortLabel = sort === "name" ? translateStudio("studioCopy.s79464200f2c3") : sort === "nodes" ? translateStudio("studioCopy.s20f2bf60cb12") : translateStudio("studioCopy.sb067526e73e5");
    const projectFilterItems = useMemo(
        () => [
            { key: "all", label: translateStudio("studioCopy.sfde24b48fcd4") },
            { key: "independent", label: translateStudio("studioCopy.se5bde6750622") },
            ...(projectQuery.data?.projects || []).map(({ project }) => ({ key: project.id, label: project.name })),
        ],
        [projectQuery.data],
    );
    const sortItems = [
        { key: "updated", label: translateStudio("studioCopy.sb067526e73e5"), icon: <Clock3 className="size-3.5" /> },
        { key: "name", label: translateStudio("studioCopy.s79464200f2c3"), icon: <ArrowDownAZ className="size-3.5" /> },
        { key: "nodes", label: translateStudio("studioCopy.sb604b01e550f"), icon: <ListFilter className="size-3.5" /> },
    ];
    useEffect(() => {
        setLoadedProjectCount(50);
    }, [keyword, projectFilter, sort]);
    useEffect(() => {
        const node = loadMoreRef.current;
        if (!node || !hasMore) return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry?.isIntersecting) return;
                if (userId) {
                    if (!libraryQuery.isFetchingNextPage && !libraryQuery.isFetchNextPageError) void libraryQuery.fetchNextPage();
                } else setLoadedProjectCount((count) => Math.min(count + 50, filteredProjects.length));
            },
            { rootMargin: "600px" },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [filteredProjects.length, visibleProjects.length, hasMore, userId, libraryQuery.fetchNextPage, libraryQuery.isFetchingNextPage, libraryQuery.isFetchNextPageError]);
    const associateSelected = async (nextProjectId = associationProjectId) => {
        const projectId = nextProjectId || undefined;
        try {
            for (const id of selectedIds) await loadCanvasProjectForEditing(id);
            selectedIds.forEach((id) => updateProject(id, { projectId }));
            await saveRemoteUserDataNow(selectedIds);
            message.success(projectId ? translateStudio("studioCopy.s9907603c2e8c") : translateStudio("studioCopy.s4b9d67e9a88f"));
            setAssociationOpen(false);
        } catch (error) {
            message.error(error instanceof Error ? translateStudio("studioCopy.s176ee3602f74", { p0: error.message }) : translateStudio("studioCopy.s52cf37b3279b"));
        }
    };
    const exportSelected = async () => {
        try {
            const selected = [];
            for (const id of selectedIds) {
                const project = await loadCanvasProjectForEditing(id);
                if (!project) throw new Error(translateStudio("studioCopy.s64dd530927f4"));
                selected.push(project);
            }
            await exportCanvasProjects(selected, translateStudio("studioCopy.sa160cab6d1bf", { p0: brandName, p1: selected.length }));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s6e4445df6957"));
        }
    };
    const importCanvas = async (file?: File) => {
        if (!file) return;
        const hideLoading = message.loading({ content: translateStudio("studioCopy.s5c4267379357"), duration: 0 });
        try {
            const zip = await readZip(file);
            const projectFile = zip.get("projects.json");
            if (!projectFile) throw new Error(translateStudio("studioCopy.s4bfc6724af2f"));
            const data = JSON.parse(await projectFile.text()) as CanvasExportFile;
            if (!Array.isArray(data.projects)) throw new Error(translateStudio("studioCopy.sb4d6cb860374"));
            for (const item of data.projects) {
                item.project = migrateCanvasNodeModel(item.project);
                if (!Array.isArray(item.files)) throw new Error(translateStudio("studioCopy.sc37b3a4a576e", { p0: item.project?.title || translateStudio("studioCopy.sa9265df5c452") }));
                const missing = item.files.find((entry) => !zip.get(entry.path));
                if (missing) throw new Error(translateStudio("studioCopy.sea81479ac398", { p0: missing.path }));
            }
            const remoteSyncEnabled = hasRemoteUserDataSyncSession();
            // 源画布所属项目可能属于其他账号或已被删除，项目素材关联会直接拒绝；不属于当前账号时按自由画布导入。
            const ownedProjectIds = !workspaceTeamId && remoteSyncEnabled && data.projects.some((item) => item.project?.projectId) ? new Set((await listProjects()).projects.map(({ project }) => project.id)) : new Set<string>();
            hideLoading();
            let remoteSyncWarning: unknown;

            for (const item of data.projects) {
                const totalFiles = item.files.length;
                const domainProjectId = item.project.projectId && ownedProjectIds.has(item.project.projectId) ? item.project.projectId : undefined;
                const importedProjectId = importProject({
                    ...item.project,
                    projectId: domainProjectId,
                    title: item.project.title || translateStudio("studioCopy.sd430af0b12ad"),
                    nodes: item.project.nodes || [],
                });

                if (totalFiles > 0) {
                    useSyncProgressStore.getState().setProjectProgress(importedProjectId, {
                        projectId: importedProjectId,
                        total: totalFiles,
                        completed: 0,
                        phase: "uploading",
                        message: translateStudio("studioCopy.s48d68afeb4dd"),
                    });
                }

                try {
                    const storageKeyMap = new Map<string, { storageKey: string; url: string }>();
                    const concurrency = 4;
                    let fileIndex = 0;
                    const workers = new Array(Math.min(item.files.length, concurrency)).fill(null).map(async () => {
                        while (fileIndex < item.files.length) {
                            const current = fileIndex++;
                            const fileItem = item.files[current];
                            const blob = zip.get(fileItem.path)!;
                            const mime = fileItem.mimeType || blob.type || "image/png";
                            const typedBlob = blob.type ? blob : blob.slice(0, blob.size, mime);
                            const kind: "image" | "video" | "audio" | "file" = mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "file";

                            try {
                                const resource = await uploadResourceFile(typedBlob, kind, { fileName: fileItem.path.split("/").pop() });
                                const newStorageKey = resourceStorageKey(resource.id);
                                const newUrl = resourceFileUrl(resource.id);
                                await primeResourceBlobCache(newStorageKey, typedBlob).catch(() => "");
                                storageKeyMap.set(fileItem.storageKey, { storageKey: newStorageKey, url: newUrl });
                            } catch (uploadErr) {
                                console.warn(translateStudio("studioCopy.sac6410e5d408"), uploadErr);
                                const localUrl = await (fileItem.storageKey.startsWith("image:") ? setImageBlob(fileItem.storageKey, typedBlob) : setMediaBlob(fileItem.storageKey, typedBlob));
                                if (localUrl) {
                                    storageKeyMap.set(fileItem.storageKey, { storageKey: fileItem.storageKey, url: localUrl });
                                }
                            } finally {
                                useSyncProgressStore.getState().incrementProjectCompleted(importedProjectId);
                            }
                        }
                    });
                    await Promise.all(workers);

                    const drawingEngineById = new Map((item.drawingDocuments || []).map((document) => [document.drawingId, document.engine || "tldraw"]));
                    const remapNodeMedia = (node: CanvasNodeData): CanvasNodeData => {
                        const oldKey = node.metadata?.storageKey;
                        const mapped = oldKey ? storageKeyMap.get(oldKey) : undefined;
                        const isDeadBlob = (val?: string) => typeof val === "string" && val.startsWith("blob:");
                        const nextStorageKey = mapped ? mapped.storageKey : oldKey && !isDeadBlob(oldKey) ? oldKey : undefined;
                        const content = mapped ? mapped.url : isDeadBlob(node.metadata?.content) ? "" : node.metadata?.content;
                        const previewContent = mapped ? mapped.url : isDeadBlob(node.metadata?.previewContent) ? "" : node.metadata?.previewContent;
                        const isMedia = node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Video || node.type === CanvasNodeType.Audio;
                        // 包内媒体已重新写入当前账号，节点是导入副本：与复制节点一致，不继承源画布的任务绑定和素材 ID。
                        // 否则素材登记会把它当作未加载的受管生成结果拒绝，或去读取当前账号无权访问的旧素材，整次导入失败。
                        let baseMetadata = node.metadata;
                        if (mapped && isMedia) {
                            baseMetadata = resetGenerationTaskMetadata(node.metadata, "success");
                            delete baseMetadata.assetId;
                        }
                        return {
                            ...node,
                            metadata: {
                                ...baseMetadata,
                                ...(nextStorageKey !== undefined ? { storageKey: nextStorageKey } : {}),
                                ...(content !== undefined ? { content } : {}),
                                ...(previewContent !== undefined ? { previewContent } : {}),
                                drawingEngine: node.type === "drawing" && node.metadata?.drawingId ? drawingEngineById.get(node.metadata.drawingId) || node.metadata.drawingEngine || "tldraw" : node.metadata?.drawingEngine,
                            },
                        };
                    };

                    let remappedNodes = (item.project.nodes || []).map(remapNodeMedia);
                    let remappedTimeline = item.project.timeline
                        ? {
                              ...item.project.timeline,
                              clips: item.project.timeline.clips.map((clip) => {
                                  const directMedia = clip.directMedia;
                                  if (!directMedia?.storageKey) return clip;
                                  const mapped = storageKeyMap.get(directMedia.storageKey);
                                  return mapped
                                      ? {
                                            ...clip,
                                            // 旧素材不引用新资源，保留会被后端判为素材与资源不匹配；清空后由下方重新登记。
                                            directMedia: {
                                                ...directMedia,
                                                assetId: undefined,
                                                storageKey: mapped.storageKey,
                                                url: mapped.url,
                                                dataUrl: directMedia.dataUrl ? mapped.url : directMedia.dataUrl,
                                                content: directMedia.content ? mapped.url : directMedia.content,
                                            },
                                        }
                                      : clip;
                              }),
                          }
                        : undefined;
                    updateProject(importedProjectId, { nodes: remappedNodes, timeline: remappedTimeline });

                    const assetIdByStorageKey = new Map<string, string>();
                    for (let index = 0; index < remappedNodes.length; index += 1) {
                        const node = remappedNodes[index];
                        const isMedia = node.type === CanvasNodeType.Image || node.type === CanvasNodeType.Video || node.type === CanvasNodeType.Audio;
                        if (!isMedia || !node.metadata?.content) continue;
                        const storageKey = node.metadata.storageKey || "";
                        let assetId = storageKey ? assetIdByStorageKey.get(storageKey) : undefined;
                        if (!assetId) {
                            const result = await ensureCanvasNodeAsset({ canvasId: importedProjectId, domainProjectId, node, source: "canvas-upload" });
                            assetId = result.assetId;
                            if (storageKey) assetIdByStorageKey.set(storageKey, assetId);
                        }
                        remappedNodes[index] = { ...node, metadata: { ...node.metadata, assetId } };
                    }
                    if (remappedTimeline) {
                        const clips: typeof remappedTimeline.clips = [];
                        for (const clip of remappedTimeline.clips) {
                            const media = clip.directMedia;
                            const content = media?.url || media?.dataUrl || media?.content || "";
                            if (!media || media.assetId || !media.storageKey || !content || media.kind === "text") {
                                clips.push(clip);
                                continue;
                            }
                            let assetId = assetIdByStorageKey.get(media.storageKey);
                            if (!assetId) {
                                const type = media.kind === "audio" ? CanvasNodeType.Audio : media.kind === "video" ? CanvasNodeType.Video : CanvasNodeType.Image;
                                const node: CanvasNodeData = {
                                    id: media.id,
                                    type,
                                    title: media.title,
                                    position: { x: 0, y: 0 },
                                    width: media.width || 320,
                                    height: media.height || (type === CanvasNodeType.Audio ? 120 : 240),
                                    metadata: { content, storageKey: media.storageKey, naturalWidth: media.width, naturalHeight: media.height, durationMs: media.durationMs, bytes: media.bytes, mimeType: media.mimeType },
                                };
                                const result = await ensureCanvasNodeAsset({ canvasId: importedProjectId, domainProjectId, node, source: "canvas-upload" });
                                assetId = result.assetId;
                                assetIdByStorageKey.set(media.storageKey, assetId);
                            }
                            clips.push({ ...clip, directMedia: { ...media, assetId } });
                        }
                        remappedTimeline = { ...remappedTimeline, clips };
                    }
                    updateProject(importedProjectId, { nodes: remappedNodes, timeline: remappedTimeline });

                    await Promise.all(
                        (item.drawingDocuments || []).map((document) => {
                            const previewFile = document.previewPath ? zip.get(document.previewPath) : undefined;
                            const preview = previewFile && !previewFile.type ? previewFile.slice(0, previewFile.size, "image/png") : previewFile;
                            const renderFile = document.generationRender?.path ? zip.get(document.generationRender.path) : undefined;
                            const renderBlob = renderFile && !renderFile.type ? renderFile.slice(0, renderFile.size, document.generationRender?.mimeType || "image/png") : renderFile;
                            const render =
                                renderBlob && document.generationRender
                                    ? ({
                                          blob: renderBlob,
                                          pageId: document.generationRender.pageId,
                                          width: document.generationRender.width,
                                          height: document.generationRender.height,
                                          mimeType: document.generationRender.mimeType,
                                          background: document.generationRender.background,
                                      } satisfies CanvasDrawingRenderDraft)
                                    : undefined;
                            const engine = document.engine || "tldraw";
                            return saveCanvasDrawing(
                                importedProjectId,
                                document.drawingId,
                                engine,
                                document.snapshot,
                                {
                                    version: 2,
                                    engine,
                                    snapshot: document.snapshot,
                                    revision: Math.max(0, document.revision - 1),
                                    updatedAt: document.updatedAt,
                                    shapeCount: document.shapeCount,
                                    pageCount: document.pageCount,
                                },
                                preview,
                                render,
                            );
                        }),
                    );

                    useSyncProgressStore.getState().setProjectProgress(importedProjectId, {
                        phase: "saving",
                        message: remoteSyncEnabled ? translateStudio("studioCopy.sc4c81e5fa89c") : translateStudio("studioCopy.sc19b70f0cd98"),
                    });
                    await flushCanvasStorePersistence();
                    if (remoteSyncEnabled) {
                        try {
                            await saveRemoteUserDataNow(importedProjectId);
                        } catch (syncError) {
                            remoteSyncWarning ||= syncError;
                            scheduleRemoteUserDataSync();
                            console.warn(translateStudio("studioCopy.sa3d05cf318a6"), syncError);
                        }
                    }
                } catch (error) {
                    useSyncProgressStore.getState().setProjectProgress(importedProjectId, {
                        phase: "error",
                        message: error instanceof Error ? error.message : translateStudio("studioCopy.s4285ff20d1fe"),
                    });
                    throw error;
                } finally {
                    if (!remoteSyncEnabled) useSyncProgressStore.getState().setProjectProgress(importedProjectId, null);
                }
            }

            await flushCanvasStorePersistence();
            if (remoteSyncWarning) {
                message.warning(translateStudio("studioCopy.s1f51dbdb127c", { p0: data.projects.length }));
            } else {
                message.success(remoteSyncEnabled ? translateStudio("studioCopy.s63d2755b8475", { p0: data.projects.length }) : translateStudio("studioCopy.s768bd01d6a93", { p0: data.projects.length }));
            }
        } catch (error) {
            hideLoading();
            console.error(translateStudio("studioCopy.s49532de57377"), error);
            message.error(error instanceof Error ? translateStudio("studioCopy.s3587619260d4", { p0: error.message }) : translateStudio("studioCopy.s0656fe2e4a5a"));
        } finally {
            if (inputRef.current) inputRef.current.value = "";
        }
    };

    useEffect(() => {
        if (!hydrated || !sessionHydrated || (userId && !libraryQuery.isSuccess) || autoOpenRef.current || (mode !== "new" && mode !== "recent" && mode !== "handoff")) return;
        autoOpenRef.current = true;
        if (mode === "recent" && projects[0]?.id) {
            enterProject(projects[0].id);
            return;
        }
        const id = useCanvasStore.getState().createDraftProject(translateStudio("studioCopy.s9a9ef835c835", { p0: projects.length + 1 }));
        enterProject(id);
    }, [hydrated, message, mode, projects, sessionHydrated, userId, libraryQuery.isSuccess]);

    if (hydrated && !libraryQuery.isError && (mode === "new" || mode === "recent" || mode === "handoff"))
        return <main className="flex h-full items-center justify-center bg-background text-sm text-stone-500">{translateStudio("studioCopy.s9c8c0ca306bc")}</main>;

    return (
        <WorkspacePage className="studio-collection-page">
            <div className="studio-band">
                <PageHeader
                    title={translate("studio.canvasTitle")}
                    description={translate("studio.canvasDescription")}
                    meta={<span className="app-projects-header-meta">{totalProjects}</span>}
                    actions={
                        <div className="collection-header-actions">
                            <Button type="primary" disabled={!hydrated} icon={<Plus />} onClick={createAndEnter}>
                                {translate("studio.newCanvas")}
                            </Button>
                            <Button disabled={!hydrated} icon={<FileUp />} onClick={() => inputRef.current?.click()}>
                                {translateStudio("studioCopy.s576d81bb0631")}
                            </Button>
                        </div>
                    }
                />

                <CollectionToolbar
                    label={translateStudio("studioCopy.s2e2eb96bf557")}
                    active={Boolean(keyword || projectFilter !== "all" || sort !== "updated")}
                    onReset={() => {
                        setKeyword("");
                        setProjectFilter("all");
                        setSort("updated");
                    }}
                    trailing={
                        <Button type="text" icon={<History />} onClick={() => setHistoryOpen(true)}>
                            {translateStudio("studioCopy.s2ce4a863ba2a")}
                        </Button>
                    }
                >
                    <ListSearchInput value={keyword} placeholder={translate("studio.searchCanvas")} aria-label={translate("studio.searchCanvas")} onValueChange={setKeyword} />
                    {!workspaceTeamId && (
                        <Dropdown trigger={["click"]} placement="bottomLeft" menu={{ items: projectFilterItems, selectedKeys: [projectFilter], onClick: ({ key }) => setProjectFilter(String(key)) }}>
                            <Button icon={<SlidersHorizontal />} aria-label={translateStudio("studioCopy.sba37fafb7ae8")}>
                                {projectFilterLabel}
                            </Button>
                        </Dropdown>
                    )}
                    <Dropdown trigger={["click"]} placement="bottomLeft" menu={{ items: sortItems, selectedKeys: [sort], onClick: ({ key }) => setSort(key as typeof sort) }}>
                        <Button icon={sort === "updated" ? <Clock3 /> : sort === "name" ? <ArrowDownAZ /> : <ListFilter />} aria-label={translateStudio("studioCopy.s591cd6962ff9")}>
                            {sortLabel}
                        </Button>
                    </Dropdown>
                </CollectionToolbar>
            </div>

            <div className="collection-content">
                {selectedIds.length ? (
                    <div className="collection-selection-bar">
                        <strong className="mr-auto font-medium">
                            {translateStudio("studioCopy.s7ecf1cde6486")}
                            {selectedIds.length}
                            {translateStudio("studioCopy.s9ba786e74627")}
                        </strong>
                        {!workspaceTeamId && (
                            <Button
                                size="small"
                                disabled={!hydrated || projectQuery.isLoading}
                                onClick={() => {
                                    setAssociationProjectId(selectedProjects[0]?.projectId || "");
                                    setAssociationOpen(true);
                                }}
                            >
                                {translateStudio("studioCopy.sc255cb1023f0")}
                            </Button>
                        )}
                        {selectedProjects.some((project) => project.projectId) ? (
                            <Button
                                size="small"
                                disabled={!hydrated}
                                onClick={() => {
                                    setAssociationProjectId("");
                                    void associateSelected("");
                                }}
                            >
                                {translateStudio("studioCopy.s3ac3d26f81a1")}
                            </Button>
                        ) : null}
                        <Button size="small" disabled={!hydrated} icon={<Download className="size-3.5" />} onClick={() => void exportSelected()}>
                            {translateStudio("studioCopy.s76420433f22d")}
                        </Button>
                        <Button size="small" danger disabled={!hydrated} onClick={() => setDeleteIds(selectedIds)}>
                            {translateStudio("studioCopy.s2f9daa828907")}
                        </Button>
                    </div>
                ) : null}

                {userId && libraryQuery.isError && !hasRenderableProjects ? (
                    <WorkspaceErrorState
                        compact
                        title={translateStudio("studioCopy.s81d676783c04")}
                        description={libraryQuery.error instanceof Error ? libraryQuery.error.message : translateStudio("studioCopy.s6d33ef026eed")}
                        actionLabel={translateStudio("studioCopy.sb8784c8dd563")}
                        onRetry={() => void libraryQuery.refetch()}
                    />
                ) : !hydrated || (userId && libraryQuery.isPending && !hasRenderableProjects) ? (
                    <WorkspaceLoadingState label={translateStudio("studioCopy.s3aa35e1f85b5")} detail={translateStudio("studioCopy.sf2ae14e4ab22")} />
                ) : visibleProjects.length ? (
                    <>
                        <CollectionGrid className={`canvas-collection-grid${libraryQuery.isFetching && !libraryQuery.isPlaceholderData ? " is-stale" : ""}`}>
                            {visibleProjects.map((project) => (
                                <CanvasFolderCard
                                    key={project.id}
                                    project={project}
                                    projectName={project.projectId ? projectNames.get(project.projectId) || translateStudio("studioCopy.s909bc0aaec4f") : undefined}
                                    onClick={() => enterProject(project.id)}
                                    onPrefetch={preloadProject}
                                    opening={openingProjectId === project.id}
                                />
                            ))}
                        </CollectionGrid>
                        {libraryQuery.isError ? (
                            <p role="status" className="mt-3 text-center text-xs text-foreground/55">
                                {libraryQuery.error instanceof Error ? libraryQuery.error.message : translateStudio("studioCopy.sba2ee39a76e7")}
                            </p>
                        ) : null}
                    </>
                ) : keyword || projectFilter !== "all" ? (
                    <WorkspaceNoResultsState
                        icon="canvas"
                        query={keyword}
                        onClear={() => {
                            setKeyword("");
                            setProjectFilter("all");
                        }}
                    />
                ) : (
                    <WorkspaceState
                        icon="canvas"
                        title={translateStudio("studioCopy.s27f610f0a59f")}
                        description={translateStudio("studioCopy.s44d9a8b0299b")}
                        action={
                            <Button type="primary" icon={<Plus />} disabled={!hydrated} title={hydrated ? undefined : translateStudio("studioCopy.s1863dcf687a9")} onClick={createAndEnter}>
                                {translateStudio("studioCopy.s37a11f07f5c8")}
                            </Button>
                        }
                    />
                )}
                {/* 无限滚动哨兵：只在加载中显示安静的 spinner、失败时给重试；全部加载后不再输出总数文案。 */}
                {hydrated && visibleProjects.length && (hasMore || libraryQuery.isFetchNextPageError) ? (
                    <div ref={loadMoreRef} className="library-load-more" aria-live="polite" aria-busy={libraryQuery.isFetchingNextPage}>
                        {libraryQuery.isFetchNextPageError ? (
                            <Button onClick={() => void libraryQuery.fetchNextPage()}>{translateStudio("studioCopy.s030fa62eb150")}</Button>
                        ) : libraryQuery.isFetchingNextPage ? (
                            <LoaderCircle className="size-4 animate-spin" role="img" aria-label={translateStudio("studioCopy.s0ba697b7d57c")} />
                        ) : null}
                    </div>
                ) : null}
            </div>

            <input ref={inputRef} type="file" accept="application/zip,.zip" className="hidden" onChange={(event) => void importCanvas(event.target.files?.[0])} />
            <Modal
                title={translateStudio("studioCopy.sc255cb1023f0")}
                open={associationOpen}
                okText={translateStudio("studioCopy.s1288af0f1bf5")}
                cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                okButtonProps={{ disabled: !associationProjectId, loading: projectQuery.isFetching }}
                onCancel={() => setAssociationOpen(false)}
                onOk={() => void associateSelected()}
            >
                <p className="mb-3 text-sm text-foreground/60">{translateStudio("studioCopy.s7d7109d381c7")}</p>
                <Select
                    className="w-full"
                    value={associationProjectId || undefined}
                    placeholder={translateStudio("studioCopy.s682279bfae23")}
                    options={(projectQuery.data?.projects || []).map((item) => ({ label: item.project.name, value: item.project.id }))}
                    onChange={setAssociationProjectId}
                />
            </Modal>
            <CanvasHistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
            {deleteDialogOpen ? (
                <Suspense fallback={null}>
                    <CanvasDeleteProjectsDialog />
                </Suspense>
            ) : null}
        </WorkspacePage>
    );
}
