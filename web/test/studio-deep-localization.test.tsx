import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { useLocaleStore } from "../src/stores/use-locale-store";
import { canvasStylePresets, stylePresetDisplay } from "../src/components/canvas/canvas-style-picker-modal";
import { studioDisplayText } from "../src/lib/studio-display-text";
import { AgentHistory } from "../src/components/canvas/canvas-agent-history";
import { StoryboardMiniPipeline } from "../src/components/canvas/canvas-script-node-parts";
import { canvasThemes } from "../src/lib/canvas-theme";
import { pipelineStatusLabel, type StoryboardPipelineStage } from "../src/lib/canvas/canvas-storyboard-progress";
import { createCanvasNode } from "../src/lib/canvas/canvas-project-domain";
import { manualNodeTitle } from "../src/lib/canvas/canvas-generation-title";
import { CanvasNodeType } from "../src/types/canvas";

afterEach(() => useLocaleStore.getState().setLocale("zh-CN"));

test("new node titles follow the locale while saved and manual titles remain unchanged", () => {
    useLocaleStore.getState().setLocale("en-US");
    const node = createCanvasNode(CanvasNodeType.Image, { x: 0, y: 0 });
    expect(node.title).toBe("Image");
    expect(manualNodeTitle(node)).toBeUndefined();
    useLocaleStore.getState().setLocale("zh-CN");
    expect(node.title).toBe("Image");
    expect(manualNodeTitle(node)).toBeUndefined();
    expect(createCanvasNode(CanvasNodeType.Image, { x: 0, y: 0 }).title).toBe("图片");
    expect(manualNodeTitle({ ...node, title: "我的自定义图片", metadata: { manualTitle: true } })).toBe("我的自定义图片");
});

test("all built-in style cards display English without changing source prompts or custom titles", () => {
    useLocaleStore.getState().setLocale("en-US");
    expect(canvasStylePresets).toHaveLength(24);
    for (const preset of canvasStylePresets) {
        const original = JSON.stringify(preset);
        for (const field of ["title", "category", "description"] as const) {
            expect(stylePresetDisplay(preset, field)).not.toMatch(/\p{Script=Han}/u);
        }
        for (const tag of preset.tags) expect(studioDisplayText(tag)).not.toMatch(/\p{Script=Han}/u);
        expect(JSON.stringify(preset)).toBe(original);
        expect(stylePresetDisplay({ ...preset, title: "我的自定义风格" }, "title")).toBe("我的自定义风格");
    }
});

test("real conversation history and storyboard pipeline render English, including status tooltips", () => {
    useLocaleStore.getState().setLocale("en-US");
    const noop = () => {};
    const history = renderToStaticMarkup(<AgentHistory conversations={[]} activeConversationId="" onBack={noop} onNew={noop} onOpen={noop} onDelete={noop} />);
    expect(history).not.toMatch(/\p{Script=Han}/u);
    expect(history).not.toContain("studioCopy.");
    const stage: StoryboardPipelineStage = { total: 0, created: 0, success: 0, failed: 0, loading: 0, incomplete: 0, nodeIds: [] };
    const pipeline = { rows: [], images: stage, videos: stage, final: stage, successfulVideoNodeIds: [], finalNodeIds: [] };
    const html = renderToStaticMarkup(<StoryboardMiniPipeline pipeline={pipeline} theme={canvasThemes.light} rows={[]} />);
    expect(html).not.toMatch(/\p{Script=Han}/u);
    expect(html).toContain("Storyboard");
    expect(pipelineStatusLabel({ ...stage, total: 2, failed: 1 })).toBe("0/2 · 1 failed");
    useLocaleStore.getState().setLocale("zh-CN");
    expect(pipelineStatusLabel(stage)).toBe("待开始");
});
