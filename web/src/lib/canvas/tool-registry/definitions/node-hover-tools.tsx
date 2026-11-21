import { translate as translateStudio } from "@/i18n";
import {
    AudioLines,
    Captions,
    CircleCheckBig,
    Clapperboard,
    Download,
    FolderPlus,
    History,
    Images,
    Image as ImageIcon,
    Info,
    LoaderCircle,
    Lock,
    Maximize2,
    MessageSquare,
    Minus,
    Music2,
    Plus,
    RefreshCw,
    RotateCcw,
    RotateCw,
    Scissors,
    Settings2,
    Trash2,
    Unlock,
    Upload,
    UserRound,
    Video,
    ImageUpscale,
    Layers,
} from "lucide-react";

import { CONTENT_MODERATION_ERROR_CODE, isContentModerationError } from "@/lib/generation-error";
import { registerToolbarTools, type ToolContext, type ToolDefinition } from "@/lib/canvas/tool-registry";
import { CanvasNodeType } from "@/types/canvas";
import { isCanvasImageSourceNode } from "@/lib/canvas/canvas-image-source";
import { canRotateCanvasImage, currentImageRotation } from "@/lib/canvas/canvas-image-rotation";
import { hasMediaVersionHistory, listMediaVersions } from "@/lib/canvas/canvas-media-versions";
import { canRemakeCanvasVideo } from "@/lib/canvas/canvas-video-regeneration";

// 节点状态判定辅助函数——从 ToolContext 派生
function isImage(ctx: ToolContext) {
    return ctx.node?.type === CanvasNodeType.Image;
}
function isVideo(ctx: ToolContext) {
    return ctx.node?.type === CanvasNodeType.Video;
}
function isAudio(ctx: ToolContext) {
    return ctx.node?.type === CanvasNodeType.Audio;
}
function isText(ctx: ToolContext) {
    return ctx.node?.type === CanvasNodeType.Text;
}
function isConfig(ctx: ToolContext) {
    return ctx.node?.type === CanvasNodeType.Config;
}
function hasMediaPayload(ctx: ToolContext) {
    return Boolean(ctx.nodeMetadata?.content || ctx.nodeMetadata?.storageKey || ctx.nodeMetadata?.previewContent);
}
function hasImage(ctx: ToolContext) {
    return isImage(ctx) && hasMediaPayload(ctx);
}
function hasVideo(ctx: ToolContext) {
    return isVideo(ctx) && hasMediaPayload(ctx);
}
function hasAudio(ctx: ToolContext) {
    return isAudio(ctx) && Boolean(ctx.nodeMetadata?.content || ctx.nodeMetadata?.storageKey);
}
function isCharacterReference(ctx: ToolContext) {
    return isText(ctx) && ctx.nodeMetadata?.workflowKind === "character" && Boolean(ctx.nodeMetadata?.characterAssetId);
}
function isEditableText(ctx: ToolContext) {
    return isText(ctx) && !isCharacterReference(ctx);
}
function canOpenDialog(ctx: ToolContext) {
    return isEditableText(ctx) || (isImage(ctx) && !isCanvasImageSourceNode(ctx.node)) || isVideo(ctx);
}
function simpleMode(ctx: ToolContext) {
    return ctx.workspaceMode === "simple";
}
function isImageBatchRoot(ctx: ToolContext) {
    return isImage(ctx) && Boolean(ctx.nodeMetadata?.isBatchRoot && ctx.nodeMetadata.batchChildIds?.length);
}
function canRetry(ctx: ToolContext) {
    if (ctx.nodeMetadata?.fileUpload) return false;
    const requiresPromptChange = ctx.nodeMetadata?.generationErrorCode === CONTENT_MODERATION_ERROR_CODE || isContentModerationError(ctx.nodeMetadata?.errorDetails);
    const batchHasFailures = isImageBatchRoot(ctx) && (ctx.nodeMetadata?.batchFailedCount || (ctx.nodeMetadata?.status === "error" ? 1 : 0)) > 0;
    return (ctx.nodeMetadata?.status === "error" || (batchHasFailures && ctx.nodeMetadata?.status !== "loading")) && !requiresPromptChange;
}

