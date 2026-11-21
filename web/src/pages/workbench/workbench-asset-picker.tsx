import { translate as translateStudio } from "@/i18n";
import { useMemo } from "react";

import { AssetLibraryPickerModal, type AssetLibraryPickerItem } from "@/components/assets/asset-library-picker-modal";
import { ASSET_CATEGORY_LABELS, normalizeAssetCategory } from "@/lib/asset-category";
import { resourceIdFromStorageKey } from "@/services/api/resources";
import { getImageBlob, uploadImage } from "@/services/image-storage";
import { useAssetStore, type Asset } from "@/stores/use-asset-store";

const CATEGORY_LABELS: Record<string, string> = { all: translateStudio("studioCopy.s7970c42596b5"), ...ASSET_CATEGORY_LABELS };

export type PickedWorkbenchAsset = { resourceId: string; kind: "image" | "video" | "audio"; name: string };

type MediaKind = PickedWorkbenchAsset["kind"];

function disabledReason(asset: Asset, accept: readonly MediaKind[]) {
    if ((asset.kind === "image" || asset.kind === "video" || asset.kind === "audio") && accept.includes(asset.kind)) return undefined;
    return translateStudio("studioCopy.s25a920cc3bf5", {
        p0: accept.map((kind) => (kind === "image" ? translateStudio("studioCopy.sd24c10d37db0") : kind === "video" ? translateStudio("studioCopy.sc20f7618d330") : translateStudio("studioCopy.s296c632ec857"))).join("、"),
    });
}

/**
 * 选中素材对应的服务端资源。已同步的素材直接复用资源 ID；只在本机的图片先上传，
 * 没有真正落到服务端时报错，不把本机缓存当成可提交的参考素材。视频、音频必须已同步。
 */
async function pickedResource(item: AssetLibraryPickerItem): Promise<PickedWorkbenchAsset> {
    const asset = item.asset;
    if (!asset || (asset.kind !== "image" && asset.kind !== "video" && asset.kind !== "audio")) throw new Error(translateStudio("studioCopy.sf88f7344d5d9", { p0: item.title }));
    const direct = resourceIdFromStorageKey(asset.data.storageKey);
    if (direct) return { resourceId: direct, kind: asset.kind, name: item.title };
    if (asset.kind !== "image") throw new Error(translateStudio("studioCopy.s55a180704d0b", { p0: item.title }));
    const blob = asset.data.storageKey ? await getImageBlob(asset.data.storageKey) : null;
    const source = blob || asset.data.dataUrl || asset.coverUrl;
    if (!source) throw new Error(translateStudio("studioCopy.se2a1da9fac75", { p0: item.title }));
    const uploaded = await uploadImage(source);
    const id = resourceIdFromStorageKey(uploaded.storageKey);
    if (uploaded.pendingRemoteUpload || !id) throw new Error(translateStudio("studioCopy.sd96df9c83743", { p0: item.title, p1: uploaded.remoteUploadError ? `：${uploaded.remoteUploadError}` : "" }));
    return { resourceId: id, kind: "image", name: item.title };
}

export function WorkbenchAssetPicker({ open, accept, maxCount, slotName, onClose, onPick }: { open: boolean; accept: readonly MediaKind[]; maxCount: number; slotName?: string; onClose: () => void; onPick: (assets: PickedWorkbenchAsset[]) => void }) {
    const assets = useAssetStore((state) => state.assets);
    const items = useMemo<AssetLibraryPickerItem[]>(
        () =>
            assets
                .filter((asset) => asset.kind === "image" || asset.kind === "video" || asset.kind === "audio")
                .map((asset) => ({
                    id: asset.id,
                    title: asset.title,
                    category: normalizeAssetCategory(asset.category),
                    archived: asset.status === "archived",
                    kindLabel: asset.kind === "video" ? translateStudio("studioCopy.sc20f7618d330") : asset.kind === "audio" ? translateStudio("studioCopy.s296c632ec857") : translateStudio("studioCopy.sd24c10d37db0"),
                    asset,
                    searchText: (asset.tags || []).join(" "),
                    disabledReason: disabledReason(asset, accept),
                })),
        [accept, assets],
    );
    const onlyImages = accept.length === 1 && accept[0] === "image";
    return (
        <AssetLibraryPickerModal
            remoteLibrary
            acceptRemoteItems
            remoteKind={onlyImages ? "image" : undefined}
            remoteItemDisabledReason={(asset) => disabledReason(asset, accept)}
            mediaKinds={[...accept]}
            multiple={maxCount > 1}
            open={open}
            items={items}
            categoryLabels={CATEGORY_LABELS}
            title={slotName ? translateStudio("studioCopy.s967caa3caec5", { p0: slotName }) : translateStudio("studioCopy.s9982bde98789")}
            eyebrow={translateStudio("studioCopy.s95ac7db7cd68")}
            confirmLabel={(count) => (count ? translateStudio("studioCopy.s81c654970cff", { p0: count }) : translateStudio("studioCopy.s5629f761a6ed"))}
            emptyDescription={translateStudio("studioCopy.s20659f7260f7")}
            footerNote={maxCount > 1 ? translateStudio("studioCopy.sc95fe84d4362", { p0: maxCount }) : translateStudio("studioCopy.s10e353f694bb")}
            onClose={onClose}
            onConfirm={async (ids, pickedItems) => {
                const pool = new Map([...items, ...(pickedItems || [])].map((item) => [item.id, item]));
                const chosen = ids
                    .map((id) => pool.get(id))
                    .filter((item): item is AssetLibraryPickerItem => Boolean(item))
                    .slice(0, Math.max(1, maxCount));
                if (!chosen.length) throw new Error(translateStudio("studioCopy.s091c5149b36a"));
                const resolved = await Promise.all(chosen.map(pickedResource));
                onPick(resolved);
                onClose();
            }}
        />
    );
}
