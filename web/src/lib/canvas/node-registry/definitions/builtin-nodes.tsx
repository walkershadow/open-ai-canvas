import { translate as translateStudio } from "@/i18n";
import { Clapperboard, Globe, Image as ImageIcon, Music2, PanelTop, Palette, Pencil, Settings2, Table2, Type, Video, ArrowRightLeft, Blocks } from "lucide-react";

import { NODE_SPECS } from "@/constant/canvas";
import { MEDIA_NODE_MIN_SIZE } from "@/lib/canvas/canvas-node-size";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

import type { CanvasNodeDefinition } from "../node-definition";
import { registerNodeDefinitions } from "../node-registry";

/** 非媒体节点的拉伸下限 */
const DEFAULT_MIN_SIZE = { width: 220, height: 160 } as const;

/**
 * 每种内置节点的自有特征。
 *
 * 尺寸、默认标题与初始 metadata 不在这里重复——它们的数据源是 constant/canvas.ts 的
 * NODE_SPECS，下方装配时统一读取。
 *
 * 内置节点保持集中定义；第三方节点通过同一 registry 以命名空间 ID 动态注册。
 */
const BUILTIN_NODE_TRAITS = {
    [CanvasNodeType.Image]: {
        label: translateStudio("studioCopy.sd24c10d37db0"),
        icon: <ImageIcon />,
        minSize: MEDIA_NODE_MIN_SIZE,
        keepAspectRatio: (node: CanvasNodeData) => !node.metadata?.freeResize,
        showInCreateMenu: true,
        resourceKind: (node: CanvasNodeData) => (node.metadata?.content || node.metadata?.storageKey ? "image" : null),
        generationMode: () => "image",
        inputKind: "image",
    },
    [CanvasNodeType.Text]: {
        label: translateStudio("studioCopy.sdd81861811e5"),
        icon: <Type />,
        minSize: DEFAULT_MIN_SIZE,
        showInCreateMenu: true,
        resourceKind: (node: CanvasNodeData) => (node.metadata?.content || node.metadata?.prompt ? "text" : null),
        generationMode: () => "text",
        inputKind: "text",
    },
    [CanvasNodeType.Drawing]: {
        label: translateStudio("studioCopy.sae0faa3203a9"),
        icon: <Pencil />,
        minSize: DEFAULT_MIN_SIZE,
        showInCreateMenu: true,
        // 绘图产出的是图像，所以作为素材与输入都按图片计。
        resourceKind: (node: CanvasNodeData) => (node.metadata?.drawingId ? "image" : null),
        inputKind: "image",
    },
    [CanvasNodeType.Script]: {
        label: translateStudio("studioCopy.s4b81fe4792ec"),
        icon: <Clapperboard />,
        // 分镜脚本的表格布局需要更宽的下限；高度仍由内容动态撑开（见 canvas-node.tsx）。
        minSize: { width: 800, height: DEFAULT_MIN_SIZE.height },
        showInCreateMenu: true,
        generationMode: () => "text",
        inputKind: "text",
    },
    [CanvasNodeType.Skill]: {
        label: translateStudio("studioCopy.s99aea2f9131a"),
        icon: <Blocks />,
        minSize: DEFAULT_MIN_SIZE,
        // 技能节点由技能库插入，不占创建菜单格位。
        showInCreateMenu: false,
        // 技能注入的是提示词文本，故按文本素材计。
        resourceKind: (node: CanvasNodeData) => (node.metadata?.skillSnapshot || node.metadata?.content ? "text" : null),
        inputKind: "text",
    },
    [CanvasNodeType.Config]: {
        label: translateStudio("studioCopy.s6c8ceaa91eff"),
        icon: <Settings2 />,
        minSize: DEFAULT_MIN_SIZE,
        // 生成配置由连线时自动创建。
        showInCreateMenu: false,
        // 生成模式由用户在配置节点上选择，缺省按图片。
        generationMode: (node: CanvasNodeData) => node.metadata?.generationMode || "image",
        // 不设 inputKind：配置节点本身不是参考素材，不参与容量计数。
    },
    [CanvasNodeType.Video]: {
        label: translateStudio("studioCopy.sc20f7618d330"),
        icon: <Video />,
        minSize: MEDIA_NODE_MIN_SIZE,
        keepAspectRatio: () => true,
        showInCreateMenu: true,
        resourceKind: (node: CanvasNodeData) => (node.metadata?.content || node.metadata?.storageKey ? "video" : null),
        generationMode: () => "video",
        inputKind: "video",
    },
    [CanvasNodeType.Audio]: {
        label: translateStudio("studioCopy.s296c632ec857"),
        icon: <Music2 />,
        minSize: DEFAULT_MIN_SIZE,
        showInCreateMenu: true,
        resourceKind: (node: CanvasNodeData) => (node.metadata?.content || node.metadata?.storageKey ? "audio" : null),
        generationMode: () => "audio",
        inputKind: "audio",
    },
    [CanvasNodeType.Frame]: {
        label: translateStudio("studioCopy.s165ef1ff9181"),
        // 背板在列表里就叫「背板」，不是「背板节点」——显式钉住，避免被 label 派生改写。
        listLabel: translateStudio("studioCopy.s165ef1ff9181"),
        icon: <PanelTop />,
        minSize: DEFAULT_MIN_SIZE,
        showInCreateMenu: true,
        // 背板只是视觉容器，既不是素材也不参与计数。
    },
    [CanvasNodeType.Panorama]: {
        label: translateStudio("studioCopy.s3daa593fc128"),
        icon: <Globe />,
        minSize: MEDIA_NODE_MIN_SIZE,
        showInCreateMenu: true,
        // 查看器：消费上游图片，自身不作为素材被引用，故不设 resourceKind。
        inputKind: "image",
    },
    [CanvasNodeType.BatchTable]: { label: translateStudio("studioCopy.sbab3cc0b160f"), icon: <Table2 />, minSize: { width: 1080, height: 420 }, showInCreateMenu: true, acceptsInputKind: "image", inputKind: "text", resourceKind: () => null },
    [CanvasNodeType.MediaConversion]: {
        label: translateStudio("studioCopy.s0b0d6cb3b2ed"),
        icon: <ArrowRightLeft />,
        minSize: { width: 400, height: 360 },
        showInCreateMenu: true,
        resourceKind: (node: CanvasNodeData) => {
            const c = node.metadata?.mediaConversion;
            return c?.status === "completed" && c.resultStorageKey ? (c.outputKind === "video" ? "video" : "image") : null;
        },
        acceptsInputKind: ["image", "video"],
        maxInputCount: 1,
        inputKind: "image",
    },
    [CanvasNodeType.ColorGrade]: {
        label: translateStudio("studioCopy.s139e3d0e3a51"),
        icon: <Palette />,
        minSize: MEDIA_NODE_MIN_SIZE,
        showInCreateMenu: true,
        // 无条件返回 image：它的图来自上游而不是自身 metadata，用「有没有 content」判断
        // 会让它永远不被当成素材、从而进不了生成输入。没有上游时由
        // readReferenceImage 返回 null 跳过，不需要在这里提前判空。
        resourceKind: () => "image",
        inputKind: "image",
    },
} satisfies Record<string, Omit<CanvasNodeDefinition, "type" | "defaultTitle" | "defaultSize" | "defaultMetadata">>;

export const BUILTIN_NODE_DEFINITIONS: CanvasNodeDefinition[] = (Object.keys(BUILTIN_NODE_TRAITS) as CanvasNodeType[]).map((type) => {
    const spec = NODE_SPECS[type];
    return {
        type,
        ...BUILTIN_NODE_TRAITS[type],
        defaultTitle: spec.title,
        defaultSize: { width: spec.width, height: spec.height },
        defaultMetadata: spec.metadata,
    };
});

registerNodeDefinitions(BUILTIN_NODE_DEFINITIONS);
