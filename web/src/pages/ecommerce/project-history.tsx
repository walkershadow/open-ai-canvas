import { translate as translateStudio } from "@/i18n";
import { App, Modal } from "antd";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, FolderOpen, Images, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppModal } from "@/components/ui/product/app-modal";
import { deleteEcommerceProjects, listEcommerceProjectPage, projectDraft, projectPlan, type EcommerceProject } from "@/services/api/ecommerce";
import { parseBackendGenerationResult } from "@/services/api/generation-task";
import { resourceStorageKey, resolveResourceVariantUrl } from "@/services/api/resources";
import type { GenerationTask } from "@/services/api/task-center";

const statusLabels: Record<string, string> = {
    draft: translateStudio("studioCopy.s2a2fd29bd27a"),
    planning: translateStudio("studioCopy.sb2696acb4b1a"),
    awaiting_confirmation: translateStudio("studioCopy.sa8b0bd9c65f7"),
    running: translateStudio("studioCopy.s969ef41f7e5b"),
    queued: translateStudio("studioCopy.sd6f766f2adf5"),
    partial_success: translateStudio("studioCopy.s1bd16b45b478"),
    completed: translateStudio("studioCopy.sf28461bb49c8"),
    failed: translateStudio("studioCopy.s470f92db3d64"),
    cancelled: translateStudio("studioCopy.sa37778f17c5f"),
};

export function ecommerceHistoryCovers(project: EcommerceProject, tasks: Record<string, GenerationTask>): string[] {
    // Archived rounds are not embedded in the project row; the server sends a
    // bounded set of their task IDs so covers still work without reading history.
    const taskIds = [...new Set([...(project.coverTaskIds || []), ...(projectPlan(project)?.images || []).map((image) => image.taskId).filter((id): id is string => Boolean(id))])];
    const generated = taskIds.flatMap((taskId) => {
        const task = tasks[taskId];
        if (task?.status !== "succeeded") return [];
        let output;
        try {
            output = parseBackendGenerationResult(task).images?.[0];
        } catch {
            /* A completed task may expose only its persisted preview. */
        }
        const src = output?.storageKey ? resolveResourceVariantUrl(output.storageKey, "thumbnail") : task.previewKind !== "video" ? task.previewUrl || output?.dataUrl : undefined;
        return src ? [src] : [];
    });
    const references = projectDraft(project).references;
    const product = Array.isArray(references) ? references.find((reference) => reference.role === "primary" && reference.resourceId) : undefined;
    return [...new Set([...generated, ...(product ? [resolveResourceVariantUrl(resourceStorageKey(product.resourceId), "thumbnail")] : [])])];
}

