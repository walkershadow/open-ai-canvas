import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { useOutletContext } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Input, Select, Table } from "antd";
import { PageHeader } from "@/components/layout/workspace-page";
import { AppModal } from "@/components/ui/product/app-modal";
import { parseTeamCreditAmount, teamCredits, teamKeys } from "@/lib/team-query-keys";
import { getTeamLedger, getTeamWallet, listTeamMembers, transferTeamCredits, type TeamLedgerEntry, type TeamSummary } from "@/services/api/teams";
import { useUserStore } from "@/stores/use-user-store";

const actions = { fund: translateStudio("studioCopy.s9123c185eb23"), withdraw: translateStudio("studioCopy.se1e1266ef013"), allocate: translateStudio("studioCopy.s6ec8e3aaefdc"), reclaim: translateStudio("studioCopy.s107ff95f973c") };
type TransferAction = keyof typeof actions;
const transferDescriptions: Record<string, string> = {
    ...actions,
    group_fund: translateStudio("studioCopy.s747daa2c495b"),
    group_withdraw: translateStudio("studioCopy.s9fd0eff91f53"),
    member_leave: translateStudio("studioCopy.s0b73b3d087e6"),
    billing_release: translateStudio("studioCopy.sd8e3607efce8"),
};
const billingDescriptions = { reserve: translateStudio("studioCopy.s20f3f19187a2"), consume: translateStudio("studioCopy.s94a5afe9eda1"), refund: translateStudio("studioCopy.see585cf47cca") };

