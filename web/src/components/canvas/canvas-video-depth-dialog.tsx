import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useState } from "react";

import { AppModal } from "@/components/ui/product/app-modal";
import { Select } from "@/components/ui/base/select";
import { listVideoProcessingModels } from "@/lib/canvas/canvas-video-processing";
import { videoDepthQuoteRequest, videoDepthSourceError, type VideoDepthParams } from "@/lib/canvas/canvas-video-depth";
import { MEDIAKIT_DEPTH_MAX_SOURCE_SECONDS, modelCapabilityConfigFor } from "@/lib/model-capabilities";
import { modelQuoteDescription } from "@/lib/model-pricing";
import { quoteModel, type LogicalModelQuote } from "@/services/api/logical-models";
import { modelDisplayName, type AiConfig } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";
import type { CanvasNodeData } from "@/types/canvas";

type Props = { node: CanvasNodeData; open: boolean; config: AiConfig; onClose: () => void; onConfirm: (params: VideoDepthParams) => void };

export function CanvasVideoDepthDialog(props: Props) {
    return props.open ? <DepthEditor key={props.node.id} {...props} /> : null;
}

function DepthEditor({ node, config, onClose, onConfirm }: Props) {
    const creditsEnabled = useUserStore((state) => state.features.creditsEnabled);
    const models = useMemo(() => listVideoProcessingModels(config, "depth"), [config]);
    const [model, setModel] = useState(models[0] || "");
    const [quote, setQuote] = useState<LogicalModelQuote | null>(null);
    const [quoteError, setQuoteError] = useState("");
    const maxSeconds = modelCapabilityConfigFor(config, model).video?.processing?.maxSourceSeconds || MEDIAKIT_DEPTH_MAX_SOURCE_SECONDS;
    const sourceError = videoDepthSourceError(node, maxSeconds);
    const ready = Boolean(models.includes(model) && !sourceError);
    const quoteRequest = useMemo(() => (ready ? videoDepthQuoteRequest(config, { model }, node.metadata?.durationMs) : undefined), [ready, config, model, node.metadata?.durationMs]);

    useEffect(() => {
        setQuote(null);
        setQuoteError("");
        if (!creditsEnabled || !quoteRequest) return;
        const controller = new AbortController();
        quoteModel(quoteRequest, controller.signal)
            .then(({ quote: next }) => {
                if (!controller.signal.aborted) setQuote(next);
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) setQuoteError(error instanceof Error ? error.message : translateStudio("studioCopy.s4dbcacd68800"));
            });
        return () => controller.abort();
    }, [creditsEnabled, quoteRequest]);

    return (
        <AppModal
            open
            centered
            title={translateStudio("studioCopy.s8509e9462cd2")}
            width={520}
            onCancel={onClose}
            okText={translateStudio("studioCopy.s66b2dbc6cbdc")}
            okButtonProps={{ disabled: !ready || (creditsEnabled && (!quote || Boolean(quoteError))) }}
            onOk={() => ready && onConfirm({ model })}
            footer={(_, { OkBtn, CancelBtn }) => (
                <div className="flex items-center justify-between gap-3">
                    <span className="text-left text-xs text-muted-foreground">
                        {creditsEnabled ? (quote ? modelQuoteDescription(quote) : quoteError || (quoteRequest ? translateStudio("studioCopy.sa8484085e8fc") : translateStudio("studioCopy.s6ccaf25f21cd"))) : ""}
                    </span>
                    <div className="flex shrink-0 gap-2">
                        <CancelBtn />
                        <OkBtn />
                    </div>
                </div>
            )}
        >
            <p className="mb-4 text-sm text-muted-foreground">{translateStudio("studioCopy.s9bda9cce1ea3")}</p>
            <p className="mb-4 text-sm text-muted-foreground">
                {translateStudio("studioCopy.s2c2eb4d5de58")}
                {maxSeconds}
                {translateStudio("studioCopy.sf1503ac14f83")}
            </p>
            {node.metadata?.durationMs ? (
                <p className="mb-4 text-sm">
                    {translateStudio("studioCopy.saa5e8c835d99")}
                    {(node.metadata.durationMs / 1000).toFixed(1)}
                    {translateStudio("studioCopy.s9dcdc2b289b9")}
                </p>
            ) : null}
            {models.length > 1 ? <Select aria-label={translateStudio("studioCopy.s13e87830ce06")} className="mb-4 w-full" value={model} onChange={setModel} options={models.map((value) => ({ value, label: modelDisplayName(config, value) }))} /> : null}
            {!models.length ? (
                <p role="alert" className="text-sm text-destructive">
                    {translateStudio("studioCopy.s59509797e93c")}
                </p>
            ) : null}
            {sourceError ? (
                <p role="alert" className="text-sm text-destructive">
                    {sourceError}
                </p>
            ) : null}
            {quoteError ? (
                <p role="alert" className="mt-3 text-sm text-destructive">
                    {quoteError}
                </p>
            ) : null}
            {creditsEnabled ? <p className="mt-4 text-xs text-muted-foreground">{translateStudio("studioCopy.s2adc0fc9b124")}</p> : null}
        </AppModal>
    );
}
