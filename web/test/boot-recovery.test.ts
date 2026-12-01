import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { Window } from "happy-dom";

describe("index.html boot recovery", () => {
    test.each([
        [null, ["en-US"], "Loading"],
        [null, ["zh-CN"], "正在加载"],
        ["en-US", ["zh-CN"], "Loading"],
        ["zh-CN", ["en-US"], "正在加载"],
        [null, ["es-ES"], "Loading"],
        ["fr-FR", ["zh-CN"], "Loading"],
    ])("boot language respects preference %s and browser %j", async (locale, languages, title) => {
        const html = readFileSync(resolve(import.meta.dir, "../index.html"), "utf8");
        const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).find((source) => source.includes("bootTimer"))!;
        const dom = new Window({ url: "https://canvas.example/" });
        dom.document.title = "FrameIsle — AI Canvas Workbench with MCP for Agents";
        dom.document.body.innerHTML = html.slice(html.indexOf('<div id="root">'), html.indexOf("<script>", html.indexOf('<div id="root">')));
        let recover: (() => void) | undefined;
        try {
            runInNewContext(script, {
                document: dom.document,
                performance,
                URL,
                navigator: { languages },
                addEventListener: () => {},
                removeEventListener: () => {},
                localStorage: { getItem: () => JSON.stringify({ state: { locale } }) },
                MutationObserver: dom.MutationObserver,
                setTimeout: (callback: () => void) => {
                    recover = callback;
                    return 1;
                },
                clearTimeout: () => {},
                location: dom.location,
            });
            expect(dom.document.title).toBe("FrameIsle — AI Canvas Workbench with MCP for Agents");
            recover!();
            const notice = dom.document.getElementById("boot-recovery")!.textContent!;
            if (title === "Loading") expect(notice).not.toMatch(/\p{Script=Han}/u);
            else expect(notice).toMatch(/\p{Script=Han}/u);
        } finally {
            await dom.happyDOM.abort();
        }
    });

    test("has boot recovery timeout handler in index.html", () => {
        const html = readFileSync(resolve(import.meta.dir, "../index.html"), "utf8");
        expect(html).toContain("boot-recovery");
        expect(html).toContain("MutationObserver");
    });

    test("等待时长、真实失败和已发布新入口分别处理", async () => {
        const html = readFileSync(resolve(import.meta.dir, "../index.html"), "utf8");
        const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]).find((source) => source.includes("bootTimer"))!;
        const dom = new Window({ url: "https://canvas.example/canvas?mode=recent" });
        dom.document.body.innerHTML = html.slice(html.indexOf('<div id="root">'), html.indexOf("<script>", html.indexOf('<div id="root">')));
        const entry = dom.document.createElement("script");
        entry.type = "module";
        entry.src = "/assets/index-old.js";
        dom.document.head.append(entry);
        let timer: (() => void) | undefined;
        let destination = "";
        let entryAsset = "index-old";
        let versionChecks = 0;
        const listeners = new Map<string, (event: { detail: { status?: number } }) => void>();
        try {
            runInNewContext(script, {
                document: dom.document,
                performance,
                URL,
                AbortSignal,
                DOMParser: dom.DOMParser,
                navigator: dom.navigator,
                localStorage: { getItem: () => JSON.stringify({ state: { locale: "zh-CN" } }) },
                addEventListener: (name: string, listener: (event: { detail: { status?: number } }) => void) => listeners.set(name, listener),
                removeEventListener: (name: string) => listeners.delete(name),
                fetch: () => {
                    versionChecks += 1;
                    return Promise.resolve(new Response(`<script type="module" src="/assets/${entryAsset}.js"></script>`));
                },
                MutationObserver: dom.MutationObserver,
                setTimeout: (callback: () => void) => {
                    timer = callback;
                    return 1;
                },
                clearTimeout: () => {
                    timer = undefined;
                },
                location: {
                    href: dom.location.href,
                    replace: (url: string) => {
                        destination = url;
                    },
                },
            });
            timer!();
            const notice = dom.document.getElementById("boot-recovery")!;
            expect(notice.getAttribute("role")).toBe("status");
            expect(notice.textContent).toContain("加载较慢，仍在继续");
            const button = notice.querySelector("button")!;
            expect(button.hidden).toBe(true);
            listeners.get("starai:startup-load-failure")!({ detail: { status: 503 } });
            expect(versionChecks).toBe(0);
            expect(button.hidden).toBe(false);
            expect(destination).toBe("");
            entryAsset = "index-new";
            listeners.get("starai:startup-load-failure")!({ detail: { status: 404 } });
            await Bun.sleep(0);
            expect(versionChecks).toBe(1);
            expect(new URL(destination).searchParams.has("__chunk_recovery")).toBe(true);
            destination = "";
            button.click();
            expect(new URL(destination).searchParams.get("mode")).toBe("recent");
            expect(new URL(destination).searchParams.has("__chunk_recovery")).toBe(true);
            dom.document.getElementById("root")!.appendChild(dom.document.createElement("main"));
            await dom.happyDOM.whenAsyncComplete();
            expect(dom.document.getElementById("boot-recovery")).toBeNull();
            expect(timer).toBeUndefined();
            expect(listeners.size).toBe(0);
        } finally {
            await dom.happyDOM.abort();
        }
    });
});
