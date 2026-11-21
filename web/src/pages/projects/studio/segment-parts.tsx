import { translate as translateStudio } from "@/i18n";
import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { AlertCircle, Check, Film, Loader2 } from "lucide-react";

import type { DramaCast, DramaSegment } from "@/services/api/drama";

import { aspectRatioValue, CAST_KIND_LABEL, mediaBusy, MediaThumb, useResourceMediaUrl } from "../drama-shared";

// 剧情段的共用展示：状态、视频、生成依据（首帧 + 参考图）。分镜卡片与镜头弹窗共用，保证两处说法一致。

export function secondsLabel(ms: number) {
    const seconds = Math.round(ms / 100) / 10;
    return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}

export type SegmentTone = "idle" | "busy" | "ready" | "stale" | "failed" | "blocked";

/** 等待原因的短标签：取冒号或括号前的部分，完整原因放在提示里。 */
export function videoWaitLabel(wait: string) {
    return wait.split(/[：（]/)[0] || wait;
}

/** 剧情段当前处于哪一步，以及用户下一步该做什么。detail 是需要悬停查看的完整原因。 */
export function segmentState(segment: DramaSegment): { tone: SegmentTone; label: string; detail?: string } {
    if (segment.promptStatus === "review") return { tone: "blocked", label: translateStudio("studioCopy.s7f018d818d4a"), detail: segment.promptError };
    if (segment.promptStatus === "conflict") return { tone: "blocked", label: translateStudio("studioCopy.sf16f1c0fc6a2"), detail: segment.promptError };
    const writing = segment.promptStatus === "queued" || segment.promptStatus === "running";
    if (segment.promptStatus === "failed") return { tone: "failed", label: translateStudio("studioCopy.sacb842c81dcd") };
    // 视频已入库但尾帧等后处理失败：视频本身可看，重试只重新处理已有视频。
    if (segment.videoStatus === "failed") return segment.videoReprocessable ? { tone: "failed", label: translateStudio("studioCopy.s108210bde450") } : { tone: "failed", label: translateStudio("studioCopy.s5a586025ef2c") };
    // 撰写作业已排队但还没提交（同时生成数或账号上限已满）：显示真实原因，不冒充“撰写中”。
    if (writing && segment.promptJob?.status === "queued" && segment.promptJob.wait) return { tone: "blocked", label: videoWaitLabel(segment.promptJob.wait), detail: segment.promptJob.wait };
    if (writing) return { tone: "busy", label: translateStudio("studioCopy.s0020ef4d317f") };
    if (segment.promptStatus === "none") return { tone: "idle", label: translateStudio("studioCopy.sf259aa90365d") };
    if (segment.promptStatus === "stale" && !segment.custom) return { tone: "stale", label: translateStudio("studioCopy.s7eec6956aa63") };
    // 已请求但调度还没提交：显示真实的等待原因，不冒充“生成中”。
    if (segment.videoStatus === "queued" && segment.videoWait) return { tone: "blocked", label: videoWaitLabel(segment.videoWait), detail: segment.videoWait };
    if (segment.videoStatus === "queued" && segment.videoJob?.status !== "running") return { tone: "busy", label: translateStudio("studioCopy.sd177cae78392") };
    if (mediaBusy(segment.videoStatus)) {
        if (segment.request.firstFramePending) return { tone: "blocked", label: translateStudio("studioCopy.s0f8378c4c097") };
        // 按班次出片的渠道会先候车，显示上游给出的真实阶段，而不是笼统的“生成中”。
        const stage = segment.videoJob?.status === "running" ? segment.videoJob.providerStage : undefined;
        return stage ? { tone: "busy", label: stage, detail: translateStudio("studioCopy.s24222774d9f1", { p0: stage }) } : { tone: "busy", label: translateStudio("studioCopy.sdf61a179a43a") };
    }
    if (segment.videoStatus === "ready") return { tone: "ready", label: translateStudio("create.status.videoGenerated") };
    if (segment.videoStatus === "stale") return { tone: "stale", label: translateStudio("studioCopy.sa28f9121bb32") };
    return { tone: "idle", label: translateStudio("studioCopy.s87270f509ad6") };
}

export function promptReady(segment: DramaSegment) {
    return segment.promptStatus === "ready" || (segment.promptStatus === "stale" && segment.custom);
}

export function SegmentStatus({ segment }: { segment: DramaSegment }) {
    const state = segmentState(segment);
    return (
        <span className={`drama-sg-status is-${state.tone}`} title={state.detail}>
            {state.tone === "busy" ? (
                <Loader2 className="size-3 animate-spin" aria-hidden />
            ) : state.tone === "failed" ? (
                <AlertCircle className="size-3" aria-hidden />
            ) : state.tone === "ready" ? (
                <Check className="size-3" aria-hidden />
            ) : (
                <i aria-hidden />
            )}
            {state.label}
        </span>
    );
}

export function SegmentVideo({ segment, aspectRatio, className = "", previewResourceId }: { segment: DramaSegment; aspectRatio: string; className?: string; previewResourceId?: string }) {
    const viewable = segment.videoStatus === "ready" || segment.videoStatus === "stale" || segment.videoStatus === "failed";
    const resourceId = previewResourceId || (viewable ? segment.videoResourceId : undefined);
    const url = useResourceMediaUrl(resourceId, "playback");
    const state = segmentState(segment);
    return (
        <div className={`drama-sg-video ${className}${previewResourceId ? " is-preview" : ""}`} style={{ aspectRatio: aspectRatioValue(aspectRatio) }}>
            {url ? (
                <video key={url} src={url} controls playsInline preload="metadata" />
            ) : (
                <span className={`drama-sg-video-empty ${state.tone === "busy" ? "is-busy" : ""}`}>
                    <Film className="size-5" aria-hidden />
                    <span>{state.label}</span>
                    <small>
                        {secondsLabel(segment.durationMs)}
                        {translateStudio("studioCopy.sdd95af8ef103")}
                    </small>
                </span>
            )}
        </div>
    );
}