function ProjectCard({
    project,
    tasks,
    active,
    index,
    selecting,
    selected,
    disabled,
    onOpen,
    onSelect,
    onDelete,
}: {
    project: EcommerceProject;
    tasks: Record<string, GenerationTask>;
    active: boolean;
    index: number;
    selecting: boolean;
    selected: boolean;
    disabled: boolean;
    onOpen: (project: EcommerceProject) => void;
    onSelect: (id: string) => void;
    onDelete: (project: EcommerceProject) => void;
}) {
    const [failed, setFailed] = useState<string[]>([]);
    const candidates = useMemo(() => ecommerceHistoryCovers(project, tasks), [project, tasks]);
    const cover = candidates.find((candidate) => !failed.includes(candidate));
    const title = project.name?.trim() || projectDraft(project).productName?.trim() || translateStudio("studioCopy.s54e0d8e8d65e");
    const date = new Date(project.updatedAt);
    const updated = Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" });
    return (
        <div className={`ecommerce-project-tile${selecting ? " is-selecting" : ""}`}>
            <button
                type="button"
                className="ecommerce-project-card"
                style={{ animationDelay: `${Math.min(index, 11) * 32}ms` }}
                aria-current={active ? "true" : undefined}
                aria-pressed={selecting ? selected : undefined}
                aria-label={
                    selecting
                        ? translateStudio("studioCopy.sd7f9bb0f4ca0", { p0: selected ? translateStudio("studioCopy.s74966e20df2e") : translateStudio("studioCopy.sc11330b85234"), p1: title })
                        : translateStudio("studioCopy.s91bad368c879", { p0: title })
                }
                disabled={disabled}
                onClick={() => (selecting ? onSelect(project.id) : onOpen(project))}
            >
                <span className="ecommerce-project-cover">
                    {cover ? (
                        <img src={cover} alt={translateStudio("studioCopy.s8a9e2eefabf5", { p0: title })} loading="lazy" decoding="async" onError={() => setFailed((values) => [...values, cover])} />
                    ) : (
                        <span className="ecommerce-project-cover-empty">
                            <Images size={27} strokeWidth={1.5} />
                            <span>{candidates.length ? translateStudio("studioCopy.scf9029feede1") : translateStudio("studioCopy.s74c1cf5d718a")}</span>
                        </span>
                    )}
                </span>
                <span className="ecommerce-project-card-body">
                    <span className="ecommerce-project-title" title={title}>
                        {title}
                    </span>
                    <span className="ecommerce-project-meta">
                        <span className={`ecommerce-project-status ecommerce-project-status-${project.status}`}>{statusLabels[project.status] || translateStudio("studioCopy.s1bd91a7d0c53")}</span>
                        {updated ? (
                            <time dateTime={project.updatedAt} title={date.toLocaleString("zh-CN")}>
                                {updated}
                            </time>
                        ) : null}
                    </span>
                </span>
                {selecting ? (
                    <span className="ecommerce-project-check" aria-hidden="true">
                        {selected ? <Check size={15} strokeWidth={2.6} /> : null}
                    </span>
                ) : (
                    <ArrowUpRight className="ecommerce-project-open-icon" size={17} aria-hidden="true" />
                )}
            </button>
            {!selecting ? (
                <button type="button" className="ecommerce-project-delete" aria-label={translateStudio("studioCopy.s450e0ad4d14d", { p0: title })} title={translateStudio("studioCopy.sf6dc6a110d09")} disabled={disabled} onClick={() => onDelete(project)}>
                    <Trash2 size={15} strokeWidth={1.8} />
                </button>
            ) : null}
        </div>
    );
}

type DeleteTarget = { kind: "one" | "selected" | "all"; ids: string[]; count: number; name?: string };

