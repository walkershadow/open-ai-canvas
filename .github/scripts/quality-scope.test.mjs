import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { classify, ancestorBaseline } from './quality-scope.mjs';

test('local CSS runs frontend compilation without backend, unit suite or previs', () => {
    assert.deepEqual(classify(['web/src/pages/discover/discover.css', 'VERSION', 'CHANGELOG.md']), {
        web: true, web_logic: false, previs: false, backend: false, agent: false, payment: false,
    });
});
test('page logic runs frontend checks without unrelated suites', () => {
    assert.deepEqual(classify(['web/src/pages/discover/models-page.tsx']), {
        web: true, web_logic: true, previs: false, backend: false, agent: false, payment: false,
    });
});
for (const path of ['web/src/pages/previs/index.tsx', 'web/src/router.tsx', 'web/src/components/canvas/node.tsx', 'web/src/lib/canvas/layout.ts', 'web/src/services/api/request.ts', 'web/src/styles/globals.css', 'web/bun.lock', 'web/package.json']) {
    test(`previs or shared dependency requires E2E: ${path}`, () => assert.equal(classify([path]).previs, true));
}
test('backend changes preserve integration tests and architecture guard', () => {
    const scope = classify(['backend/internal/app/wallet.go']);
    assert.equal(scope.backend, true);
    assert.equal(scope.agent, true);
    assert.equal(scope.web, false);
    assert.equal(scope.payment, false);
});
test('backend canvas route change also requires previs', () => assert.equal(classify(['backend/internal/handler/canvas.go']).previs, true));
for (const path of ['plugin-packages/official-payment-stripe/main.go', 'plugin-packages/official-payment-epay.yingce-plugin', 'plugin-packages/verify-payment-packages.sh', 'backend/internal/app/payment.go', 'backend/go.mod']) {
    test(`payment artifacts required: ${path}`, () => assert.equal(classify([path]).payment, true));
}
test('nonpayment provider changes do not run payment artifact checks', () => assert.equal(classify(['plugin-packages/anthropic-messages/manifest.json']).payment, false));
test('docs and metadata alone require no business suites', () => assert.ok(Object.values(classify(['docs/content/docs/backend/guide.mdx', 'README.md', 'VERSION'])).every(value => !value)));
for (const path of ['.github/workflows/quality.yml', '.github/scripts/quality-scope.mjs', 'Dockerfile', 'nginx.conf', 'docker-compose.deploy.yml', 'scripts/install-server.sh', 'unknown/runtime.config']) {
    test(`unknown or release infrastructure fails safe to full: ${path}`, () => assert.ok(Object.values(classify([path])).every(Boolean)));
}
test('missing baseline/manual execution runs full even with an empty file list', () => assert.ok(Object.values(classify([], true)).every(Boolean)));
test('renames across domains include both source and destination', () => {
    const scope = classify(['backend/internal/app/removed.go', 'web/src/pages/moved.tsx']);
    assert.equal(scope.web_logic, true);
    assert.equal(scope.backend, true);
});
test('baseline must be a proven ancestor, not current or divergent history', () => {
    const head = 'a'.repeat(40), divergent = 'b'.repeat(40), baseline = 'c'.repeat(40);
    assert.equal(ancestorBaseline(['invalid', head, divergent, baseline], head, { isAncestor: sha => sha === baseline }), baseline);
    assert.equal(ancestorBaseline([head, divergent], head, { isAncestor: () => false }), undefined);
});
test('release gate rejects required skips, failures, cancellations and missing scope', () => {
    const workflow = readFileSync(new URL('../workflows/quality.yml', import.meta.url), 'utf8');
    const script = workflow.slice(workflow.lastIndexOf('        run: |') + '        run: |'.length).replace(/^          /gm, '');
    function run(required, result, overrides = {}) {
        const env = { ...process.env, SCOPE_RESULT: 'success' };
        for (const key of ['AGENT', 'BACKEND', 'PAYMENT', 'WEB']) { env[`${key}_REQUIRED`] = required; env[`${key}_RESULT`] = result; }
        env.SHARDS_RESULT = result;
        return spawnSync('bash', ['-e', '-c', script], { env: { ...env, ...overrides }, encoding: 'utf8' }).status;
    }
    assert.equal(run('true', 'success'), 0);
    assert.equal(run('false', 'skipped'), 0);
    for (const result of ['skipped', 'failure', 'cancelled', '']) assert.notEqual(run('true', result), 0);
    assert.notEqual(run('false', 'skipped', { SCOPE_RESULT: 'failure' }), 0);
    assert.notEqual(run('true', 'success', { SHARDS_RESULT: 'failure' }), 0);
    assert.notEqual(run('', 'skipped'), 0);
});
