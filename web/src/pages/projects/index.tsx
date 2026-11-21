import { translate as translateStudio } from "@/i18n";
import { useDeferredValue, useEffect, useRef, useState, type DragEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Dropdown } from "antd";
import { BookOpenText, ClipboardPaste, Clapperboard, ExternalLink, FileUp, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { ListSearchInput } from "@/components/ui/base/list-search-input";
import { Link, useNavigate } from "react-router";

import { CollectionToolbar } from "@/components/layout/collection-toolbar";
import { PageHeader, PaginationBar, WorkspacePage } from "@/components/layout/workspace-page";
import { WorkspaceErrorState, WorkspaceLoadingState, WorkspaceNoResultsState } from "@/components/layout/workspace-state";
import { deleteDrama, listDramas, type DramaListItem, type DramaStatus } from "@/services/api/drama";

import { formatCredits, MediaThumb, STATUS_LABEL } from "./drama-shared";
import { progressFillStyle } from "@/lib/progress-fill";
import { dramaSummaryQuery } from "@/lib/drama/drama-summary-query";
import { preloadWorkspaceRoute } from "@/lib/workspace-route-modules";
import { RelativeTime } from "@/components/ui/product/relative-time";
import "./drama.css";
import { translate } from "@/i18n";

const PAGE_SIZES = [24, 48, 96];
const PIPELINE = ["chapters", "characters", "episodes", "generate", "assemble"];
const STATUS_FILTERS: Array<{ value: DramaStatus | "all"; label: string }> = [
    { value: "all", label: translateStudio("studioCopy.s5c55a67935af") },
    { value: "running", label: translateStudio("studioCopy.s3af7842f0a65") },
    { value: "paused", label: translateStudio("studioCopy.seb0c326b60ae") },
    { value: "completed", label: translateStudio("studioCopy.sf28461bb49c8") },
    { value: "draft", label: translateStudio("studioCopy.sf6e0d6919f8e") },
];
const ACCEPT = ".txt,.md,.markdown,text/plain,text/markdown";

export default function DramaListPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { message, modal } = App.useApp();
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const [keyword, setKeyword] = useState("");
    const [status, setStatus] = useState<DramaStatus | "all">("all");
    const [dragging, setDragging] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);
    const search = useDeferredValue(keyword.trim());
    useEffect(() => setPage(1), [search, status, pageSize]);

    const query = useQuery({
        queryKey: ["dramas", { page, pageSize, search, status }],
        queryFn: ({ signal }) => listDramas({ page, pageSize, q: search || undefined, status: status === "all" ? undefined : status }, signal),
        placeholderData: keepPreviousData,
        refetchInterval: (state) => (state.state.data?.items.some((item) => item.status === "running") ? 8_000 : false),
    });
    const remove = useMutation({
        mutationFn: deleteDrama,
        onSuccess: () => {
            message.success(translateStudio("studioCopy.sf53a0f76ecbc"));
            void queryClient.invalidateQueries({ queryKey: ["dramas"] });
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sc228558cf257")),
    });
    const data = query.data;
    const counts = data?.statusCounts || {};
    const total = counts.all ?? 0;
    const filtered = Boolean(search || status !== "all");
    const openFile = (file: File) => navigate("/projects/new", { state: { file } });
    const confirmDelete = (item: DramaListItem) => {
        modal.confirm({
            title: translateStudio("studioCopy.sfd93e908c8b2", { p0: item.project.name }),
            content: translateStudio("studioCopy.sbfdc1be766a6"),
            okText: translateStudio("studioCopy.s2f9daa828907"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            centered: true,
            onOk: () => remove.mutateAsync(item.project.id),
        });
    };
    // 整页都能拖入小说：列表页不再单独放一块上传区占位置。
    const dragProps = {
        onDragOver: (event: DragEvent) => {
            if (event.dataTransfer.types.includes("Files")) {
                event.preventDefault();
                setDragging(true);
            }
        },
        onDragLeave: (event: DragEvent) => {
            if (event.currentTarget === event.target) setDragging(false);
        },
        onDrop: (event: DragEvent) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) openFile(file);
        },
    };

    if (query.isLoading)
        return (
            <WorkspacePage className="studio-collection-page">
                <WorkspaceLoadingState label={translateStudio("studioCopy.sa9ca39c897ae")} />
            </WorkspacePage>
        );
    if (query.isError && !data)
        return (
            <WorkspacePage className="studio-collection-page">
                <WorkspaceErrorState description={translateStudio("studioCopy.s94ff097a9a7b")} onRetry={() => void query.refetch()} />
            </WorkspacePage>
        );

    const actions = (
        <div className="collection-header-actions">
            <Button icon={<ClipboardPaste />} onClick={() => navigate("/projects/new?paste=1")}>
                {translateStudio("studioCopy.sc6c4089137f0")}
            </Button>
            <Button type="primary" icon={<Plus />} onClick={() => fileRef.current?.click()}>
                {translateStudio("studioCopy.s8c06a100ff4d")}
            </Button>
        </div>
    );

    return (
        <WorkspacePage className="studio-collection-page drama-library">
            <div className="drama-root" {...dragProps}>
                <div className="studio-band">
                    <PageHeader title={translate("studio.dramaTitle")} description={translate("studio.dramaDescription")} meta={<span className="app-projects-header-meta">{total}</span>} actions={total ? actions : undefined} />
                    {total ? (
                        <CollectionToolbar
                            label={translateStudio("studioCopy.scfc4ad779472")}
                            active={filtered}
                            onReset={() => {
                                setKeyword("");
                                setStatus("all");
                            }}
                        >
                            <ListSearchInput value={keyword} placeholder={translateStudio("studioCopy.sb9e093dc2ea4")} aria-label={translateStudio("studioCopy.sb9e093dc2ea4")} onValueChange={setKeyword} />
                            <div className="drama-library-status" role="radiogroup" aria-label={translateStudio("studioCopy.sdf92cab4c6f3")}>
                                {STATUS_FILTERS.map((item) => {
                                    const count = item.value === "all" ? total : counts[item.value] || 0;
                                    if (item.value !== "all" && !count && status !== item.value) return null;
                                    return (
                                        <button key={item.value} type="button" role="radio" aria-checked={status === item.value} className={`drama-library-status-item is-${item.value}`} onClick={() => setStatus(item.value)}>
                                            {item.value !== "all" ? <span className="drama-dot" /> : null}
                                            {item.label}
                                            <b>{count}</b>
                                        </button>
                                    );
                                })}
                            </div>
                        </CollectionToolbar>
                    ) : null}
                </div>

                {!total ? (
                    <UploadHero onPick={() => fileRef.current?.click()} onPaste={() => navigate("/projects/new?paste=1")} />
                ) : data?.items.length ? (
                    <>
                        <div className={`drama-library-grid ${query.isPlaceholderData ? "is-stale" : ""}`}>
                            {data.items.map((item) => (
                                <DramaCard key={item.project.id} item={item} onDelete={() => confirmDelete(item)} />
                            ))}
                        </div>
                        <PaginationBar
                            current={page}
                            pageSize={pageSize}
                            total={data.total}
                            itemLabel={translateStudio("studioCopy.s1ecd10d4a775")}
                            pageSizeOptions={PAGE_SIZES}
                            onChange={(next, size) => {
                                setPage(next);
                                setPageSize(size);
                            }}
                        />
                    </>
                ) : (
                    <WorkspaceNoResultsState
                        icon="projects"
                        query={keyword}
                        description={translateStudio("studioCopy.sa092b3a0d54b")}
                        onClear={() => {
                            setKeyword("");
                            setStatus("all");
                        }}
                    />
                )}

                {dragging ? (
                    <div className="drama-library-drop" aria-hidden>
                        <div>
                            <FileUp className="size-8" />
                            <strong>{translateStudio("studioCopy.se585766440b7")}</strong>
                            <span>{translateStudio("studioCopy.s3586a9f5b5cc")}</span>
                        </div>
                    </div>
                ) : null}
                <input
                    ref={fileRef}
                    type="file"
                    accept={ACCEPT}
                    className="hidden"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) openFile(file);
                        event.target.value = "";
                    }}
                />
            </div>
        </WorkspacePage>
    );
}

