import { expect, test } from "bun:test";
import { googleLoginURL } from "../src/services/api/auth";

test("Google consent preserves the return path", () => {
    const accepted = new URL(googleLoginURL("/settings?section=profile", true), "https://example.com");
    expect(accepted.searchParams.get("acceptedTerms")).toBe("true");
    expect(accepted.searchParams.get("next")).toBe("/settings?section=profile");
    const existing = new URL(googleLoginURL("/", false), "https://example.com");
    expect(existing.searchParams.get("acceptedTerms")).toBe("false");
});

test("Google signup carries the invitation separately from the return path", () => {
    const target = new URL(googleLoginURL("/create", true, "ABCD1234"), "https://example.com");
    expect(target.searchParams.get("referralCode")).toBe("ABCD1234");
    expect(target.searchParams.get("next")).toBe("/create");
    expect(new URL(googleLoginURL("/", true), "https://example.com").searchParams.has("referralCode")).toBe(false);
});
