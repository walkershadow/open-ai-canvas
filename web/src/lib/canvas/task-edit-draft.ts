import type { GenerationTask } from "@/services/api/task-center";
import { resourceFileUrl, resourceIdFromStorageKey } from "@/services/api/resources";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { createCanvasNode } from "./canvas-project-domain";
import { GENERATION_CONTRACT_VERSION, GENERATION_OPTION_FIELDS } from "./generation-contract.generated";
import { generationSpecMetadata, validateGenerationSpec } from "./generation-contract";
import { encodeChannelModel, type AiConfig } from "@/stores/use-config-store";
import type { ModelCatalogResponse } from "@/services/api/logical-models";

/** Copy only editable fields. Provider credentials, task IDs and execution state never enter the draft. */
export function taskEditDraft(task: GenerationTask, available: AiConfig, catalog: ModelCatalogResponse) {
    const mode = task.type.replace(/^canvas_/, "");
    if (!["image", "video", "audio"].includes(mode) || !task.inputJson) throw new Error("Task input is unavailable");
    const input = JSON.parse(task.inputJson);
    const edit = input.editable;
    if (!edit?.complete) throw new Error("Task references are incomplete");
    if (task.operation && !["text_to_video", "image_to_video", "reference_to_video", "audio_to_video"].includes(task.operation) && mode === "video") throw new Error("Unsupported video operation");
    const config = edit.parameters || {};
    const options: Record<string, unknown> = {};
    for (const field of GENERATION_OPTION_FIELDS) {
        if (!(field.modes as readonly string[]).includes(mode)) continue;
        const value = config[field.task];
        if (value === undefined || value === "") continue;
        options[field.name] = field.kind === "number" ? Number(value) : field.kind === "boolean" ? value === true || value === "true" : String(value);
    }
    const nodes: CanvasNodeData[] = [];
    const bindings = [];
    for (const kind of ["image", "video", "audio"] as const) {
        const refs = edit.references.filter((ref: { kind: string }) => ref.kind === kind);
        for (const ref of refs) {
            const resourceId = resourceIdFromStorageKey(ref.storageKey);
            // Never silently drop a reference or persist a signed upstream URL.
            if (!resourceId) throw new Error("A reference cannot be restored");
            const node = createCanvasNode(
                kind as CanvasNodeType,
                { x: 180, y: 180 + nodes.length * 280 },
                {
                    content: resourceFileUrl(resourceId),
                    storageKey: ref.storageKey,
                    status: "success",
                    naturalWidth: ref.width,
                    naturalHeight: ref.height,
                    durationMs: ref.durationMs,
                    mimeType: ref.mimeType,
                },
            );
            nodes.push(node);
            bindings.push({ id: node.id, nodeId: node.id, mediaType: kind, role: "reference", order: bindings.length, resolution: "latest" });
        }
    }
    if (input.mask) throw new Error("Masked edits must be recreated in the canvas");
    if (task.operation === "image_to_video" && (nodes.length > 2 || nodes.some((node) => node.type !== CanvasNodeType.Image))) throw new Error("Unsupported frame references");
    const catalogMatches = (catalog.channels || []).flatMap((channel) => channel.models.filter((model) => model.available && model.capability === mode && (model.id === task.model || model.modelKey === task.model)).map((model) => ({ channel, model })));
    if (catalogMatches.length !== 1) throw new Error("Original model is unavailable or ambiguous");
    const selected = catalogMatches[0];
    const modelKey = selected.model.modelKey;
    const matches = available.channels.filter((channel) => channel.enabled !== false && channel.id === selected.channel.id && channel.models.includes(modelKey));
    const channel = matches.length === 1 ? matches[0] : undefined;
    const cost = channel?.modelCosts?.find((item) => item.model === modelKey);
    const modelSelection = cost?.logicalModelId ? { kind: "logical", logicalModelId: cost.logicalModelId } : channel ? { kind: "channel", channelId: channel.id, modelKey } : undefined;
    if (!modelSelection) throw new Error("Original model selection is unavailable");
    const spec = validateGenerationSpec({ version: GENERATION_CONTRACT_VERSION, mode, prompt: task.prompt, modelSelection, options, referenceBindings: bindings, textInputMode: "prompt-only" });
    const output = createCanvasNode(
        mode as CanvasNodeType,
        { x: 650, y: 180 },
        {
            ...generationSpecMetadata(spec),
            prompt: task.prompt,
            generationMode: spec.mode,
            status: "idle",
            references: nodes.map((node) => node.id),
            videoReferenceMode: task.operation === "image_to_video" ? "frames" : bindings.length ? "all" : "text",
            videoStartFrameNodeId: task.operation === "image_to_video" ? nodes[0]?.id : undefined,
            videoEndFrameNodeId: task.operation === "image_to_video" ? nodes[1]?.id : undefined,
        },
    );
    if (channel) output.metadata = { ...output.metadata, model: encodeChannelModel(channel.id, modelKey) };
    nodes.push(output);
    return { title: task.prompt.slice(0, 80), nodes, connections: [] };
}
