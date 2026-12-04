import { useEffect, useRef, useState } from "react";
import { Alert, App, Button, Checkbox, Form, Input, Select } from "antd";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KeyRound, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { AppModal } from "@/components/ui/product/app-modal";
import { subscribeUserSessionInvalidation } from "@/lib/user-scope";
import { useUserStore } from "@/stores/use-user-store";
import { createExternalAPIKey, externalAPIKeyScopes, listExternalAPIKeys, revokeExternalAPIKey, updateExternalAPIKeyScopes, type ExternalAPIKey, type ExternalAPIKeyScope } from "@/services/api/external-api-keys";
import "./external-api-keys-pane.css";

export function ExternalAPIKeysPane() {
    const userId = useUserStore((state) => state.user?.id);
    return userId ? <KeyManager key={userId} userId={userId} /> : null;
}

function KeyManager({ userId }: { userId: string }) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const client = useQueryClient();
    const queryKey = ["external-api-keys", userId];
    const query = useQuery({ queryKey, queryFn: ({ signal }) => listExternalAPIKeys(signal), retry: false });
    const [creating, setCreating] = useState(false);
    const [busy, setBusy] = useState(false);
    const [secret, setSecret] = useState<string | null>(null);
    const [revoke, setRevoke] = useState<ExternalAPIKey | null>(null);
    const [editing, setEditing] = useState<ExternalAPIKey | null>(null);
    const [editForm] = Form.useForm<{ scopes: ExternalAPIKeyScope[] }>();
    const [error, setError] = useState<string | null>(null);
    const [form] = Form.useForm<{ name: string; scopes: ExternalAPIKeyScope[]; days: number }>();
    const active = useRef(true);
    useEffect(() => {
        active.current = true;
        const unsubscribe = subscribeUserSessionInvalidation(() => {
            active.current = false;
            setSecret(null);
            setCreating(false);
            setRevoke(null);
            setEditing(null);
        });
        return () => {
            active.current = false;
            unsubscribe();
        };
    }, []);
    const isCurrent = () => active.current && useUserStore.getState().user?.id === userId;
    const refresh = () => void client.invalidateQueries({ queryKey });
    const date = (value: string | null) => (value ? new Date(value).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "—");

    async function create(values: { name: string; scopes: ExternalAPIKeyScope[]; days: number }) {
        if (busy || !isCurrent()) return;
        setBusy(true);
        setError(null);
        try {
            // Keep the one-time secret out of React Query mutation caches and persistence.
            const result = await createExternalAPIKey({ name: values.name.trim(), scopes: values.scopes, expiresAt: values.days ? new Date(Date.now() + values.days * 86400000).toISOString() : null });
            if (!isCurrent()) return;
            setSecret(result.secret);
            setCreating(false);
            form.resetFields();
            refresh();
        } catch (cause) {
            if (isCurrent()) setError(cause instanceof Error ? cause.message : t("externalKeys.failed"));
        } finally {
            if (isCurrent()) setBusy(false);
        }
    }
    async function confirmRevoke() {
        if (!revoke || busy || !isCurrent()) return;
        setBusy(true);
        setError(null);
        try {
            await revokeExternalAPIKey(revoke.id);
            if (!isCurrent()) return;
            setRevoke(null);
            refresh();
        } catch (cause) {
            if (isCurrent()) setError(cause instanceof Error ? cause.message : t("externalKeys.failed"));
        } finally {
            if (isCurrent()) setBusy(false);
        }
    }
    return (
        <div className="external-keys-pane">
            <div className="external-keys-header">
                <div>
                    <h2>{t("externalKeys.title")}</h2>
                    <p>{t("externalKeys.description")}</p>
                </div>
                <div className="external-keys-actions">
                    <Button onClick={refresh} loading={query.isFetching} icon={<RefreshCw size={16} aria-hidden />}>
                        {t("common.refresh")}
                    </Button>
                    <Button
                        type="primary"
                        icon={<Plus size={16} aria-hidden />}
                        onClick={() => {
                            setError(null);
                            setCreating(true);
                        }}
                    >
                        {t("externalKeys.create")}
                    </Button>
                </div>
            </div>
            <div className="external-keys-notice">
                <ShieldCheck size={18} aria-hidden />
                <p>{t("externalKeys.availability")}</p>
            </div>
            {query.isError ? (
                <Alert type="error" title={t("externalKeys.loadFailed")} action={<Button onClick={refresh}>{t("common.retry")}</Button>} />
            ) : query.isPending ? (
                <p className="external-keys-empty" role="status">
                    {t("externalKeys.loading")}
                </p>
            ) : !query.data?.length ? (
                <div className="external-keys-empty">
                    <KeyRound size={28} aria-hidden />
                    <p>{t("externalKeys.empty")}</p>
                </div>
            ) : (
                <div className="external-keys-list">
                    {query.data.map((key) => {
                        const status = key.revokedAt ? "revoked" : key.expiresAt && Date.parse(key.expiresAt) <= Date.now() ? "expired" : "active";
                        return (
                            <section key={key.id} className="external-key-card" aria-label={key.name}>
                                <div className="external-key-header">
                                    <div className="external-key-identity">
                                        <span className="external-key-icon">
                                            <KeyRound size={20} aria-hidden />
                                        </span>
                                        <div className="external-key-title">
                                            <div>
                                                <h3>{key.name}</h3>
                                                <span className={`external-key-status is-${status}`}>{t(`externalKeys.${status}`)}</span>
                                            </div>
                                            <code>{key.prefix}…</code>
                                        </div>
                                    </div>
                                    <div className="external-keys-actions">
                                        <Button
                                            disabled={!!key.revokedAt}
                                            onClick={() => {
                                                setError(null);
                                                editForm.setFieldsValue({ scopes: [...key.scopes] });
                                                setEditing(key);
                                            }}
                                        >
                                            {t("externalKeys.editPermissions")}
                                        </Button>
                                        <Button
                                            danger
                                            disabled={!!key.revokedAt}
                                            onClick={() => {
                                                setError(null);
                                                setRevoke(key);
                                            }}
                                        >
                                            {t("externalKeys.revoke")}
                                        </Button>
                                    </div>
                                </div>
                                <div className="external-key-permissions">
                                    <span className="external-key-label">{t("externalKeys.permissions")}</span>
                                    <div className="external-key-scopes">
                                        {key.scopes.map((scope) => (
                                            <span key={scope}>{t(`externalKeys.scopes.${scope}`, { nsSeparator: false, defaultValue: scope })}</span>
                                        ))}
                                    </div>
                                </div>
                                <dl className="external-key-dates">
                                    <div>
                                        <dt>{t("externalKeys.createdAt")}</dt>
                                        <dd>{date(key.createdAt)}</dd>
                                    </div>
                                    <div>
                                        <dt>{t("externalKeys.expiresAt")}</dt>
                                        <dd>{key.expiresAt ? date(key.expiresAt) : t("externalKeys.never")}</dd>
                                    </div>
                                    <div>
                                        <dt>{t("externalKeys.lastUsedAt")}</dt>
                                        <dd>{date(key.lastUsedAt)}</dd>
                                    </div>
                                </dl>
                            </section>
                        );
                    })}
                </div>
            )}
            <AppModal
                open={!!editing}
                title={t("externalKeys.editPermissions")}
                onCancel={() => {
                    if (!busy) setEditing(null);
                }}
                footer={null}
                closable={!busy}
                mask={{ closable: !busy }}
                keyboard={!busy}
            >
                <p className="mb-3">{t("externalKeys.editPermissionsHint")}</p>
                <Form
                    form={editForm}
                    layout="vertical"
                    onFinish={async ({ scopes }) => {
                        if (!editing || busy || !isCurrent()) return;
                        setBusy(true);
                        setError(null);
                        try {
                            await updateExternalAPIKeyScopes(editing.id, scopes);
                            if (!isCurrent()) return;
                            setEditing(null);
                            refresh();
                            message.success(t("externalKeys.permissionsSaved"));
                        } catch (cause) {
                            if (isCurrent()) setError(cause instanceof Error ? cause.message : t("externalKeys.failed"));
                        } finally {
                            if (isCurrent()) setBusy(false);
                        }
                    }}
                >
                    <Form.Item name="scopes" label={t("externalKeys.permissions")} rules={[{ required: true, type: "array", min: 1, message: t("externalKeys.scopesRequired") }]}>
                        <Checkbox.Group className="grid gap-2" options={externalAPIKeyScopes.map((scope) => ({ value: scope, label: t(`externalKeys.scopes.${scope}`, { nsSeparator: false, defaultValue: scope }) }))} />
                    </Form.Item>
                    {error && <Alert type="error" title={error} className="mb-3" />}
                    <Button type="primary" htmlType="submit" loading={busy}>
                        {t("common.save")}
                    </Button>
                </Form>
            </AppModal>
            <AppModal
                open={creating}
                title={t("externalKeys.create")}
                onCancel={() => {
                    if (!busy) {
                        setCreating(false);
                        form.resetFields();
                    }
                }}
                footer={null}
                closable={!busy}
                mask={{ closable: !busy }}
                keyboard={!busy}
            >
                <Form form={form} layout="vertical" initialValues={{ name: "", scopes: ["models:read", "tasks:read", "balance:read"], days: 30 }} onFinish={create}>
                    <Form.Item name="name" label={t("externalKeys.name")} rules={[{ required: true, whitespace: true, message: t("externalKeys.nameRequired") }]}>
                        <Input maxLength={80} autoComplete="off" />
                    </Form.Item>
                    <Form.Item name="scopes" label={t("externalKeys.permissions")} rules={[{ required: true, type: "array", min: 1, message: t("externalKeys.scopesRequired") }]}>
                        <Checkbox.Group className="grid gap-2" options={externalAPIKeyScopes.map((scope) => ({ value: scope, label: t(`externalKeys.scopes.${scope}`, { nsSeparator: false, defaultValue: scope }) }))} />
                    </Form.Item>
                    <Form.Item name="days" label={t("externalKeys.expiresAt")}>
                        <Select options={[7, 30, 90, 0].map((days) => ({ value: days, label: days ? t("externalKeys.days", { count: days }) : t("externalKeys.never") }))} />
                    </Form.Item>
                    {error && <Alert type="error" title={error} className="mb-3" />}
                    <Button type="primary" htmlType="submit" loading={busy}>
                        {t("externalKeys.create")}
                    </Button>
                </Form>
            </AppModal>
            <AppModal open={secret !== null} title={t("externalKeys.created")} onCancel={() => setSecret(null)} footer={<Button onClick={() => setSecret(null)}>{t("common.close")}</Button>}>
                <p className="mb-3">{t("externalKeys.once")}</p>
                <Input.TextArea aria-label={t("externalKeys.secret")} value={secret || ""} readOnly autoComplete="off" rows={3} />
                <Button
                    className="mt-3"
                    onClick={async () => {
                        try {
                            if (secret) await navigator.clipboard.writeText(secret);
                            if (isCurrent()) message.success(t("externalKeys.copied"));
                        } catch {
                            if (isCurrent()) message.error(t("externalKeys.copyFailed"));
                        }
                    }}
                >
                    {t("externalKeys.copy")}
                </Button>
                <Button
                    className="mt-3 ml-2"
                    onClick={() => {
                        if (!secret || !isCurrent()) return;
                        let url: string | undefined;
                        const link = document.createElement("a");
                        try {
                            url = URL.createObjectURL(new Blob([secret], { type: "text/plain;charset=utf-8" }));
                            link.href = url;
                            link.download = "frameisle_api_key.txt";
                            document.body.append(link);
                            link.click();
                        } catch {
                            message.error(t("externalKeys.downloadFailed"));
                        } finally {
                            link.remove();
                            if (url) {
                                const downloadUrl = url;
                                setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
                            }
                        }
                    }}
                >
                    {t("externalKeys.download")}
                </Button>
                <p className="mt-3">{t("externalKeys.downloadHint")}</p>
            </AppModal>
            <AppModal
                open={!!revoke}
                title={t("externalKeys.revoke")}
                onCancel={() => {
                    if (!busy) setRevoke(null);
                }}
                onOk={() => void confirmRevoke()}
                confirmLoading={busy}
                okText={t("externalKeys.revoke")}
                okButtonProps={{ danger: true }}
                cancelButtonProps={{ disabled: busy }}
                closable={!busy}
                mask={{ closable: !busy }}
                keyboard={!busy}
            >
                <p>{t("externalKeys.revokeWarning", { name: revoke?.name })}</p>
                {error && <Alert type="error" title={error} />}
            </AppModal>
        </div>
    );
}
