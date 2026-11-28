import { expect, test } from "bun:test";
import { resolve } from "node:path";

test("API Key 管理：真实组件创建、撤销、错误和账号隔离", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/external-api-keys.harness.tsx", "--timeout", "30000"], { cwd: resolve(import.meta.dir, ".."), timeout: 180000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain("0 fail");
}, 185000);
