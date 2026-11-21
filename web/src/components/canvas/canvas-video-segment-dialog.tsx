import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { App, Button, Input, InputNumber } from "antd";
import { nanoid } from "nanoid";
import { AppModal } from "@/components/ui/product/app-modal";
import { Select } from "@/components/ui/base/select";
import { ModelPicker } from "@/components/model-picker";
import { listVideoReferenceModels } from "@/lib/canvas/canvas-video-regeneration";
import { modelCapabilityConfigFor } from "@/lib/model-capabilities";
import { modelRequestOptions, resolveCompatibleModel, type ModelRequirements } from "@/lib/model-selection";
import { resolveVideoMediaUrl } from "@/services/file-storage";
import type { AiConfig } from "@/stores/use-config-store";
import type { CanvasNodeData, CanvasVideoEditOperation } from "@/types/canvas";

export type CanvasVideoSegmentItem = { id: string; startMs: number; endMs: number; sourceNodeId?: string; sourceStorageKey?: string; sourceUrl?: string };
export type CanvasVideoSegmentParams = {
    mode: "audio" | "video";
    startMs: number;
    endMs: number;
    prompt?: string;
    segments?: CanvasVideoSegmentItem[];
    model?: string;
    operation?: CanvasVideoEditOperation;
};

type Props = { node: CanvasNodeData; open: boolean; mode: "audio" | "video"; config: AiConfig; onClose: () => void; onConfirm: (params: CanvasVideoSegmentParams) => void };
const operationLabels: Partial<Record<CanvasVideoEditOperation, string>> = {
    extend: translateStudio("studioCopy.s6042c5e9e4e0"),
    inpaint: translateStudio("studioCopy.sa8785a41828d"),
    replace_element: translateStudio("studioCopy.s4189fcea4294"),
    camera_motion: translateStudio("studioCopy.sd3b5668bea7a"),
    style_transfer: translateStudio("studioCopy.s1eb36e02abf9"),
    reference_to_video: translateStudio("studioCopy.s14eec2d67986"),
    enhance: translateStudio("studioCopy.sbf0717cb9ef8"),
};

