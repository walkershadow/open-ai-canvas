import { App, Button, Form, Input } from "antd";
import { Globe2, RefreshCw, RotateCcw, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { Switch } from "@/pages/admin/ui/controls";
import { updateAdminGoogleSetting, type GoogleSetting, type GoogleSettingDraft } from "@/services/api/google";
import { useAuthSettingsStore } from "@/stores/use-auth-settings-store";
import { AdminStatusBadge, configuredSecretText, SettingsSectionCard } from "./admin-ui";

type Props = {
    setting: GoogleSetting;
    refreshing: boolean;
    onSaved: (setting: GoogleSetting) => void;
    onDirtyChange: (dirty: boolean) => void;
    onSavingChange: (saving: boolean) => void;
    onRefresh: () => void;
};

const draftFrom = (setting: GoogleSetting): GoogleSettingDraft => ({ enabled: setting.enabled, clientId: setting.clientId, clientSecret: "", redirectUrl: setting.redirectUrl });

export function GoogleSettingsSection({ setting, refreshing, onSaved, onDirtyChange, onSavingChange, onRefresh }: Props) {
    const { message } = App.useApp();
    const [form] = Form.useForm<GoogleSettingDraft>();
    const [enabled, setEnabled] = useState(setting.enabled);
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => {
        form.setFieldsValue(draftFrom(setting));
        setEnabled(setting.enabled);
        setDirty(false);
        setError("");
        onDirtyChange(false);
    }, [setting, form, onDirtyChange]);
    const markDirty = () => {
        const values = form.getFieldsValue(true);
        const changed = values.enabled !== setting.enabled || values.clientId.trim() !== setting.clientId || values.redirectUrl.trim() !== setting.redirectUrl || Boolean(values.clientSecret.trim());
        setEnabled(values.enabled);
        setDirty(changed);
        onDirtyChange(changed);
        setError("");
    };
    const reset = () => {
        form.setFieldsValue(draftFrom(setting));
        form.setFields([]);
        setEnabled(setting.enabled);
        setDirty(false);
        onDirtyChange(false);
        setError("");
    };
    const save = async () => {
        if (saving) return;
        const values = form.getFieldsValue(true);
        const draft = { ...values, clientId: values.clientId.trim(), clientSecret: values.clientSecret.trim(), redirectUrl: values.redirectUrl.trim() };
        if (draft.enabled && (!draft.clientId || (!draft.clientSecret && !setting.hasClientSecret) || !draft.redirectUrl)) {
            setError("启用前请填写网站应用的 客户端 ID、客户端密钥 和 HTTPS 回调地址。");
            return;
        }
        setSaving(true);
        onSavingChange(true);
        setError("");
        try {
            const { setting: saved } = await updateAdminGoogleSetting(draft);
            if (saved.enabled !== draft.enabled || saved.clientId !== draft.clientId || saved.redirectUrl !== draft.redirectUrl || (saved.enabled && !saved.hasClientSecret)) throw new Error("服务端返回的Google配置与本次保存不一致");
            onSaved(saved);
            await useAuthSettingsStore.getState().load({ maxAgeMs: 0 });
            message.success("Google登录配置已保存");
        } catch (cause) {
            setError(`${cause instanceof Error ? cause.message : "保存失败"}。请重新读取当前配置后再决定是否保存。`);
        } finally {
            setSaving(false);
            onSavingChange(false);
        }
    };
    return (
        <div id="admin-access-google" className="admin-settings-anchor">
            <SettingsSectionCard
                className="admin-access-section admin-access-google-section"
                icon={<Globe2 className="size-4" aria-hidden="true" />}
                title="4. 是否开放Google登录"
                description="使用 Google OAuth Web 应用，为用户提供登录与首次注册入口。"
                status={<AdminStatusBadge label={dirty ? (enabled ? "待启用" : "待停用") : setting.enabled ? "运行中" : "未启用"} tone={dirty ? "warning" : setting.enabled ? "success" : "neutral"} />}
                footer={
                    <>
                        <span className="admin-access-footer-note">保存后生效 · 首次使用遵循本站注册与验证策略</span>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button icon={<RefreshCw className="size-4" />} disabled={saving || refreshing} onClick={onRefresh}>
                                重新读取
                            </Button>
                            {dirty ? (
                                <Button icon={<RotateCcw className="size-4" />} disabled={saving || refreshing} onClick={reset}>
                                    撤销
                                </Button>
                            ) : null}
                            <Button type="primary" icon={<Save className="size-4" />} disabled={!dirty || refreshing} loading={saving} onClick={() => void save()}>
                                {enabled ? "保存并启用" : "保存并关闭"}
                            </Button>
                        </div>
                    </>
                }
            >
                {error ? (
                    <div className="admin-access-inline-alert" role="alert">
                        {error}
                    </div>
                ) : null}
                <Form form={form} layout="vertical" requiredMark={false} initialValues={draftFrom(setting)} disabled={saving || refreshing} onValuesChange={markDirty}>
                    <div className="admin-access-provider-toggle">
                        <span className="admin-access-policy-icon">
                            <Globe2 className="size-5" aria-hidden="true" />
                        </span>
                        <div className="admin-access-policy-copy">
                            <strong>在登录与注册页显示Google</strong>
                            <p>首次登录遵循本站注册开关和用户协议；不会按邮箱自动合并已有账号。</p>
                        </div>
                        <Form.Item noStyle name="enabled" valuePropName="checked">
                            <Switch aria-label="在登录与注册页显示Google" />
                        </Form.Item>
                    </div>
                    <div className="admin-access-form-section">
                        <div className="admin-access-form-grid is-credentials">
                            <Form.Item name="clientId" label="客户端 ID" extra="填写 Google Cloud Web 应用 OAuth 客户端 ID。">
                                <Input autoComplete="off" placeholder="Google OAuth 客户端 ID" />
                            </Form.Item>
                            <Form.Item name="clientSecret" label={`客户端密钥${setting.hasClientSecret ? `（${configuredSecretText}）` : ""}`}>
                                <Input.Password autoComplete="new-password" placeholder={setting.hasClientSecret ? "留空保留原密钥" : "仅在服务端加密保存"} />
                            </Form.Item>
                            <Form.Item name="redirectUrl" label="本站回调地址" className="admin-access-form-span-full" extra="必须使用 HTTPS，完整地址须与 Google Cloud 中的授权重定向 URI 完全一致。">
                                <Input inputMode="url" placeholder="https://你的域名/api/auth/google/callback" />
                            </Form.Item>
                        </div>
                        <p className="admin-access-footer-note">保存后立即生效。后台配置优先于部署环境变量；关闭后停止 Google 登录，但保留已有账号。</p>
                    </div>
                </Form>
            </SettingsSectionCard>
        </div>
    );
}