export function TeamWalletPane() {
    const team = useOutletContext<TeamSummary>();
    const userId = useUserStore((state) => state.user?.id) || "";
    const prefix = teamKeys.space(userId, team.id);
    const owner = team.role === "owner";
    const captions = team.parentId ? { ...actions, fund: translateStudio("studioCopy.see8da7bf20ad"), withdraw: translateStudio("studioCopy.s8aba0926c50e") } : { ...actions, fund: translateStudio("studioCopy.scae49150ae69") };
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const wallet = useQuery({ queryKey: [...prefix, "wallet"], queryFn: ({ signal }) => getTeamWallet(team.id, signal) });
    const members = useQuery({ queryKey: [...prefix, "members"], queryFn: ({ signal }) => listTeamMembers(team.id, signal), enabled: owner });
    const [page, setPage] = useState(1);
    const ledger = useQuery({ queryKey: [...prefix, "ledger", page], queryFn: ({ signal }) => getTeamLedger(team.id, page, signal) });
    const [form, setForm] = useState<{ action: TransferAction; membershipId?: string; idempotencyKey: string }>();
    const [amount, setAmount] = useState("");
    const openTransfer = (action: TransferAction, membershipId?: string) => {
        setAmount("");
        setForm({ action, membershipId, idempotencyKey: crypto.randomUUID() });
    };
    const parsedAmount = parseTeamCreditAmount(amount);
    const transfer = useMutation({
        mutationFn: async () => {
            if (!form || parsedAmount === undefined) throw new Error(translateStudio("studioCopy.sbc7a16b4f0da"));
            if ((form.action === "allocate" || form.action === "reclaim") && !form.membershipId) throw new Error(translateStudio("studioCopy.s0e09d34d7a22"));
            return transferTeamCredits(team.id, { ...form, amountMicrocredits: parsedAmount });
        },
        onSuccess: async () => {
            setForm(undefined);
            await queryClient.invalidateQueries({ queryKey: prefix });
            if (team.parentId) await queryClient.invalidateQueries({ queryKey: teamKeys.space(userId, team.parentId) });
            window.dispatchEvent(new CustomEvent("wallet:updated"));
            message.success(translateStudio("studioCopy.sd951ff9e65d3"));
        },
        onError: (error) => message.error(error.message),
    });
    const account = wallet.data?.myAccount;
    const ledgerAccount = (entry: TeamLedgerEntry) => {
        if (entry.accountId === account?.id) return translateStudio("studioCopy.sb85dedf5cdbd");
        if (entry.accountId === wallet.data?.pool?.id) return translateStudio("studioCopy.s1134d31f0520");
        if (entry.membershipId) {
            const member = members.data?.find((candidate) => candidate.id === entry.membershipId);
            return member?.displayName || member?.username || translateStudio("studioCopy.se300e19f577d");
        }
        return translateStudio("studioCopy.sc50d95129abc");
    };
    return (
        <div className="space-y-5">
            <PageHeader
                title={owner ? translateStudio("studioCopy.s00a308274f47") : translateStudio("studioCopy.sb85dedf5cdbd")}
                description={translateStudio("studioCopy.s620a23779a21")}
                actions={
                    owner ? (
                        <>
                            <Button onClick={() => openTransfer("withdraw")}>{captions.withdraw}</Button>
                            <Button type="primary" onClick={() => openTransfer("fund")}>
                                {captions.fund}
                            </Button>
                        </>
                    ) : (
                        <Button onClick={() => void wallet.refetch()}>{translateStudio("studioCopy.s637a0d380aec")}</Button>
                    )
                }
            />
            {wallet.isError ? (
                <Alert type="error" title={translateStudio("studioCopy.sa8a25b2fb4f2")} description={wallet.error.message} action={<Button onClick={() => void wallet.refetch()}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>} />
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
                {[
                    { label: translateStudio("studioCopy.s3b07bb521ae2"), value: account?.availableMicrocredits },
                    { label: translateStudio("studioCopy.s8a908f73d246"), value: wallet.data?.poolAvailableMicrocredits },
                    { label: translateStudio("studioCopy.sc97bcf90a61c"), value: account?.reservedMicrocredits },
                ].map((stat) => (
                    <div key={stat.label} className="rounded-xl border border-border bg-background p-5">
                        <p className="text-sm text-foreground/60">{stat.label}</p>
                        <strong className="mt-2 block text-2xl tabular-nums">
                            {stat.value === undefined ? "—" : teamCredits(stat.value)}
                            <span className="ml-1 text-xs font-normal">{translateStudio("studioCopy.s10939f548645")}</span>
                        </strong>
                    </div>
                ))}
            </div>
            {owner ? (
                <section className="space-y-3">
                    <h2 className="font-semibold">{translateStudio("studioCopy.s8b7e7c1619aa")}</h2>
                    {members.isError ? <Alert type="error" title={members.error.message} /> : null}
                    <Table
                        rowKey="membershipId"
                        loading={wallet.isPending || members.isPending}
                        dataSource={wallet.data?.members}
                        pagination={false}
                        scroll={{ x: 600 }}
                        columns={[
                            {
                                title: translateStudio("studioCopy.s6e6d6ddbb7c1"),
                                key: "name",
                                render: (_, entry) => {
                                    const member = members.data?.find((item) => item.id === entry.membershipId);
                                    return member?.displayName || member?.username || entry.userId;
                                },
                            },
                            { title: translateStudio("studioCopy.s4d99c976beb8"), key: "available", render: (_, entry) => teamCredits(entry.account.availableMicrocredits) },
                            { title: translateStudio("studioCopy.s0eafcb149bcd"), key: "reserved", render: (_, entry) => teamCredits(entry.account.reservedMicrocredits) },
                            {
                                title: translateStudio("studioCopy.sed31fbb483ee"),
                                key: "actions",
                                render: (_, entry) => (
                                    <div className="flex gap-2">
                                        <Button size="small" onClick={() => openTransfer("allocate", entry.membershipId)}>
                                            {translateStudio("studioCopy.sa5e45ca2cfab")}
                                        </Button>
                                        <Button size="small" onClick={() => openTransfer("reclaim", entry.membershipId)}>
                                            {translateStudio("studioCopy.s72d2ea240004")}
                                        </Button>
                                    </div>
                                ),
                            },
                        ]}
                    />
                </section>
            ) : null}
            <section className="space-y-3">
                <h2 className="font-semibold">{owner ? translateStudio("studioCopy.s5eda63b052fa") : translateStudio("studioCopy.s7e4c599efe57")}</h2>
                {ledger.isError ? <Alert type="error" title={ledger.error.message} /> : null}
                <Table
                    rowKey="id"
                    loading={ledger.isPending}
                    dataSource={ledger.data?.entries}
                    pagination={{ current: page, pageSize: 20, total: ledger.data?.total, onChange: setPage, showSizeChanger: false }}
                    scroll={{ x: 650 }}
                    columns={[
                        { title: translateStudio("studioCopy.s8b6ff498515b"), dataIndex: "createdAt", render: (value: string) => new Date(value).toLocaleString() },
                        { title: translateStudio("studioCopy.s061246bd31e0"), key: "account", render: (_, entry) => ledgerAccount(entry) },
                        {
                            title: translateStudio("studioCopy.s4262c45dc797"),
                            key: "description",
                            render: (_, entry) => (entry.type === "team_transfer" ? transferDescriptions[entry.note || ""] || translateStudio("studioCopy.s9bf7e277ed42") : billingDescriptions[entry.type]),
                        },
                        { title: translateStudio("studioCopy.sa1525e2cfdd5"), dataIndex: "availableDeltaMicrocredits", render: (value: number) => teamCredits(value) },
                        { title: translateStudio("studioCopy.se645a4264912"), dataIndex: "reservedDeltaMicrocredits", render: (value: number) => teamCredits(value) },
                        { title: translateStudio("studioCopy.s46d7a75e6a55"), dataIndex: "availableAfterMicrocredits", render: (value: number) => teamCredits(value) },
                    ]}
                />
            </section>
            <AppModal
                centered
                title={form ? captions[form.action] : translateStudio("studioCopy.s07988d5aee1c")}
                open={Boolean(form)}
                onCancel={() => {
                    if (!transfer.isPending) setForm(undefined);
                }}
                onOk={() => transfer.mutate()}
                okText={translateStudio("studioCopy.s441b484c6e59")}
                confirmLoading={transfer.isPending}
                okButtonProps={{ disabled: parsedAmount === undefined }}
            >
                <div className="space-y-4">
                    {form?.action === "allocate" || form?.action === "reclaim" ? (
                        <label className="block space-y-2">
                            <span>{translateStudio("studioCopy.s2e6bfec616ad")}</span>
                            <Select
                                className="w-full"
                                value={form.membershipId}
                                disabled={transfer.isPending}
                                options={members.data?.map((member) => ({ value: member.id, label: `${member.displayName || member.username} (@${member.username})` }))}
                                onChange={(membershipId) => setForm({ ...form, membershipId, idempotencyKey: crypto.randomUUID() })}
                            />
                        </label>
                    ) : null}
                    <label className="block space-y-2">
                        <span>{translateStudio("studioCopy.s5da54b27a36f")}</span>
                        <Input
                            value={amount}
                            disabled={transfer.isPending}
                            inputMode="decimal"
                            placeholder={translateStudio("studioCopy.s6ca22a2b538e")}
                            onChange={(event) => {
                                setAmount(event.target.value);
                                if (form) setForm({ ...form, idempotencyKey: crypto.randomUUID() });
                            }}
                            suffix={translateStudio("studioCopy.s10939f548645")}
                        />
                    </label>
                    <p className="text-sm text-foreground/60">
                        {form?.action === "fund"
                            ? team.parentId
                                ? translateStudio("studioCopy.see2ba63a77ce", { p0: team.parentName })
                                : translateStudio("studioCopy.s501a3b616cac")
                            : form?.action === "withdraw"
                              ? team.parentId
                                  ? translateStudio("studioCopy.s6cbed7cd4400", { p0: team.parentName })
                                  : translateStudio("studioCopy.s0328f3d68614")
                              : form?.action === "allocate"
                                ? translateStudio("studioCopy.sd095d19f0a1c")
                                : translateStudio("studioCopy.sf8c57af73f76")}
                    </p>
                </div>
            </AppModal>
        </div>
    );
}
