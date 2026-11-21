import { translate as translateStudio } from "@/i18n";
import { useRef, useState } from "react";
import { App, Button } from "antd";
import { Clapperboard, Download, Film } from "lucide-react";

import type { DramaEpisodeDetail } from "@/services/api/drama";

import { aspectRatioValue, downloadResource, formatDuration, MediaThumb, STAGE_LABEL, useResourceMediaUrl } from "../drama-shared";
import { JianyingDraftModal } from "./asset-transfer";
import { secondsLabel } from "./segment-parts";

/** 成片：各剧情段视频按顺序拼接，保留视频模型生成的对白与音效。片段条可跳到对应段并打开该段详情。 */
export function FinalView({
    projectId,
    title,
    detail,
    aspectRatio,
    onOpenSegment,
    onCompose,
    composing,
}: {
    projectId: string;
    title: string;
    detail: DramaEpisodeDetail;
    aspectRatio: string;
    onOpenSegment: (index: number) => void;
    /** 手动重新合成成品（按实测时长拼接）。 */
    onCompose: () => void;
    composing: boolean;
}) {
    const { episode } = detail;
    const segments = [...detail.segments].sort((left, right) => left.index - right.index);
    const { message } = App.useApp();
    const [exportingDraft, setExportingDraft] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null);
    const url = useResourceMediaUrl(episode.finalResourceId, "playback");
    const available = segments.filter((segment) => segment.videoResourceId && (segment.videoStatus === "ready" || segment.videoStatus === "stale"));
    const missing = segments.length - available.length;
    const stale = available.filter((segment) => segment.videoStatus === "stale").length;
    const rendering = detail.composeJob?.status === "queued" || detail.composeJob?.status === "running" || detail.jobs.some((job) => job.kind === "render" && job.status === "running");
    const composeBusy = composing || rendering;
    const starts: number[] = [];
    segments.reduce((cursor, segment) => {
        starts.push(cursor);
        return cursor + (segment.videoSeconds || segment.request.seconds || segment.durationMs / 1000);
    }, 0);
    const download = () => {
        if (!episode.finalResourceId) return;
        void downloadResource(episode.finalResourceId, translateStudio("studioCopy.s317d5e412067", { p0: title, p1: episode.number })).catch((error) =>
            message.error(error instanceof Error ? error.message : translateStudio("library.assets.downloadFailed")),
        );
    };
    return (
        <div className="drama-finalv">
            <div className="drama-finalv-stage">
                <div className="drama-finalv-player" style={{ aspectRatio: aspectRatioValue(aspectRatio) }}>
                    {url ? (
                        <video ref={videoRef} key={url} src={url} controls playsInline />
                    ) : (
                        <div className="drama-finalv-empty">
                            <Film className="size-6" aria-hidden />
                            <span>
                                {STAGE_LABEL[episode.stage]} · {rendering ? translateStudio("studioCopy.s62e4b6441564") : translateStudio("studioCopy.s7a381d9cec18")}
                            </span>
                        </div>
                    )}
                </div>
                <div className="drama-filmstrip thin-scrollbar">
                    {segments.map((segment, position) => (
                        <button
                            key={segment.id || segment.index}
                            type="button"
                            className="drama-filmstrip-item"
                            title={segment.title}
                            onClick={() => {
                                if (videoRef.current && !episode.finalStale) videoRef.current.currentTime = starts[position];
                                onOpenSegment(segment.index);
                            }}
                        >
                            <MediaThumb resourceId={segment.tailFrameResourceId} alt={segment.title} fallback={<span className="drama-filmstrip-empty" />} />
                            <span>
                                {translateStudio("studioCopy.saf50a0fe2a50")}
                                {segment.index + 1}
                                {translateStudio("studioCopy.s5061056bb842")}
                                {secondsLabel(segment.durationMs)}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
            <aside className="drama-finalv-side">
                <h2>
                    {translateStudio("studioCopy.saf50a0fe2a50")}
                    {episode.number}
                    {translateStudio("studioCopy.s09d680a34617")}
                    {episode.title}
                </h2>
                <p>
                    {formatDuration(episode.durationMs)} · {segments.length}
                    {translateStudio("studioCopy.s563dcc5b9079")}
                </p>
                {episode.finalResourceId && episode.finalStale ? (
                    <p className="drama-finalv-stale" role="status">
                        {translateStudio("studioCopy.sd757a1d8a56a")}
                    </p>
                ) : null}
                {available.length === 0 ? (
                    <p className="drama-editor-note">{translateStudio("studioCopy.s40daf2c3452f")}</p>
                ) : missing || stale ? (
                    <p className="drama-finalv-stale" role="status">
                        {translateStudio("studioCopy.s487e5bf66bca")}
                        {available.length}/{segments.length}
                        {translateStudio("studioCopy.sc24939ad7105")}
                        {missing > 0 && translateStudio("studioCopy.s4a37797ca94f", { p0: missing })}
                        {stale > 0 && translateStudio("studioCopy.s7a9db507d2c1", { p0: stale })}
                    </p>
                ) : null}
                {detail.composeJob?.status === "failed" && !rendering ? (
                    <p role="alert">
                        {translateStudio("studioCopy.s8389c09ae95f")}
                        {detail.composeJob.error}
                    </p>
                ) : null}
                <Button
                    type="primary"
                    icon={<Film className="size-4" />}
                    disabled={!available.length || composeBusy}
                    loading={composeBusy}
                    onClick={onCompose}
                    title={available.length ? translateStudio("studioCopy.sf043caaabc9c") : translateStudio("studioCopy.sa4da51564678")}
                >
                    {translateStudio("studioCopy.sa2b6fde16acf")}
                </Button>
                <Button icon={<Download className="size-4" />} disabled={!episode.finalResourceId} onClick={download}>
                    {translateStudio("studioCopy.sa926ee400ac9")}
                </Button>
                <Button icon={<Clapperboard className="size-4" />} disabled={!segments.length} onClick={() => setExportingDraft(true)} title={translateStudio("studioCopy.s45167bc7298c")}>
                    {translateStudio("studioCopy.s5f1161330523")}
                </Button>
                {available.length ? (
                    <p className="drama-editor-note">
                        {translateStudio("canvasB.mediaVersion.current")}
                        {available.length}/{segments.length}
                        {translateStudio("studioCopy.s3a3ac8e5759e")}
                    </p>
                ) : null}
            </aside>
            {exportingDraft ? <JianyingDraftModal open projectId={projectId} episodeId={episode.id} episodeLabel={translateStudio("studioCopy.s0b19929d3fd2", { p0: episode.number })} onClose={() => setExportingDraft(false)} /> : null}
        </div>
    );
}
