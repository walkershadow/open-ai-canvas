import { expect, test } from "bun:test";
import { useLocaleStore } from "@/stores/use-locale-store";
import { generationTaskStatusLabel, formatTaskKind, generationTaskStageLabel } from "@/lib/generation-task-display";
import { taskBillingDisplay } from "@/lib/generation-task-billing";
import type { GenerationTask } from "@/services/api/task-center";
import { translate } from "@/i18n";

test("history labels and license follow locale changes without reload", () => {
    const previous = useLocaleStore.getState().locale;
    const task = { type: "canvas_video", status: "succeeded", operation: "image_to_video" } as GenerationTask;
    try {
        useLocaleStore.getState().setLocale("en-US");
        expect(generationTaskStatusLabel(task)).toBe("Completed");
        expect(formatTaskKind(task)).toBe("Video generation · Image to video");
        expect(generationTaskStageLabel({ ...task, status: "running", stage: "作品创作中" })).not.toMatch(/[\u4e00-\u9fff]/);
        expect(taskBillingDisplay({ status: "settled", amountMicrocredits: 1, reservedMicrocredits: 1, chargedMicrocredits: 1, refundedMicrocredits: 0 }).note).toBe("Settled");
        expect(translate("studioCopy.sf2c4df23d361")).toContain("FrameIsle and its users");
        useLocaleStore.getState().setLocale("zh-CN");
        expect(generationTaskStatusLabel(task)).toBe("已完成");
        expect(translate("studioCopy.sf2c4df23d361")).toContain("帧屿及其用户");
    } finally {
        useLocaleStore.getState().setLocale(previous);
    }
});
