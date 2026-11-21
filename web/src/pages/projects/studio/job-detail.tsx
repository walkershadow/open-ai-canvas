import { translate as translateStudio } from "@/i18n";
import { useQuery } from "@tanstack/react-query";
import { App, Button } from "antd";
import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { AlertCircle, CheckCircle2, Clock3, Copy, Crosshair, Loader2, XCircle } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { getDramaJob, type DramaJob, type DramaJobAttempt, type DramaJobTask } from "@/services/api/drama";

import { formatCredits, MediaThumb, useResourceMediaUrl } from "../drama-shared";

export const JOB_KIND_LABEL: Record<DramaJob["kind"], string> = {
    bible: translateStudio("studioCopy.sf07725cb01ca"),
    plan: translateStudio("studioCopy.sea9cc0590e2b"),
    cast_image: translateStudio("canvasPage.connection.referenceImage"),
    cast_extract: translateStudio("studioCopy.s42e541ce04d6"),
    script: translateStudio("studioCopy.s168bf53e012e"),
    segment_prompt: translateStudio("studioCopy.s527e8e634e04"),
    segment_video: translateStudio("studioCopy.s9efc43a43914"),
    render: translateStudio("studioCopy.sbb20bd429856"),
    compose: translateStudio("studioCopy.sa35b05777a35"),
};

export const JOB_STATUS_LABEL: Record<string, string> = {
    queued: translateStudio("canvasPage.taskStatus.queued"),
    running: translateStudio("studioCopy.s969ef41f7e5b"),
    succeeded: translateStudio("studioCopy.sf28461bb49c8"),
    failed: translateStudio("library.assets.batch.failed"),
    canceled: translateStudio("studioCopy.sa37778f17c5f"),
    cancelled: translateStudio("studioCopy.sa37778f17c5f"),
    rejected: translateStudio("studioCopy.s55f34e84021c"),
};

export function JobStatusIcon({ status }: { status: string }) {
    if (status === "running") return <Loader2 className="size-3.5 animate-spin text-[var(--workspace-accent)]" />;
    if (status === "succeeded") return <CheckCircle2 className="size-3.5 text-[var(--status-success)]" />;
    if (status === "failed" || status === "rejected") return <XCircle className="size-3.5 text-[var(--status-error)]" />;
    if (status === "canceled" || status === "cancelled") return <XCircle className="size-3.5 opacity-35" />;
    return <Clock3 className="size-3.5 opacity-50" />;
}

