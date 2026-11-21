import { translate as translateStudio } from "@/i18n";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { App, Button, Dropdown } from "antd";
import { ArrowLeft, Brush, CheckCheck, Clapperboard, FileDown, FileUp, Film, Inbox, Package, Pause, Pencil, Play, ScrollText, Settings2, UsersRound } from "lucide-react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";

import { WorkspacePage } from "@/components/layout/workspace-page";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import { WorkspaceErrorState, WorkspaceLoadingState } from "@/components/layout/workspace-state";
import {
    approveDramaEpisode,
    composeDramaEpisode,
    deleteDramaShot,
    generateDramaSegments,
    insertDramaShot,
    pauseDrama,
    reprocessDramaSegmentVideo,
    regenerateDramaCast,
    releaseDramaMedia,
    rescriptDramaEpisode,
    retryFailedDrama,
    startDrama,
    updateDramaSegment,
    updateDramaSegmentReferences,
    writeDramaSegmentPrompts,
    updateDramaShot,
    type DramaEpisodeRow,
    formatDramaInboxCount,
    type DramaInboxItem,
    type DramaJob,
    type DramaModelChoice,
    type DramaSegment,
    type DramaShot,
    type DramaShotPatch,
} from "@/services/api/drama";

import { formatCount, formatDuration, sourceFormatOf, StagePips, STAGE_LABEL, STATUS_LABEL } from "./drama-shared";
import { CastPanel, InboxPanel, SettingsPanel } from "./studio/panels";
import { EpisodeDeleteModal } from "./studio/episode-delete-modal";
import { EpisodeRail } from "./studio/episode-rail";
import { EpisodeRenameModal } from "./studio/episode-rename-modal";
import { AddEpisodeModal, type EpisodePlacement } from "./studio/episode-source";
import { StudioOpening } from "./studio/studio-opening";
import { FinalView } from "./studio/final-view";
import { StudioGenesis } from "./studio/genesis";
import { SegmentDialog } from "./studio/segment-dialog";
import { QueueBar } from "./studio/queue-bar";
import { ScriptView } from "./studio/script-view";
import { Storyboard, type EpisodeEmpty } from "./studio/storyboard";
import { ProjectAssetAudit } from "./studio/project-asset-audit";
import { isTypingTarget, useDramaCast, useDramaEpisode, useDramaInvalidate, useDramaSummary, useOpenDramaCanvas } from "./studio/use-studio";
import { progressFillStyle } from "@/lib/progress-fill";
import { agentPageContextKey, type AgentPageContext } from "@/lib/agent-page-context";
import { useGlobalAgentStore } from "@/stores/use-global-agent-store";
import "./drama.css";

type Tab = "board" | "script" | "final";
type StudioView = "production" | "cast" | "inbox" | "settings";

const AssetImportModal = lazy(() => import("./studio/asset-transfer").then((module) => ({ default: module.AssetImportModal })));
const AssetPackageModal = lazy(() => import("./studio/asset-transfer").then((module) => ({ default: module.AssetPackageModal })));
const ChapterPickerModal = lazy(() => import("./studio/chapter-picker").then((module) => ({ default: module.ChapterPickerModal })));

// 提示条在单行里会截断说明，正文同时放进悬停提示。
const AWAITING_MEDIA_BANNER = {
    title: translateStudio("studioCopy.s5590cf532f00"),
    text: translateStudio("studioCopy.s8cf04a4fb9d0"),
};

