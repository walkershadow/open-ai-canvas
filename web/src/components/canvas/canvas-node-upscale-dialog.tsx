import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { Radio, Select } from "antd";
import { AppModal } from "@/components/ui/product/app-modal";
import { MAX_UPSCALE_LONG_EDGE, resolveUpscaleSize, type ImageUpscaleAlgorithm, type ImageUpscaleParams } from "@/lib/canvas/image-operation-plan";
import { useImageToolSource } from "./use-image-tool-source";

export type CanvasImageUpscaleParams = ImageUpscaleParams;
type UpscaleDialogProps = { dataUrl: string; open: boolean; onClose: () => void; onConfirm: (params: CanvasImageUpscaleParams) => void };
const pixelTargets = [1024, 2048, MAX_UPSCALE_LONG_EDGE];

export function CanvasNodeUpscaleDialog(props: UpscaleDialogProps) {
    return props.open && props.dataUrl ? <ResizeEditor key={props.dataUrl} {...props} /> : null;
}

function ResizeEditor({ dataUrl, onClose, onConfirm }: UpscaleDialogProps) {
    const { size, error } = useImageToolSource(dataUrl);
    const [chosen, setChosen] = useState<number | null>(null);
    const [algorithm, setAlgorithm] = useState<ImageUpscaleAlgorithm>("high");
    const edge = size ? Math.max(size.width, size.height) : 0;
    const target = chosen ?? pixelTargets.find((pixels) => pixels > edge) ?? MAX_UPSCALE_LONG_EDGE;
    const output = size ? resolveUpscaleSize(size.width, size.height, target) : null;
    const ready = Boolean(size && target > edge);
    return (
        <AppModal
            open
            centered
            title={translateStudio("studioCopy.s08e1fae613e0")}
            width={760}
            onCancel={onClose}
            okText={translateStudio("studioCopy.s8c240b12be05")}
            okButtonProps={{ disabled: !ready }}
            onOk={() => ready && onConfirm({ targetLongEdge: target, algorithm })}
        >
            <p className="mb-4 text-sm text-muted-foreground">{translateStudio("studioCopy.sb585dd8719c2")}</p>
            <div className="grid gap-5 md:grid-cols-2">
                <figure className="m-0 flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-surface-active p-3">
                    <img alt={translateStudio("studioCopy.sd5134e0ec6fc")} src={dataUrl} draggable={false} className="max-h-[320px] max-w-full object-contain" />
                    <figcaption className="text-sm text-muted-foreground">{size ? translateStudio("studioCopy.sdd53fc14570b", { p0: size.width, p1: size.height }) : error || translateStudio("studioCopy.s0ecc16e7fa2c")}</figcaption>
                </figure>
                <div className="flex flex-col gap-5">
                    <label className="flex flex-col gap-2 text-sm">
                        {translateStudio("studioCopy.s480a282cf5dc")}
                        <Select aria-label={translateStudio("studioCopy.s480a282cf5dc")} value={target} onChange={setChosen} options={pixelTargets.map((pixels) => ({ value: pixels, label: `${pixels} px`, disabled: pixels <= edge }))} />
                    </label>
                    <fieldset className="space-y-2">
                        <legend className="mb-2 text-sm">{translateStudio("studioCopy.sbdd334bceb32")}</legend>
                        <Radio.Group value={algorithm} onChange={(event) => setAlgorithm(event.target.value)} className="flex flex-col gap-2">
                            <Radio value="high">{translateStudio("studioCopy.s6bfa95230ebf")}</Radio>
                            <Radio value="bilinear">{translateStudio("studioCopy.sfff4cd42bfff")}</Radio>
                            <Radio value="nearest">{translateStudio("studioCopy.s34b2f6cb5ab3")}</Radio>
                        </Radio.Group>
                    </fieldset>
                    <output className="text-sm">{output ? translateStudio("studioCopy.sf475d9536929", { p0: output.width, p1: output.height }) : translateStudio("studioCopy.s9bd754654d43")}</output>
                    {error || (size && !ready) ? (
                        <p role="alert" className="text-sm text-destructive">
                            {error || (edge >= MAX_UPSCALE_LONG_EDGE ? translateStudio("studioCopy.s8f3714b4d273") : translateStudio("studioCopy.sbcf53f94d780"))}
                        </p>
                    ) : null}
                </div>
            </div>
        </AppModal>
    );
}
