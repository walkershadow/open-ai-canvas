import { describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { publicPages, renderPublicPage } from "../build/public-pages";

describe("crawlable public pages", () => {
    for (const page of publicPages) {
        test(`${page.path} contains usable content without JavaScript`, async () => {
            const dom = new Window();
            try {
                dom.document.write(renderPublicPage(page));
                const doc = dom.document;
                expect(doc.documentElement.lang).toBe("en");
                expect(doc.title).toBe(page.title);
                expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`https://frameisle.xprismai.com${page.path}`);
                expect(doc.querySelector("h1")?.textContent).toBeTruthy();
                expect(doc.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe(page.description);
                expect(doc.querySelector('meta[name="twitter:card"]')).not.toBeNull();
                expect(doc.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe("/favicon.svg");
                expect(doc.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href")).toBe("/apple-touch-icon.png");
                expect(doc.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://frameisle.xprismai.com/icon-512.png");
                expect(doc.querySelector('meta[name="twitter:image"]')?.getAttribute("content")).toBe("https://frameisle.xprismai.com/icon-512.png");
                expect(doc.querySelector("header img")?.getAttribute("src")).toBe("/favicon.svg");
                const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
                expect(schema["@graph"].map((entry: { "@type": string }) => entry["@type"])).toEqual(["Organization", "SoftwareApplication"]);
                expect(schema["@graph"][0].logo).toBe("https://frameisle.xprismai.com/icon-512.png");
                expect(renderPublicPage(page)).not.toContain("frameisle-logo");
                expect(doc.querySelectorAll('script:not([type="application/ld+json"])').length).toBe(0);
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
