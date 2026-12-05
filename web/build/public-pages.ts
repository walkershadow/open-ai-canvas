import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import type { Plugin } from "vite";
import { resolve } from "node:path";
import { agentSetup, docContent, mcpConfig } from "../src/pages/discover/docs-content";

const origin = "https://frameisle.xprismai.com";
// Update only when the public content changes, never on each build or crawl.
const lastmod = "2026-12-01";
const description = "FrameIsle is an AI canvas workbench for video, image and text creation, with API and MCP access for agents.";
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const markdown = (value: string) => renderToStaticMarkup(createElement(ReactMarkdown, { children: value }));

// Publicly visible model families checked against /api/model-catalog on lastmod.
// Account-specific IDs, availability and prices remain in the live marketplace.
const catalog = {
    Video: ["Seedance 2.5", "Seedance 2.5 flash", "Seedance 2.0", "Seedance 2.0 fast", "Seedance 2.0 mini", "MiniMax H3", "happyhorse-1.1", "kling3.0-omni", "kling4.0", "muse", "vidu-q4"],
    Image: ["gpt-image-2", "gpt-image-2.5", "gpt-image-2.6", "kling-image", "midjourney8.2", "muse", "nano-banana-2", "nano-banana-2.1", "nanobanana-pro", "qwen-image", "seedream5.0", "seedream5.5"],
    Text: ["claude4", "claude5", "deepseek-flash", "deepseek4", "glm5.2", "glm5.3", "gpt5.4", "gpt5.6", "gpt6", "gpt6.1", "gpt6.2", "hunyuan4", "kimi3", "kimi3.1", "qwen3.8"],
};

export const publicPages = [
    {
        path: "/",
        file: "public-pages/home.html",
        title: "FrameIsle — AI Canvas Workbench with MCP for Agents",
        description,
        body: `<p class="eyebrow">CREATE WITH MODELS. BUILD WITH AGENTS.</p><h1>Your AI canvas workbench.</h1><p class="lead">Bring video, images and text into one creative workspace. Connect your agents through MCP and use the same platform through an API.</p><p><a class="button" href="/create">Open workspace</a> <a href="/docs/mcp">Connect an agent</a></p><section><h2>From an idea to a connected workflow</h2><div class="grid"><article><h3>Canvas creation</h3><p>Arrange ideas and media on a canvas, create with AI models, and keep your work together.</p></article><article><h3>Video, image and text</h3><p>Explore the <a href="/models">model catalog</a> and choose the capabilities that fit your project.</p></article><article><h3>MCP for agents</h3><p>Discover models, create media and retrieve results through a remote MCP connection.</p></article></div></section>`,
    },
    {
        path: "/docs/mcp",
        file: "public-pages/mcp.html",
        title: "FrameIsle MCP — Connect AI Agents",
        description: "Connect agents to FrameIsle over Streamable HTTP with a Bearer API key. Discover MCP tools for models, media generation, task recovery and results.",
        body: `<h1>Connect your agent to FrameIsle</h1><p><a href="/settings?section=api-keys">Open API key settings</a></p>${markdown(docContent("start", false, origin))}<h2>Remote MCP connection</h2>${markdown(docContent("mcp", false, origin))}<h2>Agent setup instructions</h2><p>${escape(agentSetup(origin, false))}</p><h2>Client configuration</h2><pre><code>${escape(mcpConfig(origin))}</code></pre><p>Replace the placeholder using your client's private credential settings. Verify with initialize, tools/list, list_models and get_balance before generating paid content.</p><h2>Recover safely</h2>${markdown(docContent("recovery", false, origin))}`,
    },
    {
        path: "/models",
        file: "public-pages/models.html",
        title: "FrameIsle Models — Video, Image and Text Catalog",
        description: "Explore video, image and text model families on FrameIsle. Use the live marketplace or MCP list_models for account availability, model IDs and pricing.",
        body: `<h1>Models for your creative workflow</h1><p class="lead">Explore video, image and text model families available through FrameIsle.</p><p>This public catalog was reviewed on ${lastmod}. Model names below are platform catalog labels. Availability and pricing depend on your account and can change. <a href="/app/models">Open the live model marketplace</a> or use MCP <code>list_models</code> for current product identifiers and API IDs before submitting a task. Pass the product identifier as <code>model</code> (MCP: <code>request.model</code>); if it matches multiple enabled models of the same type visible to your account, use an API ID.</p>${Object.entries(
            catalog,
        )
            .map(([kind, models]) => `<section><h2>${kind} models</h2><ul class="grid">${models.map((name) => `<li>${escape(name)}</li>`).join("")}</ul></section>`)
            .join("")}<p><a href="/pricing">How pricing works</a> · <a href="/docs/mcp">Use models through MCP</a></p>`,
    },
    {
        path: "/pricing",
        file: "public-pages/pricing.html",
        title: "FrameIsle Pricing — Model Usage and Credits",
        description: "Understand FrameIsle usage pricing for video, image and text models. Review account prices, model specifications and the submission quote before generating.",
        body: `<h1>Pricing that follows your model usage</h1><p class="lead">Review the model and its specifications before you generate.</p><section><h2>Video</h2><p>Video pricing may be per request, per generated second or based on model usage. Duration, resolution and reference inputs can affect the quote.</p><h2>Images</h2><p>Image pricing depends on the model, selected quality and size, and its billing mode.</p><h2>Text</h2><p>Text models can charge by input and output tokens, with model-specific rules for cached usage.</p></section><h2>Your account's price is authoritative</h2><p>Credits are not currency. Your account group determines model access and effective pricing. Check the live marketplace and the final submission quote; this page does not promise a fixed price or free allowance.</p><p><a class="button" href="/app/models">View current model prices</a> <a href="/settings?section=api-keys">Manage API keys</a></p><p>MCP generation consumes credits. Payment tools create pending orders; payment is completed by the user.</p>`,
    },
];

