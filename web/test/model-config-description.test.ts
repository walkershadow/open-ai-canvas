import { expect, test } from "bun:test";
import { i18n } from "../src/i18n";
import { modelConfigDescription, modelConfigPriceParts } from "../src/lib/model-config-description";
import { defaultModelCapabilityConfig } from "../src/lib/model-capabilities";
import { defaultConfig, type AiConfig } from "../src/stores/use-config-store";

test("model description uses only configured capabilities; selling prices stay separate in both languages", async () => {
    const capabilityConfig = defaultModelCapabilityConfig("newapi", "test-video");
    capabilityConfig.video!.references.maxImages = 30;
    capabilityConfig.video!.references.maxVideos = 10;
    capabilityConfig.video!.references.maxAudios = 5;
    capabilityConfig.video!.resolutions = ["480p"];
    const config: AiConfig = {
        ...defaultConfig,
        channels: [
            {
                id: "test",
                name: "Test",
                baseUrl: "https://example.com",
                apiKey: "",
                apiFormat: "openai",
                models: ["test-video"],
                modelCosts: [
                    {
                        model: "test-video",
                        capability: "video",
                        protocol: "newapi",
                        description: "Upstream ¥999",
                        billingMode: "per_second",
                        unitPriceMicrocredits: 17_500_000,
                        capabilityConfig,
                        referenceVideoBilling: true,
                        logicalPriceTiers: [
                            {
                                id: "p",
                                selector: { size: "16:9" },
                                resolution: "480p",
                                videoSeconds: 0,
                                billingMode: "per_second",
                                unitPriceMicrocredits: 17_500_000,
                                referenceVideoUnitPriceMicrocredits: 52_500_000,
                                inputTokenPriceMicrocredits: 0,
                                outputTokenPriceMicrocredits: 0,
                                cachedTokenPriceMicrocredits: 0,
                            },
                        ],
                    },
                ],
            },
        ],
    };
    const language = i18n.language;
    try {
        await i18n.changeLanguage("zh-CN");
        const zh = modelConfigDescription(config, "test::test-video", "video");
        expect(zh).toContain("图片 30 张 / 音频 5 段 / 视频 10 段");
        expect(zh).not.toContain("17.5");
        expect(zh).not.toContain("52.5");
        expect(modelConfigPriceParts(config.channels[0].modelCosts![0]).join(" ")).toContain("17.5 点/秒");
        expect(zh).not.toContain("999");
        await i18n.changeLanguage("en-US");
        const en = modelConfigDescription(config, "test::test-video", "video");
        expect(en).toContain("30 images / 5 audio clips / 10 videos");
        expect(en).not.toContain("credits");
        expect(modelConfigPriceParts(config.channels[0].modelCosts![0]).join(" ")).toContain("17.5 credits/s");
        expect(en).toContain("16:9");
    } finally {
        await i18n.changeLanguage(language);
    }
});
