import type { GatewayReliability } from "@/services/api/logical-models";

export function GatewayReliabilitySummary({ value, zh }: { value?: GatewayReliability; zh: boolean }) {
    if (!value) return null;
    const repaired = value.status === "repaired_waiting";
    const ready = !repaired && value.status === "observed" && value.aggregation === "ten_minute_any_success" && value.bucket_seconds === 600 && value.success_units + value.failed_units > 0;
    const rate = ready && value.success_rate != null && Number.isFinite(value.success_rate) && value.success_rate >= 0 && value.success_rate <= 100 ? `${value.success_rate.toFixed(1)}%` : null;
    const duration = ready && value.average_duration_seconds != null && Number.isFinite(value.average_duration_seconds) && value.average_duration_seconds >= 0 ? value.average_duration_seconds.toFixed(1) : null;
    const pending = !repaired && value.repaired_at > 0 && value.pending > 0 && !ready;
    return (
        <span
            className="block text-[var(--fs-label)]"
            aria-label={zh ? "网关统计，与本站统计独立" : "Gateway statistics, separate from platform statistics"}
            title={
                zh
                    ? "按请求开始时间归入 UTC 固定10分钟窗口；任一成功即成功，无成功且有处理中任务或窗口未关闭则等待，全失败且窗口关闭才记失败；排除上游余额不足。"
                    : "UTC 10-minute buckets by request start. Any success wins; pending tasks or open buckets remain pending; only closed all-failed buckets fail. Upstream balance errors are excluded."
            }
        >
            <strong className="block">{zh ? "网关 · 最近24小时 / 10分钟窗口" : "Gateway · Last 24h / 10-minute buckets"}</strong>
            {repaired ? (
                <strong className="block" role="status">
                    {value.message === "渠道已修复，等待新任务结果" ? (zh ? "渠道已修复，等待新任务结果" : "Channel repaired, waiting for new task results") : zh ? "渠道已修复，等待新任务" : "Channel repaired, waiting for new tasks"}
                </strong>
            ) : pending ? (
                <strong className="block" role="status">
                    {zh ? "修复后任务处理中，等待结果" : "Post-repair tasks pending; waiting for results"}
                </strong>
            ) : (
                <span className="block">
                    {rate ? `${zh ? "窗口成功率" : "Bucket success rate"} ${rate}` : zh ? "暂无可用网关成功率" : "Gateway success rate unavailable"}
                    {duration ? ` · ${zh ? "平均耗时" : "Average duration"} ${duration}s` : ""}
                </span>
            )}
            {value.aggregation === "ten_minute_any_success" && (
                <span className="block">
                    {zh
                        ? `成功/失败/等待窗口：${value.success_units}/${value.failed_units}/${value.pending_units}；逐次请求：${value.requests}（成功 ${value.successes} / 失败 ${value.failures} / 等待 ${value.pending}）`
                        : `Success/failure/pending buckets: ${value.success_units}/${value.failed_units}/${value.pending_units}; requests: ${value.requests} (${value.successes} succeeded / ${value.failures} failed / ${value.pending} pending)`}
                </span>
            )}
        </span>
    );
}