export function EcommerceProjectHistory({
    open,
    tasks,
    activeProjectId,
    deletionDisabled = false,
    onClose,
    onOpen,
    onDeleted,
}: {
    open: boolean;
    tasks: Record<string, GenerationTask>;
    activeProjectId?: string;
    deletionDisabled?: boolean;
    onClose: () => void;
    onOpen: (project: EcommerceProject) => void;
    onDeleted: (ids: string[], all: boolean) => void;
}) {
    const { message } = App.useApp();
    const [projects, setProjects] = useState<EcommerceProject[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState<20 | 50 | 100>(20);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);
    const [selecting, setSelecting] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(() => new Set());
    const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
    const [deleting, setDeleting] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));

    useEffect(() => {
        if (!open) {
            setSelecting(false);
            setSelected(new Set());
            setDeleteTarget(null);
        }
    }, [open]);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setLoading(true);
        setError("");
        void listEcommerceProjectPage(page, pageSize)
            .then((result) => {
                if (cancelled) return;
                setProjects(result.projects || []);
                setTotal(result.total || 0);
                if (scrollRef.current) scrollRef.current.scrollTop = 0;
                if (result.total > 0 && page > Math.ceil(result.total / pageSize)) setPage(Math.ceil(result.total / pageSize));
            })
            .catch((cause) => {
                if (!cancelled) setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.sf304ae050447"));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, page, pageSize, retry]);

    const first = total ? (page - 1) * pageSize + 1 : 0;
    const last = Math.min(page * pageSize, total);
    const pages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => Math.max(1, Math.min(page - 2, pageCount - 4)) + index);
    const pageSelected = projects.length > 0 && projects.every((project) => selected.has(project.id));
    const toggleSelected = (id: string) =>
        setSelected((current) => {
            const next = new Set(current);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    const togglePage = () =>
        setSelected((current) => {
            const next = new Set(current);
            for (const project of projects) {
                if (pageSelected) next.delete(project.id);
                else next.add(project.id);
            }
            return next;
        });
    const confirmDelete = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        try {
            const all = deleteTarget.kind === "all";
            const result = await deleteEcommerceProjects({ ...(all ? { all: true } : { ids: deleteTarget.ids }), expectedTotal: deleteTarget.count });
            onDeleted(deleteTarget.ids, all);
            setDeleteTarget(null);
            setSelected(new Set());
            setSelecting(false);
            setRetry((value) => value + 1);
            message.success(translateStudio("studioCopy.s82599a6adfc3", { p0: result.deleted }));
        } catch (cause) {
            setDeleteTarget(null);
            setRetry((value) => value + 1);
            message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.sb576310441a5"));
        } finally {
            setDeleting(false);
        }
    };
    return (
        <AppModal
            flush
            open={open}
            onCancel={() => {
                if (!deleting) onClose();
            }}
            footer={null}
            title={null}
            closable={false}
            centered
            width="min(1120px, calc(100vw - 32px))"
            rootClassName="ecommerce-history-root"
            className="ecommerce-history-modal"
            transitionName="ecommerce-history-motion"
            maskTransitionName="ecommerce-history-mask"
            aria-label={translateStudio("studioCopy.s96f17ac431a8")}
        >
            <section className="ecommerce-history" aria-label={translateStudio("studioCopy.sa74bc790efe9")}>
                <header className="ecommerce-history-heading">
                    <div className="ecommerce-history-emblem">
                        <FolderOpen size={23} strokeWidth={1.55} />
                    </div>
                    <div className="ecommerce-history-heading-copy">
                        <span>COMMERCE / PROJECT LIBRARY</span>
                        <h2>{translateStudio("studioCopy.sa74bc790efe9")}</h2>
                        <p>{translateStudio("studioCopy.s039a654ed00d")}</p>
                    </div>
                    <button type="button" className="ecommerce-history-close" aria-label={translateStudio("studioCopy.s211de1220a6c")} disabled={deleting} onClick={onClose}>
                        <X size={19} />
                    </button>
                </header>
                <div className="ecommerce-history-controls">
                    <div className="ecommerce-history-actions">
                        <span className="ecommerce-history-count">
                            <strong>{total}</strong> {translateStudio("studioCopy.s5e7e88508a09")}
                        </span>
                        {total > 0 ? (
                            <button
                                type="button"
                                className={`ecommerce-history-action${selecting ? " is-active" : ""}`}
                                disabled={loading || deleting || deletionDisabled}
                                onClick={() => {
                                    setSelecting((value) => !value);
                                    setSelected(new Set());
                                }}
                            >
                                {selecting ? translateStudio("studioCopy.s08b5788a41a8") : translateStudio("studioCopy.s04e9e1b949ac")}
                            </button>
                        ) : null}
                        {selecting ? (
                            <>
                                <span className="ecommerce-history-selected">
                                    {translateStudio("studioCopy.s7ecf1cde6486")} {selected.size}
                                </span>
                                <button type="button" className="ecommerce-history-action" disabled={loading || deleting || !projects.length} onClick={togglePage}>
                                    {pageSelected ? translateStudio("studioCopy.s4379693cbf2f") : translateStudio("studioCopy.s4cabaad3579b")}
                                </button>
                                <button type="button" className="ecommerce-history-action ecommerce-history-danger" disabled={deleting || !selected.size} onClick={() => setDeleteTarget({ kind: "selected", ids: [...selected], count: selected.size })}>
                                    {translateStudio("studioCopy.s435bf8a234fd")}
                                </button>
                            </>
                        ) : null}
                    </div>
                    <div className="ecommerce-history-actions">
                        <label className="ecommerce-history-page-size">
                            {translateStudio("studioCopy.s3be014d77813")}{" "}
                            <select
                                aria-label={translateStudio("studioCopy.s26f341c1a309")}
                                value={pageSize}
                                disabled={loading || deleting}
                                onChange={(event) => {
                                    setPageSize(Number(event.target.value) as 20 | 50 | 100);
                                    setPage(1);
                                }}
                            >
                                <option value={20}>20</option>
                                <option value={50}>50</option>
                                <option value={100}>100</option>
                            </select>{" "}
                            {translateStudio("studioCopy.s3a116815bc9d")}
                        </label>
                        {total > 0 ? (
                            <button type="button" className="ecommerce-history-action ecommerce-history-danger" disabled={loading || deleting || deletionDisabled} onClick={() => setDeleteTarget({ kind: "all", ids: [], count: total })}>
                                {translateStudio("studioCopy.sc1d9d09298bb")}
                            </button>
                        ) : null}
                    </div>
                </div>
                <div ref={scrollRef} className="ecommerce-history-scroll" data-canvas-wheel-scroll>
                    {loading ? (
                        <div className="ecommerce-history-message" role="status">
                            <span className="ecommerce-history-loader" />
                            {translateStudio("studioCopy.s510ee21c7a5a")}
                        </div>
                    ) : error ? (
                        <div className="ecommerce-history-message" role="alert">
                            <strong>{translateStudio("studioCopy.sb6dad97986bc")}</strong>
                            <span>{error}</span>
                            <button type="button" onClick={() => setRetry((value) => value + 1)}>
                                {translateStudio("studioCopy.s7bdd5ce1e298")}
                            </button>
                        </div>
                    ) : projects.length ? (
                        <div className="ecommerce-history-list">
                            {projects.map((project, index) => (
                                <ProjectCard
                                    key={project.id}
                                    project={project}
                                    tasks={tasks}
                                    active={project.id === activeProjectId}
                                    index={index}
                                    selecting={selecting}
                                    selected={selected.has(project.id)}
                                    disabled={deleting || deletionDisabled}
                                    onOpen={onOpen}
                                    onSelect={toggleSelected}
                                    onDelete={(item) => setDeleteTarget({ kind: "one", ids: [item.id], count: 1, name: item.name?.trim() || translateStudio("studioCopy.s54e0d8e8d65e") })}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="ecommerce-history-message">
                            <FolderOpen size={32} strokeWidth={1.3} />
                            <strong>{translateStudio("studioCopy.s385ddda451af")}</strong>
                            <span>{translateStudio("studioCopy.s549e944dc0a5")}</span>
                        </div>
                    )}
                </div>
                <footer className="ecommerce-history-footer">
                    <span>
                        {translateStudio("studioCopy.s4e1449e7d5e5")} {first}–{last} / {total}
                        {selecting && selected.size ? translateStudio("studioCopy.s60918b12f106", { p0: selected.size }) : ""}
                    </span>
                    <nav className="ecommerce-history-pagination" aria-label={translateStudio("studioCopy.s66cc26ecc47b")}>
                        <button type="button" aria-label={translateStudio("studioCopy.sc9b9ae7a6144")} disabled={page <= 1 || loading || deleting} onClick={() => setPage((value) => value - 1)}>
                            <ChevronLeft size={17} />
                        </button>
                        {pages.map((number) => (
                            <button key={number} type="button" aria-label={translateStudio("studioCopy.s0ddceb71ad3c", { p0: number })} aria-current={page === number ? "page" : undefined} disabled={loading || deleting} onClick={() => setPage(number)}>
                                {number}
                            </button>
                        ))}
                        <button type="button" aria-label={translateStudio("studioCopy.s8a8542f69648")} disabled={page >= pageCount || loading || deleting} onClick={() => setPage((value) => value + 1)}>
                            <ChevronRight size={17} />
                        </button>
                    </nav>
                </footer>
            </section>
            <Modal
                className="ecommerce-delete-confirm"
                open={Boolean(deleteTarget)}
                title={deleteTarget?.kind === "all" ? translateStudio("studioCopy.s1e1fa5236fda") : deleteTarget?.kind === "one" ? translateStudio("studioCopy.s70ee599f5e21") : translateStudio("studioCopy.sac1877c27c61", { p0: deleteTarget?.count || 0 })}
                centered
                okText={deleting ? translateStudio("studioCopy.s4fd4f40094d4") : translateStudio("studioCopy.sa3ea3c17b401")}
                okButtonProps={{ danger: true, loading: deleting }}
                cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                cancelButtonProps={{ disabled: deleting }}
                closable={!deleting}
                mask={{ closable: !deleting }}
                keyboard={!deleting}
                onOk={() => void confirmDelete()}
                onCancel={() => {
                    if (!deleting) setDeleteTarget(null);
                }}
            >
                <p>
                    {deleteTarget?.kind === "all"
                        ? translateStudio("studioCopy.s6380e85d0d25", { p0: deleteTarget.count })
                        : deleteTarget?.kind === "one"
                          ? translateStudio("studioCopy.sfa0c40524cb8", { p0: deleteTarget.name })
                          : translateStudio("studioCopy.s24393201f0bd", { p0: deleteTarget?.count || 0 })}
                </p>
                <p>{translateStudio("studioCopy.s2b48ab3883f8")}</p>
            </Modal>
        </AppModal>
    );
}
