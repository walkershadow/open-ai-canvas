import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { Button, Input, Modal } from "antd";
import { X, PenLine } from "lucide-react";
import { ModelPicker } from "@/components/model-picker";
import type { AiConfig } from "@/stores/use-config-store";
import { defaultImageParamsForModel } from "@/lib/model-selection";

export type CanvasImageEditPayload = { prompt: string; generationConfig?: Partial<Pick<AiConfig, "model" | "imageModel" | "size" | "quality" | "transparentBackground">> };

export function CanvasNodeImageEditDialog({
    dataUrl,
    open,
    config,
    preset,
    onClose,
    onConfirm,
}: {
    dataUrl: string;
    open: boolean;
    onClose: () => void;
    onConfirm: (payload: CanvasImageEditPayload) => void;
    config: AiConfig;
    preset?: "remove-background" | null;
}) {
    const [prompt, setPrompt] = useState(preset === "remove-background" ? translateStudio("studioCopy.sd919e1edde73") : "");
    const [generationConfig, setGenerationConfig] = useState<AiConfig>(config);

    useEffect(() => {
        if (open) setPrompt(preset === "remove-background" ? translateStudio("studioCopy.sd919e1edde73") : "");
        if (open) setGenerationConfig(config);
    }, [config, open, dataUrl]);

    return (
        <Modal open={open && Boolean(dataUrl)} onCancel={onClose} footer={null} centered destroyOnHidden width={860} title={preset === "remove-background" ? translateStudio("studioCopy.s8b73190013d8") : translateStudio("studioCopy.sd721fd5257b8")}>
            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_300px]">
                <div className="grid min-h-[320px] place-items-center overflow-hidden rounded-xl bg-black/5 p-3 dark:bg-white/[0.04]">
                    <img src={dataUrl} alt={translateStudio("studioCopy.s60ca1a34e55a")} className="max-h-[58vh] max-w-full object-contain" draggable={false} />
                </div>
                <div className="flex flex-col gap-4">
                    <div>
                        <h3 className="text-lg font-semibold">{preset === "remove-background" ? translateStudio("studioCopy.s8b73190013d8") : translateStudio("studioCopy.s30ceb44a0d02")}</h3>
                        <p className="mt-1 text-sm opacity-60">{translateStudio("studioCopy.s1002558ef6c1")}</p>
                    </div>
                    <Input.TextArea autoFocus rows={7} value={prompt} placeholder={translateStudio("studioCopy.s569ce56e017d")} onChange={(event) => setPrompt(event.target.value)} />
                    <div className="space-y-2">
                        <div className="text-sm font-medium opacity-75">{translateStudio("studioCopy.sc7ea2c9bc431")}</div>
                        <ModelPicker
                            config={generationConfig}
                            value={generationConfig.imageModel || generationConfig.model}
                            capability="image"
                            fullWidth
                            showSelectedPrice={false}
                            onChange={(model) => setGenerationConfig((current) => ({ ...current, model, imageModel: model, ...defaultImageParamsForModel(current, model) }))}
                        />
                    </div>
                    <div className="mt-auto flex justify-end gap-2">
                        <Button icon={<X className="size-4" />} onClick={onClose}>
                            {translateStudio("studioCopy.s2cd0f3be8738")}
                        </Button>
                        <Button
                            type="primary"
                            icon={<PenLine className="size-4" />}
                            disabled={!prompt.trim()}
                            onClick={() =>
                                onConfirm({
                                    prompt: prompt.trim(),
                                    generationConfig: {
                                        model: generationConfig.model,
                                        imageModel: generationConfig.imageModel,
                                        size: generationConfig.size,
                                        quality: generationConfig.quality,
                                        ...(preset === "remove-background" ? { transparentBackground: "true" } : {}),
                                    },
                                })
                            }
                        >
                            {translateStudio("studioCopy.sa8206ab14565")}
                        </Button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
