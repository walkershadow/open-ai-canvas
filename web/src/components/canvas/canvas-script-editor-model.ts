import { translate as translateStudio } from "@/i18n";
import { storyboardRowVideoPrompt } from "@/lib/canvas/canvas-project-domain";
import { CanvasNodeType, type CanvasNodeData, type StoryboardColumn, type StoryboardRow } from "@/types/canvas";

export const STORYBOARD_READING_COLUMNS: StoryboardColumn[] = ["shotNumber", "plotDescription", "dialogue", "assets"];
export const STORYBOARD_COLUMN_OPTIONS: Array<{ label: string; value: StoryboardColumn }> = [
    { label: translateStudio("studioCopy.sbec5dd6e9068"), value: "shotNumber" },
    { label: translateStudio("studioCopy.s04a95e0654d3"), value: "durationSeconds" },
    { label: translateStudio("studioCopy.se85f0c1ba153"), value: "plotDescription" },
    { label: translateStudio("studioCopy.s771a652307c6"), value: "dialogue" },
    { label: translateStudio("studioCopy.sfd59c31b819c"), value: "narrativeIntent" },
    { label: translateStudio("studioCopy.se5af6913e63b"), value: "viewerPOV" },
    { label: translateStudio("studioCopy.saa1792097de8"), value: "performanceBlocking" },
    { label: translateStudio("studioCopy.sa17a09842c33"), value: "shotSize" },
    { label: translateStudio("studioCopy.s7f1bc9fc4867"), value: "emotion" },
    { label: translateStudio("studioCopy.s1a2178a0b931"), value: "lightingAndAtmosphere" },
    { label: translateStudio("studioCopy.s5e9d80d0e3c3"), value: "audioEffects" },
    { label: translateStudio("studioCopy.s71206dae0989"), value: "camera" },
    { label: translateStudio("studioCopy.scfcc288e1d3d"), value: "motion" },
    { label: translateStudio("studioCopy.s8efb602bdac8"), value: "timeBeats" },
    { label: translateStudio("studioCopy.s6b2e136cfb42"), value: "imageGenerationPrompt" },
    { label: translateStudio("studioCopy.s44cb4aae5051"), value: "videoMotionPrompt" },
    { label: translateStudio("studioCopy.s1f06e5136ee7"), value: "assets" },
    { label: translateStudio("studioCopy.sd1e151da8e19"), value: "continuityOut" },
    { label: translateStudio("studioCopy.s543abb26d532"), value: "negativePrompt" },
];

export function storyboardReadingColumns(columns?: StoryboardColumn[]) {
    const previousDefaults: StoryboardColumn[][] = [
        ["shotNumber", "durationSeconds", "videoMotionPrompt", "dialogue", "assets"],
        ["shotNumber", "durationSeconds", "plotDescription", "dialogue"],
        ["shotNumber", "plotDescription", "videoMotionPrompt", "dialogue"],
    ];
    if (!columns?.length || previousDefaults.some((preset) => preset.length === columns.length && preset.every((column) => columns.includes(column)))) return STORYBOARD_READING_COLUMNS;
    return columns;
}

// 只计算本次可提交的缺失产物；任务创建、配额确认与去重仍由现有生成链路执行。
export function storyboardGenerationTargets(script: CanvasNodeData, rows: StoryboardRow[], nodes: CanvasNodeData[]) {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const activeIds = new Set((script.metadata?.generationBatches || []).flatMap((batch) => batch.items.filter((item) => ["waiting", "submitting", "queued", "running"].includes(item.status)).map((item) => item.nodeId)));
    const latestItems = new Map((script.metadata?.generationBatches || []).flatMap((batch) => batch.items.map((item) => [item.nodeId, item] as const)));
    const uncertain = (id?: string) => Boolean(id && latestItems.get(id)?.status === "failed" && latestItems.get(id)?.costUncertain);
    const output = (id: string | undefined, type: CanvasNodeType) => {
        const node = id ? nodeById.get(id) : undefined;
        return node?.type === type ? node : undefined;
    };
    const available = (node?: CanvasNodeData) => !node?.metadata?.content && !node?.metadata?.storageKey && node?.metadata?.status !== "loading" && (!node || !activeIds.has(node.id));
    const keyframe = script.metadata?.storyboardVideoInputMode === "keyframe";
    const pendingImages = rows.filter((row) => (row.imageGenerationPrompt || row.plotDescription).trim() && available(output(row.imageNodeId, CanvasNodeType.Image)));
    const pendingVideos = rows.filter((row) => storyboardRowVideoPrompt(row) && available(output(row.videoNodeId, CanvasNodeType.Video)));
    const missingKeyframeCount = keyframe ? pendingVideos.filter((row) => !output(row.imageNodeId, CanvasNodeType.Image)?.metadata?.content).length : 0;
    const readyVideos = pendingVideos.filter((row) => !keyframe || Boolean(output(row.imageNodeId, CanvasNodeType.Image)?.metadata?.content));
    return {
        imageIds: pendingImages.filter((row) => !uncertain(row.imageNodeId)).map((row) => row.id),
        videoIds: readyVideos.filter((row) => !uncertain(row.videoNodeId)).map((row) => row.id),
        uncertainImageIds: pendingImages.filter((row) => uncertain(row.imageNodeId)).map((row) => row.id),
        uncertainVideoIds: readyVideos.filter((row) => uncertain(row.videoNodeId)).map((row) => row.id),
        missingKeyframeCount,
    };
}