export function formatJobTime(value?: string) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    return date.toLocaleString("zh-CN", sameDay ? { hour: "2-digit", minute: "2-digit", second: "2-digit" } : { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function elapsed(start?: string, end?: string) {
    if (!start || !end) return "";
    const ms = new Date(end).getTime() - new Date(start).getTime();
    if (!Number.isFinite(ms) || ms < 0) return "";
    const seconds = Math.round(ms / 1000);
    return seconds >= 60 ? translateStudio("studioCopy.s39539ee6f827", { p0: Math.floor(seconds / 60), p1: seconds % 60 }) : translateStudio("studioCopy.s6b820b047c58", { p0: seconds });
}

const PARAM_LABEL: Record<string, string> = {
    size: translateStudio("canvasA.assetView.size"),
    imageResolution: translateStudio("studioCopy.sb92421822c21"),
    quality: translateStudio("studioCopy.s55847d2e5bed"),
    count: translateStudio("studioCopy.sd683978e5692"),
    videoSeconds: translateStudio("studioCopy.sefaa6864377d"),
    vquality: translateStudio("studioCopy.s0e22652107f5"),
    videoGenerateAudio: translateStudio("studioCopy.s4c5aa52c6a03"),
};

export function JobDetailModal({ projectId, job, onClose, onLocate }: { projectId: string; job?: DramaJob; onClose: () => void; onLocate: (job: DramaJob) => void }) {
    const query = useQuery({
        queryKey: ["drama", projectId, "job", job?.id],
        queryFn: ({ signal }) => getDramaJob(projectId, job!.id, signal),
        enabled: Boolean(job),
        refetchInterval: (state) => (state.state.data?.job.status === "running" || state.state.data?.job.status === "queued" ? 3_000 : false),
    });
    const detail = query.data;
    const current = detail?.job || job;
    return (
        <AppModal open={Boolean(job)} onCancel={onClose} footer={null} width={760} flush title={null} centered>
            {current ? (
                <div className="drama-jobd">
                    <header className="drama-jobd-head">
                        <span className={`drama-jobd-status is-${current.status}`}>
                            <JobStatusIcon status={current.status} />
                            {JOB_STATUS_LABEL[current.status]}
                        </span>
                        <div className="min-w-0 flex-1">
                            <h3 title={current.label}>{current.label}</h3>
                            <p>
                                {JOB_KIND_LABEL[current.kind]}
                                {detail?.target ? ` · ${detail.target}` : ""}
                            </p>
                        </div>
                        {current.episodeId ? (
                            <Button
                                size="small"
                                icon={<Crosshair className="size-3.5" />}
                                onClick={() => {
                                    onLocate(current);
                                    onClose();
                                }}
                            >
                                {translateStudio("studioCopy.sc3e70928bbc3")}
                            </Button>
                        ) : null}
                    </header>
                    <dl className="drama-jobd-facts">
                        <div>
                            <dt>{translateStudio("studioCopy.sbc3b684c04f8")}</dt>
                            <dd>{formatJobTime(current.createdAt)}</dd>
                        </div>
                        <div>
                            <dt>{translateStudio("studioCopy.sd2bb025a2e51")}</dt>
                            <dd>{formatJobTime(current.startedAt)}</dd>
                        </div>
                        <div>
                            <dt>{translateStudio("studioCopy.sc7b24e7997e9")}</dt>
                            <dd>
                                {formatJobTime(current.finishedAt)}
                                {elapsed(current.startedAt, current.finishedAt) ? (
                                    <small>
                                        {translateStudio("studioCopy.s8d6d315ea308")}
                                        {elapsed(current.startedAt, current.finishedAt)}
                                    </small>
                                ) : null}
                            </dd>
                        </div>
                        <div>
                            <dt>{translateStudio("studioCopy.s311fd2d94ce8")}</dt>
                            <dd>
                                {current.costMicrocredits ? translateStudio("studioCopy.s0a6a955d1273", { p0: formatCredits(current.costMicrocredits) }) : "0"}
                                <small>
                                    {translateStudio("studioCopy.sb8784c8dd563")}
                                    {current.attempt}
                                    {translateStudio("account.settings.models.unitCall")}
                                </small>
                            </dd>
                        </div>
                    </dl>
                    <div className="drama-jobd-body thin-scrollbar">
                        {query.isLoading ? <div className="drama-jobd-empty">{translateStudio("studioCopy.s0058735de85b")}</div> : null}
                        {detail && !detail.attempts.length ? <div className="drama-jobd-empty">{translateStudio("studioCopy.s663058c5c748")}</div> : null}
                        {detail?.attempts.map((attempt, index) => (
                            <AttemptCard key={`${attempt.taskId || "rejected"}-${attempt.at}`} attempt={attempt} index={detail.attempts.length - index} latest={index === 0} />
                        ))}
                    </div>
                </div>
            ) : null}
        </AppModal>
    );
}

function AttemptCard({ attempt, index, latest }: { attempt: DramaJobAttempt; index: number; latest: boolean }) {
    const { message } = App.useApp();
    const task = attempt.task;
    const copy = (text: string) =>
        void navigator.clipboard.writeText(text).then(
            () => message.success(translateStudio("library.tasks.detail.copied")),
            () => message.error(translateStudio("canvasB.common.copyFailed")),
        );
    return (
        <article className={`drama-jobd-attempt ${latest ? "is-latest" : ""}`}>
            <header>
                <span className="drama-jobd-attempt-index">
                    {translateStudio("studioCopy.saf50a0fe2a50")}
                    {index}
                    {translateStudio("account.settings.models.unitCall")}
                </span>
                <JobStatusIcon status={attempt.status} />
                <strong>{JOB_STATUS_LABEL[attempt.status] || attempt.status}</strong>
                {task?.stage && attempt.status !== "succeeded" ? <span className="drama-jobd-muted">{task.stage}</span> : null}
                <span className="ml-auto drama-jobd-muted">
                    {formatJobTime(task?.createdAt || attempt.at)}
                    {elapsed(task?.startedAt, task?.completedAt) ? ` · ${elapsed(task?.startedAt, task?.completedAt)}` : ""}
                </span>
            </header>
            <dl className="drama-jobd-grid">
                <div>
                    <dt>{translateStudio("library.tasks.detail.model")}</dt>
                    <dd title={task?.model}>{task?.modelLabel || "—"}</dd>
                </div>
                <div>
                    <dt>{translateStudio("studioCopy.s10939f548645")}</dt>
                    <dd>{attempt.costMicrocredits ? formatCredits(attempt.costMicrocredits) : "0"}</dd>
                </div>
                {task
                    ? Object.entries(task.params).map(([key, value]) => (
                          <div key={key}>
                              <dt>{PARAM_LABEL[key] || key}</dt>
                              <dd title={value}>{value}</dd>
                          </div>
                      ))
                    : null}
            </dl>
            {attempt.error ? (
                <div className="drama-jobd-error">
                    <AlertCircle className="size-4 shrink-0" />
                    <p>{attempt.error}</p>
                    <Tooltip title={translateStudio("studioCopy.s786e47d1be6b")}>
                        <Button size="small" type="text" icon={<Copy className="size-3.5" />} aria-label={translateStudio("studioCopy.s786e47d1be6b")} onClick={() => copy(attempt.error!)} />
                    </Tooltip>
                </div>
            ) : null}
            {task?.prompt ? (
                <details className="drama-disclosure">
                    <summary>
                        {translateStudio("studioCopy.s4b47dbae97ba")}
                        <span className="drama-jobd-muted">
                            {task.prompt.length}
                            {translateStudio("studioCopy.sc55038b272b1")}
                        </span>
                        <Button
                            size="small"
                            type="text"
                            className="!ml-auto"
                            icon={<Copy className="size-3.5" />}
                            aria-label={translateStudio("canvasA.artCritique.copyPrompt")}
                            onClick={(event) => {
                                event.preventDefault();
                                copy(task.prompt);
                            }}
                        />
                    </summary>
                    <pre className="drama-jobd-pre thin-scrollbar">{task.prompt}</pre>
                </details>
            ) : null}
            {task ? <AttemptResult task={task} /> : null}
        </article>
    );
}

function AttemptResult({ task }: { task: DramaJobTask }) {
    const ids = task.resourceIds || [];
    if (task.resultText) {
        return (
            <details className="drama-disclosure">
                <summary>
                    {translateStudio("studioCopy.s1d0f87003fef")}
                    <span className="drama-jobd-muted">
                        {task.resultText.length}
                        {translateStudio("studioCopy.sc55038b272b1")}
                    </span>
                </summary>
                <pre className="drama-jobd-pre thin-scrollbar">{task.resultText}</pre>
            </details>
        );
    }
    if (!ids.length)
        return task.mediaStage ? (
            <p className="drama-jobd-muted">
                {translateStudio("studioCopy.s524bb1311f06")}
                {task.mediaStage}
            </p>
        ) : null;
    return (
        <div className="drama-jobd-results">
            {ids.map((id) =>
                task.resultMode === "video" ? (
                    <ResultVideo key={id} id={id} />
                ) : (
                    <div key={id} className="drama-jobd-thumb">
                        <MediaThumb resourceId={id} alt={translateStudio("library.tasks.detail.generated")} />
                    </div>
                ),
            )}
        </div>
    );
}

function ResultVideo({ id }: { id: string }) {
    const url = useResourceMediaUrl(id, "playback");
    return <div className="drama-jobd-thumb is-video">{url ? <video src={url} controls playsInline preload="metadata" /> : null}</div>;
}
