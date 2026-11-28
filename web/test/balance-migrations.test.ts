import { expect, test } from "bun:test";
import { migrationUSD } from "../src/lib/balance-migration";
import { formatMicrocreditsExact } from "../src/lib/credit-balance";
import { resolve } from "node:path";

test("USD migration preserves sub-cent amounts and int64 precision", () => {
    expect(migrationUSD("1")).toBe("0.000002");
    expect(migrationUSD("500000")).toBe("1");
    expect(migrationUSD("6250000")).toBe("12.5");
    expect(formatMicrocreditsExact((BigInt("45035996273704960") * BigInt(200)).toString())).toBe("9007199254740.992");
});

test("migration wallet and admin controls use the real components", () => {
    const result = Bun.spawnSync([process.execPath, "test", "./test/fixtures/balance-migrations.harness.tsx", "--timeout", "30000"], { cwd: resolve(import.meta.dir, ".."), timeout: 180000 });
    const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain("0 fail");
}, 185000);
