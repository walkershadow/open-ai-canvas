import { translate as translateStudio } from "@/i18n";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Input } from "antd";
import { AlertCircle, ArrowUpRight, Box, Check, ChevronDown, Clapperboard, Image, MapPin, Search, UsersRound, ZoomIn } from "lucide-react";

import { CanvasImagePreview } from "@/components/canvas/canvas-image-preview";
import { WorkspaceErrorState, WorkspaceLoadingState, WorkspaceNoResultsState, WorkspaceState } from "@/components/layout/workspace-state";
import { buildDramaAssetUsage, type DramaAssetUsage, type DramaAssetUsageKind, type DramaShotAssetUsage } from "@/lib/drama/asset-usage";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import { getDramaEpisode, type DramaCast, type DramaEpisodeRow } from "@/services/api/drama";
import { formatDuration, MediaThumb } from "../drama-shared";
import "./asset-kind.css";
import "./project-asset-audit.css";

const KINDS = ["character", "scene", "prop", "image"] as const;
const KIND_LABEL: Record<DramaAssetUsageKind, string> = {
    character: translateStudio("studioCopy.sc47b54e84e79"),
    scene: translateStudio("studioCopy.s904dd029c768"),
    prop: translateStudio("studioCopy.s7483f8ec95d8"),
    image: translateStudio("studioCopy.s71611d5143d4"),
};
const KIND_ICON = { character: UsersRound, scene: MapPin, prop: Box, image: Image };
const ISSUE_LABEL = {
    "missing-asset": translateStudio("studioCopy.s096099aa1fbc"),
    "missing-image": translateStudio("studioCopy.seb07aa536594"),
    "not-selected": translateStudio("studioCopy.s3ca015eee685"),
    "not-sent": translateStudio("studioCopy.s92159c6fa784"),
};

export type ProjectAssetAuditProps = {
    projectId: string;
    episodes: DramaEpisodeRow[];
    cast: DramaCast[];
    activeEpisodeId?: string;
    onOpenCast: (id: string) => void;
    onOpenSegment: (episodeId: string, index: number) => void;
};

function AuditAsset({ asset, onOpenCast, onPreview }: { asset: DramaAssetUsage; onOpenCast: (id: string) => void; onPreview: (asset: DramaAssetUsage) => void }) {
    const Icon = KIND_ICON[asset.kind];
    return (
        <article className="drama-audit-asset">
            <button type="button" className="drama-audit-asset-media" disabled={!asset.resourceId} aria-label={translateStudio("studioCopy.s08bba54cbca4", { p0: asset.name })} onClick={() => onPreview(asset)}>
                <MediaThumb resourceId={asset.resourceId} alt={asset.name} fallback={<Icon className="size-6" />} />
                {asset.resourceId ? <ZoomIn className="drama-audit-zoom size-4" aria-hidden /> : null}
            </button>
            <div className="drama-audit-asset-body">
                <div className="drama-audit-asset-title">
                    <strong title={asset.name}>{asset.name}</strong>
                    {asset.castId ? <Button type="text" size="small" icon={<ArrowUpRight className="size-3.5" />} aria-label={translateStudio("studioCopy.s50dab2218e0e", { p0: asset.name })} onClick={() => onOpenCast(asset.castId!)} /> : null}
                </div>
                <span className="drama-audit-asset-meta">
                    <span className="drama-asset-kind" data-asset-kind={asset.kind}>
                        <Icon className="size-3" />
                        {KIND_LABEL[asset.kind]}
                    </span>
                    {asset.reference?.label ? <span>{asset.reference.label}</span> : null}
                </span>
                <span className={`drama-audit-asset-state ${asset.issue ? "has-issue" : ""}`}>
                    {asset.issue ? <AlertCircle className="size-3.5" /> : <Check className="size-3.5" />}
                    {asset.issue ? ISSUE_LABEL[asset.issue] : translateStudio("studioCopy.sc795a4afad6f")}
                </span>
                <small>{asset.shotIds.length ? translateStudio("studioCopy.sc78993a4cc1a", { p0: asset.shotIds.length }) : translateStudio("studioCopy.s10c02e4c31d3")}</small>
            </div>
        </article>
    );
}

