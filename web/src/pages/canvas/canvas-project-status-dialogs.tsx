import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { Button, Modal } from "antd";
import { XCircle } from "lucide-react";

import { CanvasImagePreview } from "@/components/canvas/canvas-image-preview";
import { TaskDetailItem } from "./canvas-project-feedback";
import { canCancelGenerationTask, generationTaskShowsProgress, generationTaskStageLabel } from "@/lib/generation-task-display";
import { formatTaskLog, type GenerationTask, type TaskLog } from "@/services/api/task-center";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { VideoPlayer } from "@/components/video-player";
import { AppModal } from "@/components/ui/product/app-modal";
import { modelDisplayName, useEffectiveConfig } from "@/stores/use-config-store";
import { resolveMediaUrl } from "@/services/file-storage";

type CanvasProjectStatusDialogsProps = {
    theme: { node: { stroke: string; panel: string; muted: string; fill: string } };
    task: GenerationTask | null;
    taskLogs: TaskLog[];
    taskLoading: boolean;
    onCloseTask: () => void;
    onCancelTask?: (task: GenerationTask) => void;
    superResolveNode: CanvasNodeData | null;
    onCloseSuperResolve: () => void;
    previewNode: CanvasNodeData | null;
    onClosePreview: () => void;
    clearConfirmOpen: boolean;
    onCancelClear: () => void;
    onConfirmClear: () => void;
};

export function CanvasProjectStatusDialogs({
    theme,
    task,
    taskLogs,
    taskLoading,
    superResolveNode,
    previewNode,
    clearConfirmOpen,
    onCloseTask,
    onCancelTask,
    onCloseSuperResolve,
    onClosePreview,
    onCancelClear,
    onConfirmClear,
}: CanvasProjectStatusDialogsProps) {
    const config = useEffectiveConfig();
    return (
        <>
            <Modal title={translateStudio("library.tasks.detail.title")} open={Boolean(task)} footer={null} width="min(920px, calc(100vw - 32px))" onCancel={onCloseTask}>
                {task ? (
                    <div className="space-y-4 text-sm">
                        <div className="grid grid-cols-2 gap-3 rounded-lg border p-3" style={{ borderColor: theme.node.stroke, background: theme.node.panel }}>
                            <TaskDetailItem label={translateStudio("canvasA.activeTasks.stage")} value={generationTaskStageLabel(task)} />
                            {generationTaskShowsProgress(task) ? <TaskDetailItem label={translateStudio("studioCopy.sf81ff55de14e")} value={`${task.progress ?? 0}%`} /> : null}
                            <TaskDetailItem label={translateStudio("library.tasks.detail.model")} value={task.model ? modelDisplayName(config, task.model) : translateStudio("studioCopy.s1e2933c6b813")} />
                            <TaskDetailItem label={translateStudio("library.tasks.detail.taskId")} value={task.id} />
                            <TaskDetailItem label={translateStudio("library.tasks.detail.createdAt")} value={formatTaskTime(task.createdAt)} />
                            <TaskDetailItem label={translateStudio("library.tasks.detail.startedAt")} value={formatTaskTime(task.startedAt)} />
                            <TaskDetailItem label={translateStudio("library.tasks.detail.completedAt")} value={formatTaskTime(task.completedAt)} />
                            <TaskDetailItem label={translateStudio("library.tasks.detail.duration")} value={formatTaskDuration(task)} />
                        </div>
                        <div>
                            <div className="mb-2 text-xs font-semibold" style={{ color: theme.node.muted }}>
                                {translateStudio("studioCopy.s4b47dbae97ba")}
                            </div>
                            <div className="h-32 overflow-y-auto whitespace-pre-wrap rounded-lg p-3 text-xs leading-5" style={{ background: theme.node.fill }}>
                                {task.prompt || translateStudio("studioCopy.s7450cc5b16e2")}
                            </div>
                        </div>
                        <TaskGenerationParameters inputJson={task.inputJson} theme={theme} />
                        {onCancelTask && canCancelGenerationTask(task) ? (
                            <div className="flex justify-end">
                                <Button danger icon={<XCircle className="size-4" />} onClick={() => onCancelTask(task)}>
                                    {translateStudio("canvasA.activeTasks.cancel")}
                                </Button>
                            </div>
                        ) : null}
                        <div>
                            <div className="mb-2 text-xs font-semibold" style={{ color: theme.node.muted }}>
                                {translateStudio("studioCopy.s325d4c93af0f")}
                            </div>
                            <pre className="max-h-64 overflow-auto rounded-lg bg-neutral-950 p-3 text-[var(--fs-label)] leading-5 text-neutral-100">
                                {taskLoading
                                    ? translateStudio("studioCopy.s9dc0825fba54")
                                    : taskLogs.length
                                      ? taskLogs.map((log) => `[${new Date(log.createdAt).toLocaleString()}] ${log.level.toUpperCase()} ${formatTaskLog(log)}`).join("\n")
                                      : translateStudio("library.tasks.detail.noLogs")}
                            </pre>
                        </div>
                    </div>
                ) : null}
            </Modal>

            <Modal title={translateStudio("studioCopy.s32eecfbfe5c6")} open={Boolean(superResolveNode?.metadata?.content)} centered footer={null} onCancel={onCloseSuperResolve}>
                <div className="py-8 text-center text-base font-medium">{translateStudio("studioCopy.s6518824141fc")}</div>
            </Modal>

            <AppModal
                title={translateStudio("library.tasks.row.videoPreview")}
                open={Boolean(previewNode?.type === CanvasNodeType.Video && (previewNode.metadata?.content || previewNode.metadata?.storageKey))}
                centered
                onCancel={onClosePreview}
                footer={null}
                width="min(1200px, calc(100vw - 32px))"
                flush
                styles={{ body: { display: "flex", justifyContent: "center", alignItems: "center", maxHeight: "84vh", overflow: "hidden", background: "var(--workspace-canvas-deep)" } }}
            >
                {previewNode?.type === CanvasNodeType.Video && (previewNode.metadata?.content || previewNode.metadata?.storageKey) ? <ResolvedCanvasVideoPreview node={previewNode} /> : null}
            </AppModal>

            {previewNode?.type === CanvasNodeType.Image && (previewNode.metadata?.content || previewNode.metadata?.storageKey) ? (
                <CanvasImagePreview src={previewNode.metadata.content} storageKey={previewNode.metadata.storageKey} alt={previewNode.title || translateStudio("studioCopy.sd24c10d37db0")} onClose={onClosePreview} />
            ) : null}

            <Modal
                title={translateStudio("studioCopy.s211752f479a6")}
                open={clearConfirmOpen}
                centered
                onCancel={onCancelClear}
                footer={
                    <>
                        <Button onClick={onCancelClear}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                        <Button danger type="primary" onClick={onConfirmClear}>
                            {translateStudio("studioCopy.s1ef3de06b32e")}
                        </Button>
                    </>
                }
            >
                <p className="text-sm opacity-60">{translateStudio("studioCopy.s8517fb68bf2a")}</p>
            </Modal>
        </>
    );
}