/** 还没有作品时的上传引导；有作品后整页都可拖入，不再常驻占位。 */
function UploadHero({ onPick, onPaste }: { onPick: () => void; onPaste: () => void }) {
    return (
        <div className="drama-drop drama-library-hero">
            <span className="drama-drop-icon">
                <BookOpenText className="size-7" />
            </span>
            <h2>{translate("studio.dropNovel")}</h2>
            <p>{translate("studio.novelHelp")}</p>
            <div className="flex flex-wrap justify-center gap-2">
                <Button type="primary" size="large" icon={<FileUp className="size-4" />} onClick={onPick}>
                    {translate("studio.pickNovel")}
                </Button>
                <Button size="large" icon={<ClipboardPaste className="size-4" />} onClick={onPaste}>
                    {translate("studio.pasteNovel")}
                </Button>
            </div>
            <div className="drama-drop-steps">
                {PIPELINE.map((step, index) => (
                    <span key={step}>
                        <b>{index + 1}</b>
                        {translate(`studio.${step}`)}
                    </span>
                ))}
            </div>
        </div>
    );
}

function DramaCover({ item }: { item: DramaListItem }) {
    const covers = (item.coverResourceIds?.length ? item.coverResourceIds : item.coverResourceId ? [item.coverResourceId] : []).slice(0, 4);
    if (!covers.length) {
        return (
            <div className="drama-library-cover is-empty">
                <span className="drama-library-glyph">{item.project.name.slice(0, 1)}</span>
                <Clapperboard className="drama-library-empty-icon" />
            </div>
        );
    }
    return (
        <div className={`drama-library-cover is-${covers.length}`}>
            {covers.map((id) => (
                <span key={id}>
                    <MediaThumb resourceId={id} alt="" />
                </span>
            ))}
        </div>
    );
}

