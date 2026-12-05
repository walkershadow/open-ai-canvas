import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Form, Input, Select, Switch, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Copy, Plus, RefreshCw } from "lucide-react";
import { AppModal } from "@/components/ui/product/app-modal";
import { useUserStore } from "@/stores/use-user-store";
import { formatMicrocreditsExact } from "@/lib/credit-balance";
import { createPromotionLink, getPromotionOverview, listPromotionLinks, promotionURL, updatePromotionLink, type PromotionLink, type PromotionMetric } from "@/services/api/promotions";
import { AdminPageFrame } from "../components/admin-shell";
import { AdminDataTable } from "../components/admin-ui";
import { trafficPresetRange, trafficRangeError } from "./traffic-range";

const labelRule = { pattern: /^[a-z0-9][a-z0-9_.-]{0,79}$/, message: "使用小写字母、数字、点、短横线或下划线，最多80字符" };
const rate = (numerator: number, denominator: number) => (denominator ? `${((numerator / denominator) * 100).toFixed(1)}%` : "—");
const money = (value: string) => {
    const amount = BigInt(value);
    return `${amount / BigInt(100)}.${(amount % BigInt(100)).toString().padStart(2, "0")}`;
};

export default function PromotionsPage() {
    const userID = useUserStore((s) => s.user?.id);
    return <PromotionManager key={userID} userID={userID} />;
}

