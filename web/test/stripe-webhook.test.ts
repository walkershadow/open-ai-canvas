import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("Stripe 接收配置的初始化、撤销和失败状态", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/stripe-webhook.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 60000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain("4 pass");
}, 60000);
