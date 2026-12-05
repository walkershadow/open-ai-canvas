import { expect, test } from "bun:test";
import { installPromotionCollector, type PromotionCapture } from "../src/services/promotion-collector";

function fixture(url: string, referrer = "", privacy = false, hidden = false) {
    const calls: PromotionCapture[] = [];
    let listener: (() => void) | undefined;
    const document = {
        visibilityState: hidden ? "hidden" : "visible",
        referrer,
        addEventListener: (_: string, fn: () => void) => {
            listener = fn;
        },
        removeEventListener: () => {
            listener = undefined;
        },
    };
    const browser = { location: new URL(url), navigator: { doNotTrack: privacy ? "1" : "0" }, document } as unknown as Window;
    const dispose = installPromotionCollector(browser, async (event) => {
        calls.push(event);
    });
    return {
        calls,
        document,
        dispose,
        show: () => {
            document.visibilityState = "visible";
            listener?.();
        },
    };
}
test("promotion collector sends only allowlisted attribution, never migration intent or URL", () => {
    const { calls } = fixture("https://new.test/migrations/receive?intent=secret&promo=workbench-overseas-migration&token=private", "https://old.test/settings/points?session=secret");
    expect(calls).toEqual([{ code: "workbench-overseas-migration", source: "", medium: "", campaign: "", content: "", referrerHost: "old.test" }]);
    expect(JSON.stringify(calls)).not.toContain("secret");
});
test("internal navigation does not become a referral and privacy preferences disable capture", () => {
    expect(fixture("https://new.test/create", "https://new.test/?promo=reddit").calls[0].referrerHost).toBe("");
    expect(fixture("https://new.test/", "", true).calls).toHaveLength(0);
    expect(fixture("https://new.test/admin/promotions").calls).toHaveLength(0);
    expect(fixture("https://new.test/dev/previs-repro").calls).toHaveLength(0);
    expect(fixture("https://new.test/dev").calls).toHaveLength(0);
});
test("standard UTM identifiers are accepted and arbitrary query content is omitted", () => {
    const event = fixture("https://new.test/?utm_source=reddit&utm_medium=social&utm_campaign=launch&utm_content=post-1&email=a@example.com").calls[0];
    expect(event).toMatchObject({ source: "reddit", medium: "social", campaign: "launch", content: "post-1" });
    expect(Object.keys(event)).toHaveLength(6);
});
test("a background landing records once when visible and disposal cancels pending capture", () => {
    const state = fixture("https://new.test/?promo=reddit", "", false, true);
    expect(state.calls).toHaveLength(0);
    state.show();
    state.show();
    expect(state.calls).toHaveLength(1);
    const cancelled = fixture("https://new.test/", "", false, true);
    cancelled.dispose();
    cancelled.show();
    expect(cancelled.calls).toHaveLength(0);
});