export function renderPublicPage(page: (typeof publicPages)[number], promotionScript = "/src/promotion.ts") {
    const url = origin + (page.path === "/" ? "/" : page.path);
    const schema = {
        "@context": "https://schema.org",
        "@graph": [
            { "@type": "Organization", "@id": `${origin}/#organization`, name: "FrameIsle", url: `${origin}/`, logo: `${origin}/frameisle-logo.png`, sameAs: ["https://xprismai.com/frameisle"] },
            { "@type": "SoftwareApplication", name: "FrameIsle", url: `${origin}/`, applicationCategory: "MultimediaApplication", operatingSystem: "Web browser", description, publisher: { "@id": `${origin}/#organization` } },
        ],
    };
    return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"><link rel="canonical" href="${url}"><link rel="icon" type="image/png" href="/frameisle-logo.png"><meta property="og:type" content="website"><meta property="og:site_name" content="FrameIsle"><meta property="og:locale" content="en_US"><meta property="og:title" content="${escape(page.title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${origin}/frameisle-logo.png"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="${escape(page.title)}"><meta name="twitter:description" content="${escape(page.description)}"><meta name="twitter:image" content="${origin}/frameisle-logo.png"><script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script><script type="module" src="${escape(promotionScript)}"></script><link rel="stylesheet" href="/public-pages.css"></head><body><header><a class="brand" href="/"><img src="/frameisle-logo.png" width="40" height="40" alt="">FrameIsle</a><nav aria-label="Main navigation"><a href="/models">Models</a><a href="/pricing">Pricing</a><a href="/docs/mcp">MCP docs</a><a href="/create">Workspace</a></nav></header><main>${page.body}</main><footer><p>FrameIsle is the upgraded successor to <a href="https://ai-creator.xprismai.com">AI Creator</a>.</p><p><a href="https://xprismai.com/frameisle">FrameIsle at XPrismAI</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p></footer></body></html>`;
}

export function publicPagesPlugin(): Plugin {
    let root = "";
    let promotionEntry = "";
    return {
        name: "frameisle-public-pages",
        configResolved(config) {
            root = config.root;
        },
        buildStart() {
            promotionEntry = this.emitFile({ type: "chunk", id: resolve(root, "src/promotion.ts"), name: "promotion" });
        },
        generateBundle() {
            const script = "/" + this.getFileName(promotionEntry);
            for (const page of publicPages) this.emitFile({ type: "asset", fileName: page.file, source: renderPublicPage(page, script) });
            this.emitFile({
                type: "asset",
                fileName: "sitemap.xml",
                source: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${publicPages.map((page) => `<url><loc>${origin}${page.path}</loc><lastmod>${lastmod}</lastmod></url>`).join("")}</urlset>`,
            });
        },
    };
}
