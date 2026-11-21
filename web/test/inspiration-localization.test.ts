import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { englishVersion, promptHash, parseEnglishYoumind } from "../scripts/inspiration-english.mjs";
import { localizeInspirationEntries } from "../scripts/inspiration-localization.mjs";
import { localizeInspiration } from "@/lib/inspirations/localize";
import { fillablePrompt, resolveInspirations } from "@/lib/inspirations/resolve";
import { useLocaleStore } from "@/stores/use-locale-store";
import { curatedInspirations } from "@/lib/inspirations/catalog";

afterEach(() => useLocaleStore.getState().setLocale("zh-CN"));

describe("bilingual inspiration content", () => {
    const source = { id: "seedance:sample", title: "示例", description: "说明", prompt: "缓慢跟拍，持续十秒，镜头保持稳定。", image: "/cover.webp", mode: "video" as const };
    test("upstream English takes priority and source text survives Chinese localization", () => {
        const en = { title: "Example", description: "A shot", prompt: "A slow tracking shot, 16:9, 10 seconds." };
        const entry = englishVersion(source, en);
        const [localized] = localizeInspirationEntries([{ ...entry, prompt: en.prompt }], { [source.id]: { sourceHash: promptHash(en.prompt), prompt: source.prompt } });
        expect(localized.prompt).toBe(source.prompt);
        expect(localized.originalPrompt).toBe(en.prompt);
        expect(localized.english).toEqual({ ...en, provenance: "upstream" });
    });
    test("translations require a matching source hash", () => {
        const record = { sourceHash: promptHash(source.prompt), title: "Example", prompt: "A stable ten-second tracking shot." };
        expect(englishVersion(source, undefined, { [source.id]: record }).english.provenance).toBe("translated");
        expect(englishVersion({ ...source, prompt: source.prompt + "新内容" }, undefined, { [source.id]: record }).english).toBeUndefined();
        expect(englishVersion(source, undefined, {}).originalPrompt).toBe(source.prompt);
        expect(englishVersion({ ...source, english: { prompt: "Old translation" } }, undefined, {}).english).toBeUndefined();
    });
    test("runtime translation data matches the importer records", () => {
        const translations = JSON.parse(readFileSync(new URL("../scripts/data/inspiration-prompts-en.json", import.meta.url), "utf8"));
        const runtime = JSON.parse(readFileSync(new URL("../../backend/internal/inspirations/data/english.json", import.meta.url), "utf8"));
        expect(runtime).toEqual(Object.fromEntries(Object.entries(translations).filter(([id]) => /^(seedance|youmind):/.test(id))));
    });
    test("switching languages preserves IDs and fills the displayed language", () => {
        const item = { ...source, english: { title: "Example", description: "A shot", prompt: "A stable ten-second tracking shot.", provenance: "translated" as const } };
        useLocaleStore.getState().setLocale("en-US");
        expect(localizeInspiration(item).title).toBe("Example");
        expect(fillablePrompt(localizeInspiration(item))).toBe(item.english.prompt);
        expect(localizeInspiration(item).id).toBe(source.id);
        const [edited] = resolveInspirations([item], { custom: [], hidden: [], overrides: { [source.id]: { prompt: "My own prompt" } } });
        expect(fillablePrompt(edited)).toBe("My own prompt");
        useLocaleStore.getState().setLocale("zh-CN");
        expect(fillablePrompt(item)).toBe(source.prompt);
    });
    test("all shipped entries have complete English, source text and matching gallery content", () => {
        const all = new Map();
        for (const source of ["seedance", "haohaoxue", "youmind"]) {
            const pack = JSON.parse(readFileSync(new URL(`../public/inspirations/${source}.json`, import.meta.url), "utf8"));
            for (const item of pack.entries) {
                expect(item.originalPrompt?.length).toBeGreaterThan(0);
                expect(item.english?.prompt?.length).toBeGreaterThan(0);
                expect(item.english?.title?.length).toBeGreaterThan(0);
                expect(["upstream", "translated"]).toContain(item.english.provenance);
                all.set(item.id, item);
            }
        }
        for (const item of curatedInspirations) {
            expect(item.id).toBeTruthy();
            expect(item.english?.prompt).toBeTruthy();
            expect(item.originalPrompt).toBe(item.prompt);
        }
        const gallery = JSON.parse(readFileSync(new URL("../public/inspirations/gallery-pool.json", import.meta.url), "utf8"));
        for (const item of gallery.entries) expect(item.english).toEqual(all.get(item.id).english);
    });
    test("English README parsing keeps stable upstream IDs", () => {
        const entries = parseEnglishYoumind("\n### No. 1: Example\n\n#### 📖 Description\n\nA scene\n\n#### 📝 Prompt\n\n```\nA slow shot.\n```\n[View](https://youmind.com/prompts?id=123)");
        expect(entries.get("youmind:123")?.prompt).toBe("A slow shot.");
    });
});
