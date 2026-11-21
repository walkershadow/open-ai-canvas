import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import seeds from "../../backend/internal/workbench/seed/catalog.json";
import { useLocaleStore } from "../src/stores/use-locale-store";
import { studioDisplayText } from "../src/lib/studio-display-text";
import { PromptSection } from "../src/pages/workbench/workbench-composer";
import { filterWorkbenchTools, WORKBENCH_INSPIRATIONS, WORKBENCH_SCENE_FACETS, workbenchToolSubtitle } from "../src/pages/workbench/workbench-presets";
import type { WorkbenchTool } from "../src/services/api/workbench";
afterEach(() => useLocaleStore.getState().setLocale("zh-CN"));

test("all shipped scene display fields have English while source metadata stays intact", () => {
    useLocaleStore.getState().setLocale("en-US");
    const original = JSON.stringify(seeds);
    for (const seed of seeds) {
        for (const text of [seed.name, seed.focus, seed.inputOne, seed.inputTwo]) expect(studioDisplayText(text), seed.key).not.toMatch(/[\u3400-\u9fff]/);
        const tool = { id: seed.key, kind: seed.kind, categoryId: seed.categoryId, name: seed.name, subtitle: seed.focus, description: seed.focus, presets: [], enabled: true, sortOrder: 0, supportedModes: [] } as WorkbenchTool;
        expect(workbenchToolSubtitle(tool)).not.toMatch(/[\u3400-\u9fff]/);
        expect(filterWorkbenchTools([tool], "all", studioDisplayText(seed.name)).map((t) => t.id)).toEqual([seed.key]);
    }
    expect(JSON.stringify(seeds)).toBe(original);
    expect(studioDisplayText("用户自定义场景甲")).toBe("用户自定义场景甲");
});

test("image and video phrase controls render translated labels and selected phrases", () => {
    useLocaleStore.getState().setLocale("en-US");
    for (const kind of ["image", "video"] as const) {
        for (const group of WORKBENCH_INSPIRATIONS[kind]) {
            const phrase = studioDisplayText(group.phrases[0]);
            const html = renderToStaticMarkup(
                <PromptSection kind={kind} tool={null} preset={null} prompt={phrase} maxChars={1000} inspirations={[group]} editor={<textarea defaultValue={phrase} />} onChoosePreset={() => {}} onTogglePhrase={() => {}} onClear={() => {}} />,
            );
            expect(html).not.toMatch(/[\u3400-\u9fff]/);
            expect(html).toContain('aria-pressed="true"');
        }
        for (const facet of WORKBENCH_SCENE_FACETS[kind]) expect(studioDisplayText(facet.label)).not.toMatch(/[\u3400-\u9fff]/);
    }
});
