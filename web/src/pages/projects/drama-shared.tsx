import { translate as translateStudio } from "@/i18n";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { InputNumber } from "antd";
import { AlertTriangle } from "lucide-react";

import { CachedResourceImage } from "@/components/cached-resource-image";
import { getResourceAccess, resolveResourceAccessURL, resourceFileUrl, type ResourceAccessVariant } from "@/services/api/resources";
import type { DramaEpisodeRow, DramaEpisodeStage, DramaMediaMode, DramaMediaStatus, DramaSourceFormat, DramaVideoContinuity } from "@/services/api/drama";

export const PIPELINE_STEPS: Array<{ key: Exclude<DramaEpisodeStage, "queued" | "review" | "done">; label: string }> = [
    { key: "script", label: translateStudio("studioCopy.s0f83503407ff") },
    { key: "prompts", label: translateStudio("studioCopy.s81d1e1baad4e") },
    { key: "video", label: translateStudio("studioCopy.sc20f7618d330") },
    { key: "render", label: translateStudio("studioCopy.sd3ab65e11416") },
];

const STAGE_INDEX: Record<DramaEpisodeStage, number> = { queued: -1, script: 0, prompts: 1, review: 2, video: 2, render: 3, done: 4 };

export const STAGE_LABEL: Record<DramaEpisodeStage, string> = {
    queued: translateStudio("canvasPage.taskStatus.queued"),
    script: translateStudio("studioCopy.sa18ff7300d1c"),
    prompts: translateStudio("studioCopy.s8552841ad11a"),
    review: translateStudio("studioCopy.s7645cd9b0d2e"),
    video: translateStudio("studioCopy.s56e56614fed0"),
    render: translateStudio("studioCopy.sbb20bd429856"),
    done: translateStudio("studioCopy.sf28461bb49c8"),
};

export { DRAMA_CAST_KIND_LABEL as CAST_KIND_LABEL, DRAMA_STATUS_LABEL as STATUS_LABEL, formatDramaCredits as formatCredits } from "@/lib/drama/drama-format";

/** 段落衔接方式的文案：新建页与设置页共用。 */
export const VIDEO_CONTINUITY_LABEL: Record<DramaVideoContinuity, { title: string; detail: string }> = {
    tail_frame: { title: translateStudio("studioCopy.sa35abac9fcfe"), detail: translateStudio("studioCopy.s16a97662e482") },
    parallel: { title: translateStudio("studioCopy.s41383991254a"), detail: translateStudio("studioCopy.s41b1fad326bb") },
};

/** 生成节奏的文案：新建页与设置页共用。 */
export const MEDIA_MODE_LABEL: Record<DramaMediaMode, { title: string; detail: string }> = {
    manual: { title: translateStudio("studioCopy.s7b934953685c"), detail: translateStudio("studioCopy.sa39f59f33f77") },
    auto: { title: translateStudio("studioCopy.se3de6ccbb53f"), detail: translateStudio("studioCopy.s4b078d154e67") },
};

/** 素材类型文案：新建页、追加单集与原文编辑共用。placeholder 是粘贴框的格式提示。 */
export const SOURCE_FORMAT_LABEL: Record<DramaSourceFormat, { title: string; detail: string; placeholder: string; guide: string[] }> = {
    novel: {
        title: translateStudio("studioCopy.sbf238681c693"),
        detail: translateStudio("studioCopy.sb93c5358965e"),
        placeholder: translateStudio("studioCopy.s94644c6f1759"),
        guide: [translateStudio("studioCopy.s7f201e7a7e49"), translateStudio("studioCopy.sa57dd7cb27f7"), translateStudio("studioCopy.s1f0126788cf1")],
    },
    script: {
        title: translateStudio("studioCopy.s0f83503407ff"),
        detail: translateStudio("studioCopy.s83ec3b5facd2"),
        placeholder: translateStudio("studioCopy.sa6fe76df7589"),
        guide: [translateStudio("studioCopy.sc75cf5bfbb6b"), translateStudio("studioCopy.sff91bb41a2c3"), translateStudio("studioCopy.s5143ff9064e3")],
    },
    storyboard: {
        title: translateStudio("account.welcome.chapters.shots.label"),
        detail: translateStudio("studioCopy.s75ae58adf5f0"),
        placeholder: translateStudio("studioCopy.sedd76e10646b"),
        guide: [translateStudio("studioCopy.sf0a373eb8440"), translateStudio("studioCopy.s7a2104247d7f"), translateStudio("studioCopy.sfe3e7f60d1cd")],
    },
};

