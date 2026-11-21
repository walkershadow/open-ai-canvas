import { translate as translateStudio } from "@/i18n";
import { useMemo, useState } from "react";
import { Select } from "antd";
import { useQuery } from "@tanstack/react-query";

import { AssetLibraryPickerModal, type AssetLibraryPickerItem } from "@/components/assets/asset-library-picker-modal";
import { WorkspaceErrorState } from "@/components/layout/workspace-state";
import { AppModal } from "@/components/ui/product/app-modal";
import { ASSET_CATEGORY_LABELS, normalizeAssetCategory, type AssetCategory } from "@/lib/asset-category";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import { getDrama, getDramaEpisode, type DramaEpisodeDetail } from "@/services/api/drama";
import { resourceIdFromStorageKey, resourceStorageKey } from "@/services/api/resources";

export type ReferenceImageAsset = { assetId: string; category: AssetCategory };
type Props = {
    projectId: string;
    onClose: () => void;
    onPick: (resourceId: string, name: string, asset?: ReferenceImageAsset) => Promise<unknown>;
};
const CATEGORY_LABELS = { all: translateStudio("studioCopy.s048d6597a588"), ...ASSET_CATEGORY_LABELS };

async function pickImage(ids: string[], items: AssetLibraryPickerItem[] | undefined, onPick: Props["onPick"]) {
    const item = items?.find((image) => image.id === ids[0]);
    const resourceId = resourceIdFromStorageKey(item?.imageStorageKey);
    if (!item || !resourceId) throw new Error(translateStudio("studioCopy.s5b17a051cbcf"));
    const asset = item.remoteAssetId ? { assetId: item.remoteAssetId, category: normalizeAssetCategory(item.category) } : undefined;
    await onPick(resourceId, item.title, asset);
}

export function ProjectReferencePicker({ projectId, onClose, onPick }: Props) {
    return (
        <AssetLibraryPickerModal
            open
            projectId={projectId}
            items={[]}
            mediaKinds={["image"]}
            multiple={false}
            categoryLabels={CATEGORY_LABELS}
            title={translateStudio("studioCopy.sd22367c9e67c")}
            eyebrow={translateStudio("studioCopy.s601cd77d009c")}
            confirmLabel={() => translateStudio("studioCopy.sf10316795852")}
            emptyDescription={translateStudio("studioCopy.s4428333670e8")}
            footerNote={translateStudio("studioCopy.s3cb0a1e01c32")}
            onClose={onClose}
            onConfirm={async (ids, items) => {
                await pickImage(ids, items, onPick);
                onClose();
            }}
        />
    );
}

/** 只汇总用户选定一集的附加图片；同一资源多次出现时保留来源信息。 */
function episodeImages(detail: DramaEpisodeDetail | undefined): AssetLibraryPickerItem[] {
    const images = new Map<string, AssetLibraryPickerItem>();
    for (const segment of detail?.segments || []) {
        for (const reference of segment.request.references) {
            if (reference.castId || !reference.resourceId) continue;
            const source = translateStudio("studioCopy.s7c6a7153d73b", { p0: segment.index + 1, p1: segment.title ? ` · ${segment.title}` : "" });
            const previous = images.get(reference.resourceId);
            if (previous) {
                previous.description = `${previous.description}；${source}`;
                continue;
            }
            images.set(reference.resourceId, {
                id: reference.resourceId,
                title: reference.name,
                category: "material",
                mediaKind: "image",
                kindLabel: translateStudio("studioCopy.sd24c10d37db0"),
                imageStorageKey: resourceStorageKey(reference.resourceId),
                description: source,
            });
        }
    }
    return [...images.values()];
}

export function EpisodeReferencePicker({ projectId, onClose, onPick }: Props) {
    const [episodeId, setEpisodeId] = useState<string>();
    const [browsing, setBrowsing] = useState(false);
    const summary = useQuery({
        queryKey: dramaKeys.summary(projectId),
        queryFn: ({ signal }) => getDrama(projectId, signal),
        enabled: Boolean(projectId),
        refetchOnWindowFocus: false,
    });
    const detail = useQuery({
        queryKey: dramaKeys.episode(projectId, episodeId || ""),
        queryFn: ({ signal }) => getDramaEpisode(projectId, episodeId!, signal),
        enabled: Boolean(projectId && episodeId && browsing),
        refetchOnWindowFocus: false,
    });
    const items = useMemo(() => episodeImages(detail.data), [detail.data]);
    const showImages = browsing && detail.isSuccess;
    const episodes = summary.data?.episodes || [];
    return (
        <>
            <AppModal
                open={!showImages}
                title={translateStudio("studioCopy.sfe7a941e3bdf")}
                okText={translateStudio("studioCopy.s3486dacd0946")}
                cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                confirmLoading={browsing && detail.isFetching}
                okButtonProps={{ disabled: !episodeId || summary.isError }}
                onOk={() => setBrowsing(true)}
                onCancel={onClose}
            >
                <p className="mb-4 text-[var(--text-secondary)]">{translateStudio("studioCopy.s628485369eff")}</p>
                {summary.isError ? (
                    <WorkspaceErrorState compact title={translateStudio("studioCopy.sb6f8834f32b8")} description={summary.error.message} onRetry={() => void summary.refetch()} />
                ) : (
                    <Select
                        className="w-full"
                        aria-label={translateStudio("studioCopy.s6071a96f045d")}
                        showSearch={{ optionFilterProp: "label" }}
                        value={episodeId}
                        loading={summary.isPending}
                        placeholder={summary.isPending ? translateStudio("studioCopy.sb793843b242a") : episodes.length ? translateStudio("studioCopy.s1b466afd903a") : translateStudio("studioCopy.sf83d9ad50ea8")}
                        options={episodes.map((episode) => ({ value: episode.id, label: translateStudio("studioCopy.s45a873a4469b", { p0: episode.number, p1: episode.title }) }))}
                        onChange={(value) => {
                            setEpisodeId(value);
                            setBrowsing(false);
                        }}
                    />
                )}
                {browsing && detail.isError ? <WorkspaceErrorState compact title={translateStudio("studioCopy.s19f27e611ba2")} description={detail.error.message} onRetry={() => void detail.refetch()} /> : null}
            </AppModal>
            <AssetLibraryPickerModal
                open={showImages}
                items={items}
                mediaKinds={["image"]}
                multiple={false}
                categoryLabels={CATEGORY_LABELS}
                title={detail.data ? translateStudio("studioCopy.sccc4c0572f85", { p0: detail.data.episode.number }) : translateStudio("studioCopy.s8f3bf96209e8")}
                eyebrow={translateStudio("studioCopy.sb2cf0b18b4a1")}
                confirmLabel={() => translateStudio("studioCopy.sf10316795852")}
                emptyDescription={translateStudio("studioCopy.s8c8d21d2c106")}
                footerNote={translateStudio("studioCopy.s75722dbe436d")}
                onClose={onClose}
                onConfirm={async (ids, picked) => {
                    await pickImage(ids, picked, onPick);
                    onClose();
                }}
            />
        </>
    );
}
