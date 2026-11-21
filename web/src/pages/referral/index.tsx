import { translate as translateStudio } from "@/i18n";
import { useQuery } from "@tanstack/react-query";
import { App, Button, Input, Skeleton } from "antd";
import { Copy, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Navigate } from "react-router";
import { PageHeader, PaginationBar, WorkspacePage } from "@/components/layout/workspace-page";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import { ApiError } from "@/services/api/request";
import { formatReferralCredits, formatReferralRate, formatReferralYuan, getReferralOverview, listReferralCommissions, listReferralInvitees, referralLink } from "@/services/api/referral";
import { useUserStore } from "@/stores/use-user-store";
import "./referral-page.css";

type RecordTab = "invitees" | "commissions";

const PAGE_SIZE = 20;

export default function ReferralPage() {
    const { message } = App.useApp();
    const referralAvailable = useUserStore((state) => state.referralAvailable);
    const hydrated = useUserStore((state) => state.hydrated);
    const [tab, setTab] = useState<RecordTab>("invitees");
    const [page, setPage] = useState(1);
    const overview = useQuery({ queryKey: ["referral", "overview"], queryFn: getReferralOverview, enabled: referralAvailable });
    const invitees = useQuery({ queryKey: ["referral", "invitees", page], queryFn: () => listReferralInvitees({ page, pageSize: PAGE_SIZE }), enabled: referralAvailable && tab === "invitees" });
    const commissions = useQuery({ queryKey: ["referral", "commissions", page], queryFn: () => listReferralCommissions({ page, pageSize: PAGE_SIZE }), enabled: referralAvailable && tab === "commissions" });

    // 入口不可见时直接访问 URL 也不展示页面；后端同样会拒绝。
    if (hydrated && !referralAvailable) return <Navigate to="/" replace />;
    const forbidden = overview.error instanceof ApiError && overview.error.status === 403;
    if (forbidden) return <Navigate to="/" replace />;

    const data = overview.data;
    const link = data ? referralLink(data.code) : "";
    const copy = async (value: string, label: string) => {
        try {
            await navigator.clipboard.writeText(value);
            message.success(translateStudio("studioCopy.s1acc516d06d3", { p0: label }));
        } catch {
            message.error(translateStudio("studioCopy.sa00104892226"));
        }
    };
    const refresh = () => {
        void overview.refetch();
        void (tab === "invitees" ? invitees.refetch() : commissions.refetch());
    };
    const records = tab === "invitees" ? invitees : commissions;
    const total = records.data?.total ?? 0;

    return (
        <WorkspacePage className="referral-page">
            <PageHeader
                title={translateStudio("studioCopy.sed65af61f878")}
                description={translateStudio("studioCopy.se09f86a4a790")}
                actions={
                    <Button icon={<RefreshCw className="size-3.5" />} loading={overview.isFetching} onClick={refresh}>
                        {translateStudio("studioCopy.saee887434131")}
                    </Button>
                }
            />
            <div className="mt-4 grid gap-4">
                {overview.isPending ? (
                    <Skeleton active paragraph={{ rows: 4 }} />
                ) : overview.error ? (
                    <div className="referral-page-link-card">
                        <p>{overview.error instanceof Error ? overview.error.message : translateStudio("studioCopy.sabff2c546b3e")}</p>
                        <div>
                            <Button onClick={() => void overview.refetch()}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>
                        </div>
                    </div>
                ) : data ? (
                    <>
                        <section className="referral-page-link-card" aria-label={translateStudio("studioCopy.s7ef62bb0552e")}>
                            <h2>{translateStudio("studioCopy.s7ef62bb0552e")}</h2>
                            <div className="referral-page-link-row">
                                <Input readOnly value={link} aria-label={translateStudio("studioCopy.s5b7fefb849ec")} onFocus={(event) => event.currentTarget.select()} />
                                <Button type="primary" icon={<Copy className="size-3.5" />} onClick={() => void copy(link, translateStudio("studioCopy.s5b7fefb849ec"))}>
                                    {translateStudio("studioCopy.s8e86f9b1d54f")}
                                </Button>
                            </div>
                            <p>
                                {translateStudio("studioCopy.sc40690380f76")} <span className="referral-page-code font-semibold">{data.code}</span>
                                <Button type="link" size="small" onClick={() => void copy(data.code, translateStudio("studioCopy.sc40690380f76"))}>
                                    {translateStudio("studioCopy.s63d90d977348")}
                                </Button>
                                {translateStudio("studioCopy.s15d253c7b809")} {formatReferralRate(data.commissionRateBasisPoints)}
                                {translateStudio("studioCopy.s8b24bad86115")}
                            </p>
                        </section>
                        <section className="referral-page-stats" aria-label={translateStudio("studioCopy.s0961bf52792a")}>
                            <Stat label={translateStudio("studioCopy.s0f0988c24b32")} value={translateStudio("studioCopy.s8763b21755f2", { p0: data.stats.inviteeCount })} />
                            <Stat label={translateStudio("studioCopy.s7fc746b789f1")} value={translateStudio("studioCopy.s8763b21755f2", { p0: data.stats.paidInviteeCount })} />
                            <Stat label={translateStudio("studioCopy.s266fda06a905")} value={formatReferralYuan(data.stats.orderAmountFen)} />
                            <Stat label={translateStudio("studioCopy.s8e9e48e2c3aa")} value={formatReferralCredits(data.stats.commissionMicrocredits)} />
                        </section>
                    </>
                ) : null}
                <section className="referral-page-records" aria-label={translateStudio("studioCopy.s0168df8f4c4a")}>
                    <SegmentedControl<RecordTab>
                        ariaLabel={translateStudio("studioCopy.s97724bc3c13d")}
                        size="sm"
                        value={tab}
                        options={[
                            { value: "invitees", label: translateStudio("studioCopy.sc9afd4266324") },
                            { value: "commissions", label: translateStudio("studioCopy.s4f9c576415be") },
                        ]}
                        onChange={(next) => {
                            setTab(next);
                            setPage(1);
                        }}
                    />
                    <div className="mt-2">
                        {records.isPending ? (
                            <Skeleton active paragraph={{ rows: 3 }} title={false} />
                        ) : records.error ? (
                            <div className="referral-page-empty">{records.error instanceof Error ? records.error.message : translateStudio("studioCopy.sd33090d48f3b")}</div>
                        ) : tab === "invitees" ? (
                            invitees.data?.invitees.length ? (
                                invitees.data.invitees.map((item, index) => (
                                    <div key={`${item.createdAt}-${index}`} className="referral-page-record-row">
                                        <div>
                                            {item.name}
                                            <small>
                                                {translateStudio("studioCopy.sadf085a6308c")} {formatTime(item.createdAt)}
                                            </small>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="referral-page-empty">{translateStudio("studioCopy.sa93b1262c1d8")}</div>
                            )
                        ) : commissions.data?.commissions.length ? (
                            commissions.data.commissions.map((item) => (
                                <div key={item.id} className="referral-page-record-row">
                                    <div>
                                        {item.inviteeName} {translateStudio("studioCopy.s2c363db2eabc")} {formatReferralYuan(item.orderAmountFen)}（{formatReferralCredits(item.orderCreditsMicrocredits)} {translateStudio("studioCopy.s0aeb2f5cab0e")}
                                        <small>
                                            {formatTime(item.createdAt)} {translateStudio("studioCopy.sa4fce7f1b601")} {formatReferralRate(item.rateBasisPoints)}
                                        </small>
                                    </div>
                                    <b>+{formatReferralCredits(item.commissionMicrocredits)}</b>
                                </div>
                            ))
                        ) : (
                            <div className="referral-page-empty">{translateStudio("studioCopy.s49467b39b361")}</div>
                        )}
                    </div>
                    {total > PAGE_SIZE ? <PaginationBar current={page} pageSize={PAGE_SIZE} total={total} pageSizeOptions={[PAGE_SIZE]} onChange={(next) => setPage(next)} /> : null}
                </section>
            </div>
        </WorkspacePage>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="referral-page-stat">
            <span>{label}</span>
            <strong>{value}</strong>
        </div>
    );
}

function formatTime(value: string) {
    return new Date(value).toLocaleString("zh-CN", { hour12: false });
}
