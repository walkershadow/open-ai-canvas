import { useState } from "react";
import { App, Button, Input, Switch } from "antd";
import { useQuery } from "@tanstack/react-query";
import { allowBalanceMigrationAgain, getAdminBalanceMigrations } from "@/services/api/balance-migrations";

export function AdminBalanceMigrationPanel({ userId }: { userId: string }) {
    const { message } = App.useApp();
    const query = useQuery({ queryKey: ["admin-balance-migrations", userId], queryFn: () => getAdminBalanceMigrations(userId) });
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const e = query.data?.eligibility;
    if (!e)
        return (
            <Button onClick={() => void query.refetch()} loading={query.isFetching}>
                {query.isError ? "读取失败，重试" : "读取迁移授权"}
            </Button>
        );
    const allowed = e.authorizationVersion > e.consumedVersion;
    const save = async (next: boolean) => {
        setBusy(true);
        try {
            await allowBalanceMigrationAgain(userId, e.version, next, reason);
            setReason("");
            await query.refetch();
        } catch (error) {
            message.error(error instanceof Error ? error.message : "授权失败");
            await query.refetch();
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="space-y-3">
            <p>已入账 {e.successfulCount} 次。再次授权仅允许再成功一次；失败恢复不消耗次数。</p>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="填写授权或关闭原因（写入管理员审计）" maxLength={500} />
            <Switch aria-label="允许余额迁移" checked={allowed} loading={busy} disabled={!reason.trim() || !!e.activeMigrationId} onChange={(value) => void save(value)} />
            {e.activeMigrationId ? <p>当前迁移：{e.activeMigrationId}。先恢复原迁移，再配置下一次授权。</p> : null}
            {query.data?.migrations.map((row) => (
                <p key={row.id}>
                    {row.id} · {row.status} · {row.targetMicrocredits} 微积分
                </p>
            ))}
        </div>
    );
}