function ResolvedCanvasVideoPreview({ node }: { node: CanvasNodeData }) {
    const [src, setSrc] = useState(node.metadata?.storageKey ? "" : node.metadata?.content || "");
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setSrc(node.metadata?.storageKey ? "" : node.metadata?.content || "");
        setFailed(false);
        void resolveMediaUrl(node.metadata?.storageKey, node.metadata?.content || "")
            .then((url) => {
                if (!cancelled) {
                    setSrc(url);
                    setFailed(!url);
                }
            })
            .catch(() => {
                if (!cancelled) setFailed(true);
            });
        return () => {
            cancelled = true;
        };
    }, [node.metadata?.content, node.metadata?.storageKey]);

    if (failed) return <div className="grid min-h-72 w-full place-items-center text-sm text-white/55">{translateStudio("studioCopy.s0c53d968bd7c")}</div>;
    if (!src) return <div className="grid min-h-72 w-full place-items-center text-sm text-white/55">{translateStudio("studioCopy.s5925013f934a")}</div>;
    return (
        <VideoPlayer
            src={src}
            mimeType={node.metadata?.mimeType}
            title={node.title || translateStudio("library.tasks.row.videoPreview")}
            hasAudio={typeof node.metadata?.hasAudio === "boolean" ? node.metadata.hasAudio : undefined}
            className="max-h-[84vh] max-w-full bg-black"
        />
    );
}