function AuditShots({ shots, onOpenCast }: { shots: DramaShotAssetUsage[]; onOpenCast: (id: string) => void }) {
    return (
        <div className="drama-audit-shots">
            {shots.map(({ shot, assets }) => (
                <div className="drama-audit-shot" key={shot.id}>
                    <span className="drama-audit-shot-number">
                        {translateStudio("studioCopy.sbec5dd6e9068")}
                        {shot.position + 1}
                    </span>
                    <div className="drama-audit-shot-description">
                        <p>{shot.action || shot.sourceQuote || shot.scene || translateStudio("studioCopy.sb11ca6cb4e88")}</p>
                        <span>{[shot.shotSize, shot.camera, shot.durationMs ? formatDuration(shot.durationMs) : ""].filter(Boolean).join(" · ")}</span>
                    </div>
                    <div className="drama-audit-shot-assets">
                        {assets.map((asset) => {
                            const Icon = KIND_ICON[asset.kind];
                            return (
                                <button
                                    type="button"
                                    className="drama-asset-kind"
                                    data-asset-kind={asset.kind}
                                    key={asset.key}
                                    disabled={!asset.castId}
                                    title={asset.issue ? `${asset.name} · ${ISSUE_LABEL[asset.issue]}` : asset.name}
                                    onClick={() => asset.castId && onOpenCast(asset.castId)}
                                >
                                    <Icon className="size-3" />
                                    {asset.name}
                                    {asset.issue ? <AlertCircle className="size-3" aria-label={ISSUE_LABEL[asset.issue]} /> : null}
                                </button>
                            );
                        })}
                        {!assets.length ? <span className="drama-audit-note">{translateStudio("studioCopy.s2e0627dcd940")}</span> : null}
                    </div>
                </div>
            ))}
        </div>
    );
}

