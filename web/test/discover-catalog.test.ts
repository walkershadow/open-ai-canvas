import { expect, test } from "bun:test";
import { catalogGroups, recommendedModels, catalogModelDescription } from "../src/pages/discover/catalog";
import { channelModelLabel } from "../src/lib/channel-model-label";
import { agentSetup, docContent, docSections, mcpConfig } from "../src/pages/discover/docs-content";
import { isGuestWorkspacePath } from "../src/lib/guest-workspace";
import { defaultModelCapabilityConfig } from "../src/lib/model-capabilities";
import type { PublicChannelCatalog, PublicChannelModel } from "../src/services/api/logical-models";

function model(id: string, name: string, recommended = false, available = true): PublicChannelModel {
    return { id, modelKey: `upstream-${id}`, displayName: name, icon: "", capability: "video", priceTiers: [], pricingMode: "fixed_request", priceLabel: "", available, tags: recommended ? [{ text: "Recommended", color: "purple" }] : [] };
}
const channels: PublicChannelCatalog[] = [{ id: "c1", name: "", displayName: "", models: [model("plain", "Plain"), model("a", "Seedance"), model("b", "Seedance", true), model("hidden", "Disabled", true, false), model("c", "Second", true)] }];

test("recommended families and exact routes lead without changing equal-order routes or input", () => {
    const groups = catalogGroups(channels, "all", "");
    expect(groups.map((g) => g.name)).toEqual(["Seedance", "Second", "Plain"]);
    expect(groups[0].models.map((m) => m.id)).toEqual(["b", "a"]);
    expect(channels[0].models.map((m) => m.id)).toEqual(["plain", "a", "b", "hidden", "c"]);
});
test("exact key/id search and capability filters never include offline entries", () => {
    expect(catalogGroups(channels, "video", "upstream-b")[0].models.map((m) => m.id)).toEqual(["b"]);
    expect(catalogGroups(channels, "image", "")).toEqual([]);
    expect(catalogGroups(channels, "all", "hidden")).toEqual([]);
});
test("top recommendations contain individual matching models, not families or offline models", () => {
    expect(recommendedModels(catalogGroups(channels, "all", "")).map((m) => m.id)).toEqual(["b", "c"]);
    expect(recommendedModels(catalogGroups(channels, "video", "upstream-b")).map((m) => m.id)).toEqual(["b"]);
    expect(recommendedModels(catalogGroups(channels, "image", ""))).toEqual([]);
});
test("catalog summaries use configured capability values and do not fabricate free pricing", () => {
    const entry = model("configured", "Video");
    entry.protocol = "newapi";
    const profile = defaultModelCapabilityConfig("newapi", entry.modelKey);
    entry.capabilityConfig = {
        ...profile,
        video: { ...profile.video, resolutions: ["custom-res"], ratios: ["7:3"], duration: { ...profile.video?.duration, selection: "enum", values: [7, 13] }, references: { ...profile.video?.references, maxImages: 23, maxVideos: 4, maxAudios: 2 } },
    };
    const summary = catalogModelDescription(entry).join(" ");
    for (const value of ["CUSTOM-RES", "7:3", "7 / 13", "23"]) expect(summary).toContain(value);
    expect(summary).not.toContain("0 credits/request");
});
test("all documentation URLs follow the deployed origin", () => {
    for (const origin of ["http://localhost:3000", "https://frameisle.xprismai.com"]) {
        expect(mcpConfig(origin)).toContain(`${origin}/mcp`);
        expect(docContent("start", false, origin)).toContain(origin);
        expect(agentSetup(origin, true)).toContain(origin);
    }
    for (const section of docSections) expect(docContent(section, false, "https://frameisle.xprismai.com")).not.toContain("localhost");
});
test("grant selection always distinguishes models sharing a family label", () => {
    expect(channelModelLabel(model("a", "Seedance"))).toBe("upstream-a · Seedance");
    expect(channelModelLabel(model("b", "Seedance"))).toBe("upstream-b · Seedance");
    expect(channelModelLabel({ modelKey: "gpt", displayName: "gpt" })).toBe("gpt");
});
test("public docs have both languages and safe remote MCP setup, without embedding credentials", () => {
    for (const section of docSections) for (const zh of [true, false]) expect(docContent(section, zh, "https://example.test").length).toBeGreaterThan(150);
    const config = JSON.parse(mcpConfig("https://example.test"));
    expect(config.mcpServers.frameisle.url).toBe("https://example.test/mcp");
    expect(config.mcpServers.frameisle.headers.Authorization).toBe("Bearer <FRAMEISLE_API_KEY>");
    expect(agentSetup("https://example.test", false)).toContain("Do not generate");
    for (const path of ["/models", "/docs", "/docs/mcp"]) expect(isGuestWorkspacePath(path)).toBe(true);
    expect(isGuestWorkspacePath("/admin")).toBe(false);
});

test("Agent setup requires an explicit readable local key file before configuration", () => {
    for (const zh of [true, false]) {
        const prompt = agentSetup("https://example.test", zh);
        expect(prompt).toContain("${frameisle_api_key.txt}");
        for (const value of ["initialize", "tools/list", "list_models", "get_balance", "recover_request", "idempotency_key"]) expect(prompt).toContain(value);
        expect(docContent("start", zh, "https://example.test")).toContain("frameisle_api_key.txt");
    }
    expect(agentSetup("https://example.test", true)).toContain("只有文件可用后才进行连接配置");
    expect(agentSetup("https://example.test", false)).toContain("ask me for the correct local API key file path before configuring");
});
