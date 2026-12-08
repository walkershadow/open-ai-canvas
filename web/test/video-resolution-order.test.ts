import { expect, test } from "bun:test";
import { sortVideoResolutions } from "../src/lib/video-generation-options";
import { defaultModelCapabilityConfig, normalizeModelCapabilityConfig } from "../src/lib/model-capabilities";
import { assertVideoCapability } from "../src/services/api/video-validation";

test("video resolution ordering preserves aliases and opaque values", () => {
    const values = ["1080p", "4K", "480p", "720p", "2k", "2160p", "8k", "custom"];
    expect(sortVideoResolutions(values)).toEqual(["480p", "720p", "1080p", "2k", "4K", "2160p", "8k", "custom"]);
    expect(values[0]).toBe("1080p");
    const config = defaultModelCapabilityConfig("openai-video");
    config.video!.resolutions = values;
    expect(normalizeModelCapabilityConfig(config).video!.resolutions.slice(0, 3)).toEqual(["480p", "720p", "1080p"]);
});

test("combined reference count catches individually valid mixed inputs", () => {
    const profile = defaultModelCapabilityConfig("openai-video").video!;
    Object.assign(profile.references, { maxImages: 50, maxVideos: 10, maxAudios: 10, maxReferences: 50 });
    expect(() => assertVideoCapability(profile, Array(40).fill({}), Array(10).fill({}), Array(1).fill({}), "5")).toThrow("合计最多 50");
});