export default function DramaStudioPage() {
    const { projectId = "", episodeId: routeEpisodeId = "" } = useParams();
    const navigate = useNavigate();
    const { message, modal } = App.useApp();
    const [searchParams, setSearchParams] = useSearchParams();
    const tab = (["board", "script", "final"].includes(searchParams.get("tab") || "") ? searchParams.get("tab") : "board") as Tab;
    const shotParam = searchParams.get("shot") || "";
    const view = (["cast", "inbox", "settings"].includes(searchParams.get("view") || "") ? searchParams.get("view") : "production") as StudioView;
    const castFocus = searchParams.get("cast") || "";
    const assetView = searchParams.get("assets") === "episodes" ? "episodes" : "library";
    const [renaming, setRenaming] = useState<DramaEpisodeRow | null>(null);
    const [adding, setAdding] = useState(false);
    // 有值时“添加一集”弹窗插到这一集前后，否则追加到末尾。
    const [placement, setPlacement] = useState<EpisodePlacement>();
    const [deleting, setDeleting] = useState<DramaEpisodeRow | null>(null);
    const [pickingChapters, setPickingChapters] = useState(false);
    const [assetDialog, setAssetDialog] = useState<"export" | "import" | null>(null);
    // 窄屏只显示一栏：集列表与制作区用分段切换（宽屏两栏并排，不受影响）。
    const [mobilePane, setMobilePane] = useState<"episodes" | "production">("production");
    const invalidate = useDramaInvalidate(projectId);

    const summaryQuery = useDramaSummary(projectId);
    const summary = summaryQuery.data;
    const canvas = useOpenDramaCanvas(summary);
    const episodes = summary?.episodes || [];
    const episodeId = episodes.some((episode) => episode.id === routeEpisodeId) ? routeEpisodeId : (episodes.find((episode) => episode.stage === "review") || episodes.find((episode) => episode.stage !== "done") || episodes[0])?.id || "";
    const episodeRow = episodes.find((episode) => episode.id === episodeId);
    const awaitingCount = episodes.filter((episode) => episode.awaitingMedia).length;
    const running = summary?.production.status === "running";
    const episodeQuery = useDramaEpisode(projectId, episodeId, Boolean(running || (summary?.jobCounts.running || 0) > 0));
    const detail = episodeQuery.data?.episode.id === episodeId ? episodeQuery.data : undefined;
    const castQuery = useDramaCast(projectId, summary);
    const { cast, byId: castById } = castQuery;
    const shots = useMemo(() => detail?.shots || [], [detail]);
    const currentShot = shots.find((shot) => shot.id === shotParam);

    // 短剧制作台向全局小影助手发布当前页面的资源身份。正文始终由服务端读取，
    // 页面只冻结项目、集和镜头 ID，避免助手拿到切页前的旧脚本继续写入。
    const pageContext = useMemo<AgentPageContext | null>(() => {
        if (!projectId || !episodeId) return null;
        return { kind: "drama", projectId, episodeId, ...(currentShot ? { shotId: currentShot.id } : {}) };
    }, [currentShot, episodeId, projectId]);
    useEffect(() => {
        const store = useGlobalAgentStore.getState();
        if (!pageContext) {
            if (store.page?.context.projectId === projectId) store.setPage(null);
            return;
        }
        store.setPage({
            context: pageContext,
            label: translateStudio("studioCopy.s6517ac3cf38f", { p0: episodeRow?.number || "—", p1: currentShot ? translateStudio("studioCopy.s40d93864f7d2", { p0: currentShot.position + 1 }) : "" }),
        });
        const publishedKey = agentPageContextKey(pageContext);
        return () => {
            const current = useGlobalAgentStore.getState().page?.context;
            if (agentPageContextKey(current) === publishedKey) useGlobalAgentStore.getState().setPage(null);
        };
    }, [currentShot, episodeRow?.number, episodeId, pageContext, projectId]);

    const setParams = useCallback(
        (patch: Record<string, string | null>) => {
            const next = new URLSearchParams(searchParams);
            for (const [key, value] of Object.entries(patch)) {
                if (value) next.set(key, value);
                else next.delete(key);
            }
            setSearchParams(next, { replace: true });
        },
        [searchParams, setSearchParams],
    );
    const discussShot = useCallback(
        (shot: DramaShot) => {
            const context: AgentPageContext = { kind: "drama", projectId, episodeId, shotId: shot.id };
            useGlobalAgentStore.getState().setPage({ context, label: translateStudio("studioCopy.s7db42ca32143", { p0: episodeRow?.number || "—", p1: shot.position + 1 }) });
            setParams({ tab: "script", shot: shot.id, segment: null });
            useGlobalAgentStore.getState().requestPrefill({
                text: translateStudio("studioCopy.sdbb0a5562983", { p0: projectId, p1: episodeId, p2: shot.id }),
                displayText: translateStudio("studioCopy.sca04e0431c36", { p0: shot.position + 1 }),
            });
        },
        [episodeId, episodeRow?.number, projectId, setParams],
    );
    const selectEpisode = useCallback(
        (id: string) => {
            navigate({ pathname: `/projects/${projectId}/e/${id}`, search: tab === "board" ? "" : `?tab=${tab}` });
        },
        [navigate, projectId, tab],
    );
    const segmentParam = searchParams.get("segment");
    const openSegmentIndex = segmentParam !== null && /^\d+$/.test(segmentParam) ? Number(segmentParam) : undefined;
    // 剧情段弹窗的打开状态放在地址里，刷新或从待处理跳转都能直接回到同一段、同一镜头。
    const openSegment = useCallback((index: number | null, shotId?: string) => setParams({ segment: index === null ? null : String(index), shot: index === null ? null : shotId || null }), [setParams]);
    const openView = useCallback((next: StudioView, extra: Record<string, string | null> = {}) => setParams({ view: next === "production" ? null : next, cast: null, ...extra }), [setParams]);

    // [ / ] 切换上一集 / 下一集。
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
            if (event.key !== "[" && event.key !== "]") return;
            const index = episodes.findIndex((episode) => episode.id === episodeId);
            const next = episodes[index + (event.key === "]" ? 1 : -1)];
            if (next) selectEpisode(next.id);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [episodeId, episodes, selectEpisode]);

    const errorMessage = (error: unknown, fallback: string) => message.error(error instanceof Error ? error.message : fallback);
    const toggleRun = useMutation({
        mutationFn: () => (running ? pauseDrama(projectId) : startDrama(projectId)),
        onSuccess: () => {
            invalidate(episodeId);
            message.success(running ? translateStudio("studioCopy.sc18dbd76a4c4") : translateStudio("studioCopy.s000c29ef3ac7"));
        },
        onError: (error) => errorMessage(error, translateStudio("library.tasks.page.actionFailed")),
    });
    const patchShot = useMutation({
        mutationFn: ({ shot, patch }: { shot: DramaShot; patch: DramaShotPatch }) => updateDramaShot(projectId, shot.id, patch),
        onSuccess: () => {
            invalidate(episodeId);
            message.success(translateStudio("studioCopy.s25286eaa4453"));
        },
        onError: (error) => errorMessage(error, translateStudio("account.settings.memory.saveFailed")),
    });
    const insertShot = useMutation({
        mutationFn: ({ shot, position }: { shot: DramaShot; position: "before" | "after" }) => insertDramaShot(projectId, shot.id, position),
        onSuccess: ({ shot }) => {
            invalidate(episodeId);
            setParams({ shot: shot.id });
            message.success(translateStudio("studioCopy.sb4b8d5c7bca2"));
        },
        onError: (error) => errorMessage(error, translateStudio("studioCopy.s72677c936308")),
    });
    const removeShot = useMutation({
        mutationFn: (shot: DramaShot) => deleteDramaShot(projectId, shot.id),
        onSuccess: () => {
            invalidate(episodeId);
            setParams({ shot: null });
            message.success(translateStudio("studioCopy.s76c41e817f75"));
        },
        onError: (error) => errorMessage(error, translateStudio("studioCopy.sc228558cf257")),
    });
    const saveSegment = useMutation({
        mutationFn: ({ segment, override }: { segment: DramaSegment; override: string }) => updateDramaSegment(projectId, episodeId, segment.index, override),
        onSuccess: async (_, { override }) => {
            await invalidate(episodeId);
            message.success(override ? translateStudio("studioCopy.sa3c99723b608") : translateStudio("studioCopy.s5878e42bbd84"));
        },
        onError: (error) => {
            errorMessage(error, translateStudio("account.settings.memory.saveFailed"));
        },
    });
    const saveReferences = useMutation({
        mutationFn: ({ segment, patch }: { segment: DramaSegment; patch: Parameters<typeof updateDramaSegmentReferences>[3] }) => updateDramaSegmentReferences(projectId, episodeId, segment.index, patch),
        onSuccess: async () => {
            // 二级菜单支持连续添加；等服务端选择刷新后再允许下一次修改。
            await invalidate(episodeId);
            message.success(translateStudio("studioCopy.s94931582a8ba"));
        },
        onError: (error) => errorMessage(error, translateStudio("account.settings.memory.saveFailed")),
    });
    const writeSegment = useMutation({
        mutationFn: (indexes: number[]) => writeDramaSegmentPrompts(projectId, episodeId, indexes),
        onSuccess: (result) => {
            invalidate(episodeId);
            message.success(translateStudio("studioCopy.s37fa39a558b0", { p0: result.queued }));
        },
        onError: (error) => errorMessage(error, translateStudio("library.tasks.page.actionFailed")),
    });
    const approve = useMutation({
        mutationFn: () => approveDramaEpisode(projectId, episodeId),
        onSuccess: () => {
            invalidate(episodeId);
            message.success(episodeRow?.number === 1 && summary?.production.settings.reviewMode === "sample" ? translateStudio("studioCopy.s9b89fd709429") : translateStudio("studioCopy.s2b16aad724e5"));
        },
        onError: (error) => errorMessage(error, translateStudio("library.tasks.page.actionFailed")),
    });
    const generateSegments = useMutation({
        mutationFn: ({ segments, videoModel }: { segments: number[]; videoModel?: DramaModelChoice }) => generateDramaSegments(projectId, episodeId, segments, videoModel),
        onSuccess: (result, { segments }) => {
            invalidate(episodeId);
            const label = segments.length > 1 ? translateStudio("studioCopy.seaa30b22a370", { p0: segments.length }) : translateStudio("studioCopy.sfd3c19b92e94", { p0: segments[0] + 1 });
            message.success(translateStudio("studioCopy.s234e7d66c4e9", { p0: label, p1: result.queued }));
        },
        onError: (error) => errorMessage(error, translateStudio("studioCopy.s470f92db3d64")),
    });
    const reprocessSegment = useMutation({
        mutationFn: (segmentIndex: number) => reprocessDramaSegmentVideo(projectId, episodeId, segmentIndex),
        onSuccess: (_, segmentIndex) => {
            invalidate(episodeId);
            message.success(translateStudio("studioCopy.s44aa2c166d7c", { p0: segmentIndex + 1 }));
        },
        onError: (error) => {
            invalidate(episodeId);
            errorMessage(error, translateStudio("studioCopy.s060a5612d3fe"));
        },
    });
    const rescript = useMutation({
        mutationFn: () => rescriptDramaEpisode(projectId, episodeId),
        onSuccess: () => {
            invalidate(episodeId);
            setParams({ shot: null, segment: null });
            message.success(running ? translateStudio("studioCopy.sa60222297eb2") : translateStudio("studioCopy.s78c397c6bd7f"));
        },
        // 剧本已重置但恢复制作被拒（如预算或模型不可用）时，也要刷新到真实状态。
        onError: (error) => {
            invalidate(episodeId);
            errorMessage(error, translateStudio("library.tasks.page.actionFailed"));
        },
    });
    const composeFinal = useMutation({
        mutationFn: () => composeDramaEpisode(projectId, episodeId),
        onSuccess: () => {
            invalidate(episodeId);
            message.success(translateStudio("studioCopy.sf512111507e7"));
        },
        onError: (error) => {
            invalidate(episodeId);
            errorMessage(error, translateStudio("studioCopy.s73c1e4259be6"));
        },
    });
    const retry = useMutation({
        mutationFn: () => retryFailedDrama(projectId),
        onSuccess: (result) => {
            invalidate(episodeId);
            message.success(translateStudio("studioCopy.se5c415229bac", { p0: result.segments + result.casts }));
        },
        onError: (error) => errorMessage(error, translateStudio("studioCopy.s26a6430a8d7a")),
    });
    // 收件箱按组重试：设定重做参考图（不连带剧情段），剧情段失败统一重新排队。
    const [retryingGroup, setRetryingGroup] = useState("");
    const retryGroup = useMutation({
        mutationFn: async ({ items }: { key: string; items: DramaInboxItem[] }) => {
            const castIds = items.filter((item) => item.kind === "cast_failed" && item.castId).map((item) => item.castId!);
            await Promise.all(castIds.map((id) => regenerateDramaCast(projectId, id, false)));
            if (items.some((item) => item.kind === "segment_failed")) await retryFailedDrama(projectId);
            return items.length;
        },
        onMutate: ({ key }) => setRetryingGroup(key),
        onSettled: () => setRetryingGroup(""),
        onSuccess: (count) => {
            invalidate(episodeId);
            message.success(translateStudio("studioCopy.se5c415229bac", { p0: count }));
        },
        onError: (error) => errorMessage(error, translateStudio("studioCopy.s26a6430a8d7a")),
    });
    // 手动模式：先看剧本、设定与段提示词，确认后再逐集或全部开始生成参考图与段视频。
    const release = useMutation({
        mutationFn: ({ target, episodeIds }: { target: "assets" | "episodes" | "all"; episodeIds?: string[] }) => releaseDramaMedia(projectId, target, episodeIds),
        onSuccess: (_, { target }) => {
            invalidate(episodeId);
            message.success(target === "assets" ? translateStudio("studioCopy.s0b024666cc11") : target === "all" ? translateStudio("studioCopy.sfc61679f4d36") : translateStudio("studioCopy.s912754eea9e1"));
        },
        onError: (error) => errorMessage(error, translateStudio("library.tasks.page.actionFailed")),
    });
    const confirmReleaseAll = () =>
        modal.confirm({
            title: translateStudio("studioCopy.sf9b515dd82b4", { p0: awaitingCount }),
            content: translateStudio("studioCopy.s23dc11b0b846"),
            okText: translateStudio("studioCopy.se618bd0a0f8e"),
            cancelText: translateStudio("studioCopy.sd8bd7eda6680"),
            centered: true,
            onOk: () => release.mutateAsync({ target: "all" }),
        });
    const busy = approve.isPending || rescript.isPending || generateSegments.isPending || release.isPending || patchShot.isPending || insertShot.isPending || removeShot.isPending || saveReferences.isPending || saveSegment.isPending;

    const openInbox = (item: DramaInboxItem) => {
        if (item.castId) {
            openView("cast", { cast: item.castId, assets: null });
            return;
        }
        if (item.kind === "paused") {
            openView("settings");
            return;
        }
        if (item.episodeId) navigate({ pathname: `/projects/${projectId}/e/${item.episodeId}`, search: item.kind === "segment_failed" ? `?segment=${item.segmentIndex}` : "" });
    };
    const jumpToJob = (job: DramaJob) => {
        if (job.episodeId) navigate({ pathname: `/projects/${projectId}/e/${job.episodeId}`, search: "" });
    };

    // 直接打开草稿的制作台地址时回到创建页，草稿参数都在那里编辑。
    if (summary?.production.hasDraftForm) return <Navigate to={`/projects/new?draft=${encodeURIComponent(summary.project.id)}`} replace />;
    if (summaryQuery.isLoading) return <StudioOpening />;
    if (summaryQuery.isError || !summary)
        return (
            <WorkspacePage>
                <WorkspaceErrorState title={translateStudio("studioCopy.sa3fb9d6ca86d")} description={translateStudio("studioCopy.sd497819dbe69")} actionLabel={translateStudio("studioCopy.s8788e9474888")} onRetry={() => navigate("/projects")} />
            </WorkspacePage>
        );

    const { production } = summary;
    const runLabel = running ? translateStudio("canvasA.outbox.pause") : production.status === "draft" ? translateStudio("studioCopy.sf83f64d120f7") : translateStudio("studioCopy.s435090558c77");
    const doneEpisodes = episodes.filter((episode) => episode.stage === "done" && !episode.finalStale).length;
    const progress = episodes.length ? doneEpisodes / episodes.length : 0;
    const aspectRatio = production.settings.aspectRatio;
    const sampleReview = production.settings.reviewMode === "sample" && !production.sampleApproved && detail?.episode.number === 1 && detail.episode.stage === "done" && !detail.episode.finalStale;
    const reviewing = sampleReview || (production.settings.reviewMode === "every" && detail?.episode.stage === "review");
    const reviewBanner = sampleReview ? { title: translateStudio("studioCopy.sef65437fc29b"), text: translateStudio("studioCopy.s1f352a4392d7") } : { title: translateStudio("studioCopy.s368d22095311"), text: translateStudio("studioCopy.sb2c16661ed82") };
    // 手动模式下流水线可能在“运行”却无事可做：明确告诉用户在等他放行。
    const waitingForMedia = awaitingCount > 0 && !(summary.jobCounts.running || summary.jobCounts.queued) && production.status === "running";
    // 本集还没有镜头时按真实状态说明：失败、暂停、未开始、排队都不能显示成“正在编写”。
    const episodeEmpty: EpisodeEmpty = detail?.episode.error
        ? {
              title: translateStudio("studioCopy.s26db2085e2c6"),
              text: translateStudio("studioCopy.s5a3144aa43bb"),
              active: false,
              action: (
                  <Button type="primary" loading={rescript.isPending} onClick={() => rescript.mutate()}>
                      {translateStudio("studioCopy.sbc2922519bc0")}
                  </Button>
              ),
          }
        : production.status === "paused"
          ? {
                title: translateStudio("studioCopy.s0e96249bedf7"),
                text: translateStudio("studioCopy.sbaf63ec51123"),
                active: false,
                action: (
                    <Button type="primary" icon={<Play className="size-4" />} loading={toggleRun.isPending} onClick={() => toggleRun.mutate()}>
                        {translateStudio("studioCopy.s435090558c77")}
                    </Button>
                ),
            }
          : production.status === "draft"
            ? { title: translateStudio("studioCopy.s41e6a3319302"), text: translateStudio("studioCopy.s44861858449b"), active: false }
            : detail?.episode.stage === "queued"
              ? { title: translateStudio("studioCopy.s98828b393880"), text: translateStudio("studioCopy.se8d45edc30e6"), active: false }
              : { title: translateStudio("studioCopy.s32263fe2078f"), text: translateStudio("studioCopy.sc3286d7964f2"), active: true };
    const sampleWaiting = production.settings.reviewMode === "sample" && !production.sampleApproved && episodeRow && episodeRow.number !== 1 && ["prompts", "review", "video"].includes(episodeRow.stage);

    return (
        <WorkspacePage className="!overflow-hidden" fluid scroll={false}>
            <div className="drama-root drama-studio">
                <header className="drama-topbar">
                    <Link to="/projects" viewTransition className="product-icon-button" aria-label={translateStudio("studioCopy.s8788e9474888")}>
                        <ArrowLeft className="size-4" />
                    </Link>
                    <div className="drama-topbar-title">
                        <h1 title={summary.project.name}>{summary.project.name}</h1>
                        {waitingForMedia ? (
                            <span className="drama-chip is-ready">
                                <span className="drama-dot" />
                                {translateStudio("studioCopy.sfcdd0f7f9d99")}
                            </span>
                        ) : (
                            <span className={`drama-chip is-${production.status}`}>
                                <span className="drama-dot" />
                                {STATUS_LABEL[production.status]}
                            </span>
                        )}
                    </div>
                    {episodes.length ? (
                        <div className="drama-topbar-progress">
                            <span className="drama-meter" aria-label={translateStudio("studioCopy.s85dad2d0b289", { p0: Math.round(progress * 100) })}>
                                <span style={progressFillStyle(Math.max(progress * 100, 2))} />
                            </span>
                            <span>
                                {doneEpisodes}/{episodes.length}
                                {translateStudio("studioCopy.sd314a62017e0")}
                                {production.planDone ? "" : translateStudio("studioCopy.s3b0c4ff28daf")}
                            </span>
                            <span>
                                · {formatCount(production.chapterCount)}
                                {translateStudio("studioCopy.s7d221e98846f")}
                            </span>
                        </div>
                    ) : null}
                    <nav className="drama-nav" aria-label={translateStudio("studioCopy.sea27380990ae")}>
                        <button type="button" className="drama-nav-item" aria-current={view === "production" ? "page" : undefined} onClick={() => openView("production")}>
                            <Clapperboard className="size-4" />
                            {translateStudio("studioCopy.sda2dadcd3ff9")}
                        </button>
                        <button type="button" className="drama-nav-item" aria-current={view === "cast" ? "page" : undefined} onClick={() => openView("cast")}>
                            <UsersRound className="size-4" />
                            {translateStudio("studioCopy.s2897ecd9f194")}
                        </button>
                        <button type="button" className="drama-nav-item" aria-current={view === "inbox" ? "page" : undefined} onClick={() => openView("inbox")}>
                            <Inbox className="size-4" />
                            {translateStudio("create.historySync.unresolved")}
                            {(summary.inboxCount ?? summary.inbox.length) ? <span className="drama-nav-count is-alert">{formatDramaInboxCount(summary.inboxCount ?? summary.inbox.length)}</span> : null}
                        </button>
                        <button type="button" className="drama-nav-item" aria-current={view === "settings" ? "page" : undefined} onClick={() => openView("settings")}>
                            <Settings2 className="size-4" />
                            {translateStudio("nav.tools.settings")}
                        </button>
                    </nav>
                    {/* 窄屏只保留图标（全部生成保留集数），文字由 aria-label 与 title 提供。 */}
                    <div className="drama-topbar-actions">
                        <Dropdown
                            trigger={["click"]}
                            placement="bottomRight"
                            menu={{
                                items: [
                                    { key: "export", icon: <FileDown className="size-3.5" />, label: translateStudio("studioCopy.s3907aa22d2db"), onClick: () => setAssetDialog("export") },
                                    { key: "import", icon: <FileUp className="size-3.5" />, label: translateStudio("studioCopy.s9e6aa30769fa"), onClick: () => setAssetDialog("import") },
                                ],
                            }}
                        >
                            <Button icon={<Package className="size-4" />} aria-label={translateStudio("studioCopy.sf87ab6397a7c")} title={translateStudio("studioCopy.s00612c9ba157")}>
                                <span className="drama-topbar-action-label">{translateStudio("studioCopy.sf87ab6397a7c")}</span>
                            </Button>
                        </Dropdown>
                        <Button
                            icon={<Brush className="size-4" />}
                            loading={canvas.opening !== null}
                            onClick={() => void canvas.open(episodeRow?.stats.segments ? { kind: "episode", episodeId: episodeRow.id } : undefined)}
                            aria-label={translateStudio("studioCopy.s4fffdbcaea4f")}
                            title={translateStudio("studioCopy.s82e0ad58bce0")}
                        >
                            <span className="drama-topbar-action-label">{translateStudio("studioCopy.s4fffdbcaea4f")}</span>
                        </Button>
                        {awaitingCount ? (
                            <Button
                                icon={<Play className="size-4" />}
                                loading={release.isPending && release.variables?.target === "all"}
                                onClick={confirmReleaseAll}
                                aria-label={translateStudio("studioCopy.s03a2bd539481", { p0: awaitingCount })}
                                title={translateStudio("studioCopy.s03a2bd539481", { p0: awaitingCount })}
                            >
                                <span className="drama-topbar-action-label">{translateStudio("studioCopy.s61920c9e610b")}</span>
                                {awaitingCount}
                                {translateStudio("studioCopy.s5bbadd8f8c4f")}
                            </Button>
                        ) : null}
                        {production.status !== "completed" ? (
                            <Button type={running ? "default" : "primary"} icon={running ? <Pause className="size-4" /> : <Play className="size-4" />} loading={toggleRun.isPending} onClick={() => toggleRun.mutate()} aria-label={runLabel} title={runLabel}>
                                <span className="drama-topbar-action-label">{runLabel}</span>
                            </Button>
                        ) : null}
                    </div>
                </header>

                {view === "cast" ? (
                    <section className="drama-assets-workspace" aria-label={translateStudio("studioCopy.s2897ecd9f194")}>
                        <div className="drama-assets-workspace-head">
                            <SegmentedControl<"library" | "episodes">
                                ariaLabel={translateStudio("studioCopy.s74dae518774e")}
                                value={assetView}
                                onChange={(value) => setParams({ assets: value === "episodes" ? "episodes" : null, cast: null })}
                                options={[
                                    { label: translateStudio("studioCopy.sc5da57d69c77"), value: "library" },
                                    { label: translateStudio("studioCopy.s4f7c8b3a62f9"), value: "episodes" },
                                ]}
                            />
                            <span>{translateStudio("studioCopy.s1aab096d0b19")}</span>
                        </div>
                        {castQuery.isLoading ? (
                            <WorkspaceLoadingState label={translateStudio("studioCopy.s4a5d9844d9cc")} />
                        ) : castQuery.isError ? (
                            <WorkspaceErrorState title={translateStudio("studioCopy.s7298bd65a931")} description={translateStudio("studioCopy.s356aedbd4167")} onRetry={() => void castQuery.refetch()} />
                        ) : assetView === "episodes" ? (
                            <ProjectAssetAudit
                                projectId={projectId}
                                episodes={episodes}
                                cast={cast}
                                activeEpisodeId={episodeId}
                                onOpenCast={(id) => setParams({ assets: null, cast: id })}
                                onOpenSegment={(id, index) => navigate({ pathname: `/projects/${projectId}/e/${id}`, search: `?segment=${index}` })}
                            />
                        ) : (
                            <CastPanel
                                projectId={projectId}
                                cast={cast}
                                ratios={{ character: production.settings.assets.characterRatio }}
                                focusId={castFocus}
                                retrying={retry.isPending}
                                assetsPending={production.settings.mediaMode === "manual" && !production.assetsReleased}
                                releasing={release.isPending && release.variables?.target === "assets"}
                                onReleaseAssets={() => release.mutate({ target: "assets" })}
                                onFocus={(id) => setParams({ cast: id })}
                                onRetry={() => retry.mutate()}
                                onChanged={() => invalidate(episodeId, { assetsChanged: true })}
                                onOpenCanvas={(castId) => void canvas.open({ kind: "cast", castId })}
                                canvasOpening={canvas.opening?.startsWith("cast:") ? canvas.opening.slice("cast:".length) : undefined}
                            />
                        )}
                    </section>
                ) : view === "inbox" ? (
                    <InboxPanel
                        items={summary.inbox}
                        failureCount={summary.inboxFailureCount ?? summary.inbox.filter((item) => item.severity === "error").length}
                        castById={castById}
                        retrying={retry.isPending}
                        retryingGroup={retryingGroup}
                        releasing={release.isPending}
                        onRetryAll={() => retry.mutate()}
                        onRetryGroup={(key, items) => retryGroup.mutate({ key, items })}
                        onOpen={openInbox}
                        onOpenSettings={() => openView("settings")}
                        onReleaseAll={confirmReleaseAll}
                    />
                ) : view === "settings" ? (
                    <SettingsPanel projectId={projectId} summary={summary} cast={cast} onChanged={() => invalidate(episodeId, { assetsChanged: true })} />
                ) : !episodes.length ? (
                    <StudioGenesis summary={summary} />
                ) : (
                    <div className={`drama-body is-inspector-hidden ${openSegmentIndex !== undefined ? "is-covered" : ""}`} data-mobile-pane={mobilePane}>
                        <div className="drama-mobile-tabs">
                            <SegmentedControl<"episodes" | "production">
                                block
                                size="sm"
                                ariaLabel={translateStudio("studioCopy.sd4af0e29edb9")}
                                value={mobilePane}
                                onChange={setMobilePane}
                                options={[
                                    { label: translateStudio("studioCopy.sd6df32b48adf", { p0: episodes.length }), value: "episodes" },
                                    { label: translateStudio("studioCopy.sda2dadcd3ff9"), value: "production" },
                                ]}
                            />
                        </div>
                        <EpisodeRail
                            episodes={episodes}
                            currentId={episodeId}
                            planning={!production.planDone}
                            reservedChapters={production.reservedChapterCount}
                            onSelect={(id) => {
                                selectEpisode(id);
                                setMobilePane("production");
                            }}
                            onAdd={() => {
                                setPlacement(undefined);
                                setAdding(true);
                            }}
                            onInsert={(episode, position) => {
                                setPlacement({ anchorId: episode.id, anchorNumber: episode.number, position });
                                setAdding(true);
                            }}
                            onRename={setRenaming}
                            onDelete={setDeleting}
                            onPickChapters={() => setPickingChapters(true)}
                        />
                        <main className="drama-main">
                            {episodeRow ? (
                                <div className="drama-ep-header">
                                    <div className="drama-ep-heading">
                                        <div className="drama-eyebrow">
                                            {translateStudio("studioCopy.saf50a0fe2a50")}
                                            {episodeRow.number}
                                            {translateStudio("studioCopy.s09d680a34617")}
                                            {STAGE_LABEL[episodeRow.stage]}
                                        </div>
                                        <h2 title={episodeRow.title}>
                                            {episodeRow.title}
                                            <button type="button" className="drama-title-edit" aria-label={translateStudio("studioCopy.sbd0163f3f004")} onClick={() => setRenaming(episodeRow)}>
                                                <Pencil className="size-3.5" />
                                            </button>
                                        </h2>
                                        <p>
                                            <span>
                                                {episodeRow.shotCount}
                                                {translateStudio("studioCopy.s601e41f3ade6")}
                                            </span>
                                            {episodeRow.durationMs ? <span>{formatDuration(episodeRow.durationMs)}</span> : null}
                                            <StagePips episode={episodeRow} size="md" />
                                        </p>
                                    </div>
                                    <div className="drama-tabs" role="tablist" aria-label={translateStudio("studioCopy.s1c5c06713870")}>
                                        <button type="button" role="tab" className="drama-tab" aria-selected={tab === "script"} onClick={() => setParams({ tab: "script" })}>
                                            <ScrollText className="size-3.5" />
                                            {translateStudio("studioCopy.s0f83503407ff")}
                                        </button>
                                        <button type="button" role="tab" className="drama-tab" aria-selected={tab === "board"} onClick={() => setParams({ tab: null })}>
                                            <Clapperboard className="size-3.5" />
                                            {translateStudio("account.welcome.chapters.shots.label")}
                                        </button>
                                        <button type="button" role="tab" className="drama-tab" aria-selected={tab === "final"} onClick={() => setParams({ tab: "final" })}>
                                            <Film className="size-3.5" />
                                            {translateStudio("studioCopy.sd3ab65e11416")}
                                        </button>
                                    </div>
                                    <Button
                                        size="small"
                                        icon={<Brush className="size-3.5" />}
                                        disabled={!episodeRow.stats.segments}
                                        loading={canvas.opening === `episode:${episodeRow.id}`}
                                        onClick={() => void canvas.open({ kind: "episode", episodeId: episodeRow.id })}
                                        title={episodeRow.stats.segments ? translateStudio("studioCopy.s4cf6c0db4a24") : translateStudio("studioCopy.s64d184dca9f4")}
                                    >
                                        {translateStudio("studioCopy.s6a68e5fc9ead")}
                                    </Button>
                                </div>
                            ) : null}
                            <div className="drama-banners">
                                {production.status === "paused" ? (
                                    <div className="drama-banner">
                                        <div className="drama-banner-text">
                                            <strong>{translateStudio("studioCopy.s2719c5ce5ad4")}</strong>
                                            <span title={production.pauseReason || undefined}>{production.pauseReason || translateStudio("studioCopy.s787aa1515294")}</span>
                                        </div>
                                        <Button size="small" type="primary" icon={<Play className="size-3.5" />} loading={toggleRun.isPending} onClick={() => toggleRun.mutate()}>
                                            {translateStudio("studioCopy.s435090558c77")}
                                        </Button>
                                    </div>
                                ) : null}
                                {episodeRow?.awaitingMedia ? (
                                    <div className="drama-banner is-ready">
                                        <Clapperboard className="size-5 shrink-0 text-[var(--workspace-accent)]" />
                                        <div className="drama-banner-text" title={`${AWAITING_MEDIA_BANNER.title}\n${AWAITING_MEDIA_BANNER.text}`}>
                                            <strong>{AWAITING_MEDIA_BANNER.title}</strong>
                                            <span>{AWAITING_MEDIA_BANNER.text}</span>
                                        </div>
                                        <div className="flex shrink-0 gap-2">
                                            {tab !== "script" ? <Button onClick={() => setParams({ tab: "script" })}>{translateStudio("studioCopy.s83bfe8f72135")}</Button> : null}
                                            <Button
                                                type="primary"
                                                icon={<Play className="size-4" />}
                                                loading={release.isPending && release.variables?.target === "episodes"}
                                                onClick={() => release.mutate({ target: "episodes", episodeIds: [episodeRow.id] })}
                                            >
                                                {translateStudio("studioCopy.sdd6f07b1153e")}
                                            </Button>
                                        </div>
                                    </div>
                                ) : null}
                                {reviewing ? (
                                    <div className="drama-banner is-info">
                                        <CheckCheck className="size-5 shrink-0 text-[var(--workspace-accent)]" />
                                        <div className="drama-banner-text" title={`${reviewBanner.title}\n${reviewBanner.text}`}>
                                            <strong>{reviewBanner.title}</strong>
                                            <span>{reviewBanner.text}</span>
                                        </div>
                                        <Button type="primary" loading={approve.isPending} onClick={() => approve.mutate()}>
                                            {sampleReview ? translateStudio("studioCopy.s9f4de94e8cff") : translateStudio("studioCopy.s4d41f608fa6c")}
                                        </Button>
                                    </div>
                                ) : null}
                                {sampleWaiting ? (
                                    <div className="drama-banner is-info">
                                        <div className="drama-banner-text">
                                            <strong>{translateStudio("studioCopy.s0f50203c0c05")}</strong>
                                            <span>{translateStudio("studioCopy.s268788604b41")}</span>
                                        </div>
                                        <Button size="small" onClick={() => selectEpisode(episodes[0].id)}>
                                            {translateStudio("studioCopy.s4151f893a74e")}
                                        </Button>
                                    </div>
                                ) : null}
                                {detail?.episode.error ? (
                                    <div className="drama-banner is-error">
                                        <div className="drama-banner-text">
                                            <strong>{translateStudio("studioCopy.sf85556bd5b3c")}</strong>
                                            <span>{detail.episode.error}</span>
                                        </div>
                                        <span className="text-[var(--fs-tiny)] text-foreground/50">{translateStudio("studioCopy.sfde964c276be")}</span>
                                    </div>
                                ) : null}
                            </div>
                            <div className="drama-scroll thin-scrollbar">
                                {!detail ? (
                                    <WorkspaceLoadingState label={translateStudio("studioCopy.s6b56261341c1")} rows={2} />
                                ) : tab === "board" ? (
                                    <Storyboard
                                        shots={shots}
                                        segments={detail.segments}
                                        aspectRatio={aspectRatio}
                                        castById={castById}
                                        defaultVideoModel={production.settings.models.video}
                                        videoResolution={production.settings.videoResolution}
                                        busy={busy}
                                        keyboardEnabled={openSegmentIndex === undefined && view === "production"}
                                        onOpen={openSegment}
                                        onGenerate={(segments, videoModel) => generateSegments.mutate({ segments, videoModel })}
                                        onReprocess={(index) => reprocessSegment.mutate(index)}
                                        reprocessing={reprocessSegment.isPending ? reprocessSegment.variables : undefined}
                                        onWritePrompts={(indexes) => writeSegment.mutate(indexes)}
                                        empty={episodeEmpty}
                                    />
                                ) : tab === "script" ? (
                                    <ScriptView
                                        projectId={projectId}
                                        detail={detail}
                                        storyboard={production.settings.storyboard}
                                        currentId={currentShot?.id || ""}
                                        busy={busy}
                                        onCurrent={(id) => setParams({ shot: id })}
                                        onRescript={() => rescript.mutate()}
                                        onPatchShot={(shot, patch) => patchShot.mutate({ shot, patch })}
                                        onInsertShot={(shot, position) => insertShot.mutate({ shot, position })}
                                        onDeleteShot={(shot) => removeShot.mutate(shot)}
                                        onDiscussShot={discussShot}
                                        onSourceSaved={(again) => {
                                            invalidate(episodeId);
                                            if (again) rescript.mutate();
                                        }}
                                        empty={episodeEmpty}
                                    />
                                ) : (
                                    <FinalView
                                        projectId={projectId}
                                        title={summary.project.name}
                                        detail={detail}
                                        aspectRatio={aspectRatio}
                                        onOpenSegment={(index) => setParams({ tab: null, segment: String(index), shot: null })}
                                        onCompose={() => composeFinal.mutate()}
                                        composing={composeFinal.isPending}
                                    />
                                )}
                            </div>
                        </main>
                        <SegmentDialog
                            detail={tab === "board" ? detail : undefined}
                            segmentIndex={openSegmentIndex}
                            shotId={currentShot?.id}
                            castById={castById}
                            aspectRatio={aspectRatio}
                            busy={busy}
                            writing={writeSegment.isPending}
                            onClose={() => openSegment(null)}
                            onNavigate={openSegment}
                            onPatchShot={(shot, patch) => patchShot.mutate({ shot, patch })}
                            onInsertShot={(shot, position) => insertShot.mutate({ shot, position })}
                            onDeleteShot={(shot) => removeShot.mutate(shot)}
                            onDiscussShot={discussShot}
                            onSavePrompt={(segment, override) => saveSegment.mutateAsync({ segment, override })}
                            onSaveReferences={(segment, patch) => saveReferences.mutateAsync({ segment, patch })}
                            onWritePrompt={(segment) => writeSegment.mutate([segment.index])}
                            onGenerate={(segment, videoModel) => generateSegments.mutate({ segments: [segment.index], videoModel })}
                            reprocessing={reprocessSegment.isPending}
                            onReprocess={(segment) => reprocessSegment.mutate(segment.index)}
                            defaultVideoModel={production.settings.models.video}
                            promptModel={production.settings.models.promptText || production.settings.models.text}
                            videoResolution={production.settings.videoResolution}
                            onOpenCast={(id) => openView("cast", { cast: id, assets: null, segment: null, shot: null })}
                            onOpenAssets={() => openView("cast", { assets: "episodes", segment: null, shot: null })}
                            onOpenCanvas={(segment, target) => void canvas.open({ kind: "segment", episodeId, segmentIndex: segment.index }, target)}
                            canvasOpening={Boolean(canvas.opening?.startsWith("segment:"))}
                        />
                    </div>
                )}

                <QueueBar projectId={projectId} summary={summary} retrying={retry.isPending} onRetry={() => retry.mutate()} onJump={jumpToJob} />
                <AddEpisodeModal
                    open={adding}
                    projectId={projectId}
                    nextNumber={placement ? placement.anchorNumber + (placement.position === "after" ? 1 : 0) : (episodes[episodes.length - 1]?.number || 0) + 1}
                    placement={placement}
                    defaultFormat={sourceFormatOf((placement ? episodes.find((episode) => episode.id === placement.anchorId) : episodes[episodes.length - 1])?.sourceFormat)}
                    blockedReason={production.planDone ? undefined : translateStudio("studioCopy.se20c1bda4ef1", { p0: placement ? translateStudio("studioCopy.s4268493cd34f") : translateStudio("studioCopy.sd91017c932b5") })}
                    onClose={() => setAdding(false)}
                    onAdded={(id) => {
                        setAdding(false);
                        invalidate(id, { renumbered: Boolean(placement) });
                        selectEpisode(id);
                    }}
                />
                {renaming ? <EpisodeRenameModal key={renaming.id} projectId={projectId} episode={renaming} onClose={() => setRenaming(null)} /> : null}
                <EpisodeDeleteModal
                    projectId={projectId}
                    episode={deleting}
                    blockedReason={!production.planDone ? translateStudio("studioCopy.s88b62416a83e") : episodes.length <= 1 ? translateStudio("studioCopy.s51d702b54295") : undefined}
                    onClose={() => setDeleting(null)}
                    onDeleted={(id) => {
                        setDeleting(null);
                        // 删掉当前集时停在原位置的下一集，没有下一集时回到上一集。
                        const index = episodes.findIndex((episode) => episode.id === id);
                        const neighbor = episodes[index + 1] || episodes[index - 1];
                        if (id === episodeId && neighbor) selectEpisode(neighbor.id);
                        invalidate(undefined, { renumbered: true, removedEpisodeId: id });
                    }}
                />
                <Suspense
                    fallback={
                        <span role="status" className="drama-dialog-loading">
                            {translateStudio("studioCopy.sb1302c8cda01")}
                        </span>
                    }
                >
                    {pickingChapters ? (
                        <ChapterPickerModal
                            open={pickingChapters}
                            projectId={projectId}
                            defaultPerEpisode={production.settings.chaptersPerEpisode || 1}
                            blockedReason={production.planDone ? undefined : translateStudio("studioCopy.s8992fa812e8a")}
                            onClose={() => setPickingChapters(false)}
                            onProduced={(ids) => {
                                setPickingChapters(false);
                                invalidate(ids[0]);
                                if (ids[0]) selectEpisode(ids[0]);
                            }}
                        />
                    ) : null}
                    {assetDialog === "export" ? <AssetPackageModal open projectId={projectId} episodes={episodes} onClose={() => setAssetDialog(null)} /> : null}
                    {assetDialog === "import" ? <AssetImportModal open projectId={projectId} onClose={() => setAssetDialog(null)} /> : null}
                </Suspense>
            </div>
        </WorkspacePage>
    );
}
