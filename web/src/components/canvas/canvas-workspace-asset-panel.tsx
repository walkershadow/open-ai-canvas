import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { App, Button, Modal } from "antd";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { FileText, Images, Plus, RefreshCw } from "lucide-react";
import { CachedResourceImage } from "@/components/cached-resource-image";
import { WorkspaceState } from "@/components/layout/workspace-state";
import { ASSET_CATEGORY_LABELS, type AssetCategory } from "@/lib/asset-category";
import { resourceStorageLabel } from "@/lib/canvas/resource-storage-status";
import { loadAssetLibraryPage } from "@/services/user-data-sync";
import { fetchOfficialAssetReference, fetchOfficialAssets, type OfficialAsset } from "@/services/api/official-assets";
import { resolveMediaUrl } from "@/services/file-storage";
import { resourceFileUrl } from "@/services/api/resources";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { CanvasCharacterReferenceModal } from "./canvas-character-reference-modal";
import { useUserStore } from "@/stores/use-user-store";
import type { Asset } from "@/stores/use-asset-store";
import { assetPickerItemsToInsertPayloads, officialAssetToInsertPayload, type InsertAssetPayload } from "./asset-picker-modal";
import { Select } from "@/components/ui/base/select";
import { CanvasWorkspacePersonalAssetPreview, personalAssetIcon } from "./canvas-workspace-personal-asset-preview";
import { CanvasWorkspaceVideoThumbnail } from "./canvas-workspace-video-thumbnail";

const categories: AssetCategory[] = ["material", "character", "environment", "prop", "other"];

function OfficialAssetPreview({ asset, onClose }: { asset: OfficialAsset | null; onClose: () => void }) {
    const reference = useQuery({
        queryKey: ["canvas-official-asset-preview", asset?.id],
        queryFn: () => fetchOfficialAssetReference(asset!.id),
        enabled: Boolean(asset),
    });
    const media = useQuery({
        queryKey: ["canvas-official-asset-preview-media", asset?.id, reference.data?.storageKey],
        queryFn: () => resolveMediaUrl(reference.data!.storageKey, ""),
        enabled: Boolean(asset && reference.data?.storageKey && (asset.mediaType === "video" || asset.mediaType === "audio")),
    });
    const playable = asset?.mediaType === "video" || asset?.mediaType === "audio";
    const loading = reference.isLoading || (playable && Boolean(reference.data?.storageKey) && media.isLoading);
    const character = reference.data?.character;
    const images = character?.representations || [];
    const cover =
        images.find((item) => item.role === "turnaround_sheet" && item.resourceId) ||
        images.find((item) => item.role === "primary" && item.resourceId) ||
        images.find((item) => item.role === "front" && item.resourceId) ||
        images.find((item) => item.resourceId);
    const characterNode: CanvasNodeData | null =
        asset?.mediaType === "entity" && character
            ? {
                  id: `official-preview-${asset.id}`,
                  type: CanvasNodeType.Text,
                  title: reference.data?.title || asset.title,
                  position: { x: 0, y: 0 },
                  width: 0,
                  height: 0,
                  metadata: {
                      officialAssetId: asset.id,
                      characterName: reference.data?.title || asset.title,
                      characterDefinition: character.definition,
                      characterCoverUrl: cover?.resourceId ? resourceFileUrl(cover.resourceId) : asset.coverStorageKey,
                      characterVoiceName: character.voice?.profile?.name,
                      characterVoiceSampleResourceId: character.voice?.profile?.sampleResourceId,
                  },
              }
            : null;
    if (characterNode) return <CanvasCharacterReferenceModal node={characterNode} open onClose={onClose} />;
    return (
        <Modal open={Boolean(asset)} title={asset?.title || translateStudio("studioCopy.s41f5a2620e4b")} footer={null} onCancel={onClose} destroyOnHidden>
            {asset && loading ? <p role="status">{translateStudio("studioCopy.s5ebe023d766b")}</p> : null}
            {asset && (reference.isError || media.isError || (playable && media.isSuccess && !media.data)) ? <p role="alert">{translateStudio("studioCopy.sb9b37f5c0359")}</p> : null}
            {asset && reference.data && asset.mediaType === "entity" && !character ? <p role="alert">{translateStudio("studioCopy.s2355c6510cd6")}</p> : null}
            {asset && reference.data && asset.mediaType === "image" ? (
                <div className="flex min-h-32 justify-center">
                    <CachedResourceImage
                        src={reference.data.storageKey || asset.coverStorageKey}
                        storageKey={reference.data.storageKey || asset.coverStorageKey}
                        alt={asset.title}
                        eager
                        className="max-h-[65vh] max-w-full object-contain"
                        fallback={<p role="alert">{translateStudio("studioCopy.sd292a95f61fa")}</p>}
                    />
                </div>
            ) : null}
            {asset && media.data && asset.mediaType === "video" ? <video aria-label={asset.title} controls playsInline preload="metadata" src={media.data} className="max-h-[65vh] max-w-full" /> : null}
            {asset && media.data && asset.mediaType === "audio" ? <audio aria-label={asset.title} controls preload="metadata" src={media.data} className="w-full" /> : null}
            {asset && reference.data && !loading && !reference.data.storageKey && asset.mediaType !== "entity" ? <p role="alert">{translateStudio("studioCopy.sa81cbfc91987")}</p> : null}
        </Modal>
    );
}

