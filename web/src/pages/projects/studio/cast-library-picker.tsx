import { translate as translateStudio } from "@/i18n";
import { useMemo } from "react";

import { AssetLibraryPickerModal, type AssetLibraryPickerItem } from "@/components/assets/asset-library-picker-modal";
import { useExternalAssetSources } from "@/hooks/use-external-asset-sources";
import { ASSET_CATEGORY_LABELS, normalizeAssetCategory, type AssetCategory } from "@/lib/asset-category";
import { resourceIdFromStorageKey } from "@/services/api/resources";
import type { DramaCast } from "@/services/api/drama";
import { getImageBlob, uploadImage } from "@/services/image-storage";
import { useAssetStore, type Asset } from "@/stores/use-asset-store";

import { CAST_KIND_LABEL } from "../drama-shared";

const CATEGORY_LABELS: Record<string, string> = { all: translateStudio("studioCopy.s7970c42596b5"), ...ASSET_CATEGORY_LABELS };

/** 素材里能当设定参考图的：图片；角色设定还可以用角色卡的当前形象。 */
function pickableReason(asset: Asset, character: boolean) {
    if (asset.kind === "image") return undefined;
    if (asset.kind === "entity" && character) return asset.data.coverStorageKey ? undefined : translateStudio("studioCopy.saa4111b7cd14");
    return character ? translateStudio("studioCopy.s8bef99314a4d") : translateStudio("studioCopy.sb6562016ec35");
}

/**
 * 选中素材对应的服务端图片资源。已在服务端的素材直接复用同一资源；只存在本机的素材先上传，
 * 上传没有真正落到服务端时报错，不把本机缓存当成已保存。
 */
async function pickedImageResourceId(item: AssetLibraryPickerItem) {
    if (item.external) {
        const url = item.external.item.fileUrl;
        if (item.external.item.kind !== "image" || !url) throw new Error(translateStudio("studioCopy.s1eb49ef7f44b", { p0: item.title }));
        return uploadedResourceId(await uploadImage(url));
    }
    const asset = item.asset;
    if (asset?.kind === "entity") {
        const id = resourceIdFromStorageKey(asset.data.coverStorageKey);
        if (!id) throw new Error(translateStudio("studioCopy.sb467490ca705", { p0: item.title }));
        return id;
    }
    if (asset?.kind !== "image") throw new Error(translateStudio("studioCopy.s97c65f055ade", { p0: item.title }));
    const direct = resourceIdFromStorageKey(asset.data.storageKey);
    if (direct) return direct;
    const blob = asset.data.storageKey ? await getImageBlob(asset.data.storageKey) : null;
    const source = blob || asset.data.dataUrl || asset.coverUrl;
    if (!source) throw new Error(translateStudio("studioCopy.se2a1da9fac75", { p0: item.title }));
    return uploadedResourceId(await uploadImage(source));
}

function uploadedResourceId(uploaded: Awaited<ReturnType<typeof uploadImage>>) {
    const id = resourceIdFromStorageKey(uploaded.storageKey);
    if (uploaded.pendingRemoteUpload || !id) throw new Error(translateStudio("studioCopy.s3b562c0e8179", { p0: uploaded.remoteUploadError ? `：${uploaded.remoteUploadError}` : "" }));
    return id;
}

/** 从素材库挑一张图作为设定参考图；选中后与上传形象图一样直接替换并锁定。 */
export function CastLibraryPicker({
    open,
    cast,
    onClose,
    onPick,
    segment = false,
}: {
    open: boolean;
    cast: Pick<DramaCast, "kind" | "name">;
    onClose: () => void;
    onPick: (resourceId: string, name: string, asset?: { assetId: string; category: AssetCategory }) => Promise<unknown>;
    segment?: boolean;
}) {
    const assets = useAssetStore((state) => state.assets);
    const externalAssetSources = useExternalAssetSources(open);
    const character = cast.kind === "character";
    const items = useMemo<AssetLibraryPickerItem[]>(
        () => [
            ...assets
                .filter((asset) => asset.kind === "image" || (character && asset.kind === "entity"))
                .map((asset) => ({
                    id: asset.id,
                    title: asset.title,
                    category: normalizeAssetCategory(asset.category),
                    archived: asset.status === "archived",
                    kindLabel: asset.kind === "entity" ? translateStudio("canvasA.characterNode.card") : translateStudio("studioCopy.sd24c10d37db0"),
                    mediaKind: "image" as const,
                    asset,
                    searchText: (asset.tags || []).join(" "),
                    disabledReason: pickableReason(asset, character),
                })),
            ...externalAssetSources.items.map((item) => ({ ...item, disabledReason: item.external?.item.kind === "image" ? item.disabledReason : translateStudio("studioCopy.sb6562016ec35") })),
        ],
        [assets, character, externalAssetSources.items],
    );
    return (
        <AssetLibraryPickerModal
            remoteLibrary
            acceptRemoteItems
            allowCharacters={character}
            remoteKind={character ? undefined : "image"}
            remoteItemDisabledReason={(asset) => pickableReason(asset, character)}
            mediaKinds={["image"]}
            multiple={false}
            open={open}
            items={items}
            categoryLabels={{ ...CATEGORY_LABELS, ...externalAssetSources.categoryLabels }}
            folders={externalAssetSources.folders}
            title={segment ? translateStudio("studioCopy.s9c072411103f") : translateStudio("studioCopy.s6f4dabf3fc8f", { p0: cast.name, p1: CAST_KIND_LABEL[cast.kind] })}
            eyebrow={translateStudio("studioCopy.sf2af59c94060")}
            confirmLabel={() => (segment ? translateStudio("studioCopy.sf10316795852") : translateStudio("studioCopy.s6c30024fbb77"))}
            emptyDescription={character ? translateStudio("studioCopy.s2a249ba1b440") : translateStudio("studioCopy.s5a7aa1419d9a")}
            footerNote={externalAssetSources.error || (segment ? translateStudio("studioCopy.sc5b3011f7d69") : translateStudio("studioCopy.sb68c35bf109a"))}
            onClose={onClose}
            onConfirm={async (ids, pickedItems) => {
                const pool = new Map([...items, ...(pickedItems || [])].map((item) => [item.id, item]));
                const item = ids[0] ? pool.get(ids[0]) : undefined;
                if (!item) throw new Error(translateStudio("studioCopy.s7b40e0c4ce10"));
                const linkedAsset = item.remoteAssetId && item.asset?.kind === "image" ? { assetId: item.remoteAssetId, category: normalizeAssetCategory(item.category) } : undefined;
                await onPick(await pickedImageResourceId(item), item.title, linkedAsset);
                onClose();
            }}
        />
    );
}
