import { test, expect } from "bun:test";
import { resolve } from "node:path";

test("source initiated migration receiving page", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/migration-receive.harness.tsx"], { cwd: resolve(import.meta.dir, ".."), timeout: 60000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
}, 65000);
