import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Button, App } from "antd";
import { useUserStore } from "@/stores/use-user-store";
import { previewMigrationHandoff, confirmMigrationHandoff } from "@/services/api/balance-migrations";

export default function ReceiveMigrationPage() {
    const [params] = useSearchParams();
    const intent = params.get("intent") || "";
    const user = useUserStore((s) => s.user);
    const { message } = App.useApp();
    const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewMigrationHandoff>>>();
    const [code, setCode] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let active = true;
        setPreview(undefined);
        setCode("");
        setError("");
        if (!user) return;
        previewMigrationHandoff(intent)
            .then((v) => {
                if (active) setPreview(v);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "读取失败 / Unable to load");
            });
        return () => {
            active = false;
        };
    }, [intent, user?.id]);
    return (
        <main className="h-dvh overflow-y-auto bg-background p-6 text-foreground">
            <section className="mx-auto max-w-xl space-y-4">
                <h1 className="text-xl font-semibold">确认余额迁移收款账号 / Confirm receiving account</h1>
                <p>
                    当前新站账号 / FrameIsle account: {user?.displayName || user?.username} ({user?.id})
                </p>
                {error && <p role="alert">{error}</p>}
                {preview && (
                    <>
                        <p>旧站来源账号 / Source account: {preview.sourceLabel || preview.sourceUserId}</p>
                        <p>确认只生成授权码，不转出余额。请回旧站钱包填写授权码，完成转出。金额以旧站提交时的剩余额度为准。</p>
                        <p>Confirmation only creates a code. Paste it in the old site's wallet to transfer the remaining balance.</p>
                        <p>有效期 / Expires: {new Date(preview.expiresAt).toLocaleString()}</p>
                        {!code && (
                            <Button
                                type="primary"
                                loading={busy}
                                onClick={async () => {
                                    setBusy(true);
                                    setError("");
                                    try {
                                        const result = await confirmMigrationHandoff(intent);
                                        setCode(result.code);
                                    } catch (e) {
                                        setError(e instanceof Error ? e.message : "确认失败 / Confirmation failed");
                                    } finally {
                                        setBusy(false);
                                    }
                                }}
                            >
                                确认使用此账号收款并获取授权码 / Confirm and get code
                            </Button>
                        )}
                    </>
                )}
                {code && (
                    <>
                        <label className="block">
                            授权码 / Authorization code
                            <textarea readOnly value={code} className="mt-2 w-full rounded border border-border bg-background p-3" />
                        </label>
                        <Button
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(code);
                                    message.success("已复制 / Copied");
                                } catch {
                                    message.error("请手动复制 / Copy manually");
                                }
                            }}
                        >
                            复制授权码 / Copy code
                        </Button>
                        <p>请勿发送给其他人；仅在发起迁移的旧站钱包填写。Do not share this code.</p>
                    </>
                )}
                <a href="/">返回首页 / Home</a>
            </section>
        </main>
    );
}
