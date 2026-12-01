import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const readProjectFile = (relative: string) => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

// 无 JavaScript 的客户端读取静态 Logo C。应用启动后仍只由外观模块写回同一个标签图标，不改用后台上传的品牌图。
describe("app icon bootstrap", () => {
    const indexHtml = readProjectFile("index.html");
    const appearanceStore = readProjectFile("src/stores/use-appearance-store.ts");

    test("index.html declares the static FrameIsle icon", () => {
        expect(indexHtml).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
        expect(indexHtml).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
        expect(indexHtml).not.toContain("frameisle-logo.png");
        expect(indexHtml).not.toContain('<link rel="icon" href="/logo.svg"');
    });

    test("the appearance store remains the single writer of the favicon", () => {
        expect(appearanceStore).toContain('link[rel="icon"]');
        expect(appearanceStore).toContain('favicon.href = "/favicon.svg"');
    });
});