/** 只选择一个模型参考或声音样本范围，专业剪辑交给外部工具。 */
export function CanvasVideoSegmentDialog({ node, open, mode, config, onClose, onConfirm }: Props) {
    const { message } = App.useApp();
    const player = useRef<HTMLVideoElement>(null);
    const [url, setUrl] = useState("");
    const [error, setError] = useState("");
    const [duration, setDuration] = useState(0);
    const [start, setStart] = useState(0);
    const [end, setEnd] = useState(0);
    const [prompt, setPrompt] = useState("");
    const models = useMemo(() => listVideoReferenceModels(config), [config]);
    const [model, setModel] = useState("");
    const [operation, setOperation] = useState<CanvasVideoEditOperation>("reference_to_video");
    const submitted = useRef(false);
    useEffect(() => {
        if (!open) return;
        let active = true;
        submitted.current = false;
        setUrl("");
        setError("");
        setStart(0);
        setEnd(0);
        setDuration(0);
        setPrompt("");
        setModel(models.includes(config.videoModel || config.model) ? config.videoModel || config.model : models[0] || "");
        void resolveVideoMediaUrl(node.metadata?.storageKey, node.metadata?.content || "")
            .then((source) => {
                if (active) {
                    setUrl(source);
                    if (!source) setError(translateStudio("studioCopy.s3f4fb2bf9975"));
                }
            })
            .catch((cause) => {
                if (active) setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.sfaed21b5f8d1"));
            });
        return () => {
            active = false;
        };
    }, [open, node.id, node.metadata?.storageKey, node.metadata?.content]);
    const requirements = useMemo<ModelRequirements>(
        () => ({
            capability: "video",
            input: { textCount: prompt.trim() ? 1 : 0, imageCount: 0, videoCount: 1, audioCount: 0, characterCount: 0 },
            videoOperation: operation,
            videoSeconds: config.videoSeconds,
            options: modelRequestOptions(config, "video"),
        }),
        [config, prompt, operation],
    );
    const resolvedModel = resolveCompatibleModel(config, model, requirements) || model;
    const operations = useMemo(() => (resolvedModel ? modelCapabilityConfigFor(config, resolvedModel).video?.operations || [] : []).filter((value) => value in operationLabels) as CanvasVideoEditOperation[], [config, resolvedModel]);
    useEffect(() => {
        if (operations.length && !operations.includes(operation)) setOperation(operations[0]);
    }, [operations, operation]);
    const validRange = Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end <= duration && end - start >= 0.1;
    const confirm = () => {
        if (submitted.current || !validRange) return;
        if (mode === "video" && (!models.includes(resolvedModel) || !operations.includes(operation))) {
            message.warning(translateStudio("studioCopy.sf5aab75d849b"));
            return;
        }
        const range = { startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) };
        submitted.current = true;
        onConfirm(mode === "audio" ? { mode, ...range } : { mode, ...range, segments: [{ id: nanoid(), ...range, sourceNodeId: node.id }], model: resolvedModel, operation, prompt: prompt.trim() });
    };
    return (
        <AppModal open={open} onCancel={onClose} title={mode === "video" ? translateStudio("studioCopy.s75e286751ba9") : translateStudio("studioCopy.sbb8e48cd2b2b")} footer={null} width={640} centered destroyOnHidden>
            <div className="space-y-4">
                {url && !error ? (
                    <video
                        ref={player}
                        src={url}
                        controls
                        playsInline
                        preload="metadata"
                        className="max-h-[40vh] w-full rounded-[var(--r-lg)] bg-[var(--media-surface)]"
                        onLoadedMetadata={(event) => {
                            const value = event.currentTarget.duration;
                            if (Number.isFinite(value) && value > 0) {
                                setDuration(value);
                                setEnd(value);
                            } else setError(translateStudio("studioCopy.sfa308eefa87b"));
                        }}
                        onError={() => setError(translateStudio("studioCopy.s53997d2a7668"))}
                    />
                ) : (
                    <p role={error ? "alert" : "status"}>{error || translateStudio("studioCopy.s5fc85f78e914")}</p>
                )}
                <div className="flex flex-wrap items-end gap-3">
                    <label>
                        {translateStudio("studioCopy.sb90c4bc0103b")}
                        <InputNumber aria-label={translateStudio("studioCopy.se994ba845732")} min={0} max={duration} step={0.1} value={start} onChange={(value) => setStart(value ?? 0)} />
                    </label>
                    <label>
                        {translateStudio("studioCopy.sae59579f2e31")}
                        <InputNumber aria-label={translateStudio("studioCopy.s6e804f894b62")} min={0} max={duration} step={0.1} value={end} onChange={(value) => setEnd(value ?? 0)} />
                    </label>
                    <Button
                        disabled={!duration}
                        onClick={() => {
                            if (player.current) {
                                player.current.currentTime = start;
                                void player.current.play().catch(() => undefined);
                            }
                        }}
                    >
                        {translateStudio("studioCopy.s30287694a095")}
                    </Button>
                    <Button
                        disabled={!duration}
                        onClick={() => {
                            setStart(0);
                            setEnd(duration);
                        }}
                    >
                        {translateStudio("studioCopy.s2af79c6a6eec")}
                    </Button>
                </div>
                {mode === "video" ? (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <ModelPicker config={config} value={resolvedModel} onChange={setModel} capability="video" requirements={requirements} fullWidth />
                            <Select value={operation} options={operations.map((value) => ({ value, label: operationLabels[value]! }))} onChange={(value) => setOperation(value as CanvasVideoEditOperation)} />
                        </div>
                        <Input.TextArea
                            aria-label={translateStudio("studioCopy.sbeedfbb96c07")}
                            value={prompt}
                            onChange={(event) => setPrompt(event.target.value)}
                            autoSize={{ minRows: 2, maxRows: 4 }}
                            placeholder={translateStudio("studioCopy.s99949ca23f09")}
                        />
                        <p className="text-xs text-muted-foreground">{translateStudio("studioCopy.se436071679f5")}</p>
                    </>
                ) : (
                    <p className="text-xs text-muted-foreground">{translateStudio("studioCopy.s3c08f90ed99a")}</p>
                )}
                <div className="flex justify-end gap-2">
                    <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                    <Button type="primary" disabled={!validRange || Boolean(error) || (mode === "video" && !models.length)} onClick={confirm}>
                        {mode === "video" ? translateStudio("studioCopy.s9f2bd4904927") : translateStudio("studioCopy.s25f48ad06093")}
                    </Button>
                </div>
            </div>
        </AppModal>
    );
}
