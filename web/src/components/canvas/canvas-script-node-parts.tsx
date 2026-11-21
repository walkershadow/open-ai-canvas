import { translate as translateStudio } from "@/i18n";
// 分镜脚本节点的流水线状态条、生成批次详情与编辑器小控件。

import { type CanvasStoryboardPipelineProgress, pipelineStatusLabel, type StoryboardPipelineStage } from "@/lib/canvas/canvas-storyboard-progress";
import { canvasThemes } from "@/lib/canvas-theme";
import { type CanvasGenerationBatch, type CanvasGenerationBatchItem, type CanvasGenerationBatchItemStatus, type CanvasNodeStatus, type StoryboardRow } from "@/types/canvas";
import { Fragment } from "react";
import { generationErrorMessage, isContentModerationError } from "@/lib/generation-error";
import { Tooltip } from "@/components/ui/base/tooltip";
import { RefreshCw } from "lucide-react";

export function storyboardStepState(stage: StoryboardPipelineStage): "done" | "current" | "error" | "idle" {
    if (stage.failed > 0 && stage.success === 0) return "error";
    if (stage.success > 0) return "done";
    if (stage.loading > 0 || stage.incomplete > 0) return "current";
    return "idle";
}

export function StoryboardMiniPipeline({ pipeline, theme, rows }: { pipeline: CanvasStoryboardPipelineProgress; theme: (typeof canvasThemes)[keyof typeof canvasThemes]; rows: StoryboardRow[] }) {
    const steps: Array<{ key: string; label: string; state: "done" | "current" | "error" | "idle"; hint: string }> = [
        {
            key: "script",
            label: translateStudio("studioCopy.sc6b1d5264c01"),
            state: rows.length > 0 ? "done" : "idle",
            hint: rows.length > 0 ? translateStudio("studioCopy.sb4c60396f5e1", { p0: rows.length }) : translateStudio("studioCopy.s4c9f556e5347"),
        },
        { key: "images", label: translateStudio("studioCopy.s1a3173caafb3"), state: storyboardStepState(pipeline.images), hint: pipelineStatusLabel(pipeline.images) },
        { key: "videos", label: translateStudio("studioCopy.sc20f7618d330"), state: storyboardStepState(pipeline.videos), hint: pipelineStatusLabel(pipeline.videos) },
        {
            key: "final",
            label: translateStudio("studioCopy.sccdd98fb3aa5"),
            state: pipeline.final.success > 0 ? "done" : pipeline.final.failed > 0 ? "error" : pipeline.final.loading > 0 || pipeline.successfulVideoNodeIds.length >= 2 ? "current" : "idle",
            hint: pipelineStatusLabel(pipeline.final),
        },
    ];
    return (
        <div
            className="flex h-9 shrink-0 items-center justify-center overflow-hidden border-b px-4"
            style={{ borderColor: theme.node.stroke, background: theme.node.fill }}
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
        >
            {steps.map((step, index) => (
                <Fragment key={step.key}>
                    {index > 0 ? <span className="mx-2 h-px min-w-3.5 flex-1 max-w-20" style={{ background: theme.node.stroke }} /> : null}
                    <span
                        className="flex items-center gap-2 whitespace-nowrap text-[var(--fs-tiny)]"
                        title={step.hint}
                        style={{
                            color: step.state === "done" ? theme.node.muted : step.state === "current" ? theme.accent.primary : step.state === "error" ? theme.accent.danger : theme.node.faint,
                            fontWeight: step.state === "current" || step.state === "error" ? 700 : 500,
                        }}
                    >
                        <span
                            className="size-2 shrink-0 rounded-full"
                            style={{
                                background: step.state === "done" ? theme.node.activeStroke : step.state === "current" ? theme.accent.primary : step.state === "error" ? theme.accent.danger : theme.node.stroke,
                                boxShadow: step.state === "current" ? `0 0 0 3px ${theme.accent.primarySoft}` : undefined,
                            }}
                        />
                        {step.label}
                    </span>
                </Fragment>
            ))}
        </div>
    );
}

