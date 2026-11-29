// Synthetic RPC only. Run the container with --network=none.
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const provider = process.argv[2];
assert(provider, "provider executable required");
const binary = readFileSync(provider);
assert.equal(binary.subarray(0, 4).toString("hex"), "7f454c46");
assert.equal(binary[4], 2, "64-bit ELF required");
assert.equal(binary[5], 1, "little-endian ELF required");
const machine = { x64: 62, arm64: 183 }[process.arch];
assert(machine, "unsupported runtime architecture");
assert.equal(binary.readUInt16LE(18), machine, "plugin architecture mismatch");
const manifest = JSON.parse(readFileSync(process.argv[3], "utf8"));
assert.equal(manifest.version, "1.2.0");
const secret = "whsec_synthetic_container_only";
const created = Math.floor(Date.now() / 1000);
const config = {
  siteId: "frameisle",
  webhookMode: "test",
  webhookSecret: secret,
};
function call({
  site = "frameisle",
  signingKey = secret,
  unsigned = false,
  age = 0,
  mode = "test",
  amount = 500,
  multiple = false,
} = {}) {
  const body = JSON.stringify({
    id: "evt_container",
    type: "checkout.session.completed",
    created,
    livemode: false,
    data: {
      object: {
        id: "cs_test_container",
        object: "checkout.session",
        mode: "payment",
        client_reference_id: "fixtureorder",
        amount_total: amount,
        currency: "usd",
        status: "complete",
        payment_status: "paid",
        livemode: false,
        metadata: { site, yingce_order: "fixtureorder" },
      },
    },
  });
  const stamp = String(Math.floor(Date.now() / 1000) - age);
  const signature = createHmac("sha256", signingKey)
    .update(stamp + "." + body)
    .digest("hex");
  const headers = unsigned
    ? {}
    : {
        "Stripe-Signature": [
          `t=${stamp},${multiple ? "v1=00," : ""}v1=${signature}`,
        ],
      };
  const result = spawnSync(provider, [], {
    input:
      JSON.stringify({
        version: "yingce.payment/v1",
        operation: "verify_notification",
        config: { ...config, webhookMode: mode },
        headers,
        bodyBase64: Buffer.from(body).toString("base64"),
      }) + "\n",
    encoding: "utf8",
    timeout: 10000,
    env: { PATH: process.env.PATH },
  });
  assert.equal(result.status, 0, "plugin process failed");
  return JSON.parse(result.stdout);
}
const own = call();
assert.equal(own.ok, true);
assert.equal(own.data.paid, true);
assert.equal(own.data.merchantOrderNo, "fixtureorder");
assert.equal(own.data.amountFen, 500);
assert.equal(call({ site: "seedance-cheap" }).data.ignored, true);
for (const options of [
  { signingKey: "whsec_wrong" },
  { unsigned: true },
  { age: 301 },
  { mode: "live" },
  { site: "" },
  { amount: 0 },
])
  assert.equal(call(options).ok, false);
assert.equal(call({ multiple: true }).ok, true);
assert.deepEqual(call().data, own.data);
console.log(
  JSON.stringify({
    platform: process.platform,
    arch: process.arch,
    plugin: manifest.version,
    artifactSha256: createHash("sha256").update(binary).digest("hex"),
    cases: 10,
    result: "PASS",
    network: "disabled by container runner",
  }),
);
