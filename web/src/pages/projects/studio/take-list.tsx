import { translate as translateStudio } from "@/i18n";
import { App, Button, Popconfirm } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";

import { dramaKeys } from "@/lib/drama/drama-query-keys";
import { formatRelativeTime } from "@/lib/relative-time";
import { ApiError } from "@/services/api/request";
import { DRAMA_ERROR_REASON, listDramaTakes, restoreDramaSegmentTake, type DramaTake, type DramaTakeKind, type DramaTakeSource } from "@/services/api/drama";

import { MediaThumb } from "../drama-shared";

import { secondsLabel } from "./segment-parts";

const SOURCE_LABEL: Record<DramaTakeSource, string> = { pipeline: translateStudio("account.welcome.chapters.motion.label"), upload: translateStudio("library.assets.form.upload"), canvas: translateStudio("studioCopy.s7f93ef56fbc0") };

type Props = {
    projectId: string;
    ownerId: string;
    kind: DramaTakeKind;
    limit?: number;
    /** 当前正在右侧预览的版本；仅展示，不写库。 */
    previewTakeId?: string;
    onPreview?: (take: DramaTake) => void;
    /** 段视频可把历史版本设为当前；需要集与段序号。 */
    switchCurrent?: { episodeId: string; segmentIndex: number; expectedRevision?: number };
};

/** 设定参考图、剧情段视频或成片的版本记录，新版本在前；标出来源（流水线生成、上传、从精修画布采用）与当前版本。 */
export function DramaTakeList({ projectId, ownerId, kind, limit = 6, previewTakeId, onPreview, switchCurrent }: Props) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: dramaKeys.takes(projectId, kind, ownerId),
        queryFn: ({ signal }) => listDramaTakes(projectId, ownerId, kind, signal),
        enabled: Boolean(projectId && ownerId),
        staleTime: 10_000,
    });
    const restore = useMutation({
        mutationFn: (take: DramaTake) => {
            if (!switchCurrent) throw new Error(translateStudio("studioCopy.s59530a22747b"));
            return restoreDramaSegmentTake(projectId, switchCurrent.episodeId, switchCurrent.segmentIndex, {
                takeId: take.id,
                expectedRevision: switchCurrent.expectedRevision,
            });
        },
        onSuccess: async (result, take) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["drama", projectId, "takes"] }),
                queryClient.invalidateQueries({ queryKey: dramaKeys.episode(projectId, switchCurrent?.episodeId || "") }),
                queryClient.invalidateQueries({ queryKey: dramaKeys.summary(projectId), exact: true }),
                queryClient.invalidateQueries({ queryKey: dramaKeys.jobs(projectId) }),
            ]);
            if (result.unchanged) message.info(translateStudio("studioCopy.s7abc75ac41b2", { p0: take.version }));
            else {
                message.success(translateStudio("studioCopy.se5ad70a86dd5", { p0: take.version }));
                if (result.videoError) message.warning(result.videoError);
            }
            onPreview?.(take);
        },
        onError: (error) => {
            if (error instanceof ApiError && error.reason === DRAMA_ERROR_REASON.segmentChanged) {
                message.warning(translateStudio("studioCopy.sdb76ba462bed"));
                void queryClient.invalidateQueries({ queryKey: dramaKeys.episode(projectId, switchCurrent?.episodeId || "") });
                return;
            }
            message.error(error instanceof Error && error.message ? error.message : translateStudio("studioCopy.s93f467b02c56"));
        },
    });
    const takes = query.data?.takes || [];
    if (query.isError) return <p className="drama-sg-note is-warn">{translateStudio("studioCopy.sfb6195750fae")}</p>;
    if (!takes.length) return null;
    const previewable = Boolean(onPreview);
    const switchable = kind === "video" && Boolean(switchCurrent);
    return (
        <section className="drama-takes" aria-label={translateStudio("studioCopy.s77426c942008")}>
            <div className="drama-takes-head">
                <History className="size-3.5" aria-hidden />
                <span>{translateStudio("studioCopy.s77426c942008")}</span>
                <small>{takes.length}</small>
            </div>
            <ol className="drama-takes-list">
                {takes.slice(0, limit).map((take) => {
                    const previewing = previewTakeId === take.id && !take.current;
                    const className = [take.current ? "is-current" : "", previewing ? "is-preview" : ""].filter(Boolean).join(" ") || undefined;
                    const meta = takeMeta(take);
                    const body = (
                        <>
                            {kind === "cast" ? (
                                <span className="drama-take-thumb">
                                    <MediaThumb resourceId={take.resourceId} alt={`V${take.version}`} />
                                </span>
                            ) : null}
                            <b>V{take.version}</b>
                            <span className={`drama-take-source is-${take.source}`}>{SOURCE_LABEL[take.source]}</span>
                            {meta ? <span className="drama-take-meta">{meta}</span> : null}
                            <time dateTime={take.createdAt}>{formatRelativeTime(take.createdAt)}</time>
                        </>
                    );
                    return (
                        <li key={take.id} className={className}>
                            {previewable ? (
                                <button
                                    type="button"
                                    className="drama-take-preview"
                                    onClick={() => onPreview?.(take)}
                                    aria-pressed={previewTakeId === take.id}
                                    aria-label={take.current ? translateStudio("studioCopy.s1301426ea02c", { p0: take.version }) : translateStudio("studioCopy.sa974c898bd6e", { p0: take.version })}
                                >
                                    {body}
                                </button>
                            ) : (
                                body
                            )}
                            {take.current ? <em>{translateStudio("canvasB.mediaVersion.current")}</em> : previewing ? <em>{translateStudio("studioCopy.sc0f435c7a008")}</em> : null}
                            {switchable && !take.current ? (
                                <Popconfirm
                                    title={translateStudio("studioCopy.se5e962da02b2", { p0: take.version })}
                                    description={translateStudio("studioCopy.s26199fe9c062")}
                                    okText={translateStudio("studioCopy.s21c86745003a")}
                                    cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                                    onConfirm={() => restore.mutate(take)}
                                >
                                    <Button size="small" type="link" className="drama-take-switch" loading={restore.isPending && restore.variables?.id === take.id} disabled={restore.isPending} onClick={(event) => event.stopPropagation()}>
                                        {translateStudio("studioCopy.s21c86745003a")}
                                    </Button>
                                </Popconfirm>
                            ) : null}
                        </li>
                    );
                })}
            </ol>
            {takes.length > limit ? (
                <p className="drama-takes-more">
                    {translateStudio("studioCopy.s268ec6902063")}
                    {takes.length - limit}
                    {translateStudio("studioCopy.sdf78af8b47b0")}
                </p>
            ) : null}
        </section>
    );
}

function takeMeta(take: DramaTake) {
    const parts: string[] = [];
    if (take.durationMs) parts.push(secondsLabel(take.durationMs).replace(/s$/, translateStudio("studioCopy.s9dcdc2b289b9")));
    if (take.model) parts.push(shortModelName(take.model));
    return parts.join(" · ");
}

/** 版本行里的模型名去掉渠道前缀，避免右侧窄栏被撑出横向滚动。 */
export function shortModelName(model: string) {
    return model.replace(/^(wb-|wb_|ohmybb-)/i, "").replace(/^minimax-/i, "");
}
