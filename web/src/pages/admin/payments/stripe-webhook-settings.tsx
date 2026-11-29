import { App, Button, Input, InputNumber, Typography } from "antd";
import { useState } from "react";
import { updateStripeWebhook, type PaymentWebhook } from "@/services/api/payments";

export function StripeWebhookSettings({ value, onChange }: { value: PaymentWebhook; onChange: (value: PaymentWebhook) => void }) {
    const { message } = App.useApp();
    const [secret, setSecret] = useState("");
    const [hours, setHours] = useState(0);
    const [saving, setSaving] = useState(false);
    const overlapActive = Boolean(value.previousExpiresAt && Date.parse(value.previousExpiresAt) > Date.now());
    async function save(action: "initialize" | "rotate" | "revoke_previous") {
        setSaving(true);
        try {
            const result = await updateStripeWebhook({ revision: value.revision, action, secret: action === "revoke_previous" ? undefined : secret, overlapHours: hours });
            setSecret("");
            onChange(result.webhook);
            message.success("Webhook 接收配置已保存，充值开关保持不变");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "保存失败，请刷新后重试");
        } finally {
            setSaving(false);
        }
    }
    return (
        <section className="mb-4 space-y-3" aria-label="Stripe Webhook 接收配置">
            <Typography.Title level={5}>独立 Webhook 接收配置</Typography.Title>
            <Typography.Paragraph copyable={{ text: value.url }}>{value.url}</Typography.Paragraph>
            <Typography.Paragraph>固定地址不随渠道版本变化。接收配置：{value.configured ? `已配置（修订 ${value.revision}）` : "尚未初始化"}。初始化及轮换不会启用充值。</Typography.Paragraph>
            {value.configured ? (
                <Typography.Paragraph>Signing Secret 已配置；旧密钥过渡到期（UTC）：{overlapActive ? new Date(value.previousExpiresAt!).toISOString() : "无有效过渡密钥"}。</Typography.Paragraph>
            ) : (
                <Typography.Paragraph>留空可由服务器导入现有渠道的签名密钥，无需复制或显示原值。请先保存完整的关闭渠道配置。</Typography.Paragraph>
            )}
            <label htmlFor="stripe-webhook-secret">{value.configured ? "新的 Signing Secret" : "Signing Secret（可选）"}</label>
            <Input.Password id="stripe-webhook-secret" value={secret} onChange={(event) => setSecret(event.target.value)} autoComplete="new-password" placeholder="whsec_…" />
            {value.configured && (
                <div className="space-y-2">
                    <label htmlFor="stripe-webhook-overlap">旧密钥过渡小时数（0 为立即撤销，须与 Stripe 轮换安排一致）</label>
                    <InputNumber id="stripe-webhook-overlap" min={0} max={72} precision={0} value={hours} onChange={(next) => setHours(next ?? 0)} />
                </div>
            )}
            <div className="flex flex-wrap gap-2">
                <Button loading={saving} disabled={saving || (value.configured && (!secret.trim() || overlapActive))} onClick={() => void save(value.configured ? "rotate" : "initialize")}>
                    {value.configured ? "保存新密钥" : "初始化接收端"}
                </Button>
                {overlapActive && (
                    <Button danger disabled={saving} onClick={() => void save("revoke_previous")}>
                        立即撤销过渡密钥
                    </Button>
                )}
            </div>
        </section>
    );
}
