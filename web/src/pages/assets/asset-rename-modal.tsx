import { translate as translateStudio } from "@/i18n";
import { App, Input } from "antd";
import { useState } from "react";
import { AppModal } from "@/components/ui/product/app-modal";
import { upsertRemoteAsset } from "@/services/api/user-data";
import { loadAssetsForUse } from "@/services/user-data-sync";
import { flushAssetStorePersistence, useAssetStore } from "@/stores/use-asset-store";
import type { LibraryAsset } from "./asset-library-format";

export function AssetRenameModal({ asset, onClose, onSaved }: { asset: LibraryAsset; onClose: () => void; onSaved: (id: string, title: string) => Promise<void> }) {
    const { message } = App.useApp();
    const [title, setTitle] = useState(asset.title);
    const [saving, setSaving] = useState(false);
    const save = async () => {
        const name = title.trim();
        if (!name || saving) return;
        setSaving(true);
        try {
            // 分页卡片只含展示字段；重命名前读取完整最新素材，保留媒体、认证与业务引用。
            await loadAssetsForUse([asset.id], { refresh: true });
            const current = useAssetStore.getState().assets.find((item) => item.id === asset.id);
            if (!current) throw new Error(translateStudio("studioCopy.s9238e3e80651"));
            await upsertRemoteAsset({ ...current, title: name, updatedAt: new Date().toISOString() });
            useAssetStore.getState().updateAsset(asset.id, { title: name });
            await flushAssetStorePersistence();
            await onSaved(asset.id, name);
            message.success(translateStudio("studioCopy.sa75a586d3c06"));
            onClose();
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s54f02039bffb"));
        } finally {
            setSaving(false);
        }
    };
    return (
        <AppModal
            open
            title={translateStudio("studioCopy.sadc98dfdcbf1")}
            onCancel={() => {
                if (!saving) onClose();
            }}
            onOk={() => void save()}
            confirmLoading={saving}
            okButtonProps={{ disabled: !title.trim() || title.trim() === asset.title }}
        >
            <label htmlFor="asset-rename-title">{translateStudio("studioCopy.s15f35d3e2936")}</label>
            <Input id="asset-rename-title" autoFocus value={title} maxLength={200} disabled={saving} onChange={(event) => setTitle(event.target.value)} onPressEnter={() => void save()} />
        </AppModal>
    );
}