export function GenerationBatchDetails({ batch, rows, onRetryItem }: { batch: CanvasGenerationBatch; rows: StoryboardRow[]; onRetryItem: (itemId: string) => void }) {
    const shotByRowId = new Map(rows.map((row) => [row.id, row.shotNumber]));
    return (
        <div className="w-80" onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">
                    {generationBatchModeLabel(batch)}
                    {translateStudio("studioCopy.s979a332955c8")}
                </span>
                <span className="text-xs text-foreground/50">
                    {batch.items.length}
                    {translateStudio("studioCopy.s49ccde43a154")}
                </span>
            </div>
            <div className="thin-scrollbar max-h-72 overflow-y-auto">
                {batch.items.map((item) => {
                    const requiresPromptChange = isContentModerationError(item.errorDetails);
                    return (
                        <div key={item.id} className="flex min-h-9 items-center gap-2 border-t border-foreground/10 py-2 first:border-t-0">
                            <span className="w-14 shrink-0 text-xs font-medium">
                                {translateStudio("studioCopy.sbec5dd6e9068")}
                                {shotByRowId.get(item.rowId) || "--"}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs text-foreground/60" title={item.errorDetails ? generationErrorMessage(item.errorDetails) : undefined}>
                                {generationBatchItemLabel(item)}
                                {item.retryCount ? translateStudio("studioCopy.s2733d4e92273", { p0: item.retryCount }) : ""}
                            </span>
                            {item.status === "failed" ? (
                                <Tooltip title={requiresPromptChange ? translateStudio("studioCopy.sf2d4ef4569f3") : translateStudio("studioCopy.s9b7c2450ce92")}>
                                    <button
                                        type="button"
                                        className="grid size-7 shrink-0 place-items-center rounded outline-none transition hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/10"
                                        onClick={() => onRetryItem(item.id)}
                                        aria-label={translateStudio("studioCopy.s149f13cb8bde", { p0: shotByRowId.get(item.rowId) || "" })}
                                    >
                                        <RefreshCw className="size-3.5" />
                                    </button>
                                </Tooltip>
                            ) : null}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export function generationBatchModeLabel(batch: CanvasGenerationBatch) {
    return batch.mode === "storyboard_video" ? translateStudio("studioCopy.s89174fe72eee") : batch.mode === "storyboard_image" ? translateStudio("studioCopy.s93b7eee72eec") : translateStudio("studioCopy.s8ba48cada69e");
}

export function generationBatchSummary(batch: CanvasGenerationBatch) {
    const count = (status: CanvasGenerationBatchItemStatus) => batch.items.filter((item) => item.status === status).length;
    const generating = count("submitting") + count("queued") + count("running");
    const stopped = count("cancelled");
    return translateStudio("studioCopy.sc450d0c6d660", {
        p0: generationBatchModeLabel(batch),
        p1: batch.status === "completed" ? translateStudio("studioCopy.sc0b3fbff51cc") : batch.status === "cancelled" ? translateStudio("studioCopy.sf006455e3baf") : translateStudio("studioCopy.sa567bdaa1136"),
        p2: count("succeeded"),
        p3: batch.items.length,
        p4: count("failed"),
        p5: generating,
        p6: count("waiting"),
        p7: stopped ? translateStudio("studioCopy.s629fd900a093", { p0: stopped }) : "",
    });
}

export function generationBatchItemLabel(item: CanvasGenerationBatchItem) {
    if (item.costUncertain) return translateStudio("studioCopy.sa215eb707311");
    if (isContentModerationError(item.errorDetails)) return translateStudio("studioCopy.s19c8a7dbe3c2");
    const labels: Record<CanvasGenerationBatchItemStatus, string> = {
        waiting: translateStudio("studioCopy.s251bc40e7027"),
        submitting: translateStudio("studioCopy.sdcc1a22d9e72"),
        queued: translateStudio("studioCopy.s117c113c3b45"),
        running: translateStudio("studioCopy.s969ef41f7e5b"),
        succeeded: translateStudio("studioCopy.s053461ce86d2"),
        failed: translateStudio("studioCopy.s28384d7afd2e"),
        cancelled: translateStudio("studioCopy.sf006455e3baf"),
    };
    return labels[item.status];
}

export function batchItemTone(item?: CanvasGenerationBatchItem): CanvasNodeStatus | undefined {
    if (!item) return undefined;
    if (item.status === "succeeded") return "success";
    if (item.status === "failed" || item.status === "cancelled") return "error";
    if (item.status === "waiting") return "idle";
    return "loading";
}
