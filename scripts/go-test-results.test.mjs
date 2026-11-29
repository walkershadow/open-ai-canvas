import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeGoTests } from "./go-test-results.mjs";

test("counts actual terminal events, including subtests, without package totals or output text", () => {
    const events = [
        { Package: "p", Action: "pass" },
        { Package: "p", Test: "TestA", Action: "output", Output: "skip this text" },
        { Package: "p", Test: "TestA/sqlite", Action: "pass" },
        { Package: "p", Test: "TestA/postgres", Action: "skip" },
        { Package: "p", Test: "TestA", Action: "pass" },
        { Package: "p", Test: "TestB", Action: "fail" },
        { Package: "q", Test: "TestA", Action: "skip" },
    ];
    const result = summarizeGoTests(events.map(JSON.stringify).join("\n") + "\ncompiler diagnostic\n");
    assert.deepEqual([result.pass, result.fail, result.skip], [2, 1, 2]);
    assert.deepEqual(result.skipped.map((row) => `${row.package}/${row.test}`), ["p/TestA/postgres", "q/TestA"]);
});

test("empty output never invents coverage or skips", () => {
    assert.deepEqual(summarizeGoTests(""), { pass: 0, fail: 0, skip: 0, skipped: [] });
});