/** 每集章数：1 为每章一集；集数随章数实时换算。新建页与设置页共用。 */
export function EpisodeGroupField({ value, onChange, chapterCount, error, disabled }: { value: number; onChange: (value: number) => void; chapterCount?: number; error?: string; disabled?: boolean }) {
    return (
        <div className="drama-episode-group">
            <span>{translateStudio("studioCopy.sd8b82d5765fa")}</span>
            <InputNumber size="small" min={1} max={12} precision={0} value={value} disabled={disabled} onChange={(next) => onChange(Math.max(1, Math.min(12, Number(next) || 1)))} aria-label={translateStudio("studioCopy.s18991ca6a0aa")} />
            <span>{translateStudio("studioCopy.sc2e98e5ccfd3")}</span>
            {chapterCount ? (
                <small>
                    {translateStudio("studioCopy.s76e547a8fa54")}
                    {chapterCount}
                    {translateStudio("studioCopy.s0066fb09f554")}
                    {Math.ceil(chapterCount / value)}
                    {translateStudio("studioCopy.s5bbadd8f8c4f")}
                </small>
            ) : null}
            {error ? (
                <p className="drama-episode-group-error" role="alert">
                    <AlertTriangle className="size-3.5" aria-hidden />
                    {error}
                </p>
            ) : null}
        </div>
    );
}

export function sourceFormatOf(value: string | undefined): DramaSourceFormat {
    return value === "script" || value === "storyboard" ? value : "novel";
}

export function SourceFormatPicker({ value, onChange, disabled, row }: { value: DramaSourceFormat; onChange: (value: DramaSourceFormat) => void; disabled?: boolean; row?: boolean }) {
    return (
        <div className={`drama-media-modes ${row ? "is-row" : ""}`} role="radiogroup" aria-label={translateStudio("library.assets.page.kindFilter")}>
            {(Object.keys(SOURCE_FORMAT_LABEL) as DramaSourceFormat[]).map((format) => (
                <button key={format} type="button" role="radio" aria-checked={value === format} className="drama-media-mode" disabled={disabled} onClick={() => onChange(format)}>
                    <span className="drama-radio" />
                    <span>
                        <strong>{SOURCE_FORMAT_LABEL[format].title}</strong>
                        <span>{SOURCE_FORMAT_LABEL[format].detail}</span>
                    </span>
                </button>
            ))}
        </div>
    );
}

export type EpisodeTone = "done" | "active" | "review" | "error" | "idle" | "ready";

export function episodeTone(episode: DramaEpisodeRow): EpisodeTone {
    if (episode.error || episode.stats.failed > 0) return "error";
    if (episode.awaitingMedia) return "ready";
    if (episode.stage === "review") return "review";
    if (episode.stage === "done" && !episode.finalStale) return "done";
    if (episode.stage === "queued") return "idle";
    return "active";
}

export function episodeStatusText(episode: DramaEpisodeRow) {
    if (episode.error) return translateStudio("studioCopy.sb7e3e715f18b");
    if (episode.awaitingMedia) return translateStudio("studioCopy.s310e57904412", { p0: episode.shotCount });
    if (episode.stage === "done" && episode.finalStale) return translateStudio("studioCopy.s238cf70b4528");
    const { stats } = episode;
    switch (episode.stage) {
        case "prompts":
            return stats.segments ? translateStudio("studioCopy.sd054a235311a", { p0: stats.promptReady, p1: stats.segments }) : STAGE_LABEL.prompts;
        case "video":
            return stats.segments ? translateStudio("studioCopy.se527605e2cbf", { p0: stats.videoReady, p1: stats.segments }) : STAGE_LABEL.video;
        case "done":
            return translateStudio("studioCopy.s2b2fd520df0c", { p0: formatDuration(episode.durationMs) });
    }
    return STAGE_LABEL[episode.stage];
}

/** 每个流水线步骤的完成度：0 未开始、0-1 进行中、1 完成。 */
export function stepProgress(episode: DramaEpisodeRow, step: (typeof PIPELINE_STEPS)[number]["key"]) {
    const current = STAGE_INDEX[episode.stage];
    const index = PIPELINE_STEPS.findIndex((item) => item.key === step);
    if (episode.stage === "done" && !episode.finalStale) return 1;
    if (current > index) return 1;
    if (current < index) return 0;
    const total = Math.max(episode.stats.segments, 1);
    if (step === "prompts") return Math.max(0.08, episode.stats.promptReady / total);
    if (step === "video") return Math.max(0.08, episode.stats.videoReady / total);
    return 0.35;
}

