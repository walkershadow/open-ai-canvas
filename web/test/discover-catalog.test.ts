import { expect, test } from "bun:test";
import { catalogGroups } from "../src/pages/discover/catalog";
import { channelModelLabel } from "../src/lib/channel-model-label";
import { agentSetup, docContent, docSections, mcpConfig } from "../src/pages/discover/docs-content";
import { isGuestWorkspacePath } from "../src/lib/guest-workspace";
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
test("grant selection always distinguishes models sharing a family label", () => {
    expect(channelModelLabel(model("a", "Seedance"))).toBe("Seedance · upstream-a");
    expect(channelModelLabel(model("b", "Seedance"))).toBe("Seedance · upstream-b");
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
