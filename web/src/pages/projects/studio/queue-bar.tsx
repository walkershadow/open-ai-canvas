import { translate as translateStudio } from "@/i18n";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "antd";
import { AlertCircle, ChevronDown, ChevronRight, ChevronUp, Loader2, RotateCcw } from "lucide-react";

import { listDramaJobs, type DramaJob, type DramaSummary } from "@/services/api/drama";

import { formatCredits } from "../drama-shared";
import { formatJobTime, JOB_KIND_LABEL, JobDetailModal, JobStatusIcon } from "./job-detail";
import { dramaKeys } from "./use-studio";

type JobFilter = "all" | "active" | "failed";

export function QueueBar({ projectId, summary, retrying, onRetry, onJump }: { projectId: string; summary: DramaSummary; retrying: boolean; onRetry: () => void; onJump: (job: DramaJob) => void }) {
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState<JobFilter>("all");
    const [detailJob, setDetailJob] = useState<DramaJob>();
    const { jobCounts, production } = summary;
    const failedItems = summary.inbox.filter((item) => item.kind === "segment_failed" || item.kind === "cast_failed" || item.kind === "episode_error").length;
    const jobsQuery = useQuery({ queryKey: dramaKeys.jobs(projectId), queryFn: ({ signal }) => listDramaJobs(projectId, 120, signal), enabled: open, refetchInterval: open ? 3_000 : false });
    const jobs = useMemo(
        () => (jobsQuery.data?.jobs || []).filter((job) => filter === "all" || (filter === "failed" ? job.status === "failed" || Boolean(job.error && job.status === "queued") : job.status === "running" || job.status === "queued")),
        [filter, jobsQuery.data],
    );
    const budget = production.budgetMicrocredits;
    const held = production.heldMicrocredits || 0;
    // 预算进度与后端预算判断同一口径：已扣费加未结算订单的冻结额。
    const committed = production.spentMicrocredits + held;
    const usage = budget ? Math.min(1, committed / budget) : 0;
    return (
        <div className="drama-queue">
            <div className="drama-queue-bar">
                <span className={`drama-queue-stat ${(jobCounts.running || 0) > 0 ? "is-run" : ""}`}>
                    {(jobCounts.running || 0) > 0 ? <Loader2 className="size-3.5 animate-spin" /> : <span className="drama-dot opacity-40" />}
                    {translateStudio("library.tasks.filter.active")}
                    <b>{jobCounts.running || 0}</b>
                </span>
                <span className="drama-queue-stat">
                    {translateStudio("studioCopy.s117c113c3b45")}
                    <b>{jobCounts.queued || 0}</b>
                </span>
                <span className="drama-queue-stat">
                    {translateStudio("studioCopy.sf28461bb49c8")}
                    <b>{jobCounts.succeeded || 0}</b>
                </span>
                {failedItems ? (
                    <span className="drama-queue-stat is-err">
                        <AlertCircle className="size-3.5" />
                        {translateStudio("studioCopy.s91a5c0ac2879")}
                        <b>{failedItems}</b>
                    </span>
                ) : null}
                {failedItems ? (
                    <Button size="small" type="text" icon={<RotateCcw className="size-3.5" />} loading={retrying} onClick={onRetry}>
                        {translateStudio("studioCopy.s57e916972640")}
                    </Button>
                ) : null}
                <span className="drama-queue-budget">
                    {budget ? (
                        <span className="drama-queue-meter">
                            <span className={usage >= 0.9 ? "is-warn" : ""} style={{ width: `${Math.max(usage * 100, committed ? 3 : 0)}%` }} />
                        </span>
                    ) : null}
                    {translateStudio("studioCopy.s937683da32c1")}
                    <b>{formatCredits(production.spentMicrocredits)}</b>
                    {held > 0 ? (
                        <>
                            {translateStudio("studioCopy.s8479acb7b181")}
                            {formatCredits(held)}
                        </>
                    ) : null}
                    {budget ? (
                        <>
                            {" "}
                            / {formatCredits(budget)}
                            {translateStudio("studioCopy.s10939f548645")}
                        </>
                    ) : (
                        translateStudio("studioCopy.s9093119d6d90")
                    )}
                </span>
                <button type="button" className="drama-queue-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
                    {open ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
                    {open ? translateStudio("studioCopy.sa4553c152d2a") : translateStudio("studioCopy.sfc4f6fb2351a")}
                </button>
            </div>
            {open ? (
                <div className="drama-queue-panel">
                    <div className="drama-queue-filters" role="tablist" aria-label={translateStudio("studioCopy.sa920b74d5009")}>
                        {(
                            [
                                ["all", translateStudio("studioCopy.s5c55a67935af")],
                                ["active", translateStudio("canvasB.mediaVersion.inProgress")],
                                ["failed", translateStudio("library.assets.batch.failed")],
                            ] as const
                        ).map(([key, label]) => (
                            <button key={key} type="button" role="tab" className="drama-filter" aria-pressed={filter === key} aria-selected={filter === key} onClick={() => setFilter(key)}>
                                {label}
                            </button>
                        ))}
                        <span className="ml-auto drama-queue-hint">{translateStudio("studioCopy.s4feabd6c6b45")}</span>
                    </div>
                    <div className="drama-queue-list thin-scrollbar" role="list">
                        {jobs.map((job) => (
                            <button key={job.id} type="button" role="listitem" className={`drama-job is-${job.status}`} onClick={() => setDetailJob(job)}>
                                <JobStatusIcon status={job.status} />
                                <span className="drama-job-kind">{JOB_KIND_LABEL[job.kind]}</span>
                                <span className="drama-job-label" title={job.providerStage ? `${job.label} · ${job.providerStage}` : job.label}>
                                    {job.label}
                                    {job.status === "running" && job.providerStage ? <span className="text-foreground/50"> · {job.providerStage}</span> : null}
                                </span>
                                {job.error && (job.status === "failed" || job.status === "queued") ? (
                                    <span className="drama-job-error" title={job.error}>
                                        {job.error}
                                    </span>
                                ) : (
                                    <span className="drama-job-error is-wait" title={job.status === "queued" ? job.wait : undefined}>
                                        {job.status === "queued" ? job.wait || "" : ""}
                                    </span>
                                )}
                                <span className="drama-job-time">{formatJobTime(job.finishedAt || job.startedAt || job.createdAt)}</span>
                                <span className="drama-job-cost">{job.costMicrocredits ? translateStudio("studioCopy.s0a6a955d1273", { p0: formatCredits(job.costMicrocredits) }) : ""}</span>
                                <ChevronRight className="drama-job-chevron size-3.5" />
                            </button>
                        ))}
                        {jobsQuery.isLoading ? (
                            <div className="drama-queue-empty">{translateStudio("studioCopy.sb7378bbfcf4d")}</div>
                        ) : !jobs.length ? (
                            <div className="drama-queue-empty">{filter === "failed" ? translateStudio("studioCopy.s05405073fca6") : filter === "active" ? translateStudio("studioCopy.s188694726e31") : translateStudio("studioCopy.s7d4c6aadb11a")}</div>
                        ) : null}
                    </div>
                </div>
            ) : null}
            <JobDetailModal projectId={projectId} job={detailJob} onClose={() => setDetailJob(undefined)} onLocate={onJump} />
        </div>
    );
}
