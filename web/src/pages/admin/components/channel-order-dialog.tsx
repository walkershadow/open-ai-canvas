import { translate as t } from "@/i18n";
import { App, Button, InputNumber, Spin } from "antd";
import { AdminModal } from "@/pages/admin/ui/overlays";
import { ArrowDown, ArrowUp, GripVertical, ListOrdered } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { AdminEmpty } from "@/pages/admin/components/admin-ui";
import { getChannelOrder, saveChannelOrder, type ChannelOrderItem } from "@/services/api/channel-order";
import { Select } from "@/components/ui/base/select";

export function moveOrderItem<T extends { id: string }>(items: T[], id: string, target: number): T[] {
    const from = items.findIndex((item) => item.id === id);
    if (from < 0 || !Number.isInteger(target) || target < 0 || target >= items.length || from === target) return items;
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(target, 0, item!);
    return next;
}

export function ChannelOrderDialog({ channelId, onSaved, renderTrigger }: { channelId?: string; onSaved: () => Promise<void>; renderTrigger?: (open: () => void) => ReactNode }) {
    const { message } = App.useApp();
    const [open, setOpen] = useState(false),
        [loading, setLoading] = useState(false),
        [saving, setSaving] = useState(false);
    const [items, setItems] = useState<ChannelOrderItem[]>([]),
        [original, setOriginal] = useState<string[]>([]);
    const [targetId, setTargetId] = useState<string>();
    const [targetPosition, setTargetPosition] = useState<number | null>(null);
    const dragged = useRef<string | null>(null),
        pending = useRef(false);
    const changed = items.some((item, index) => item.id !== original[index]);
    const start = async () => {
        setOpen(true);
        setLoading(true);
        setItems([]);
        setOriginal([]);
        setTargetId(undefined);
        setTargetPosition(null);
        try {
            const result = await getChannelOrder(channelId);
            setItems(result.items);
            setOriginal(result.items.map((item) => item.id));
        } catch (error) {
            message.error(error instanceof Error ? error.message : t("modelPicker.loadFailed"));
            setOpen(false);
        } finally {
            setLoading(false);
        }
    };
    const save = async () => {
        if (pending.current || !changed) return;
        pending.current = true;
        setSaving(true);
        try {
            await saveChannelOrder(
                channelId,
                items.map((item) => item.id),
                original,
            );
            setOpen(false);
            message.success(t("modelPicker.saved"));
            try {
                await onSaved();
            } catch (error) {
                message.warning(t("modelPicker.refreshFailed"));
            }
        } catch (error) {
            message.error(error instanceof Error ? error.message : t("modelPicker.saveFailed"));
        } finally {
            pending.current = false;
            setSaving(false);
        }
    };
    return (
        <>
            {renderTrigger ? (
                renderTrigger(() => void start())
            ) : (
                <Button icon={<ListOrdered className="size-4" />} onClick={() => void start()}>
                    {channelId ? t("modelPicker.sort") : t("modelPicker.channelSort")}
                </Button>
            )}
            <AdminModal
                title={channelId ? t("modelPicker.sortTitle") : t("modelPicker.channelSort")}
                open={open}
                onCancel={() => setOpen(false)}
                closable={!saving && !loading}
                mask={{ closable: !saving && !loading }}
                keyboard={!saving && !loading}
                width={600}
                footer={
                    <div className="flex justify-end gap-2">
                        <Button disabled={saving || loading} onClick={() => setOpen(false)}>
                            {t("modelPicker.cancel")}
                        </Button>
                        <Button type="primary" loading={saving} disabled={!changed || loading} onClick={() => void save()}>
                            {t("modelPicker.save")}
                        </Button>
                    </div>
                }
            >
                <p className="mb-4 text-sm text-foreground/60">
                    {t("modelPicker.sortHint")} {channelId ? t("modelPicker.groupHint") : ""}
                </p>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                    <Select
                        className="min-w-40 flex-1"
                        aria-label={channelId ? t("modelPicker.chooseModel") : t("modelPicker.chooseChannel")}
                        placeholder={channelId ? t("modelPicker.chooseModel") : t("modelPicker.chooseChannel")}
                        showSearch={{ optionFilterProp: "label" }}
                        value={targetId}
                        disabled={loading || saving || !items.length}
                        options={items.map((item, index) => ({ value: item.id, label: `${index + 1}. ${item.name}${item.modelKey ? ` · ${item.modelKey}` : ""}${item.enabled ? "" : ` (${t("modelPicker.disabled")})`}` }))}
                        onChange={(id: string) => {
                            setTargetId(id);
                            setTargetPosition(items.findIndex((item) => item.id === id) + 1);
                        }}
                    />
                    <InputNumber aria-label={t("modelPicker.position")} placeholder={t("modelPicker.position")} min={1} max={items.length || 1} precision={0} value={targetPosition} disabled={loading || saving || !targetId} onChange={setTargetPosition} />
                    <Button
                        disabled={loading || saving || !targetId || targetPosition === null || !Number.isInteger(targetPosition) || targetPosition < 1 || targetPosition > items.length}
                        onClick={() => {
                            if (targetId && targetPosition !== null) setItems((current) => moveOrderItem(current, targetId, targetPosition - 1));
                        }}
                    >
                        {t("modelPicker.move")}
                    </Button>
                </div>
                <Spin spinning={loading}>
                    <div className="max-h-[55vh] overflow-y-auto space-y-2" role="list" aria-label="展示顺序">
                        {!loading && !items.length ? (
                            <AdminEmpty size="compact" title={t("modelPicker.empty")} />
                        ) : (
                            items.map((item, index) => (
                                <div
                                    role="listitem"
                                    key={item.id}
                                    draggable={!saving}
                                    onDragStart={(event) => {
                                        event.dataTransfer.setData("text/plain", item.id);
                                        dragged.current = item.id;
                                    }}
                                    onDragEnd={() => {
                                        dragged.current = null;
                                    }}
                                    onDragOver={(event) => {
                                        if (!saving) event.preventDefault();
                                    }}
                                    onDrop={(event) => {
                                        event.preventDefault();
                                        const source = dragged.current;
                                        if (!saving && source) setItems((current) => moveOrderItem(current, source, index));
                                        dragged.current = null;
                                    }}
                                    className="flex items-center gap-3 rounded-lg border border-border bg-background p-3"
                                >
                                    <GripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-foreground/40" />
                                    <span className="shrink-0 text-xs tabular-nums text-foreground/50">{index + 1}</span>
                                    <span className="min-w-0 flex-1 break-words">
                                        <span className="block break-all" title={item.modelKey || item.name}>
                                            {item.modelKey || item.name}
                                        </span>
                                        {channelId && (
                                            <span className="block break-all text-xs text-foreground/60">
                                                {item.name} · {item.id}
                                            </span>
                                        )}
                                        {!item.enabled && <span className="ml-2 text-xs text-foreground/45">{t("modelPicker.disabled")}</span>}
                                    </span>
                                    <Button
                                        aria-label={`${t("modelPicker.up")} ${item.modelKey || item.name}`}
                                        title={t("modelPicker.up")}
                                        icon={<ArrowUp className="size-4" />}
                                        disabled={saving || index === 0}
                                        onClick={() => setItems((current) => moveOrderItem(current, item.id, index - 1))}
                                    />
                                    <Button
                                        aria-label={`${t("modelPicker.down")} ${item.modelKey || item.name}`}
                                        title={t("modelPicker.down")}
                                        icon={<ArrowDown className="size-4" />}
                                        disabled={saving || index === items.length - 1}
                                        onClick={() => setItems((current) => moveOrderItem(current, item.id, index + 1))}
                                    />
                                </div>
                            ))
                        )}
                    </div>
                </Spin>
            </AdminModal>
        </>
    );
}