export function StagePips({ episode, size = "sm" }: { episode: DramaEpisodeRow; size?: "sm" | "md" }) {
    const tone = episodeTone(episode);
    return (
        <span className={`drama-pips is-${size} is-${tone}`} aria-hidden>
            {PIPELINE_STEPS.map((step) => {
                const progress = stepProgress(episode, step.key);
                return (
                    <span key={step.key} className="drama-pip" title={step.label}>
                        <span className="drama-pip-fill" style={{ "--pip": progress } as CSSProperties} />
                    </span>
                );
            })}
        </span>
    );
}

export function formatDuration(ms: number) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    const minutes = Math.floor(seconds / 60);
    return minutes ? translateStudio("studioCopy.s7277f47935cb", { p0: minutes, p1: String(seconds % 60).padStart(2, "0") }) : translateStudio("studioCopy.s20ca30689361", { p0: seconds });
}

export function formatClock(ms: number) {
    const seconds = Math.max(0, ms / 1000);
    return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
}

export function formatCount(value: number) {
    if (value >= 10_000) return translateStudio("studioCopy.sdbc3674b5bf4", { p0: (value / 10_000).toFixed(value >= 100_000 ? 0 : 1) });
    return value.toLocaleString("zh-CN");
}

export function aspectRatioValue(aspect: string) {
    const [width, height] = aspect.split(":").map(Number);
    return width && height ? `${width} / ${height}` : "9 / 16";
}

export function resourceUrl(id?: string) {
    return id ? resourceFileUrl(id) : "";
}

/** 加载失败后的自动重试间隔：访问地址过期、缩略图尚未生成或解码排队超时多是暂时的。 */
const THUMB_RETRY_DELAYS_MS = [1500, 5000];

/**
 * 资源缩略图。加载失败会自动重试两次，之后显示 failed（缺省为 fallback）；
 * loading 是加载中的占位（缺省为 fallback）。
 */
export function MediaThumb({ resourceId, alt, className, fallback, loading, failed }: { resourceId?: string; alt: string; className?: string; fallback?: ReactNode; loading?: ReactNode; failed?: ReactNode }) {
    const [retry, setRetry] = useState({ resourceId, attempt: 0 });
    const attempt = retry.resourceId === resourceId ? retry.attempt : 0;
    if (!resourceId) return <>{fallback ?? null}</>;
    const pending = loading ?? fallback ?? null;
    const delay = THUMB_RETRY_DELAYS_MS[attempt];
    const failure =
        delay === undefined ? (
            (failed ?? fallback ?? null)
        ) : (
            <ThumbRetry delayMs={delay} onRetry={() => setRetry({ resourceId, attempt: attempt + 1 })}>
                {pending}
            </ThumbRetry>
        );
    return <CachedResourceImage key={`${resourceId}:${attempt}`} storageKey={`resource:${resourceId}`} alt={alt} className={className} variant="thumbnail" fallback={failure} loadingFallback={pending} draggable={false} />;
}

function ThumbRetry({ delayMs, onRetry, children }: { delayMs: number; onRetry: () => void; children: ReactNode }) {
    const [handler] = useState(() => onRetry);
    useEffect(() => {
        const timer = window.setTimeout(handler, delayMs);
        return () => window.clearTimeout(timer);
    }, [delayMs, handler]);
    return <>{children}</>;
}

export function mediaBusy(status: DramaMediaStatus) {
    return status === "queued" || status === "running";
}

export function parseList(raw: string | undefined): string[] {
    try {
        const value: unknown = JSON.parse(raw || "[]");
        return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    } catch {
        return [];
    }
}

/** 把 SRT 转成浏览器 <track> 需要的 WebVTT。 */
export function srtToVtt(srt: string) {
    return `WEBVTT\n\n${srt.replace(/\r/g, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
}

/** 解析资源的授权播放地址；视频优先使用浏览器兼容的播放副本。 */
export function useResourceMediaUrl(resourceId: string | undefined, variant: ResourceAccessVariant = "original") {
    const [url, setUrl] = useState("");
    useEffect(() => {
        setUrl("");
        if (!resourceId) return;
        let active = true;
        void getResourceAccess(`resource:${resourceId}`, "display", variant)
            .catch(() => getResourceAccess(`resource:${resourceId}`, "display", "original"))
            .then((access) => {
                if (active) setUrl(resolveResourceAccessURL(access.url));
            })
            .catch(() => {
                if (active) setUrl(resourceUrl(resourceId));
            });
        return () => {
            active = false;
        };
    }, [resourceId, variant]);
    return url;
}

export async function downloadResource(resourceId: string, fileName: string) {
    const access = await getResourceAccess(`resource:${resourceId}`, "download", "original", fileName);
    const anchor = document.createElement("a");
    anchor.href = resolveResourceAccessURL(access.url);
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
}

export function downloadText(content: string, fileName: string, mime = "text/plain") {
    const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
