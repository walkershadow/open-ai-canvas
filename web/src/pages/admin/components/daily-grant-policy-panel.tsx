import { useEffect, useState } from "react";
import { App, Button, Form, InputNumber } from "antd";
import { useUserStore } from "@/stores/use-user-store";
import { Select } from "@/components/ui/base/select";
import { channelModelLabel } from "@/lib/channel-model-label";
import { getAdminDailyGrantPolicy, updateAdminDailyGrantPolicy, listAdminAllChannelModels, type DailyGrantPolicy, type AdminChannelModelListItem } from "@/services/api/wallet";

export function DailyGrantPolicyPanel() {
    const userId = useUserStore((state) => state.user?.id);
    return <PolicyForm key={userId} />;
}

function PolicyForm() {
    const { message } = App.useApp();
    const [policy, setPolicy] = useState<DailyGrantPolicy>();
    const [models, setModels] = useState<AdminChannelModelListItem[]>([]);
    const [error, setError] = useState("");
    const [modelError, setModelError] = useState("");
    const [modelsLoaded, setModelsLoaded] = useState(false);
    const [reload, setReload] = useState(0);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm<{ amount: number; capabilities: string[]; modelIds: string[] }>();
    useEffect(() => {
        let active = true;
        setPolicy(undefined);
        setError("");
        setModelError("");
        setModelsLoaded(false);
        setModels([]);
        Promise.allSettled([getAdminDailyGrantPolicy(), listAdminAllChannelModels()]).then(([policyResult, catalogResult]) => {
            if (!active) return;
            if (policyResult.status === "fulfilled") {
                const { policy } = policyResult.value;
                setPolicy(policy);
                form.setFieldsValue({ amount: policy.amountMicrocredits / 1_000_000, capabilities: policy.capabilities, modelIds: policy.modelIds });
            } else {
                setError(`受限额度配置读取失败：${policyResult.reason instanceof Error ? policyResult.reason.message : "请重试"}`);
            }
            if (catalogResult.status === "fulfilled") {
                setModels(catalogResult.value.models);
                setModelsLoaded(true);
            } else {
                setModelError(`模型目录读取失败：${catalogResult.reason instanceof Error ? catalogResult.reason.message : "请重试"}`);
            }
        });
        return () => {
            active = false;
        };
    }, [reload, form]);
    return (
        <section className="mb-3 border border-border p-3" aria-label="受限额度策略">
            <h2 className="text-sm font-semibold">受限额度策略 · 未启用</h2>
            <p className="my-2 text-sm text-foreground/60">每日发放尚未开放，本期只能保存关闭状态的配置。UTC 日界线到期；未来启用需另行发布。不会改变现有注册、签到奖励或已发额度。</p>
            {error ? <p role="alert">{error}</p> : null}
            <Button disabled={saving} onClick={() => setReload((value) => value + 1)}>
                重新读取配置
            </Button>
            <Form
                form={form}
                layout="vertical"
                disabled={!policy || saving}
                onFinish={async (values) => {
                    if (!policy || !modelsLoaded || saving) return;
                    const amountMicrocredits = Math.round(values.amount * 1_000_000);
                    if (!Number.isSafeInteger(amountMicrocredits)) {
                        message.error("额度格式无效");
                        return;
                    }
                    setSaving(true);
                    try {
                        const result = await updateAdminDailyGrantPolicy({ ...policy, enabled: false, timezone: "UTC", amountMicrocredits, capabilities: values.capabilities, modelIds: values.modelIds });
                        setPolicy(result.policy);
                        message.success("配置已保存，每日赠送保持关闭");
                    } catch (error) {
                        message.error(error instanceof Error ? error.message : "保存失败");
                    } finally {
                        setSaving(false);
                    }
                }}
            >
                <Form.Item name="amount" label="每日额度（积分）" rules={[{ required: true }]}>
                    <InputNumber min={0} max={100000} precision={6} />
                </Form.Item>
                <Form.Item name="capabilities" label="适用能力">
                    <Select
                        mode="multiple"
                        options={[
                            { value: "video", label: "视频" },
                            { value: "image", label: "图片" },
                            { value: "text", label: "文本" },
                            { value: "audio", label: "音频" },
                        ]}
                    />
                </Form.Item>
                <Form.Item name="modelIds" label="指定渠道模型" extra="能力与模型同时设置时取交集；只设置一项时按该项限制。两项留空表示不允许使用，模型标识使用本站渠道模型 ID。">
                    <Select
                        mode="multiple"
                        showSearch
                        optionFilterProp="label"
                        placeholder="搜索具体模型名称，例如 mb-seedance2.5-count"
                        options={models.map((model) => ({ value: model.id, label: `${channelModelLabel(model)} · ${model.channelName} (${model.id})` }))}
                    />
                </Form.Item>
                {modelError && <p role="alert">{modelError}</p>}
                <p className="mb-2 text-xs text-foreground/60">{policy ? `版本 ${policy.version} · UTC · 保存后生成新版本，生效边界为次日 00:00 UTC（仍为关闭状态）` : "尚未读取配置，不能保存"}</p>
                <Button htmlType="submit" type="primary" disabled={!policy || !modelsLoaded} loading={saving}>
                    保存关闭状态的配置
                </Button>
            </Form>
        </section>
    );
}
