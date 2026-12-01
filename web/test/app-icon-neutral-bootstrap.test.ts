import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const readProjectFile = (relative: string) => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

// FrameIsle 的静态 favicon 可被无 JavaScript 的客户端读取；应用启动后仍采用后台外观。
describe("app icon bootstrap", () => {
    const indexHtml = readProjectFile("index.html");
    const appearanceStore = readProjectFile("src/stores/use-appearance-store.ts");

    test("index.html declares the static FrameIsle icon", () => {
        expect(indexHtml).toContain('<link rel="icon" type="image/png" href="/frameisle-logo.png" />');
        expect(indexHtml).not.toContain('<link rel="icon" href="/logo.svg"');
    });

    test("the appearance store remains the single writer of the favicon", () => {
        expect(appearanceStore).toContain('link[rel~="icon"]');
        expect(appearanceStore).toContain("favicon.href = appearanceLogoURL(");
    });
});
