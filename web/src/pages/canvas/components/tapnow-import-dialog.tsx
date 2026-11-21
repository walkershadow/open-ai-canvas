import { translate as translateStudio } from "@/i18n";
import { App, Button, Input, Modal, Tag } from "antd";
import { CircleAlert, ExternalLink, Import, LoaderCircle } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { formatTapNowBatchTime, parseTapNowShareID } from "@/lib/canvas/tapnow-import";
import { importTapNowCanvas, type TapNowImportResult } from "@/services/api/tapnow";
import { CanvasNodeType, type CanvasConnection, type CanvasNodeData, type ViewportTransform } from "@/types/canvas";
import type { CanvasImportSaveStatus } from "../canvas-import-save";

type Props = {
    open: boolean;
    projectId: string;
    viewport: ViewportTransform;
    viewportSize: { width: number; height: number };
    onClose: () => void;
    onApply: (nodes: CanvasNodeData[], connections: CanvasConnection[]) => Promise<CanvasImportSaveStatus>;
};

function buildCanvasNodes(result: TapNowImportResult, viewport: ViewportTransform, viewportSize: { width: number; height: number }) {
    const minX = Math.min(...result.nodes.map((node) => node.x));
    const minY = Math.min(...result.nodes.map((node) => node.y));
    const maxX = Math.max(...result.nodes.map((node) => node.x + node.width));
    const maxY = Math.max(...result.nodes.map((node) => node.y + node.height));
    const offsetX = (viewportSize.width / 2 - viewport.x) / viewport.k - (minX + maxX) / 2;
    const offsetY = (viewportSize.height / 2 - viewport.y) / viewport.k - (minY + maxY) / 2;
    return result.nodes.map<CanvasNodeData>((node) => ({
        id: node.id,
        type: node.type === "video" ? CanvasNodeType.Video : node.type === "audio" ? CanvasNodeType.Audio : node.type === "text" ? CanvasNodeType.Text : CanvasNodeType.Image,
        title: node.title,
        position: { x: node.x + offsetX, y: node.y + offsetY },
        width: node.width,
        height: node.height,
        metadata: {
            content: node.content,
            prompt: node.prompt,
            model: node.model,
            size: node.size,
            quality: node.quality,
            seconds: node.seconds,
            vquality: node.vquality,
            generateAudio: node.generateAudio,
            status: node.status || "idle",
            errorDetails: node.errorDetails,
            naturalWidth: node.naturalWidth,
            naturalHeight: node.naturalHeight,
            durationMs: node.durationMs,
            mimeType: node.mimeType,
            importSource: node.metadata,
        },
    }));
}

