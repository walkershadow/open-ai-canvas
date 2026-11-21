import { afterEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { useLocaleStore } from "../src/stores/use-locale-store";
import { studioDisplayText, skillDisplayText } from "../src/lib/studio-display-text";
import metadata from "../src/i18n/studio-metadata-en.json";
import { StyleCompositionPicker } from "../src/pages/projects/style-picker";
import { DEFAULT_DRAMA_STYLE_ID, findDramaStyle } from "../src/lib/drama/drama-styles";
import { formatEpisodeSeconds, parseEpisodeSeconds } from "../src/lib/drama/storyboard";
import { agentOutboxPauseLabel } from "../src/lib/canvas/agent-outbox";
import { agentSubmissionErrorTitle } from "../src/lib/canvas/agent-error-presentation";
import { localizedApiErrorMessage } from "../src/services/api/error-codes";
import { CreativeOptionsPanel } from "../src/pages/ecommerce/creative-options-panel";
import { emptyEcommerceDraft } from "../src/services/api/ecommerce";
import { commerceScenes } from "../src/pages/ecommerce/scenes";
import { commerceCreativeBrief } from "../src/pages/ecommerce/creative-controls";

afterEach(() => useLocaleStore.getState().setLocale("zh-CN"));

test("shipped plugin names and descriptions have English display text without mutating manifests", () => {
    useLocaleStore.getState().setLocale("en-US");
    const root = new URL("../../plugin-packages/", import.meta.url);
    for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const path = new URL(`${entry.name}/manifest.json`, root);
        let source: string;
        try {
            source = readFileSync(path, "utf8");
        } catch {
            continue;
        }
        const manifest = JSON.parse(source);
        expect(studioDisplayText(manifest.name), manifest.id).not.toMatch(/[\u3400-\u9fff]/);
        expect(studioDisplayText(manifest.description), manifest.id).not.toMatch(/[\u3400-\u9fff]/);
        expect(readFileSync(path, "utf8")).toBe(source);
    }
});

test("commerce controls display English without changing option IDs or generation instructions", () => {
    const draft = emptyEcommerceDraft();
    const original = JSON.stringify(draft);
    useLocaleStore.getState().setLocale("zh-CN");
    const brief = commerceCreativeBrief(draft);
    useLocaleStore.getState().setLocale("en-US");
    const html = renderToStaticMarkup(<CreativeOptionsPanel draft={draft} onChange={() => {}} />);
    expect(html).toContain("Typography");
    expect(html).toContain("Copy tone");
    expect(html).not.toMatch(/\p{Script=Han}/u);
    expect(commerceCreativeBrief(draft)).toBe(brief);
    expect(JSON.stringify(draft)).toBe(original);
    for (const scene of commerceScenes) {
        for (const text of [scene.label, scene.summary, scene.materials.required, scene.materials.suggested, ...scene.phrases.flatMap((group) => [group.label, ...group.phrases])]) {
            expect(studioDisplayText(text)).not.toMatch(/\p{Script=Han}/u);
        }
    }
});

test("all shipped skill names and descriptions have English display text without changing the source", () => {
    useLocaleStore.getState().setLocale("en-US");
    expect(Object.keys(metadata.skills)).toHaveLength(73);
    for (const [skillId, source] of Object.entries(metadata.skills)) {
        const skill = { skillId, ...source };
        const original = JSON.stringify(skill);
        expect(skillDisplayText(skill)).not.toMatch(/\p{Script=Han}/u);
        expect(skillDisplayText(skill, "description")).not.toMatch(/\p{Script=Han}/u);
        expect(JSON.stringify(skill)).toBe(original);
        expect(skillDisplayText({ ...skill, skillName: "我的自定义名称" })).toBe("我的自定义名称");
    }
});

test("real short drama style picker renders English while preserving generation prompts and IDs", () => {
    const style = findDramaStyle(DEFAULT_DRAMA_STYLE_ID)!;
    const original = JSON.stringify(style);
    useLocaleStore.getState().setLocale("en-US");
    const html = renderToStaticMarkup(<StyleCompositionPicker value={style.id} compact={false} onChange={() => {}} />);
    expect(html).toContain("Live action");
    expect(html).toContain("2D animation");
    expect(html).not.toMatch(/\p{Script=Han}/u);
    expect(JSON.stringify(findDramaStyle(style.id))).toBe(original);
    expect(formatEpisodeSeconds(90)).toBe("1 min 30 sec");
    expect(parseEpisodeSeconds("1分30秒")).toBe(90);
    useLocaleStore.getState().setLocale("zh-CN");
    expect(studioDisplayText("写实")).toBe("写实");
    expect(formatEpisodeSeconds(90)).toBe("1 分 30 秒");
});

test("agent failures and queue status use locale while keeping unknown server diagnostics", () => {
    useLocaleStore.getState().setLocale("en-US");
    expect(agentOutboxPauseLabel({ reason: "conflict", at: "" }, 1)).not.toMatch(/\p{Script=Han}/u);
    expect(agentSubmissionErrorTitle(new Error(), false, false)).not.toMatch(/\p{Script=Han}/u);
    expect(localizedApiErrorMessage("agent_managed_model_required", "原始诊断")).toContain("server-managed text model");
    expect(localizedApiErrorMessage("invalid_argument", "原始诊断")).toBe("原始诊断");
    useLocaleStore.getState().setLocale("zh-CN");
    expect(localizedApiErrorMessage("agent_managed_model_required", "原始诊断")).toBe("原始诊断");
});