export function ProjectAssetAudit({ projectId, episodes, cast, activeEpisodeId, onOpenCast, onOpenSegment }: ProjectAssetAuditProps) {
    const [selectedId, setSelectedId] = useState(activeEpisodeId || "");
    const [kind, setKind] = useState<DramaAssetUsageKind | "all">("all");
    const [search, setSearch] = useState("");
    const [issuesOnly, setIssuesOnly] = useState(false);
    const [preview, setPreview] = useState<DramaAssetUsage>();
    const searchTerm = useDeferredValue(search.trim().toLocaleLowerCase());
    useEffect(() => setSelectedId(activeEpisodeId || ""), [projectId, activeEpisodeId]);
    const selected = episodes.find((episode) => episode.id === selectedId) || episodes.find((episode) => episode.id === activeEpisodeId) || episodes[0];
    const episodeId = selected?.id || "";
    const query = useQuery({
        queryKey: dramaKeys.episode(projectId, episodeId),
        queryFn: ({ signal }) => getDramaEpisode(projectId, episodeId, signal),
        enabled: Boolean(projectId && episodeId),
        refetchInterval: selected && ["script", "prompts", "video", "render"].includes(selected.stage) ? 4_000 : false,
    });
    const detail = query.data?.episode.id === episodeId ? query.data : undefined;
    const usage = useMemo(() => (detail ? buildDramaAssetUsage(detail, cast) : undefined), [detail, cast]);
    const matches = (asset: DramaAssetUsage) => (kind === "all" || asset.kind === kind) && (!issuesOnly || Boolean(asset.issue)) && (!searchTerm || asset.name.toLocaleLowerCase().includes(searchTerm));
    const filteredSegments = usage?.segments
        .map((entry) => ({ ...entry, visibleAssets: entry.assets.filter(matches).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)) }))
        .filter((entry) => entry.visibleAssets.length || (!entry.assets.length && kind === "all" && !issuesOnly && !searchTerm));
    const resetFilters = () => {
        setSearch("");
        setKind("all");
        setIssuesOnly(false);
    };
    return (
        <section className="drama-asset-audit" aria-label={translateStudio("studioCopy.s6b3216409e88")}>
            <div className="drama-audit-intro">
                <div>
                    <h2>{translateStudio("studioCopy.s457a57322742")}</h2>
                    <p>{translateStudio("studioCopy.s97f2a5837521")}</p>
                </div>
                <span className="drama-audit-note">
                    {translateStudio("studioCopy.s8cb41991e642")}
                    {episodes.length}
                    {translateStudio("studioCopy.s5bbadd8f8c4f")}
                </span>
            </div>
            <nav className="drama-audit-episodes thin-scrollbar" aria-label={translateStudio("studioCopy.s7a41e383464e")}>
                {episodes.map((episode) => (
                    <button
                        type="button"
                        key={episode.id}
                        className="drama-audit-episode"
                        aria-pressed={episode.id === episodeId}
                        onClick={() => {
                            setSelectedId(episode.id);
                            setPreview(undefined);
                        }}
                    >
                        <span>
                            {translateStudio("studioCopy.saf50a0fe2a50")}
                            {episode.number}
                            {translateStudio("studioCopy.s5bbadd8f8c4f")}
                        </span>
                        <strong>{episode.title || translateStudio("studioCopy.s67bee6acfc3c")}</strong>
                        <small>
                            {episode.shotCount}
                            {translateStudio("studioCopy.s2764fa904bc2")}
                            {episode.id === episodeId ? translateStudio("studioCopy.sfe88c05a10af") : translateStudio("studioCopy.sed2a5699360f")}
                        </small>
                    </button>
                ))}
            </nav>
            {!episodes.length ? (
                <WorkspaceState compact title={translateStudio("studioCopy.s0409770f9f5f")} description={translateStudio("studioCopy.s93cbbf517eb3")} />
            ) : query.isError && !detail ? (
                <WorkspaceErrorState compact title={translateStudio("studioCopy.s266cc59df2d8")} description={query.error instanceof Error ? query.error.message : translateStudio("studioCopy.sf4c858012d45")} onRetry={() => void query.refetch()} />
            ) : !usage || !detail ? (
                <WorkspaceLoadingState label={translateStudio("studioCopy.s00bb4994e992", { p0: selected?.number })} detail={translateStudio("studioCopy.s41aa87c9545b")} />
            ) : (
                <>
                    <div className="drama-audit-toolbar">
                        <Input
                            aria-label={translateStudio("studioCopy.s83dea871b692")}
                            placeholder={translateStudio("studioCopy.s83dea871b692")}
                            prefix={<Search className="size-4" />}
                            value={search}
                            allowClear
                            onChange={(event) => setSearch(event.target.value)}
                        />
                        <div className="drama-audit-filters" role="group" aria-label={translateStudio("studioCopy.s0cb05c0d0234")}>
                            {(["all", ...KINDS] as const).map((value) => (
                                <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
                                    {value === "all" ? translateStudio("studioCopy.s5c55a67935af") : KIND_LABEL[value]}
                                    <span>{value === "all" ? usage.assetCount : usage.counts[value]}</span>
                                </button>
                            ))}
                        </div>
                        <Button aria-pressed={issuesOnly} icon={<AlertCircle className="size-4" />} onClick={() => setIssuesOnly(!issuesOnly)}>
                            {translateStudio("studioCopy.s646ca0b7279b")}
                        </Button>
                    </div>
                    <div className="drama-audit-content thin-scrollbar" aria-busy={query.isFetching}>
                        {query.isError ? (
                            <div className="drama-audit-notice" role="alert">
                                <AlertCircle className="size-4" />
                                <span>{translateStudio("studioCopy.se89f0a6c2f1d")}</span>
                                <Button size="small" onClick={() => void query.refetch()}>
                                    {translateStudio("studioCopy.sb8784c8dd563")}
                                </Button>
                            </div>
                        ) : null}
                        {usage.warnings.length ? (
                            <div className="drama-audit-notice" role="alert">
                                <AlertCircle className="size-4" />
                                <div>
                                    {usage.warnings.map((warning) => (
                                        <p key={warning}>{warning}</p>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                        <p className="drama-audit-note">{translateStudio("studioCopy.scc49c7f28324")}</p>
                        {filteredSegments?.map(({ segment, shots, visibleAssets, issueCount }) => (
                            <section className="drama-audit-segment" key={segment.id} aria-label={translateStudio("studioCopy.s9ce90fa53710", { p0: segment.index + 1 })}>
                                <header className="drama-audit-segment-head">
                                    <span className="drama-audit-segment-index">{String(segment.index + 1).padStart(2, "0")}</span>
                                    <div className="drama-audit-segment-heading">
                                        <h3>{segment.title || translateStudio("studioCopy.sfd3c19b92e94", { p0: segment.index + 1 })}</h3>
                                        <span>
                                            {shots.length}
                                            {translateStudio("studioCopy.s8a459068ffbb")}
                                            {formatDuration(segment.durationMs)}
                                            {issueCount ? translateStudio("studioCopy.s5fe535ae7389", { p0: issueCount }) : ""}
                                        </span>
                                    </div>
                                    <Button icon={<ArrowUpRight className="size-4" />} onClick={() => onOpenSegment(episodeId, segment.index)}>
                                        {translateStudio("studioCopy.sfc41a20df760")}
                                    </Button>
                                </header>
                                {visibleAssets.length ? (
                                    <div className="drama-audit-assets">
                                        {visibleAssets.map((asset) => (
                                            <AuditAsset key={asset.key} asset={asset} onOpenCast={onOpenCast} onPreview={setPreview} />
                                        ))}
                                    </div>
                                ) : (
                                    <p className="drama-audit-note">{translateStudio("studioCopy.s6e9f4dc5e932")}</p>
                                )}
                                {shots.length ? (
                                    <details className="drama-audit-shot-details">
                                        <summary>
                                            <Clapperboard className="size-4" />
                                            {translateStudio("studioCopy.sdb8db0530432")}
                                            {shots.length}
                                            {translateStudio("studioCopy.s69028aef88d9")}
                                            <ChevronDown className="size-4" />
                                        </summary>
                                        <AuditShots shots={shots} onOpenCast={onOpenCast} />
                                    </details>
                                ) : null}
                            </section>
                        ))}
                        {usage.unassignedShots.length ? (
                            <section className="drama-audit-segment">
                                <header className="drama-audit-segment-head">
                                    <AlertCircle className="size-4" />
                                    <div className="drama-audit-segment-heading">
                                        <h3>
                                            {usage.unassignedShots.length}
                                            {translateStudio("studioCopy.s3b7cd1ef271c")}
                                        </h3>
                                        <span>{translateStudio("studioCopy.s5fa64ffa4a22")}</span>
                                    </div>
                                </header>
                                <AuditShots shots={usage.unassignedShots} onOpenCast={onOpenCast} />
                            </section>
                        ) : null}
                        {!filteredSegments?.length && !usage.unassignedShots.length ? (
                            detail.segments.length ? (
                                <WorkspaceNoResultsState compact query={search || undefined} title={translateStudio("studioCopy.s01af98df1795")} onClear={resetFilters} />
                            ) : (
                                <WorkspaceState compact title={translateStudio("studioCopy.s824d23d274c5")} description={translateStudio("studioCopy.saae171d167e6")} />
                            )
                        ) : null}
                    </div>
                </>
            )}
            {preview?.resourceId ? <CanvasImagePreview storageKey={`resource:${preview.resourceId}`} alt={preview.name} onClose={() => setPreview(undefined)} /> : null}
        </section>
    );
}
