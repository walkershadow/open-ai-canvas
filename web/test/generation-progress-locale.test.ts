import { expect, test } from "bun:test";
import { useLocaleStore } from "@/stores/use-locale-store";
import { generationPhaseHint, generationPhaseLabel } from "@/lib/generation-task-display";

test("English generation cards do not leak Chinese platform or upstream stage labels", () => {
    const original = useLocaleStore.getState().locale;
    try {
        useLocaleStore.getState().setLocale("en-US");
        expect(generationPhaseLabel("submitting", "video")).toBe("Submitting");
        expect(generationPhaseLabel("generating", "video", "正在生成视频")).toBe("Generating video");
        expect(generationPhaseLabel("saving", "video")).toBe("Saving video");
        expect(generationPhaseHint("generating", "video")).toBe("Generation continues after you leave");
        useLocaleStore.getState().setLocale("zh-CN");
        expect(generationPhaseLabel("generating", "video")).toBe("正在生成视频");
    } finally {
        useLocaleStore.getState().setLocale(original);
    }
});
