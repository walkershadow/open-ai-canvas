import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { Alert, Button, Input, Modal, Spin } from "antd";
import { FileText, RefreshCw, ScanText, X, Check } from "lucide-react";

import { modelDisplayName, useEffectiveConfig } from "@/stores/use-config-store";
import { canvasTextDetectionModel, canvasTextDetectionPriceLabel, canvasTextDetectionSupportError } from "./canvas-node-text-detection";

export type CanvasImageTextLine = { original: string; text: string; location: string };
export type CanvasImageTextEditPayload = { lines: CanvasImageTextLine[] };

export function buildCanvasTextEditPrompt(lines: CanvasImageTextLine[]) {
    const changed = lines.filter((line) => line.text.trim() && line.text !== line.original);
    return `编辑提供的原图，仅修改指定位置的文字。保持原图构图、字体风格、字号、颜色、排版、材质和其他画面细节不变，不要新增水印或其他文字。${changed.map((line) => `在“${line.location}”位置，将“${line.original}”改为“${line.text}”。`).join("\n")}`;
}

export function CanvasNodeTextEditDialog({ dataUrl, open, onClose, onDetect, onConfirm }: { dataUrl: string; open: boolean; onClose: () => void; onDetect: () => Promise<CanvasImageTextLine[]>; onConfirm: (payload: CanvasImageTextEditPayload) => void }) {
    const config = useEffectiveConfig();
    const [lines, setLines] = useState<CanvasImageTextLine[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    // 是否已经发起过识别：打开弹窗只展示说明，用户点击后才调用计费的文字模型。
    const [requested, setRequested] = useState(false);
    const model = canvasTextDetectionModel(config);
    const modelName = model ? modelDisplayName(config, model) : "";
    const priceLabel = canvasTextDetectionPriceLabel(config, model);
    const supportError = canvasTextDetectionSupportError(config, model);

    const detect = async () => {
        setRequested(true);
        setLoading(true);
        setError("");
        try {
            const detected = await onDetect();
            setLines(detected.map((line) => ({ ...line, text: line.text || line.original })));
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.s1635b4ddb6a8"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        setLines([]);
        setError("");
        setLoading(false);
        setRequested(false);
    }, [dataUrl, open]);

    const changed = lines.some((line) => line.text.trim() && line.text !== line.original);
    const billingNote = modelName ? translateStudio("studioCopy.s3055bf6ab22c", { p0: modelName, p1: priceLabel ? `（${priceLabel}）` : "" }) : translateStudio("studioCopy.sd1afa6b2aa3d");

    const body = loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm opacity-65">
            <Spin size="small" />
            {translateStudio("studioCopy.s9460d30dd9f3")}
        </div>
    ) : error ? (
        <div className="space-y-3">
            <Alert type="error" showIcon message={error} />
            <Button onClick={() => void detect()}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>
        </div>
    ) : !requested ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-sm opacity-65">{billingNote}</p>
            {supportError ? <Alert type="warning" showIcon className="text-left" message={supportError} /> : null}
            <Button type="primary" icon={<ScanText className="size-4" />} disabled={Boolean(supportError)} onClick={() => void detect()}>
                {translateStudio("studioCopy.s3c7b6fdb2537")}
            </Button>
        </div>
    ) : lines.length ? (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            {lines.map((line, index) => (
                <div key={`${line.original}-${index}`} className="rounded-xl border p-3">
                    <div className="mb-2 flex items-center gap-2 text-xs opacity-60">
                        <FileText className="size-3.5" />
                        <span>
                            {translateStudio("studioCopy.saf50a0fe2a50")}
                            {index + 1}
                            {translateStudio("studioCopy.s7049a63d1e72")}
                            {line.location}
                        </span>
                    </div>
                    <Input value={line.text} placeholder={line.original} onChange={(event) => setLines((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, text: event.target.value } : item)))} />
                </div>
            ))}
        </div>
    ) : (
        <div className="flex flex-1 items-center justify-center text-sm opacity-55">{translateStudio("studioCopy.s5aa0b089cb8a")}</div>
    );

    return (
        <Modal open={open && Boolean(dataUrl)} onCancel={onClose} footer={null} centered destroyOnHidden width={980} title={translateStudio("studioCopy.s84da65f23af8")}>
            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_390px]">
                <div className="grid min-h-[360px] place-items-center overflow-hidden rounded-xl bg-black/5 p-3 dark:bg-white/[0.04]">
                    <img src={dataUrl} alt={translateStudio("studioCopy.s60ca1a34e55a")} className="max-h-[64vh] max-w-full object-contain" draggable={false} />
                </div>
                <div className="flex min-h-[360px] flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h3 className="text-lg font-semibold">{translateStudio("studioCopy.s57c3456d6fc1")}</h3>
                            <p className="mt-1 text-sm opacity-60">{translateStudio("studioCopy.sc081d174aef6")}</p>
                        </div>
                        {requested ? (
                            <Button size="small" icon={<RefreshCw className="size-3.5" />} onClick={() => void detect()} disabled={loading}>
                                {translateStudio("studioCopy.s30e247bc6e8c")}
                            </Button>
                        ) : null}
                    </div>
                    {body}
                    <div className="mt-auto flex justify-end gap-2 border-t pt-3">
                        <Button icon={<X className="size-4" />} onClick={onClose}>
                            {translateStudio("studioCopy.s2cd0f3be8738")}
                        </Button>
                        <Button type="primary" icon={<Check className="size-4" />} disabled={!changed || loading} onClick={() => onConfirm({ lines })}>
                            {translateStudio("studioCopy.sc20eedb34952")}
                        </Button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