export function CanvasWorkspaceAssetPanel({ onInsert, onManage, onProjectAssets }: { onInsert: (payloads: InsertAssetPayload[]) => Promise<unknown>; onManage: () => void; onProjectAssets?: () => void }) {
    const { message } = App.useApp();
    const userId = useUserStore((state) => state.user?.id);
    const hydrated = useUserStore((state) => state.hydrated);
    const [category, setCategory] = useState<AssetCategory>("material");
    const [source, setSource] = useState<"personal" | "official">("personal");
    const [kind, setKind] = useState("all");
    const [input, setInput] = useState("");
    const [search, setSearch] = useState("");
    const [previewAsset, setPreviewAsset] = useState<Asset | null>(null);
    const [previewOfficialAsset, setPreviewOfficialAsset] = useState<OfficialAsset | null>(null);
    const [inserting, setInserting] = useState<string | null>(null);
    useEffect(() => {
        const timer = window.setTimeout(() => setSearch(input.trim()), 250);
        return () => window.clearTimeout(timer);
    }, [input]);
    const query = useInfiniteQuery({
        queryKey: ["canvas-workspace-assets", userId, category, kind, search],
        initialPageParam: 1,
        queryFn: ({ signal, pageParam }) => loadAssetLibraryPage({ page: pageParam, pageSize: 40, category, kind: kind === "all" ? undefined : kind, status: "active", query: search, signal }),
        getNextPageParam: (page, pages) => (pages.reduce((count, item) => count + item.assets.length, 0) < page.total ? pages.length + 1 : undefined),
        enabled: Boolean(userId) && hydrated,
    });
    const officialQuery = useInfiniteQuery({
        queryKey: ["canvas-workspace-official-assets", userId, category, kind, search],
        initialPageParam: 1,
        queryFn: ({ signal, pageParam }) =>
            fetchOfficialAssets(
                {
                    page: pageParam,
                    pageSize: 40,
                    q: search || undefined,
                    mediaType: kind === "image" || kind === "video" ? kind : "all",
                    category,
                },
                signal,
            ),
        getNextPageParam: (page) => (page.hasMore ? page.page + 1 : undefined),
        enabled: Boolean(userId) && hydrated && source === "official",
    });
    const assets = query.data?.pages.flatMap((page) => page.assets) ?? [];
    const officialAssets = officialQuery.data?.pages.flatMap((page) => page.items) ?? [];
    const insert = async (asset: Asset) => {
        if (inserting) return;
        setInserting(asset.id);
        try {
            const payloads = assetPickerItemsToInsertPayloads([asset.id], [{ id: asset.id, title: asset.title, category: asset.category || "other", kindLabel: asset.kind, asset }]);
            await onInsert(payloads);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.scae0973dd1dc"));
        } finally {
            setInserting(null);
        }
    };
    const insertOfficial = async (asset: OfficialAsset) => {
        if (inserting) return;
        setInserting(asset.id);
        try {
            await onInsert([await officialAssetToInsertPayload(asset)]);
            message.success(translateStudio("studioCopy.s1b469b442f1c"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.scddf832a2f53"));
        } finally {
            setInserting(null);
        }
    };
    const displayedTotal = source === "official" ? (officialQuery.data?.pages[0]?.total ?? 0) : (query.data?.pages[0]?.total ?? 0);
    return (
        <>
            <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
                <Images className="size-4" />
                <strong className="text-sm">{translateStudio("studioCopy.s5f45bb826b16")}</strong>
                <span className="text-muted-foreground">{displayedTotal}</span>
            </header>
            <div className="sidebar-subtabs border-b border-border p-2" role="tablist" aria-label={translateStudio("studioCopy.s9011dfd178df")}>
                <button type="button" className={source === "personal" ? "active" : ""} aria-selected={source === "personal"} role="tab" onClick={() => setSource("personal")}>
                    {translateStudio("studioCopy.s9ec10ddf5fc8")}
                </button>
                <button type="button" className={source === "official" ? "active" : ""} aria-selected={source === "official"} role="tab" onClick={() => setSource("official")}>
                    {translateStudio("studioCopy.sa91fa925bb59")}
                </button>
            </div>
            <div className="sidebar-subtabs border-b border-border p-2">
                {categories.map((id) => (
                    <button key={id} type="button" className={category === id ? "active" : ""} aria-pressed={category === id} onClick={() => setCategory(id)}>
                        {ASSET_CATEGORY_LABELS[id]}
                    </button>
                ))}
            </div>
            <div className="space-y-2 border-b border-border p-3">
                <div className="flex items-center justify-between gap-2">
                    <Select
                        aria-label={translateStudio("studioCopy.s3be96f8eb83d")}
                        value={kind}
                        onChange={setKind}
                        options={[
                            { value: "all", label: translateStudio("studioCopy.s5c55a67935af") },
                            { value: "image", label: translateStudio("studioCopy.sd24c10d37db0") },
                            { value: "video", label: translateStudio("studioCopy.sc20f7618d330") },
                            { value: "audio", label: translateStudio("studioCopy.s296c632ec857") },
                            { value: "text", label: translateStudio("studioCopy.sdd81861811e5") },
                        ]}
                    />
                    <Button
                        type="text"
                        aria-label={translateStudio("studioCopy.sa272ef8652c4")}
                        loading={source === "official" ? officialQuery.isFetching : query.isFetching}
                        icon={<RefreshCw className="size-4" />}
                        onClick={() => void (source === "official" ? officialQuery.refetch() : query.refetch())}
                    />
                </div>
                <input
                    className="w-full rounded-md border border-border bg-transparent px-2 py-2 text-sm"
                    aria-label={translateStudio("studioCopy.s77ac55066ca2")}
                    placeholder={translateStudio("studioCopy.s93b927fdfbc7")}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                />
            </div>
            <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                {!userId ? (
                    <p className="p-3 text-sm">{translateStudio("studioCopy.s455e47442a0b")}</p>
                ) : (source === "official" ? officialQuery.isPending : query.isPending) ? (
                    <p role="status" className="p-3 text-sm">
                        {translateStudio("studioCopy.s1ac182d521ca")}
                    </p>
                ) : null}
                {(source === "official" ? officialQuery.isError : query.isError) ? (
                    <div role="alert" className="p-3 text-sm">
                        {translateStudio("studioCopy.sb4629349cabf")}
                        <Button onClick={() => void (source === "official" ? officialQuery.refetch() : query.refetch())}>{translateStudio("studioCopy.sb8784c8dd563")}</Button>
                    </div>
                ) : null}
                {source === "official"
                    ? officialAssets.map((asset) => {
                          return (
                              <div key={asset.id} className="group flex items-center gap-2 rounded-md p-2 hover:bg-surface-hover">
                                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={translateStudio("studioCopy.s85241ac5995d", { p0: asset.title })} onClick={() => setPreviewOfficialAsset(asset)}>
                                      <span className="grid h-11 w-14 shrink-0 place-items-center overflow-hidden rounded-md border border-border">
                                          {asset.mediaType === "video" ? (
                                              <CanvasWorkspaceVideoThumbnail coverStorageKey={asset.coverStorageKey} videoStorageKey={asset.coverStorageKey} />
                                          ) : (
                                              <CachedResourceImage src={asset.coverStorageKey} storageKey={asset.coverStorageKey} alt="" className="h-full w-full object-cover" fallback={<FileText className="size-4 text-muted-foreground" />} />
                                          )}
                                      </span>
                                      <span className="min-w-0 flex-1">
                                          <span className="block truncate text-sm" title={asset.title}>
                                              {asset.title}
                                          </span>
                                          <span className="block truncate text-xs text-muted-foreground">
                                              {
                                                  {
                                                      video: translateStudio("studioCopy.sc20f7618d330"),
                                                      audio: translateStudio("studioCopy.s296c632ec857"),
                                                      entity: translateStudio("studioCopy.sb2fc88ef97b3"),
                                                      image: translateStudio("studioCopy.sd24c10d37db0"),
                                                  }[asset.mediaType]
                                              }
                                              {translateStudio("studioCopy.s1493182cdba9")}
                                          </span>
                                      </span>
                                  </button>
                                  <Button
                                      type="text"
                                      size="small"
                                      aria-label={translateStudio("studioCopy.sf846e1c705ef", { p0: asset.title })}
                                      title={translateStudio("studioCopy.s0048255c5fef")}
                                      disabled={Boolean(inserting)}
                                      loading={inserting === asset.id}
                                      icon={<Plus className="size-4" />}
                                      onClick={() => void insertOfficial(asset)}
                                  />
                              </div>
                          );
                      })
                    : assets.map((asset) => {
                          const insertable = ["image", "video", "audio", "text"].includes(asset.kind);
                          const KindIcon = personalAssetIcon(asset.kind);
                          const coverStorageKey = asset.kind === "entity" ? asset.data.coverStorageKey : asset.kind === "image" ? asset.data.storageKey : undefined;
                          const cover = asset.coverUrl || (asset.kind === "image" ? asset.data.dataUrl : "") || coverStorageKey || "";
                          return (
                              <div key={asset.id} className="group flex items-center gap-2 rounded-md p-2 hover:bg-surface-hover">
                                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={translateStudio("studioCopy.s85241ac5995d", { p0: asset.title })} onClick={() => setPreviewAsset(asset)}>
                                      <span className="grid h-11 w-14 shrink-0 place-items-center overflow-hidden rounded-md border border-border">
                                          {asset.kind === "video" ? (
                                              <CanvasWorkspaceVideoThumbnail cover={asset.coverUrl && asset.coverUrl !== asset.data.url ? asset.coverUrl : undefined} videoStorageKey={asset.data.storageKey} videoUrl={asset.data.url} />
                                          ) : (
                                              <CachedResourceImage src={cover} storageKey={coverStorageKey} alt="" className="h-full w-full object-cover" fallback={<KindIcon className="size-4 text-muted-foreground" />} />
                                          )}
                                      </span>
                                      <span className="min-w-0 flex-1">
                                          <span className="block truncate text-sm" title={asset.title}>
                                              {asset.title}
                                          </span>
                                          <span className="block truncate text-xs text-muted-foreground">
                                              {asset.kind === "entity" ? translateStudio("studioCopy.sb2fc88ef97b3") : resourceStorageLabel("storageKey" in asset.data ? asset.data.storageKey : undefined)}
                                              {asset.tags?.length ? ` · ${asset.tags[0]}` : ""}
                                          </span>
                                      </span>
                                  </button>
                                  <Button
                                      type="text"
                                      size="small"
                                      aria-label={translateStudio("studioCopy.sf846e1c705ef", { p0: asset.title })}
                                      title={insertable ? translateStudio("studioCopy.s0048255c5fef") : translateStudio("studioCopy.s051539b33893")}
                                      disabled={!insertable || Boolean(inserting)}
                                      loading={inserting === asset.id}
                                      icon={<Plus className="size-4" />}
                                      onClick={() => void insert(asset)}
                                  />
                              </div>
                          );
                      })}
                {(source === "official" ? officialQuery.isSuccess && !officialAssets.length : query.isSuccess && !assets.length) ? (
                    <WorkspaceState icon="canvas" compact title={translateStudio("studioCopy.sb448f95d50a3")} description={translateStudio("studioCopy.sd1bc05203aca")} />
                ) : null}
                {(source === "official" ? officialQuery.hasNextPage : query.hasNextPage) ? (
                    <Button block loading={source === "official" ? officialQuery.isFetchingNextPage : query.isFetchingNextPage} onClick={() => void (source === "official" ? officialQuery.fetchNextPage() : query.fetchNextPage())}>
                        {translateStudio("studioCopy.saf90a08fec8e")}
                    </Button>
                ) : null}
            </div>
            <CanvasWorkspacePersonalAssetPreview asset={previewAsset} onClose={() => setPreviewAsset(null)} />
            <OfficialAssetPreview asset={previewOfficialAsset} onClose={() => setPreviewOfficialAsset(null)} />
            <footer className="flex shrink-0 gap-2 border-t border-border p-2">
                <Button size="small" onClick={onManage}>
                    {translateStudio("studioCopy.sb63c073138d9")}
                </Button>
                {onProjectAssets ? (
                    <Button size="small" onClick={onProjectAssets}>
                        {translateStudio("studioCopy.sb07c3ee0a17b")}
                    </Button>
                ) : null}
            </footer>
        </>
    );
}