export const nodeHoverToolbarTools: ToolDefinition[] = [
    {
        id: "createEditCopy",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s3eafaf1ff568"),
        displayLabel: translateStudio("studioCopy.s3eafaf1ff568"),
        icon: <Images className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 195,
        nodeToolbar: { group: "process", order: 5, section: translateStudio("studioCopy.s67a8628612fe"), description: translateStudio("studioCopy.s2f3d9d751d2e") },
        applicable: (ctx) => hasImage(ctx) && !ctx.nodeMetadata?.imageLayerGroup && !ctx.nodeMetadata?.imageLayer && !ctx.nodeMetadata?.layerExtraction,
        disabled: (ctx) => Boolean(ctx.nodeMetadata?.fileUpload) || !ctx.handlers.onNodeCreateEditCopy,
        run: (ctx) => ctx.handlers.onNodeCreateEditCopy?.(ctx.node!),
    },
    ...(
        [
            { id: "rotateClockwise", label: translateStudio("studioCopy.s34e3e133cb32"), direction: 1, icon: <RotateCw className="size-3.5" /> },
            { id: "rotateCounterclockwise", label: translateStudio("studioCopy.s8747b17debd0"), direction: -1, icon: <RotateCcw className="size-3.5" /> },
            { id: "restoreImageOrientation", label: translateStudio("studioCopy.sda247cbdace5"), direction: 0, icon: <RefreshCw className="size-3.5" /> },
        ] as const
    ).map((rotation, index): ToolDefinition => ({
        id: rotation.id,
        toolbar: "node-hover",
        category: "node-state",
        label: rotation.label,
        displayLabel: rotation.label,
        icon: rotation.icon,
        defaultVisible: true,
        defaultOrder: 200 + index,
        nodeToolbar: {
            group: (ctx) => (ctx.nodeMetadata?.imageEditSourceNodeId && rotation.direction !== 0 ? "primary" : "process"),
            order: 25 + index,
            section: translateStudio("studioCopy.s555b678c655e"),
            description: translateStudio("studioCopy.s2c2d6ad8d002"),
        },
        applicable: (ctx) => hasImage(ctx) && !ctx.nodeMetadata?.imageLayerGroup && !ctx.nodeMetadata?.imageLayer && !ctx.nodeMetadata?.layerExtraction,
        disabled: (ctx) => !ctx.node || !canRotateCanvasImage(ctx.node) || Boolean(ctx.rotatingImage) || !ctx.handlers.onNodeRotateImage || (rotation.direction === 0 && !currentImageRotation(ctx.node)?.quarterTurns),
        run: (ctx) => ctx.handlers.onNodeRotateImage?.(ctx.node!, rotation.direction),
    })),
    // 基础工具组
    {
        id: "info",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (isCharacterReference(ctx) ? translateStudio("studioCopy.s6c62653cc101") : translateStudio("studioCopy.s2d5ffcbddfdd")),
        displayLabel: (ctx) => (isCharacterReference(ctx) ? translateStudio("studioCopy.sd861fbf1546c") : translateStudio("studioCopy.s7f09c51b8909")),
        icon: (ctx) => (isCharacterReference(ctx) ? <UserRound className="size-3.5" /> : <Info className="size-3.5" />),
        defaultVisible: true,
        defaultOrder: 10,
        nodeToolbar: {
            group: (ctx) => (isCharacterReference(ctx) || (!isImage(ctx) && !isVideo(ctx) && !isAudio(ctx) && !isEditableText(ctx) && !isConfig(ctx)) ? "primary" : "more"),
            order: 10,
            section: translateStudio("studioCopy.sf814219df08a"),
            description: translateStudio("studioCopy.s3f00e22b4976"),
        },
        run: (ctx) => ctx.handlers.onNodeInfo(ctx.node!),
    },
    {
        id: "delete",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s5ac9486e7397"),
        displayLabel: translateStudio("studioCopy.s5ac9486e7397"),
        icon: <Trash2 className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 20,
        nodeToolbar: { group: "more", order: 1000, section: translateStudio("studioCopy.scd84121acb17"), description: translateStudio("studioCopy.s65052e0ff9ae") },
        danger: true,
        run: (ctx) => ctx.handlers.onNodeDelete(ctx.node!),
    },
    // 节点操作工具组——通过 applicable 谓词实现上下文感知
    {
        id: "retry",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (isImageBatchRoot(ctx) ? translateStudio("studioCopy.s0397bcfbf288") : translateStudio("studioCopy.s3221a042ea36")),
        displayLabel: (ctx) => (isImageBatchRoot(ctx) ? translateStudio("studioCopy.s70b1aaf12ba1") : translateStudio("studioCopy.sb8784c8dd563")),
        icon: <RefreshCw className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 30,
        nodeToolbar: { group: "primary", order: 5 },
        applicable: canRetry,
        run: (ctx) => ctx.handlers.onNodeRetry(ctx.node!),
    },
    {
        id: "extractFrames",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (ctx.extractingVideoFrames ? translateStudio("studioCopy.sc7e87b0b1601") : translateStudio("studioCopy.s3d44b7389c81")),
        displayLabel: (ctx) => (ctx.extractingVideoFrames ? translateStudio("studioCopy.sfd014ccaac30") : translateStudio("studioCopy.s3e023b9a416c")),
        icon: (ctx) => (ctx.extractingVideoFrames ? <LoaderCircle className="size-3.5 animate-spin" /> : <Images className="size-3.5" />),
        defaultVisible: true,
        defaultOrder: 40,
        nodeToolbar: { group: "process", order: 10, section: translateStudio("studioCopy.s6ef267e89544"), description: translateStudio("studioCopy.sc0a3f6856071") },
        applicable: (ctx) => hasVideo(ctx) && !simpleMode(ctx),
        disabled: (ctx) => ctx.extractingVideoFrames,
        run: (ctx) => ctx.handlers.onNodeExtractVideoFrames(ctx.node!),
    },
    {
        id: "extractAudio",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (ctx.extractingAudio ? translateStudio("studioCopy.s5441fab165db") : translateStudio("studioCopy.se6d0ff101cac")),
        displayLabel: (ctx) => (ctx.extractingAudio ? translateStudio("studioCopy.sfd014ccaac30") : translateStudio("studioCopy.scac0f4e0a8cd")),
        icon: (ctx) => (ctx.extractingAudio ? <LoaderCircle className="size-3.5 animate-spin" /> : <AudioLines className="size-3.5" />),
        defaultVisible: true,
        defaultOrder: 42,
        nodeToolbar: { group: "process", order: 20, section: translateStudio("studioCopy.s6ef267e89544"), description: translateStudio("studioCopy.sf719eb4bf059") },
        applicable: (ctx) => hasVideo(ctx) && !simpleMode(ctx),
        disabled: (ctx) => ctx.extractingAudio || ctx.trimmingVideo,
        run: (ctx) => ctx.handlers.onNodeExtractAudioFromVideo(ctx.node!),
    },
    {
        id: "remakeVideo",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s21d4fa289ec3"),
        displayLabel: translateStudio("studioCopy.s63e441b88602"),
        icon: <Clapperboard className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 43,
        nodeToolbar: { group: "primary", order: 9, description: translateStudio("studioCopy.s6766fa936b44") },
        applicable: (ctx) => !simpleMode(ctx) && Boolean(ctx.handlers.onNodeRemakeVideo) && canRemakeCanvasVideo(ctx.node),
        run: (ctx) => ctx.handlers.onNodeRemakeVideo?.(ctx.node!),
    },
    {
        id: "trimRegenerate",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (ctx.trimmingVideo ? translateStudio("studioCopy.sd2ac9a1314c9") : translateStudio("studioCopy.s3723bcedd112")),
        displayLabel: (ctx) => (ctx.trimmingVideo ? translateStudio("studioCopy.s694b71bc8013") : translateStudio("studioCopy.s2ec9f5db2c52")),
        icon: (ctx) => (ctx.trimmingVideo ? <LoaderCircle className="size-3.5 animate-spin" /> : <Scissors className="size-3.5" />),
        defaultVisible: true,
        defaultOrder: 44,
        nodeToolbar: { group: "primary", order: 10, description: translateStudio("studioCopy.sa53e01b2321f") },
        applicable: (ctx) => hasVideo(ctx) && !simpleMode(ctx),
        disabled: (ctx) => ctx.extractingAudio || ctx.trimmingVideo,
        run: (ctx) => ctx.handlers.onNodeTrimVideoSegments(ctx.node!),
    },
    {
        id: "enhanceVideo",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s9e5ddab0cdfd"),
        displayLabel: translateStudio("studioCopy.sbf0717cb9ef8"),
        icon: <ImageUpscale className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 45,
        nodeToolbar: { group: "process", order: 30, section: translateStudio("studioCopy.s77ccdb7ba817"), description: translateStudio("studioCopy.s17b0552f4b84") },
        applicable: (ctx) => hasVideo(ctx) && !simpleMode(ctx) && Boolean(ctx.handlers.onNodeEnhanceVideo) && ctx.nodeMetadata?.status !== "loading",
        disabled: (ctx) => !ctx.nodeMetadata?.storageKey && !ctx.nodeMetadata?.content,
        run: (ctx) => ctx.handlers.onNodeEnhanceVideo?.(ctx.node!),
    },
    {
        id: "depthVideo",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.sf7c0b491625b"),
        displayLabel: translateStudio("studioCopy.sfa6e33ce696b"),
        icon: <Layers className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 46,
        nodeToolbar: { group: "process", order: 31, section: translateStudio("studioCopy.sd1b31cf84bae"), description: translateStudio("studioCopy.s8f292a85a84d") },
        applicable: (ctx) => hasVideo(ctx) && !simpleMode(ctx) && Boolean(ctx.handlers.onNodeDepthVideo) && ctx.nodeMetadata?.status !== "loading",
        run: (ctx) => ctx.handlers.onNodeDepthVideo?.(ctx.node!),
    },
    {
        id: "saveAsset",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.scfc037831843"),
        displayLabel: translateStudio("studioCopy.sb45494687e39"),
        icon: <FolderPlus className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 50,
        nodeToolbar: { group: "more", order: 40, section: translateStudio("studioCopy.s9af69965f173"), description: translateStudio("studioCopy.s25b98ed721d3") },
        applicable: (ctx) => hasImage(ctx) || hasVideo(ctx) || isEditableText(ctx),
        run: (ctx) => ctx.handlers.onNodeSaveAsset(ctx.node!),
    },
    {
        id: "download",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (hasAudio(ctx) ? translateStudio("studioCopy.se927f127ac22") : hasVideo(ctx) ? translateStudio("studioCopy.seec15b2c1bab") : translateStudio("studioCopy.s8894375c4014")),
        displayLabel: translateStudio("studioCopy.s4673a2306165"),
        icon: <Download className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 60,
        nodeToolbar: { group: "utility", order: 20, section: translateStudio("studioCopy.s9af69965f173"), description: translateStudio("studioCopy.s9463a974f06e") },
        applicable: (ctx) => hasImage(ctx) || hasVideo(ctx) || hasAudio(ctx),
        run: (ctx) => ctx.handlers.onNodeDownload(ctx.node!),
    },
    {
        id: "edit",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (isEditableText(ctx) ? translateStudio("studioCopy.sa6811cb9ccfd") : translateStudio("studioCopy.s051836569928")),
        displayLabel: (ctx) => (isEditableText(ctx) ? translateStudio("studioCopy.s0d4bcbafb29e") : translateStudio("studioCopy.sfe9746d71aeb")),
        icon: <MessageSquare className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 70,
        nodeToolbar: { group: (ctx) => (isEditableText(ctx) ? "primary" : "more"), order: 20, section: translateStudio("studioCopy.sd4b2dc55816a"), description: translateStudio("studioCopy.s8edfd52d2f28") },
        applicable: canOpenDialog,
        run: (ctx) => ctx.handlers.onNodeToggleDialog(ctx.node!),
    },
    {
        id: "editText",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s1c2b2875e7ee"),
        displayLabel: translateStudio("studioCopy.s857b73853b9e"),
        icon: <Maximize2 className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 80,
        nodeToolbar: { group: "primary", order: 30 },
        applicable: isEditableText,
        run: (ctx) => ctx.handlers.onNodeEditText(ctx.node!),
    },
    {
        id: "generateImage",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s53fa101a6646"),
        displayLabel: translateStudio("studioCopy.s79f2577b0e0a"),
        icon: <ImageIcon className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 90,
        nodeToolbar: { group: "primary", order: 40 },
        applicable: isEditableText,
        run: (ctx) => ctx.handlers.onNodeGenerateImage(ctx.node!),
    },
    {
        id: "config",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s6c8ceaa91eff"),
        displayLabel: translateStudio("studioCopy.s6c8ceaa91eff"),
        icon: <Settings2 className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 100,
        nodeToolbar: { group: "primary", order: 10 },
        applicable: (ctx) => isConfig(ctx) && !simpleMode(ctx),
        run: (ctx) => ctx.handlers.onNodeToggleDialog(ctx.node!),
    },
    {
        id: "decreaseFont",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.sf9a21b596d67"),
        displayLabel: translateStudio("studioCopy.s290f68030501"),
        icon: <Minus className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 110,
        nodeToolbar: { group: "process", order: 10 },
        applicable: (ctx) => isEditableText(ctx) && !simpleMode(ctx),
        run: (ctx) => ctx.handlers.onNodeDecreaseFont(ctx.node!),
    },
    {
        id: "increaseFont",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s8b247b82f012"),
        displayLabel: translateStudio("studioCopy.s80f8fbcfa011"),
        icon: <Plus className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 120,
        nodeToolbar: { group: "process", order: 20 },
        applicable: (ctx) => isEditableText(ctx) && !simpleMode(ctx),
        run: (ctx) => ctx.handlers.onNodeIncreaseFont(ctx.node!),
    },
    {
        id: "uploadImage",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s9fbb4750bb39"),
        displayLabel: translateStudio("studioCopy.s9fbb4750bb39"),
        icon: <Upload className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 130,
        nodeToolbar: { group: "primary", order: 10 },
        applicable: (ctx) => isImage(ctx) && !hasImage(ctx),
        run: (ctx) => ctx.handlers.onNodeUpload(ctx.node!),
    },
    {
        id: "uploadVideo",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (hasVideo(ctx) ? translateStudio("studioCopy.s39089f4075f6") : translateStudio("studioCopy.s0b58562cdfb7")),
        displayLabel: (ctx) => (hasVideo(ctx) ? translateStudio("studioCopy.s39089f4075f6") : translateStudio("studioCopy.s0b58562cdfb7")),
        icon: <Video className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 140,
        nodeToolbar: { group: (ctx) => (hasVideo(ctx) ? "more" : "primary"), order: 45, section: translateStudio("studioCopy.s9af69965f173"), description: translateStudio("studioCopy.s45b6f8bec5cc") },
        applicable: isVideo,
        run: (ctx) => ctx.handlers.onNodeUpload(ctx.node!),
    },
    {
        id: "downloadSubtitles",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s4b276933e231"),
        displayLabel: translateStudio("studioCopy.s05f0b69f86bf"),
        icon: <Captions className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 145,
        nodeToolbar: { group: "more", order: 46, section: translateStudio("studioCopy.s9af69965f173"), description: translateStudio("studioCopy.s8c900077884b") },
        applicable: (ctx) => isVideo(ctx) && Boolean(ctx.nodeMetadata?.subtitleEntries?.length && ctx.handlers.onNodeDownloadSubtitles),
        run: (ctx) => ctx.handlers.onNodeDownloadSubtitles?.(ctx.node!),
    },
    // 精修画布 → 短剧：只在关联短剧的画布上由页面提供处理函数。
    {
        id: "adoptToDrama",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (isVideo(ctx) ? translateStudio("studioCopy.s7caadfd986e4") : translateStudio("studioCopy.s95fc0874170d")),
        displayLabel: translateStudio("studioCopy.sbdcf0bb29e59"),
        icon: <CircleCheckBig className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 146,
        nodeToolbar: { group: "workspace", order: 5, section: translateStudio("studioCopy.sfc43d4bf611f"), description: translateStudio("studioCopy.s82bb30f46930") },
        applicable: (ctx) => Boolean(ctx.handlers.onNodeAdoptToDrama) && (hasImage(ctx) || hasVideo(ctx)) && !isImageBatchRoot(ctx),
        run: (ctx) => ctx.handlers.onNodeAdoptToDrama?.(ctx.node!),
    },
    {
        id: "refreshFromDrama",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.s6035c0aa0e60"),
        displayLabel: translateStudio("studioCopy.sb6656fd1a06e"),
        icon: <RefreshCw className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 146,
        nodeToolbar: { group: "workspace", order: 6, section: translateStudio("studioCopy.sfc43d4bf611f"), description: translateStudio("studioCopy.s17918e92d3d5") },
        applicable: (ctx) => Boolean(ctx.handlers.onNodeRefreshFromDrama),
        run: (ctx) => ctx.handlers.onNodeRefreshFromDrama?.(ctx.node!),
    },
    {
        id: "mediaVersions",
        toolbar: "node-hover",
        category: "node-state",
        label: translateStudio("studioCopy.sbb58d709f19d"),
        displayLabel: (ctx) => translateStudio("studioCopy.s3880a1b9fec6", { p0: listMediaVersions(ctx.node).length }),
        icon: <History className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 147,
        nodeToolbar: { group: "workspace", order: 10, section: translateStudio("studioCopy.s5f76b2bf82dd"), description: translateStudio("studioCopy.scd8e9c0eea0b") },
        // 只有一个版本时没有可回看的内容，不占工具条位置。
        applicable: (ctx) => Boolean(ctx.handlers.onNodeVersions) && hasMediaVersionHistory(ctx.node),
        run: (ctx) => ctx.handlers.onNodeVersions?.(ctx.node!),
    },
    {
        id: "uploadAudio",
        toolbar: "node-hover",
        category: "node-state",
        label: (ctx) => (hasAudio(ctx) ? translateStudio("studioCopy.sdb95bb0b6286") : translateStudio("studioCopy.s4660089610fc")),
        displayLabel: (ctx) => (hasAudio(ctx) ? translateStudio("studioCopy.sdb95bb0b6286") : translateStudio("studioCopy.s4660089610fc")),
        icon: <Music2 className="size-3.5" />,
        defaultVisible: true,
        defaultOrder: 150,
        nodeToolbar: { group: (ctx) => (hasAudio(ctx) ? "more" : "primary"), order: 45, section: translateStudio("studioCopy.s9af69965f173") },
        applicable: isAudio,
        run: (ctx) => ctx.handlers.onNodeUpload(ctx.node!),
    },
    // 节点锁定——独立分类，自动插入前置分隔符
    {
        id: "node-lock",
        toolbar: "node-hover",
        category: "navigation",
        label: (ctx) => (ctx.nodeMetadata?.locked ? translateStudio("studioCopy.se80540fabdde") : translateStudio("studioCopy.scd10cbf91af9")),
        displayLabel: (ctx) => (ctx.nodeMetadata?.locked ? translateStudio("studioCopy.s3042696abfa9") : translateStudio("studioCopy.s95d398d2e92e")),
        icon: (ctx) => (ctx.nodeMetadata?.locked ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />),
        defaultVisible: true,
        defaultOrder: 160,
        nodeToolbar: { group: "more", order: 900, section: translateStudio("studioCopy.sf814219df08a"), description: translateStudio("studioCopy.s710c31a31501") },
        active: (ctx) => Boolean(ctx.nodeMetadata?.locked),
        run: (ctx) => ctx.handlers.onNodeToggleLocked(ctx.node!),
    },
];

registerToolbarTools(nodeHoverToolbarTools);
