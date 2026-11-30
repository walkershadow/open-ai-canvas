import { expect, test } from "bun:test";
import { localizedBrandName } from "../src/lib/brand-locale";

test("English brand preserves unrelated custom deployments", () => {
    expect(localizedBrandName("帧屿", "frameisle", "en-US")).toBe("FrameIsle");
    expect(localizedBrandName("帧屿", "frameisle", "zh-CN")).toBe("帧屿");
    expect(localizedBrandName("Custom", "custom", "en-US")).toBe("Custom");
});