function PromotionManager({ userID }: { userID?: string }) {
    const { message } = App.useApp();
    const client = useQueryClient();
    const [range, setRange] = useState(() => trafficPresetRange(30));
    const [attribution, setAttribution] = useState<"first" | "signup">("signup");
    const [editing, setEditing] = useState<PromotionLink | "new" | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [form] = Form.useForm<PromotionLink>();
    const rangeError = trafficRangeError(range) || (Date.parse(range.to) - Date.parse(range.from) > 30 * 86400000 ? "每次最多查询31天" : "");
    const links = useQuery({ queryKey: ["admin", "promotions", userID], queryFn: ({ signal }) => listPromotionLinks(signal), enabled: !!userID });
    const stats = useQuery({ queryKey: ["admin", "promotion-stats", userID, range, attribution], queryFn: ({ signal }) => getPromotionOverview({ ...range, attribution }, signal), enabled: !!userID && !rangeError });
    const names = new Map(links.data?.map((link) => [link.code, link.name]));
    const refresh = () => {
        void links.refetch();
        if (!rangeError) void stats.refetch();
    };
    const open = (link: PromotionLink | "new") => {
        setError("");
        form.resetFields();
        form.setFieldsValue(link === "new" ? { code: "", name: "", source: "", medium: "social", campaign: "", content: "", landing: "/", enabled: true } : link);
        setEditing(link);
    };
    const columns: ColumnsType<PromotionMetric> = [
        {
            title: "推广链接 / 来源",
            key: "source",
            width: 230,
            render: (_, row) => (
                <div>
                    <strong>{names.get(row.linkCode) || row.source}</strong>
                    <div className="text-xs text-muted-foreground">
                        {row.source} · {row.medium}
                    </div>
                    <div className="text-xs text-muted-foreground">{[row.campaign, row.content].filter(Boolean).join(" / ")}</div>
                </div>
            ),
        },
        { title: "到访", dataIndex: "visits", align: "right" },
        { title: "访客", dataIndex: "visitors", align: "right" },
        { title: "注册", dataIndex: "registrations", align: "right" },
        { title: "访客→注册", key: "registrationRate", render: (_, row) => rate(row.registrations, row.visitors), align: "right" },
        { title: "充值人数", dataIndex: "payers", align: "right" },
        { title: "注册→充值", key: "paymentRate", render: (_, row) => rate(row.payers, row.registrations), align: "right" },
        { title: "充值订单", dataIndex: "orders", align: "right" },
        {
            title: "充值金额",
            key: "revenue",
            width: 170,
            render: (_, row) =>
                row.revenue.length
                    ? row.revenue.map((x) => (
                          <div key={x.currency}>
                              {x.currency} {money(x.amount)}
                          </div>
                      ))
                    : "—",
        },
    ];
    const linkColumns: ColumnsType<PromotionLink> = [
        {
            title: "链接名称",
            key: "name",
            render: (_, row) => (
                <div>
                    <strong>{row.name}</strong>
                    <div className="text-xs text-muted-foreground">{row.code}</div>
                </div>
            ),
        },
        { title: "渠道 / 媒介", key: "source", render: (_, row) => `${row.source} / ${row.medium}` },
        { title: "活动 / 内容", key: "campaign", render: (_, row) => [row.campaign, row.content].filter(Boolean).join(" / ") || "—" },
        { title: "落地页", dataIndex: "landing" },
        { title: "状态", key: "enabled", render: (_, row) => (row.enabled ? "启用" : "停用") },
        {
            title: "操作",
            key: "actions",
            render: (_, row) => (
                <div className="flex flex-wrap gap-2">
                    <Button onClick={() => open(row)}>编辑</Button>
                    {row.landing === "/migrations/receive" ? (
                        <span className="text-xs text-muted-foreground">由迁移流程生成</span>
                    ) : (
                        <Button
                            icon={<Copy size={14} />}
                            disabled={!row.enabled}
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(promotionURL(row, window.location.origin));
                                    message.success("推广链接已复制");
                                } catch {
                                    message.error("复制失败，请重试");
                                }
                            }}
                        >
                            复制链接
                        </Button>
                    )}
                </div>
            ),
        },
    ];
    return (
        <AdminPageFrame
            title="推广渠道"
            description="管理推广链接，查看各渠道带来的访问、注册和充值转化。"
            scroll
            actions={
                <>
                    <Button icon={<RefreshCw size={16} />} loading={links.isFetching || stats.isFetching} onClick={refresh}>
                        刷新
                    </Button>
                    <Button type="primary" icon={<Plus size={16} />} onClick={() => open("new")}>
                        新建推广链接
                    </Button>
                </>
            }
        >
            <Tabs
                items={[
                    {
                        key: "stats",
                        label: "来源与转化",
                        children: (
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-center gap-3">
                                    <label>
                                        开始日期 <Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
                                    </label>
                                    <label>
                                        结束日期 <Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
                                    </label>
                                    <Select
                                        aria-label="归因方式"
                                        value={attribution}
                                        onChange={setAttribution}
                                        options={[
                                            { value: "signup", label: "注册前最后来源" },
                                            { value: "first", label: "首次来源" },
                                        ]}
                                    />
                                </div>
                                <Alert
                                    type="info"
                                    showIcon
                                    title="按到访日期查看后续累计转化"
                                    description="日期按北京时间，单次最多31天。统计该期间到访带来的新注册账号及其截至查询时的累计充值；注册归因窗口为30天。充值仅含已入账充值订单，按币种分开，不含迁入余额、赠送或存储扩容。访客按浏览器去重，不等同真实人数；同一来源30分钟内重复访问合并。"
                                />
                                {rangeError ? (
                                    <Alert type="warning" title={rangeError} />
                                ) : stats.isError ? (
                                    <Alert type="error" title="来源统计加载失败" description={stats.error.message} action={<Button onClick={() => void stats.refetch()}>重试</Button>} />
                                ) : (
                                    <>
                                        <AdminDataTable
                                            table={{
                                                rowKey: (row: PromotionMetric) => JSON.stringify([row.linkCode, row.source, row.medium, row.campaign, row.content]),
                                                columns,
                                                dataSource: stats.data?.rows || [],
                                                loading: stats.isPending,
                                                pagination: { pageSize: 20 },
                                                scroll: { x: 1150 },
                                            }}
                                        />
                                        <h2 className="text-base font-semibold">旧站余额迁移 · 独立统计</h2>
                                        <p className="text-sm text-muted-foreground">按迁移单创建日期筛选已在本站入账的记录，独立于推广链接和充值收入。历史迁移可查询；历史未采集的访问来源不会补造。</p>
                                        <AdminDataTable
                                            table={{
                                                rowKey: "sourceSite",
                                                dataSource: stats.data?.migrations || [],
                                                loading: stats.isPending,
                                                pagination: false,
                                                columns: [
                                                    { title: "来源站点", dataIndex: "sourceSite" },
                                                    { title: "迁入用户", dataIndex: "users" },
                                                    { title: "已入账迁移单", dataIndex: "transfers" },
                                                    { title: "迁入积分", dataIndex: "microcredits", render: formatMicrocreditsExact },
                                                ],
                                            }}
                                        />
                                        {stats.data && <p className="text-xs text-muted-foreground">统计截至：{new Date(stats.data.asOf).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}（北京时间）</p>}
                                    </>
                                )}
                            </div>
                        ),
                    },
                    {
                        key: "links",
                        label: "推广链接管理",
                        children: (
                            <div className="space-y-4">
                                <Alert
                                    type="info"
                                    showIcon
                                    title="每个渠道、活动或帖子可以使用独立链接"
                                    description="例如 google / cpc、x / social、reddit / social。来源维度创建后固定，避免改写历史；可编辑名称或停用。旧站公告与迁移确认来源已预置。停用后仍可访问落地页，但不再记录该推广来源。"
                                />
                                {links.isError ? (
                                    <Alert type="error" title="推广链接加载失败" action={<Button onClick={() => void links.refetch()}>重试</Button>} />
                                ) : (
                                    <AdminDataTable table={{ rowKey: "code", columns: linkColumns, dataSource: links.data || [], loading: links.isPending, pagination: { pageSize: 20 }, scroll: { x: 1000 } }} />
                                )}
                            </div>
                        ),
                    },
                ]}
            />
            <AppModal
                open={editing !== null}
                title={editing === "new" ? "新建推广链接" : "编辑推广链接"}
                onCancel={() => {
                    if (!busy) setEditing(null);
                }}
                footer={null}
                closable={!busy}
                keyboard={!busy}
                mask={{ closable: !busy }}
            >
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={async (values) => {
                        if (busy || !editing) return;
                        setBusy(true);
                        setError("");
                        try {
                            if (editing === "new") await createPromotionLink(values);
                            else await updatePromotionLink(editing.code, values.name, values.enabled);
                            if (useUserStore.getState().user?.id !== userID) return;
                            setEditing(null);
                            await client.invalidateQueries({ queryKey: ["admin", "promotions", userID] });
                            message.success("推广链接已保存");
                        } catch (cause) {
                            if (useUserStore.getState().user?.id === userID) setError(cause instanceof Error ? cause.message : "保存失败");
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    <Form.Item name="name" label="名称" rules={[{ required: true, whitespace: true, message: "填写链接名称" }]}>
                        <Input maxLength={120} placeholder="例如：Reddit 首发帖子" />
                    </Form.Item>
                    {editing === "new" && (
                        <>
                            <Form.Item name="code" label="链接标识（唯一）" rules={[{ required: true, message: "填写链接标识" }, labelRule]}>
                                <Input placeholder="reddit-launch-post-01" />
                            </Form.Item>
                            <Form.Item name="source" label="渠道" rules={[{ required: true, message: "填写渠道" }, labelRule]}>
                                <Input placeholder="reddit / x / google / your_site" />
                            </Form.Item>
                            <Form.Item name="medium" label="媒介" rules={[{ required: true, message: "填写媒介" }, labelRule]}>
                                <Input placeholder="social / cpc / referral / email" />
                            </Form.Item>
                            <Form.Item name="campaign" label="推广活动" rules={[labelRule]}>
                                <Input placeholder="frameisle_launch" />
                            </Form.Item>
                            <Form.Item name="content" label="帖子或素材" rules={[labelRule]}>
                                <Input placeholder="post_01" />
                            </Form.Item>
                            <Form.Item name="landing" label="落地页" rules={[{ required: true }]}>
                                <Select
                                    options={[
                                        { value: "/", label: "新站首页" },
                                        { value: "/create", label: "创作工作台" },
                                        { value: "/models", label: "模型广场" },
                                        { value: "/pricing", label: "价格介绍" },
                                        { value: "/docs/mcp", label: "MCP 文档" },
                                    ]}
                                />
                            </Form.Item>
                        </>
                    )}
                    <Form.Item name="enabled" label="启用来源采集" valuePropName="checked">
                        <Switch />
                    </Form.Item>
                    {error && <Alert className="mb-4" type="error" title={error} />}
                    <Button type="primary" htmlType="submit" loading={busy}>
                        保存
                    </Button>
                </Form>
            </AppModal>
        </AdminPageFrame>
    );
}
