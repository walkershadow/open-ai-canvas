import { expect, test } from "bun:test";
import { resolve } from "node:path";

// ReactDOM 必须在 DOM 安装后加载，避免其他 SSR 测试缓存输入事件探测结果。
test("真实渠道模型编辑器的模板、金额门禁、协议建议与保存交互", async () => {
    // Disjoint name groups keep repeated full-editor mounts out of the panel process.
    // Assert the combined count so filtering cannot silently drop a scenario.
    let passed = 0;
    for (const pattern of ["^完整模型编辑器", "^(?!完整模型编辑器)"]) {
        const child = Bun.spawn([process.execPath, "test", "./test/fixtures/channel-model-templates.harness.tsx", "--test-name-pattern", pattern], { cwd: resolve(import.meta.dir, ".."), timeout: 300000, stdout: "pipe", stderr: "pipe" });
        const [exitCode, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
        const output = stdout + stderr;
        expect(exitCode, output).toBe(0);
        expect(output).toContain("0 fail");
        passed += Number(output.match(/(\d+) pass\b/)?.[1] || 0);
    }
    expect(passed).toBe(38);
}, 610000);