/**
 * 生成依据：首帧（第 2 段起是上一段视频的最后一帧）和随请求发送的参考图。
 * 参考图编号与提示词里的“参考图N”一致；未附图的设定说明原因。
 */
/** 参考图未随请求发送的原因；与后端 prepareDramaSegment 的判断一致。 */
export function referenceMissingReason(segment: DramaSegment, cast: DramaCast | undefined, resourceId?: string) {
    if (cast?.imageStatus === "failed") return translateStudio("studioCopy.s97a3666c8b9c");
    if (mediaBusy(cast?.imageStatus || "")) return translateStudio("studioCopy.s8ffe34dc84c3");
    if (cast ? !cast.imageResourceId || cast.imageStatus !== "ready" : !resourceId) return translateStudio("studioCopy.s17abef22808c");
    // 生成方式未确定：视频模型不可用或时长超限，本段暂不能生成，原因见本段提示。
    if (!segment.request.operation) return translateStudio("studioCopy.s5df9c07c81b0");
    if (segment.request.operation === "text_to_video") return translateStudio("studioCopy.sd5bc9fd41080");
    return segment.request.referenceLimited ? translateStudio("studioCopy.se43b95daeff3") : translateStudio("studioCopy.sd94cf8bfaf25");
}

export function SegmentInputs({ segment, castById, compact = false, frameOnly = false, onOpenCast }: { segment: DramaSegment; castById: Map<string, DramaCast>; compact?: boolean; frameOnly?: boolean; onOpenCast?: (id: string) => void }) {
    const { request } = segment;
    const first = segment.index === 0 && !request.firstFrameResourceId && !request.firstFramePending;
    const frameLabel = request.tailFrameAsReference ? translateStudio("studioCopy.seaff87f1167e") : translateStudio("canvasC.videoPromptTools.startFrame");
    return (
        <div className={`drama-sg-inputs ${compact ? "is-compact" : ""}`}>
            <Tooltip
                title={`${frameLabel}：${first ? translateStudio("studioCopy.sb49ab8abf92f") : request.firstFrameResourceId ? translateStudio("studioCopy.s7ec2327e86bc", { p0: segment.index }) : translateStudio("studioCopy.se1ac31325ba3", { p0: segment.index })}`}
                mouseEnterDelay={0.3}
            >
                <div className="drama-sg-input is-frame">
                    <span className="drama-sg-thumb is-frame">
                        {request.firstFrameResourceId ? (
                            <MediaThumb resourceId={request.firstFrameResourceId} alt={translateStudio("studioCopy.s64e647790eec")} />
                        ) : (
                            <span className="drama-sg-thumb-empty">{first ? translateStudio("studioCopy.sfd0d4b7258c2") : translateStudio("studioCopy.s251bc40e7027")}</span>
                        )}
                        <em>{frameLabel}</em>
                    </span>
                    {compact ? null : (
                        <span className="drama-sg-input-text">
                            <b>{frameLabel}</b>
                            <small>
                                {first ? translateStudio("studioCopy.sa6b5c993a5d1") : request.firstFrameResourceId ? translateStudio("studioCopy.sf425109742d5", { p0: segment.index }) : translateStudio("studioCopy.s103b50d774e9", { p0: segment.index })}
                            </small>
                        </span>
                    )}
                </div>
            </Tooltip>
            {(frameOnly ? [] : request.references).map((ref) => {
                const cast = castById.get(ref.castId);
                const reason = ref.sent ? "" : referenceMissingReason(segment, cast, ref.resourceId);
                const body = (
                    <>
                        <span className={`drama-sg-thumb is-wide ${ref.sent ? "" : "is-missing"}`}>
                            {ref.resourceId || cast?.imageResourceId ? <MediaThumb resourceId={ref.resourceId || cast!.imageResourceId!} alt={ref.name} /> : <span className="drama-sg-thumb-empty">{CAST_KIND_LABEL[ref.kind]}</span>}
                            <em>{ref.label.replace(translateStudio("canvasPage.connection.referenceImage"), translateStudio("studioCopy.s8013578e5e87"))}</em>
                        </span>
                        {compact ? null : (
                            <span className="drama-sg-input-text">
                                <b>{ref.name}</b>
                                <small>
                                    {CAST_KIND_LABEL[ref.kind]} · {ref.sent ? translateStudio("studioCopy.saf8c2506f224") : translateStudio("studioCopy.sc84da134341d", { p0: reason })}
                                </small>
                            </span>
                        )}
                    </>
                );
                return (
                    <Tooltip key={ref.castId || ref.resourceId} title={`${ref.label} · ${CAST_KIND_LABEL[ref.kind]} · ${ref.name}${ref.sent ? "" : translateStudio("studioCopy.s7dbd0921e376", { p0: reason })}`} mouseEnterDelay={0.3}>
                        {onOpenCast && ref.castId ? (
                            <button type="button" className={`drama-sg-input ${ref.sent ? "" : "is-missing"}`} onClick={() => onOpenCast(ref.castId)}>
                                {body}
                            </button>
                        ) : (
                            <span className={`drama-sg-input ${ref.sent ? "" : "is-missing"}`}>{body}</span>
                        )}
                    </Tooltip>
                );
            })}
        </div>
    );
}
