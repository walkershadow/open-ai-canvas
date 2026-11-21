import { translate as translateStudio } from "@/i18n";
// 素材库的批量操作条、空态、筛选组、详情抽屉与图片放大。

import { Button, Drawer, Tag } from "antd";
import { Box, CheckCheck, Clapperboard, Copy, Download, FileText, FileUp, Link2, Maximize2, Mic, Plus, RotateCcw, ShieldCheck, Trash2, ZoomIn, ZoomOut, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AudioPlayButton, CharacterAssetCover } from "@/components/assets/asset-rich-cover";
import { CachedResourceImage } from "@/components/cached-resource-image";
import { StatusBadge } from "@/components/ui/base/badges";
import { useCopyText } from "@/hooks/use-copy-text";
import { currentLocale, translate } from "@/i18n";
import { arkAssetStatusTone, arkCertificationBadgeKey, arkCertificationExpired, formatArkDate, type ArkLibraryProgress } from "@/lib/ark-assets";
import { cn } from "@/lib/utils";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { useThemePack } from "@/themes/use-theme-pack";
import { assetCategoryLabel } from "@/lib/asset-category";
import { formatBytes } from "@/lib/image-utils";
import { audioAverageBitrateKbps, formatAudioSampleRate, imageResolutionTierLabel, isLosslessAudioMimeType, mediaAspectRatioLabel, mediaFormatLabel, RECOMMENDED_MIN_AUDIO_SAMPLE_RATE, videoResolutionTierLabel } from "@/lib/media-spec";
import { useAudioSampleRate } from "@/hooks/use-audio-sample-rate";
import { useRef, useState } from "react";
import { resourceStorageLabel, resourceStorageLocation, resourceStorageTitle } from "@/lib/canvas/resource-storage-status";
import { type LibraryAsset, assetKindIcons } from "./asset-library-format";
import { isKnownAssetKind } from "./asset-library-cards";
import { assetDownloadLabel, assetKindLabel, assetProjectLabel, assetSizeLabel, formatAssetClock, formatAssetDateTime } from "./asset-library-format";

export function AssetsBatchBar({
    count,
    isTrash = false,
    allSelected,
    busy = false,
    pageLoading = false,
    onSelectAll,
    onClear,
    onExport,
    onRestore,
    onArchive,
    onShareTeam,
    onDelete,
}: {
    count: number;
    isTrash?: boolean;
    allSelected: boolean;
    busy?: boolean;
    pageLoading?: boolean;
    onSelectAll: () => void;
    onClear: () => void;
    onExport: () => void;
    onRestore?: () => void;
    onArchive?: () => void;
    onShareTeam?: () => void;
    onDelete: () => void;
}) {
    return (
        <div className="assets-batch-bar" role="toolbar" aria-label={translateStudio("studioCopy.s10c9416459ad")}>
            <span className="assets-batch-count">
                {translateStudio("studioCopy.s3f4ebc4aad97")}
                <strong>{count}</strong>
                {translateStudio("studioCopy.s983f7ebc47fd")}
            </span>
            <div className="assets-batch-actions">
                <Button size="small" icon={<CheckCheck className="size-3.5" />} disabled={allSelected || busy || pageLoading} onClick={onSelectAll}>
                    {translateStudio("studioCopy.s4cabaad3579b")}
                </Button>
                <Button size="small" disabled={busy} onClick={onClear}>
                    {translateStudio("studioCopy.s74966e20df2e")}
                </Button>
                {isTrash ? (
                    <>
                        <Button size="small" type="primary" disabled={!count || busy} icon={<RotateCcw className="size-3.5" />} onClick={onRestore}>
                            {translateStudio("studioCopy.sdb28b161acaf")}
                        </Button>
                        <Button size="small" danger disabled={!count || busy} icon={<Trash2 className="size-3.5" />} onClick={onDelete}>
                            {translateStudio("studioCopy.s6fbaf12ceb9d")}
                        </Button>
                    </>
                ) : (
                    <>
                        {onShareTeam ? (
                            <Button size="small" disabled={!count || busy} onClick={onShareTeam}>
                                {translateStudio("studioCopy.sfeab3c714639")}
                            </Button>
                        ) : null}
                        <Button size="small" disabled={!count || busy} icon={<Download className="size-3.5" />} onClick={onExport}>
                            {translateStudio("studioCopy.s76420433f22d")}
                        </Button>
                        <Button size="small" disabled={!count || busy} icon={<Trash2 className="size-3.5 text-amber-500" />} onClick={onArchive}>
                            {translateStudio("library.assets.archive.title")}
                        </Button>
                        <Button size="small" danger disabled={!count || busy} icon={<Trash2 className="size-3.5" />} onClick={onDelete}>
                            {translateStudio("library.picker.deletePermanently")}
                        </Button>
                    </>
                )}
            </div>
        </div>
    );
}

