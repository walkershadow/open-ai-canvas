import { expect, test } from "bun:test";
import { combinedReferenceDurationError, defaultModelCapabilityConfig } from "../src/lib/model-capabilities";
import { referenceVideoQuoteBreakdown, priceTierSummaryLabel, type ModelPriceTier } from "../src/lib/model-pricing";

test("combined reference budget includes audio and retains fractional milliseconds", () => {
    const references = { ...defaultModelCapabilityConfig("openai-video").video!.references, limitTotalDurationToOutput: true };
    expect(combinedReferenceDurationError(references, 5, [2001], [2999])).toBe("");
    expect(combinedReferenceDurationError(references, 5, [2001], [3000])).toContain("不能超过");
    expect(combinedReferenceDurationError(references, 5, [], [5001])).toContain("不能超过");
    expect(combinedReferenceDurationError(references, 5, [undefined], [])).toBe("");
    expect(combinedReferenceDurationError({ ...references, limitTotalDurationToOutput: false }, 5, [9000], [9000])).toBe("");
});

test("exact reference billing description does not round to whole seconds", () => {
    const text = referenceVideoQuoteBreakdown({ count: 1, billed: true, generatedSeconds: 5, referenceSeconds: 2.001, billedSeconds: 2.001, estimated: false });
    expect(text).toContain("生成 5 秒");
    expect(text).toContain("参考视频 2.001 秒");
});

test("reference tariff displays concrete prices and charges only output seconds", () => {
    const label = priceTierSummaryLabel([{ billingMode: "per_second", unitPriceMicrocredits: 17_000_000, referenceVideoUnitPriceMicrocredits: 34_000_000 } as ModelPriceTier], "video");
    expect(label).toBe("无参考视频 17 积分/秒 · 有参考视频 34 积分/秒");
    expect(label).not.toContain("倍");
    const text = referenceVideoQuoteBreakdown({ billingMode: "output_seconds_by_reference", count: 1, billed: true, generatedSeconds: 5, referenceSeconds: 2.001, billedSeconds: 0, estimated: false });
    expect(text).toBe("有参考视频，按输出 5 秒计费");
    expect(text).not.toContain("+");
});
