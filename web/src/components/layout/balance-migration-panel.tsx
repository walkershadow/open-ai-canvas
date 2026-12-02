import { useState } from "react";
import { App, Button, Alert } from "antd";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUserStore } from "@/stores/use-user-store";
import { formatMicrocreditsExact } from "@/lib/credit-balance";
import { actOnBalanceMigration, getBalanceMigrations } from "@/services/api/balance-migrations";
import { migrationUSD } from "@/lib/balance-migration";

export function BalanceMigrationPanel({ onChanged }: { onChanged: () => Promise<void> }) {
    const userId = useUserStore((s) => s.user?.id);
    const { i18n } = useTranslation();
    const zh = i18n.language.startsWith("zh");
    const { message } = App.useApp();
    const query = useQuery({ queryKey: ["balance-migrations", userId], queryFn: getBalanceMigrations, enabled: !!userId });
    const [busy, setBusy] = useState(false);
    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true);
        try {
            await fn();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "Migration failed");
        } finally {
            setBusy(false);
            await query.refetch();
            await onChanged();
        }
    };
    if (query.isError) return <Alert type="error" title={zh ? "无法读取余额迁移状态" : "Could not load migration status"} action={<Button onClick={() => void query.refetch()}>Retry</Button>} />;
    if (!query.data) return null;
    const { enabled, migrations } = query.data;
    if (!enabled && migrations.length === 0) return null;
    const status = (value: string) =>
        ({
            awaiting_authorization: zh ? "等待旧站授权" : "Awaiting source authorization",
            authorized: zh ? "已授权，待转出/入账" : "Authorized, awaiting transfer",
            destination_credited: zh ? "新站已入账，旧站确认待恢复" : "Credited; source confirmation pending",
            completed: zh ? "迁移完成" : "Completed",
            cancelled: zh ? "已禁止入账，旧站释放待确认" : "Credit blocked; source release pending",
            released: zh ? "已取消，可重新发起" : "Cancelled and released",
        })[value] || value;
    return (
        <section className="space-y-3" aria-label={zh ? "旧站余额迁移" : "Balance migration"}>
            <strong>{zh ? "旧站余额迁移" : "Move your legacy balance"}</strong>
            <p>
                {zh
                    ? "仅迁移旧站 USD 剩余付费额度（含管理员调整），赠送权益留旧。旧站 10 points/USD → 新站 100 points/USD。默认成功一次，再次迁移请联系管理员。"
                    : "Move your remaining USD paid balance, including admin adjustments. Gifts stay on the old site. 10 legacy points/USD → 100 new points/USD. One successful transfer by default; contact an admin for another."}
            </p>
            <p>
                {zh
                    ? "请从旧站钱包发起迁移，随后在新站确认收款账号，将取得的授权码填回旧站。这里可查看或恢复已有记录。"
                    : "Start in the old site's wallet, confirm your receiving account here, then paste the code back on the old site. Existing transfers can be reviewed or recovered below."}
            </p>
            {migrations.map((m) => (
                <div key={m.id} className="space-y-1">
                    <p>
                        {status(m.status)} · {m.id}
                    </p>
                    {m.paidQuota ? (
                        <p>
                            USD {migrationUSD(m.paidQuota)} → {formatMicrocreditsExact(m.targetMicrocredits)} points
                        </p>
                    ) : null}
                    {m.syncStatus ? (
                        <p>
                            {zh ? "旧站上游同步" : "Source upstream sync"}: {m.syncStatus}
                        </p>
                    ) : null}
                    {m.status !== "awaiting_authorization" && (m.status !== "released" || (!!m.syncStatus && m.syncStatus !== "succeeded")) ? (
                        <Button size="small" disabled={busy} onClick={() => void run(() => actOnBalanceMigration(m.id, "resume"))}>
                            {zh ? "刷新 / 恢复原迁移" : "Refresh / resume this transfer"}
                        </Button>
                    ) : null}
                    {["awaiting_authorization", "authorized"].includes(m.status) ? (
                        <Button size="small" disabled={busy} onClick={() => void run(() => actOnBalanceMigration(m.id, "cancel"))}>
                            {zh ? "取消迁移" : "Cancel transfer"}
                        </Button>
                    ) : null}
                </div>
            ))}
        </section>
    );
}
