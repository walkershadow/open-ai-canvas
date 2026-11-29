import { expect, test } from "bun:test";
import { withChineseSourceText } from "./helpers/localized-source";

test("source wiring helpers resolve real labels without rewriting interpolated calls", () => {
    expect(withChineseSourceText('aria-label={translateStudio("studioCopy.s178fd037ae24")}')).toBe('aria-label="关键帧"');
    const dynamic = 'translateStudio("studioCopy.se2bdd07356f7", { p0: name, p1: time })';
    expect(withChineseSourceText(dynamic)).toBe(dynamic);
    expect(() => withChineseSourceText('translateStudio("studioCopy.missingTestKey")')).toThrow("Missing translation");
});