export const assetsEmptyBannerFrames = [
    { src: "/short-drama-styles/retro-hong-kong.jpg", caption: translateStudio("studioCopy.s48f9993f6cf7") },
    { src: "/short-drama-styles/cyberpunk-neon.jpg", caption: translateStudio("studioCopy.scdb81bcd5cea") },
    { src: "/short-drama-styles/suspense-noir.jpg", caption: translateStudio("studioCopy.s1c8bc9ef73c2") },
];

export function AssetsEmptyState({ onNew, onImport, onGoCanvas }: { onNew: () => void; onImport: () => void; onGoCanvas: () => void }) {
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    // 当前皮肤的主题包带了示意图时用主题包的。
    const frames = useThemePack()?.copy?.assetsEmptyFrames ?? assetsEmptyBannerFrames;
    return (
        <div className="assets-empty">
            <div className="assets-empty-banner" aria-hidden="true">
                {frames.map((frame, index) => (
                    <figure key={frame.caption} className={`assets-empty-banner-frame ${index === 1 ? "is-main" : index === 0 ? "is-back" : "is-front"}`}>
                        <img src={frame.src} alt="" loading="lazy" decoding="async" />
                        <span>{frame.caption}</span>
                    </figure>
                ))}
                <span className="assets-empty-banner-caption">
                    <span>
                        {brandName} {translate("studio.assetLibrary")}
                    </span>
                    {translate("studio.assetDescription")}
                </span>
            </div>
            <div className="assets-empty-cards">
                <button type="button" className="assets-empty-card" onClick={onNew}>
                    <span className="assets-empty-card-icon">
                        <Plus />
                    </span>
                    <strong>{translate("studio.newAsset")}</strong>
                    <span>{translate("studio.newAssetHelp")}</span>
                </button>
                <button type="button" className="assets-empty-card" onClick={onImport}>
                    <span className="assets-empty-card-icon">
                        <FileUp />
                    </span>
                    <strong>{translate("studio.importAssets")}</strong>
                    <span>{translate("studio.importAssetsHelp")}</span>
                </button>
                <button type="button" className="assets-empty-card" onClick={onGoCanvas}>
                    <span className="assets-empty-card-icon">
                        <Clapperboard />
                    </span>
                    <strong>{translate("studio.saveCanvas")}</strong>
                    <span>{translate("studio.saveCanvasHelp")}</span>
                </button>
            </div>
        </div>
    );
}

