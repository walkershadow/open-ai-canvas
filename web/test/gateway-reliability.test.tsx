import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { GatewayReliabilitySummary } from "../src/components/gateway-reliability";
import type { GatewayReliability } from "../src/services/api/logical-models";

const base: GatewayReliability = {
    source: "newapi_gateway",
    status: "observed",
    message: "",
    aggregation: "ten_minute_any_success",
    bucket_seconds: 600,
    repaired_at: 0,
    window_start: 0,
    window_end: 86400,
    requests: 20,
    successes: 9,
    failures: 8,
    pending: 3,
    excluded_upstream_balance: 0,
    success_units: 7,
    failed_units: 1,
    pending_units: 2,
    success_rate: 87.5,
    average_duration_seconds: 123,
    duration_samples: 9,
};
test("gateway uses window rate and preserves raw counts", () => {
    const html = renderToStaticMarkup(<GatewayReliabilitySummary value={base} zh />);
    expect(html).toContain("87.5%");
    expect(html).toContain("123.0s");
    expect(html).toContain("7/1/2");
    expect(html).toContain("逐次请求：20");
    expect(html).toContain("与本站统计独立");
});
test("repaired and pending states suppress stale upstream rates and durations", () => {
    for (const value of [
        { ...base, status: "repaired_waiting", repaired_at: 1 },
        { ...base, repaired_at: 1, success_units: 0, failed_units: 0 },
    ]) {
        const html = renderToStaticMarkup(<GatewayReliabilitySummary value={value} zh />);
        expect(html).not.toContain("87.5%");
        expect(html).not.toContain("123.0s");
        expect(html).toContain('role="status"');
    }
    expect(renderToStaticMarkup(<GatewayReliabilitySummary value={{ ...base, status: "repaired_waiting" }} zh />)).toContain("渠道已修复，等待新任务");
});
test("old or unavailable upstream data is not shown as a rate", () => {
    for (const value of [
        { ...base, status: "unavailable" },
        { ...base, aggregation: "per_request" },
    ])
        expect(renderToStaticMarkup(<GatewayReliabilitySummary value={value} zh={false} />)).not.toContain("87.5%");
    expect(renderToStaticMarkup(<GatewayReliabilitySummary zh />)).toBe("");
});
