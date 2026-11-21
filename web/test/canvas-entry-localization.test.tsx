import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CanvasShortDramaEmptyState, CanvasFreeformEmptyState } from "../src/components/canvas/canvas-short-drama-entry";
import { createShortDramaPipeline, deriveShortDramaProgress } from "../src/lib/canvas/canvas-short-drama";
import { useLocaleStore } from "../src/stores/use-locale-store";

afterEach(() => useLocaleStore.getState().setLocale("zh-CN"));
const noop = () => {};
const entry = () => renderToStaticMarkup(<CanvasShortDramaEmptyState onCreatePipeline={noop} onSubmitPrompt={noop} onStartFreeform={noop} onUpload={noop} onAddText={noop} onAddScript={noop} />);

test("the actual empty canvas renders English copy and story suggestions", () => {
    useLocaleStore.getState().setLocale("en-US");
    const markup = entry();
    expect(markup).toContain("AI short drama studio");
    expect(markup).toContain("into films.");
    expect(markup).toContain("A delivery rider discovers a talking cat");
    expect(markup).toContain("Blank storyboard");
    expect(markup).not.toMatch(/[\u3400-\u9fff]/);
    expect(markup).not.toContain("studioCopy.");
});

test("switching locale preserves the Chinese empty state and refreshes suggestions", () => {
    useLocaleStore.getState().setLocale("en-US");
    entry();
    useLocaleStore.getState().setLocale("zh-CN");
    const markup = entry();
    expect(markup).toContain("开始成片。");
    expect(markup).toContain("一个外卖员意外捡到会说话的猫");
    expect(markup).not.toContain("A delivery rider");
});

test("the free canvas state also renders English", () => {
    useLocaleStore.getState().setLocale("en-US");
    const markup = renderToStaticMarkup(<CanvasFreeformEmptyState commands={[]} />);
    expect(markup).toContain("Add your first item");
    expect(markup).not.toMatch(/[\u3400-\u9fff]/);
});

test("new workflow labels use English without changing workflow identities", () => {
    useLocaleStore.getState().setLocale("en-US");
    const pipeline = createShortDramaPipeline({ x: 0, y: 0 });
    const progress = deriveShortDramaProgress(pipeline.nodes, pipeline.connections);
    expect(pipeline.nodes.map((node) => node.metadata?.workflowKind)).toEqual(["styleboard", "story_input", "storyboard"]);
    expect(progress.steps.map((step) => step.id)).toEqual(["style", "story", "storyboard", "video", "final"]);
    expect(progress.steps.map((step) => step.label)).toEqual(["Choose style", "Enter story", "Generate storyboard", "Generate video", "Assemble film"]);
    expect(pipeline.nodes.map((node) => node.title).join(" ")).not.toMatch(/[\u3400-\u9fff]/);
});