export function AssetFilterGroup({
    title,
    options,
    value,
    counts,
    icons,
    onChange,
    className = "",
}: {
    title: string;
    options: Array<{ label: string; value: string }>;
    value: string;
    counts: Map<string, number>;
    /** 选项图标，按 option.value 取；缺省的选项只显示文字。 */
    icons?: Partial<Record<string, LucideIcon>>;
    onChange: (value: string) => void;
    className?: string;
}) {
    return (
        <div className={`collection-filter-group ${className}`}>
            <span className="collection-filter-label">{title}</span>
            <div className="collection-filter-options">
                {options.map((option) => {
                    const active = value === option.value;
                    const Icon = icons?.[option.value];
                    return (
                        <button key={option.value} type="button" aria-pressed={active} className={`assets-filter-item ${active ? "is-active" : ""}`} onClick={() => onChange(option.value)}>
                            {Icon ? (
                                <span className="assets-filter-item-label flex items-center gap-2">
                                    <Icon aria-hidden className="size-3.5 shrink-0" />
                                    <span className="truncate">{option.label}</span>
                                </span>
                            ) : (
                                <span className="assets-filter-item-label">{option.label}</span>
                            )}
                            <span className="assets-filter-count">{counts.get(option.value) || 0}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

const CHARACTER_PROFILE_FIELDS: Array<[string, string]> = [
    ["role", translateStudio("canvasA.characterStudio.fields.role.label")],
    ["appearance", translateStudio("canvasA.characterStudio.fields.appearance.label")],
    ["physique", translateStudio("canvasA.characterStudio.fields.physique.label")],
    ["clothing", translateStudio("canvasA.characterStudio.fields.clothing.label")],
    ["personality", translateStudio("canvasA.characterStudio.fields.personality.label")],
    ["props", translateStudio("canvasA.characterStudio.fields.props.label")],
    ["consistencyPrompt", translateStudio("canvasA.characterStudio.fields.consistencyPrompt.label")],
    ["voiceLanguage", translateStudio("canvasA.characterStudio.fields.voiceLanguage.label")],
    ["voiceAge", translateStudio("studioCopy.s404a8032fa51")],
    ["voiceTimbre", translateStudio("canvasA.characterStudio.fields.voiceTimbre.label")],
];

/** 素材档案里的角色卡：立绘主视觉 + 声音试听 + 已填写的设定，只读；编辑在画布角色卡里完成。 */
function CharacterArchive({ asset }: { asset: Extract<LibraryAsset, { kind: "entity" }> }) {
    const definition = asset.data.definition;
    const aliases = Array.isArray(definition.aliases) ? definition.aliases.filter((item): item is string => typeof item === "string" && Boolean(item.trim())) : [];
    const rows = CHARACTER_PROFILE_FIELDS.map(([key, label]) => [label, typeof definition[key] === "string" ? (definition[key] as string).trim() : ""] as const).filter(([, value]) => value);
    const voiceAsset = asset.data.voiceSampleStorageKey
        ? ({
              id: `${asset.id}:voice`,
              kind: "audio",
              title: asset.data.voiceName || translateStudio("studioCopy.s1a2eb2233b92"),
              coverUrl: "",
              tags: [],
              createdAt: asset.createdAt,
              updatedAt: asset.updatedAt,
              data: { url: "", storageKey: asset.data.voiceSampleStorageKey, bytes: 0, mimeType: "audio/mpeg" },
          } satisfies Extract<LibraryAsset, { kind: "audio" }>)
        : null;
    return (
        <div className="space-y-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--r-xl)]">
                <CharacterAssetCover asset={asset} size="hero" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 px-5 pb-4">
                    <div className="text-[var(--fs-label)] font-medium uppercase tracking-[.24em] text-white/55">Character{asset.data.version ? ` · v${asset.data.version}` : ""}</div>
                    {aliases.length ? (
                        <div className="mt-1 truncate text-xs text-white/70">
                            {translateStudio("studioCopy.s28b0593eb867")}
                            {aliases.join("、")}
                        </div>
                    ) : null}
                </div>
            </div>
            <div className="flex items-center gap-3 rounded-[var(--r-lg)] bg-foreground/[.04] px-4 py-3">
                {voiceAsset ? (
                    <AudioPlayButton asset={voiceAsset} className="shrink-0" />
                ) : (
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground/[.06] text-foreground/40">
                        <Mic className="size-4" />
                    </span>
                )}
                <span className="min-w-0">
                    <span className="block text-[var(--fs-label)] text-foreground/45">{translateStudio("canvasA.characterStudio.tabVoice")}</span>
                    <span className="block truncate text-sm font-medium">{asset.data.voiceName || translateStudio("canvasA.characterStudio.noVoice")}</span>
                </span>
                <span className={`ml-auto shrink-0 text-xs ${asset.data.visualStatus === "ready" ? "text-emerald-600 dark:text-emerald-400" : "text-foreground/45"}`}>
                    {asset.data.visualStatus === "ready" ? translateStudio("canvasA.characterLibrary.visualReady") : translateStudio("canvasA.characterNode.visualPending")}
                </span>
            </div>
            {rows.length ? (
                <dl className="divide-y divide-border/60 border-y border-border/60">
                    {rows.map(([label, value]) => (
                        <div key={label} className="grid grid-cols-[84px_minmax(0,1fr)] gap-3 py-3 text-sm leading-6">
                            <dt className="text-foreground/45">{label}</dt>
                            <dd className="whitespace-pre-wrap text-foreground/85">{value}</dd>
                        </div>
                    ))}
                </dl>
            ) : (
                <p className="text-sm text-foreground/45">{translateStudio("studioCopy.sb7fb4d48f0fa")}</p>
            )}
        </div>
    );
}

export function AssetDrawer({
    asset,
    onClose,
    onCopy,
    onDownload,
    ark,
}: {
    asset: LibraryAsset | null;
    onClose: () => void;
    onCopy: (asset: LibraryAsset) => void;
    onDownload: (asset: LibraryAsset) => void;
    /** 方舟素材库已开放时传入：认证进度与提交、管理入口。 */
    ark?: { progress?: ArkLibraryProgress; onCertify: (asset: Extract<LibraryAsset, { kind: "image" }>) => void; onManage: () => void };
}) {
    const audio = asset?.kind === "audio" ? asset : null;
    const sampleRate = useAudioSampleRate(audio?.data.storageKey, audio?.data.url || "");
    const facts = asset ? assetArchiveFacts(asset, sampleRate) : [];
    const kind = asset && isKnownAssetKind(asset.kind) ? asset.kind : undefined;
    const KindIcon = asset ? (kind ? assetKindIcons[kind] : FileText) : Clapperboard;
    return (
        <Drawer className="library-drawer" title={translateStudio("studioCopy.s1d01c46e7ad1")} open={Boolean(asset)} size="large" onClose={onClose}>
            {asset ? (
                <div className="space-y-4">
                    <div className="asset-archive-header">
                        <span className="asset-archive-header-icon">
                            <KindIcon />
                        </span>
                        <div className="min-w-0">
                            <h2 className="asset-archive-title">{asset.title}</h2>
                            <p className="asset-archive-subtitle">
                                {assetCategoryLabel(asset.category)} · {formatAssetDateTime(asset.createdAt)}
                                {translateStudio("canvasA.characterLibrary.create")}
                            </p>
                        </div>
                    </div>
                    {asset.kind === "entity" && (asset.category === "environment" || asset.category === "prop") ? (
                        <div className="asset-archive-preview-note">
                            <p>{String(asset.data.definition.description || translateStudio("studioCopy.sa3ba91c19eb5"))}</p>
                            <p>{String(asset.data.definition.prompt || "")}</p>
                        </div>
                    ) : asset.kind === "entity" ? (
                        <CharacterArchive asset={asset} />
                    ) : (
                        <div className="asset-archive-preview">
                            {asset.kind === "text" ? (
                                <div className="asset-archive-preview-note">{asset.data.content}</div>
                            ) : asset.kind === "audio" ? (
                                <div className="asset-archive-audio">
                                    <audio src={asset.data.url} controls />
                                </div>
                            ) : asset.kind === "model" ? (
                                <div className="asset-archive-preview-model">
                                    <Box />
                                    <span>
                                        {asset.data.fileName} · {formatBytes(asset.data.bytes)}
                                    </span>
                                </div>
                            ) : asset.kind === "video" ? (
                                <video src={asset.data.url} controls className="asset-archive-preview-media" />
                            ) : (
                                <AssetImageZoom asset={asset} />
                            )}
                        </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {(asset.tags || []).map((tag) => (
                            <Tag key={tag} className="asset-archive-tag m-0">
                                {tag}
                            </Tag>
                        ))}
                        {asset.arkAssetId && !ark ? (
                            <Tag className="m-0" color="geekblue" title={translateStudio("studioCopy.s02deb16f1f67")}>
                                {translateStudio("studioCopy.sab6332201523")}
                                {asset.arkAssetId}
                            </Tag>
                        ) : null}
                        <StorageTag asset={asset} />
                    </div>
                    {ark && (asset.kind === "image" || asset.arkAssetId) ? <ArkArchiveSection asset={asset} progress={ark.progress} onCertify={ark.onCertify} onManage={ark.onManage} /> : null}
                    <div className="asset-archive-facts">
                        {facts.map((fact) => (
                            <div key={fact.label} className="asset-archive-fact">
                                <span className="asset-archive-fact-label">{fact.label}</span>
                                <span className="asset-archive-fact-value" title={fact.value}>
                                    {fact.value}
                                </span>
                            </div>
                        ))}
                    </div>
                    <div className="asset-archive-link">
                        <Link2 />
                        <span>{translateStudio("studioCopy.sb358d3e0aca9")}</span>
                        <strong>{assetProjectLabel(asset)}</strong>
                    </div>
                    {asset.note ? (
                        <div className="asset-archive-section">
                            <span className="asset-archive-section-title">{translateStudio("library.assets.form.note")}</span>
                            <p className="asset-archive-section-body">{asset.note}</p>
                        </div>
                    ) : null}
                    <div className="asset-archive-actions">
                        {asset.kind === "text" ? (
                            <Button type="primary" icon={<Copy className="size-4" />} onClick={() => onCopy(asset)}>
                                {translateStudio("studioCopy.sbefad318258f")}
                            </Button>
                        ) : null}
                        {asset.kind === "image" || asset.kind === "video" || asset.kind === "audio" || asset.kind === "model" ? (
                            <Button type="primary" icon={<Download className="size-4" />} onClick={() => onDownload(asset)}>
                                {assetDownloadLabel(asset)}
                            </Button>
                        ) : null}
                    </div>
                </div>
            ) : null}
        </Drawer>
    );
}

/** 素材档案里的方舟认证：已认证时列出认证类型、素材组、方舟素材 ID 与授权期限；未认证的图片可以直接提交认证。 */
function ArkArchiveSection({ asset, progress, onCertify, onManage }: { asset: LibraryAsset; progress?: ArkLibraryProgress; onCertify: (asset: Extract<LibraryAsset, { kind: "image" }>) => void; onManage: () => void }) {
    const { t } = useTranslation();
    const copyText = useCopyText();
    const certification = asset.arkCertification;
    const pending = !certification && (progress?.status === "pending_review" || progress?.status === "processing");
    const failed = !certification && (progress?.status === "rejected" || progress?.status === "failed");
    const expired = arkCertificationExpired(certification);
    return (
        <section className="asset-archive-section" aria-label={t("library.ark.detail.title")}>
            <div className="mb-3 flex items-center justify-between gap-2">
                <span className="asset-archive-section-title !mb-0 flex items-center gap-1.5">
                    <ShieldCheck aria-hidden className="size-3.5" />
                    {t("library.ark.detail.title")}
                </span>
                {certification ? (
                    <StatusBadge size="sm" tone={expired ? "warning" : "success"} label={t(arkCertificationBadgeKey(certification))} />
                ) : progress && (pending || failed) ? (
                    <StatusBadge size="sm" tone={arkAssetStatusTone(progress.status)} label={t(`library.ark.badge.${progress.status}`)} />
                ) : (
                    <StatusBadge size="sm" tone="neutral" label={t("library.ark.detail.uncertified")} />
                )}
            </div>
            {certification ? (
                <>
                    <div className="asset-archive-facts">
                        <div className="asset-archive-fact">
                            <span className="asset-archive-fact-label">{t("library.ark.detail.kind")}</span>
                            <span className="asset-archive-fact-value">{t(`library.ark.kinds.${certification.kind}`)}</span>
                        </div>
                        <div className="asset-archive-fact">
                            <span className="asset-archive-fact-label">{t("library.ark.detail.group")}</span>
                            <span className="asset-archive-fact-value" title={certification.groupName}>
                                {certification.groupName || "-"}
                            </span>
                        </div>
                        <div className="asset-archive-fact">
                            <span className="asset-archive-fact-label">{t("library.ark.detail.arkAssetId")}</span>
                            {asset.arkAssetId ? (
                                <button type="button" className="asset-archive-fact-value w-full text-left font-mono hover:text-foreground" title={asset.arkAssetId} onClick={() => copyText(asset.arkAssetId || "")}>
                                    {asset.arkAssetId}
                                </button>
                            ) : (
                                <span className="asset-archive-fact-value">-</span>
                            )}
                        </div>
                        <div className="asset-archive-fact">
                            <span className="asset-archive-fact-label">{t("library.ark.detail.expiresAt")}</span>
                            <span className={cn("asset-archive-fact-value", expired && "!text-status-warning")}>{certification.expiresAt ? formatArkDate(certification.expiresAt, currentLocale()) : t("library.ark.detail.noExpiry")}</span>
                        </div>
                    </div>
                    <p className="asset-archive-section-body mt-3">{t("library.ark.detail.hint")}</p>
                </>
            ) : (
                <div className="space-y-1">
                    {progress && (pending || failed) ? (
                        <p className="asset-archive-section-body">
                            {t("library.ark.detail.group")}：{progress.groupName}
                        </p>
                    ) : null}
                    {failed && progress?.error ? <p className="asset-archive-section-body text-status-error">{t("library.ark.detail.reason", { reason: progress.error })}</p> : null}
                    {asset.arkAssetId ? (
                        <p className="asset-archive-section-body">
                            {t("library.ark.detail.manualId")} <span className="font-mono">{asset.arkAssetId}</span>
                        </p>
                    ) : null}
                    {!progress || (!pending && !failed) ? <p className="asset-archive-section-body">{t("library.ark.detail.hint")}</p> : null}
                </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
                {!certification && !pending && asset.kind === "image" ? (
                    <Button size="small" icon={<ShieldCheck className="size-3.5" />} onClick={() => onCertify(asset)}>
                        {t("library.ark.detail.certify")}
                    </Button>
                ) : null}
                <Button size="small" type="text" onClick={onManage}>
                    {t("library.ark.detail.manage")}
                </Button>
            </div>
        </section>
    );
}

export function AssetImageZoom({ asset }: { asset: LibraryAsset & { kind: "image" } }) {
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
    const reset = () => {
        setScale(1);
        setOffset({ x: 0, y: 0 });
    };
    return (
        <div
            className="asset-zoom-viewer"
            onWheel={(event) => {
                event.preventDefault();
                setScale((value) => Math.min(4, Math.max(0.25, value * (event.deltaY < 0 ? 1.12 : 0.89))));
            }}
            onPointerDown={(event) => {
                if (scale <= 1) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
            }}
            onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag) return;
                setOffset({ x: drag.ox + event.clientX - drag.x, y: drag.oy + event.clientY - drag.y });
            }}
            onPointerUp={() => {
                dragRef.current = null;
            }}
            onPointerCancel={() => {
                dragRef.current = null;
            }}
        >
            <CachedResourceImage
                storageKey={asset.data.storageKey}
                src={asset.data.dataUrl || asset.coverUrl}
                alt={asset.title}
                eager
                decoding="async"
                className="asset-archive-preview-media asset-zoom-image"
                style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
            />
            <div className="asset-zoom-controls" data-canvas-no-zoom>
                <button type="button" title={translateStudio("canvasA.focusBar.zoomOut")} aria-label={translateStudio("canvasA.focusBar.zoomOut")} onClick={() => setScale((value) => Math.max(0.25, value / 1.25))}>
                    <ZoomOut className="size-4" />
                </button>
                <button type="button" title={translateStudio("studioCopy.sf1f7b0d81aa6")} aria-label={translateStudio("studioCopy.sf1f7b0d81aa6")} onClick={reset}>
                    {Math.round(scale * 100)}%
                </button>
                <button type="button" title={translateStudio("canvasA.focusBar.zoomIn")} aria-label={translateStudio("canvasA.focusBar.zoomIn")} onClick={() => setScale((value) => Math.min(4, value * 1.25))}>
                    <ZoomIn className="size-4" />
                </button>
                <button type="button" title={translateStudio("studioCopy.s0c23e2bf99d8")} aria-label={translateStudio("studioCopy.s0c23e2bf99d8")} onClick={() => setScale(1)}>
                    <Maximize2 className="size-4" />
                </button>
            </div>
        </div>
    );
}

export function assetArchiveFacts(asset: LibraryAsset, audioSampleRate?: number) {
    const facts: Array<{ label: string; value: string }> = [
        { label: translateStudio("studioCopy.sba40014ff496"), value: assetKindLabel(asset.kind, asset.category) },
        { label: translateStudio("studioCopy.s515559957fd3"), value: assetCategoryLabel(asset.category) },
    ];
    if (asset.kind === "image" || asset.kind === "video") {
        const tier = asset.kind === "video" ? videoResolutionTierLabel(asset.data.width, asset.data.height) : imageResolutionTierLabel(asset.data.width, asset.data.height);
        facts.push({ label: translateStudio("studioCopy.s0e22652107f5"), value: tier || translateStudio("studioCopy.s4d8c1c5b4283") });
        facts.push({ label: translateStudio("studioCopy.s9b7a0bf8b525"), value: mediaAspectRatioLabel(asset.data.width, asset.data.height) || translateStudio("studioCopy.s4d8c1c5b4283") });
        facts.push({ label: translateStudio("canvasA.assetView.size"), value: assetSizeLabel(asset.data.width, asset.data.height) });
    }
    if (asset.kind === "video" || asset.kind === "audio") {
        facts.push({ label: translateStudio("studioCopy.s04a95e0654d3"), value: formatAssetClock(asset.data.durationMs) || translateStudio("studioCopy.s4d8c1c5b4283") });
    }
    if (asset.kind === "audio") {
        const sampleRate = formatAudioSampleRate(audioSampleRate);
        // Apple 播客音频规范把 44.1 kHz 作为最低采样率；低于它的素材做配乐或成片时音质会受限。
        const belowRecommended = audioSampleRate && audioSampleRate < RECOMMENDED_MIN_AUDIO_SAMPLE_RATE;
        facts.push({ label: translateStudio("studioCopy.s0f549853799d"), value: sampleRate ? `${sampleRate}${belowRecommended ? translateStudio("studioCopy.sb260ffe4cb1e") : ""}` : translateStudio("studioCopy.s4d8c1c5b4283") });
        const bitrate = audioAverageBitrateKbps(asset.data.bytes, asset.data.durationMs);
        if (bitrate) facts.push({ label: isLosslessAudioMimeType(asset.data.mimeType) ? translateStudio("studioCopy.s6ce6d7d01620") : translateStudio("studioCopy.scff68e061a2d"), value: `${bitrate} kbps` });
    }
    if (asset.kind !== "text" && asset.kind !== "entity") {
        facts.push({ label: translateStudio("canvasA.assetView.fileSize"), value: formatBytes(asset.data.bytes) });
        facts.push({ label: translateStudio("studioCopy.s0e8b1c78c5f3"), value: mediaFormatLabel(asset.data.mimeType) || translateStudio("studioCopy.s4d8c1c5b4283") });
        facts.push({ label: translateStudio("studioCopy.sa3434acddb75"), value: resourceStorageLabel(asset.data.storageKey) });
    }
    if (asset.kind !== "entity" || asset.source) facts.push({ label: translateStudio("studioCopy.sa488e93d69cc"), value: asset.source || translateStudio("studioCopy.s97cdcdb8a9bc") });
    facts.push({ label: translateStudio("canvasA.characterLibrary.create"), value: formatAssetDateTime(asset.createdAt) });
    facts.push({ label: translateStudio("canvasA.assetView.updated"), value: formatAssetDateTime(asset.updatedAt) });
    return facts;
}

export function StorageTag({ asset }: { asset: LibraryAsset }) {
    if (asset.kind !== "image" && asset.kind !== "video" && asset.kind !== "audio" && asset.kind !== "model") return null;
    const location = resourceStorageLocation(asset.data.storageKey);
    const color = location === "oss" ? "green" : location === "local" ? "gold" : "default";
    return (
        <Tag color={color} className="m-0 text-[var(--fs-label)]" title={resourceStorageTitle(asset.data.storageKey)}>
            {resourceStorageLabel(asset.data.storageKey)}
        </Tag>
    );
}