function TaskGenerationParameters({ inputJson, theme }: { inputJson?: string; theme: CanvasProjectStatusDialogsProps["theme"] }) {
    const fields = taskParameterRows(inputJson);
    return (
        <div>
            <div className="mb-2 text-xs font-semibold" style={{ color: theme.node.muted }}>
                {translateStudio("studioCopy.s6abcd1436548")}
            </div>
            {fields.length ? (
                <div className="grid grid-cols-2 gap-x-5 gap-y-1 rounded-lg border p-3 sm:grid-cols-3" style={{ borderColor: theme.node.stroke, background: theme.node.panel }}>
                    {fields.map((field) => (
                        <TaskDetailItem key={field.label} label={field.label} value={field.value} />
                    ))}
                </div>
            ) : (
                <div className="rounded-lg p-3 text-xs" style={{ background: theme.node.fill, color: theme.node.muted }}>
                    {translateStudio("library.tasks.params.empty")}
                </div>
            )}
        </div>
    );
}

function taskParameterRows(inputJson?: string) {
    if (!inputJson) return [] as Array<{ label: string; value: string }>;
    let input: Record<string, unknown>;
    try {
        const parsed: unknown = JSON.parse(inputJson);
        input = asRecord(parsed);
    } catch {
        return [] as Array<{ label: string; value: string }>;
    }
    const config = asRecord(input.config);
    const rows: Array<{ label: string; value: string }> = [];
    const add = (label: string, value: unknown) => {
        if (value === undefined || value === null || value === "") return;
        rows.push({ label, value: String(value) });
    };
    add(translateStudio("library.tasks.params.size"), config.size);
    add(translateStudio("studioCopy.sb92421822c21"), config.vquality || config.quality);
    add(translateStudio("studioCopy.s7e561b2f0972"), config.videoSeconds === undefined ? undefined : translateStudio("studioCopy.s6b820b047c58", { p0: config.videoSeconds }));
    add(translateStudio("library.tasks.params.count"), config.count);
    add(translateStudio("library.tasks.params.audio"), booleanLabel(config.videoGenerateAudio));
    add(translateStudio("library.tasks.params.watermark"), booleanLabel(config.videoWatermark));
    add(translateStudio("library.tasks.params.voice"), config.audioVoice);
    add(translateStudio("library.tasks.params.audioFormat"), config.audioFormat);
    add(translateStudio("library.tasks.params.audioSpeed"), config.audioSpeed);
    addReference(translateStudio("studioCopy.s7b8eaa7fd192"), input.referenceImages, translateStudio("studioCopy.sd24c10d37db0"));
    addReference(translateStudio("studioCopy.saef90c40381a"), input.referenceVideos, translateStudio("studioCopy.sc20f7618d330"));
    addReference(translateStudio("studioCopy.s06f4fa6e525c"), input.referenceAudios, translateStudio("studioCopy.s296c632ec857"));
    return rows;

    function addReference(label: string, value: unknown, kind: string) {
        if (!Array.isArray(value) || !value.length) return;
        const names = value.map((item) => (typeof item === "object" && item !== null && "name" in item ? String((item as { name?: unknown }).name || "") : "")).filter(Boolean);
        const suffix = names.length ? `（${names.slice(0, 3).join("、")}${names.length > 3 ? "…" : ""}）` : "";
        rows.push({ label, value: translateStudio("studioCopy.s47784fa2cae0", { p0: value.length, p1: kind, p2: suffix }) });
    }
}

function asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function booleanLabel(value: unknown) {
    if (value === true || value === "true") return translateStudio("studioCopy.s8da97ddda990");
    if (value === false || value === "false") return translateStudio("studioCopy.s3fd47edce45b");
    return "";
}

function formatTaskTime(value?: string) {
    if (!value) return translateStudio("studioCopy.s7450cc5b16e2");
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : value;
}

function formatTaskDuration(task: GenerationTask) {
    const start = Date.parse(task.startedAt || task.createdAt);
    const end = task.completedAt ? Date.parse(task.completedAt) : task.status === "queued" || task.status === "running" ? Date.now() : Number.NaN;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return task.completedAt ? translateStudio("studioCopy.s7450cc5b16e2") : translateStudio("studioCopy.s6707de42c29d");
    const milliseconds = Math.max(0, end - start);
    const totalSeconds = Math.round(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes ? translateStudio("studioCopy.sc2a52baa54ad", { p0: minutes, p1: seconds }) : translateStudio("studioCopy.s20ca30689361", { p0: seconds });
}