export function TapNowImportDialog({ open, projectId, viewport, viewportSize, onClose, onApply }: Props) {
    const { message } = App.useApp();
    const [value, setValue] = useState("");
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<TapNowImportResult | null>(null);
    const [saveStarted, setSaveStarted] = useState(false);
    const applyingRef = useRef(false);
    const shareID = useMemo(() => parseTapNowShareID(value), [value]);

    const reset = () => {
        setValue("");
        setResult(null);
        setSaveStarted(false);
    };

    const close = () => {
        if (loading) return;
        reset();
        onClose();
    };

    const changeValue = (nextValue: string) => {
        setValue(nextValue);
        setResult(null);
        setSaveStarted(false);
    };

    const load = async () => {
        if (!shareID) {
            message.error(translateStudio("studioCopy.se222320d75b9"));
            return;
        }
        setLoading(true);
        try {
            setResult(await importTapNowCanvas(projectId, shareID));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s51ec2e364945"));
        } finally {
            setLoading(false);
        }
    };

    const apply = async () => {
        if (!result || applyingRef.current) return;
        applyingRef.current = true;
        setSaveStarted(true);
        setLoading(true);
        try {
            const status = await onApply(buildCanvasNodes(result, viewport, viewportSize), result.connections);
            reset();
            onClose();
            const summary = translateStudio("studioCopy.sa4472ad813d6", { p0: result.importedNodeCount, p1: result.importedConnectionCount });
            if (status === "pending") message.warning(translateStudio("studioCopy.sbc4844bb873d", { p0: summary }));
            else message.success(translateStudio("studioCopy.s17acfbdb973e", { p0: summary }));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s7c67ec880be7"));
        } finally {
            applyingRef.current = false;
            setLoading(false);
        }
    };

    const hasWarnings = result ? Boolean(result.skippedNodes.length || result.skippedConnections.length || result.multiResultNodeCount || result.reusedFailedNodeCount || result.placeholderNodeCount || result.warnings.length) : false;

    return (
        <Modal
            className="workspace-modal"
            open={open}
            onCancel={close}
            title={translateStudio("studioCopy.s3b6137932999")}
            width={620}
            footer={
                result ? (
                    [
                        <Button key="close" onClick={close}>
                            {translateStudio("studioCopy.s3fd47edce45b")}
                        </Button>,
                        <Button key="apply" type="primary" icon={<Import className="size-4" />} loading={loading} onClick={() => void apply()}>
                            {saveStarted ? translateStudio("library.tasks.row.retrySave") : translateStudio("studioCopy.s4a8d6841b402")}
                        </Button>,
                    ]
                ) : (
                    <Button type="primary" loading={loading} onClick={() => void load()}>
                        {translateStudio("studioCopy.s43677fcc9314")}
                    </Button>
                )
            }
        >
            <div className="space-y-4">
                <div>
                    <label className="mb-2 block text-sm font-medium">{translateStudio("studioCopy.s52f158f0eb95")}</label>
                    <Input
                        value={value}
                        onChange={(event) => changeValue(event.target.value)}
                        placeholder={translateStudio("studioCopy.s8bc41b82bff7")}
                        disabled={loading}
                        suffix={shareID && value !== shareID ? <ExternalLink className="size-4 text-foreground/35" /> : null}
                    />
                </div>
                {loading && !result ? (
                    <div className="flex items-center gap-2 text-sm text-foreground/55">
                        <LoaderCircle className="size-4 animate-spin" />
                        {translateStudio("studioCopy.sdb4ec53ca361")}
                    </div>
                ) : null}
                {result ? (
                    <div className="space-y-3">
                        <div className="rounded-xl p-4" style={{ background: "var(--library-surface)" }}>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <div className="text-sm font-semibold">{result.projectName || translateStudio("studioCopy.s2fe1ccf5bcff")}</div>
                                    <div className="mt-1 text-sm text-foreground/60">
                                        {translateStudio("studioCopy.sbf803436434f")}
                                        {result.importedNodeCount}
                                        {translateStudio("studioCopy.s8a7af21053e0")}
                                        {result.importedConnectionCount}
                                        {translateStudio("studioCopy.s644a684b6eb8")}
                                    </div>
                                </div>
                                <Tag color="blue">
                                    {translateStudio("studioCopy.s15bf7fdb4e2e")}
                                    {formatTapNowBatchTime(result.batchCreatedAt)}
                                </Tag>
                            </div>
                            <div className="mt-3 text-xs leading-5 text-foreground/50">{translateStudio("studioCopy.sc1eca068a123")}</div>
                        </div>
                        {hasWarnings ? (
                            <div className="flex items-start gap-2 rounded-lg px-3 py-2 text-xs leading-5 text-foreground/60" style={{ background: "var(--surface-hover)" }}>
                                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                                <div>
                                    {result.skippedNodes.length ? (
                                        <div>
                                            {result.skippedNodes.length}
                                            {translateStudio("studioCopy.s53673a9bdef1")}
                                        </div>
                                    ) : null}
                                    {!result.skippedNodes.length && result.skippedConnections.length ? (
                                        <div>
                                            {result.skippedConnections.length}
                                            {translateStudio("studioCopy.s5c2c02a0958b")}
                                        </div>
                                    ) : null}
                                    {result.reusedFailedNodeCount ? (
                                        <div>
                                            {result.reusedFailedNodeCount}
                                            {translateStudio("studioCopy.s705a17dce57a")}
                                        </div>
                                    ) : null}
                                    {result.placeholderNodeCount ? (
                                        <div>
                                            {result.placeholderNodeCount}
                                            {translateStudio("studioCopy.s1fb9a105b8e3")}
                                        </div>
                                    ) : null}
                                    {result.multiResultNodeCount ? (
                                        <div>
                                            {result.multiResultNodeCount}
                                            {translateStudio("studioCopy.s598ab8f1a476")}
                                        </div>
                                    ) : null}
                                    {result.warnings.map((warning, index) => (
                                        <div key={`${warning.id || "warning"}-${index}`}>{warning.message}</div>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                        <div className="flex flex-wrap gap-2">
                            <Tag>{saveStarted ? translateStudio("studioCopy.sb2c88c6a696f") : translateStudio("studioCopy.s27c56c25b113")}</Tag>
                        </div>
                    </div>
                ) : null}
            </div>
        </Modal>
    );
}
