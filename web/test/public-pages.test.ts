import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { publicPages, renderPublicPage } from "../build/public-pages";

describe("crawlable public pages", () => {
    test("prices are server included from guest projection, not a baked model list", () => {
        for (const view of ["models", "pricing"]) {
            const html = renderPublicPage(publicPages.find((page) => page.path === `/${view}`)!);
            expect(html).toContain(`<!--#include virtual="/api/public/model-catalog/html?view=${view}" -->`);
            expect(html).toContain("Public prices are temporarily unavailable");
            expect(html).not.toContain("Seedance 2.5 flash");
        }
    });
    for (const page of publicPages) {
        test(`${page.path} contains usable content without JavaScript`, async () => {
            const dom = new Window({ settings: { disableJavaScriptFileLoading: true } });
            try {
                dom.document.write(renderPublicPage(page));
                const doc = dom.document;
                expect(doc.documentElement.lang).toBe("en");
                expect(doc.title).toBe(page.title);
                expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`https://frameisle.xprismai.com${page.path}`);
                expect(doc.querySelector("h1")?.textContent).toBeTruthy();
                expect(doc.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe(page.description);
                expect(doc.querySelector('meta[name="twitter:card"]')).not.toBeNull();
                const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
                expect(schema["@graph"].map((entry: { "@type": string }) => entry["@type"])).toEqual(["Organization", "SoftwareApplication"]);
                const scripts = doc.querySelectorAll('script:not([type="application/ld+json"])');
                expect(scripts.length).toBe(1);
                expect(scripts[0].getAttribute("src")).toBe("/src/promotion.ts");
                expect(scripts[0].getAttribute("type")).toBe("module");
                expect(doc.querySelector('a[href="https://ai-creator.xprismai.com"]')).not.toBeNull();
            } finally {
                await dom.happyDOM.abort();
            }
        });
    }
    test("MCP docs describe the real endpoint and credential mechanism", () => {
        const html = renderPublicPage(publicPages.find((page) => page.path === "/docs/mcp")!);
        for (const text of ["https://frameisle.xprismai.com/mcp", "Bearer", "Streamable HTTP", "list_models", "recover_request", "get_result"]) expect(html).toContain(text);
    });
});