function DramaCard({ item, onDelete }: { item: DramaListItem; onDelete: () => void }) {
    const queryClient = useQueryClient();
    const progress = item.episodeCount ? Math.round((item.doneCount / item.episodeCount) * 100) : 0;
    const needsAction = item.status === "paused" && Boolean(item.pauseReason);
    // 保存了创建页表单的草稿回到创建页继续编辑，其余进入制作台。
    const href = item.hasDraftForm ? `/projects/new?draft=${encodeURIComponent(item.project.id)}` : `/projects/${item.project.id}`;
    const preload = () => {
        preloadWorkspaceRoute(href);
        if (!item.hasDraftForm) void queryClient.prefetchQuery(dramaSummaryQuery(item.project.id));
    };
    const stage = item.episodeCount
        ? translateStudio("studioCopy.se354bd231736", { p0: item.doneCount, p1: item.episodeCount })
        : item.status === "running"
          ? translateStudio("studioCopy.se68e6a4f9adc")
          : item.status === "draft"
            ? translateStudio("studioCopy.s541e6553303b")
            : translateStudio("studioCopy.s415d703a9ea3");
    return (
        <article className={`drama-library-card is-${item.status}`}>
            <Link to={href} viewTransition onPointerEnter={preload} onFocus={preload} onPointerDown={preload} className="drama-library-open" aria-label={translateStudio("studioCopy.s3a02791b53c7", { p0: item.project.name })}>
                <DramaCover item={item} />
                <span className={`drama-chip drama-library-badge is-${needsAction ? "paused" : item.status}`}>
                    <span className="drama-dot" />
                    {needsAction ? translateStudio("studioCopy.sb7e3e715f18b") : STATUS_LABEL[item.status]}
                </span>
                <div className="drama-library-body">
                    <h3 title={item.project.name}>{item.project.name}</h3>
                    <div className="drama-library-meta">
                        {item.styleName ? <span>{item.styleName}</span> : null}
                        <span>{item.aspectRatio}</span>
                        <RelativeTime value={item.updatedAt || item.project.updatedAt} />
                    </div>
                    <div className="drama-library-progress">
                        <span className="drama-library-progress-bar">
                            <span style={progressFillStyle(Math.max(progress, item.episodeCount && progress === 0 ? 2 : progress))} />
                        </span>
                        <span className="drama-library-progress-text">
                            <b>{stage}</b>
                            {item.spentMicrocredits ? (
                                <span>
                                    {formatCredits(item.spentMicrocredits)}
                                    {translateStudio("studioCopy.s10939f548645")}
                                </span>
                            ) : null}
                        </span>
                    </div>
                    {needsAction ? (
                        <p className="drama-library-alert" title={item.pauseReason}>
                            {item.pauseReason}
                        </p>
                    ) : null}
                </div>
            </Link>
            <div className="drama-library-menu">
                <Dropdown
                    trigger={["click"]}
                    placement="bottomRight"
                    menu={{
                        items: [
                            {
                                key: "open",
                                icon: <ExternalLink className="size-3.5" />,
                                label: (
                                    <Link to={href} viewTransition onPointerEnter={preload} onFocus={preload} onPointerDown={preload}>
                                        {item.hasDraftForm ? translateStudio("studioCopy.s9d0eedd99d2b") : translateStudio("studioCopy.s876671b61230")}
                                    </Link>
                                ),
                            },
                            { type: "divider" },
                            { key: "delete", danger: true, icon: <Trash2 className="size-3.5" />, label: translateStudio("studioCopy.s2c305fc46b46"), onClick: onDelete },
                        ],
                    }}
                >
                    <button type="button" className="product-icon-button" aria-label={translateStudio("studioCopy.s2a5effb86dbc", { p0: item.project.name })}>
                        <MoreHorizontal />
                    </button>
                </Dropdown>
            </div>
        </article>
    );
}
