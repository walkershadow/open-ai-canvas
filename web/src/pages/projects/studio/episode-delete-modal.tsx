import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { App, Input } from "antd";
import { AlertTriangle } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { deleteDramaEpisode, DRAMA_ERROR_REASON, type DramaEpisodeRow } from "@/services/api/drama";
import { ApiError } from "@/services/api/request";

// 删除一集：生成过分镜视频的集要输入“第 N 集”才能删除，没有视频的集确认一次即可。
// 是否生成过以服务端为准：集列表统计不到重新改编前的旧视频，服务端要求确认时再切到输入确认。

const compact = (value: string) => value.replace(/\s+/g, "");

export function EpisodeDeleteModal({
    projectId,
    episode,
    blockedReason,
    onClose,
    onDeleted,
}: {
    projectId: string;
    /** 为 null 时不显示。 */
    episode: DramaEpisodeRow | null;
    blockedReason?: string;
    onClose: () => void;
    onDeleted: (episodeId: string) => void;
}) {
    return episode ? <DeleteEpisodeDialog key={episode.id} projectId={projectId} episode={episode} blockedReason={blockedReason} onClose={onClose} onDeleted={onDeleted} /> : null;
}

function DeleteEpisodeDialog({ projectId, episode, blockedReason, onClose, onDeleted }: { projectId: string; episode: DramaEpisodeRow; blockedReason?: string; onClose: () => void; onDeleted: (episodeId: string) => void }) {
    const { message } = App.useApp();
    const videos = episode.stats.videoGenerated;
    const [confirmText, setConfirmText] = useState<string | null>(videos > 0 || episode.finalResourceId ? translateStudio("studioCopy.s0b19929d3fd2", { p0: episode.number }) : null);
    const [typed, setTyped] = useState("");
    const matches = confirmText !== null && compact(typed) === compact(confirmText);
    const remove = useMutation({
        mutationFn: () => deleteDramaEpisode(projectId, episode.id, confirmText !== null ? typed.trim() : undefined),
        onSuccess: () => {
            message.success(translateStudio("studioCopy.s12bb65994f91", { p0: episode.number }));
            onDeleted(episode.id);
        },
        onError: (error) => {
            if (error instanceof ApiError && error.reason === DRAMA_ERROR_REASON.episodeConfirmRequired) {
                const text = error.details?.confirmText;
                setConfirmText(typeof text === "string" && text ? text : translateStudio("studioCopy.s0b19929d3fd2", { p0: episode.number }));
                setTyped("");
                message.warning(error.message);
                return;
            }
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sc228558cf257"));
        },
    });
    const canSubmit = !blockedReason && (confirmText === null || matches);
    const submit = () => {
        if (canSubmit && !remove.isPending) remove.mutate();
    };
    return (
        <AppModal
            open
            centered
            width={480}
            rootClassName="drama-root"
            title={translateStudio("studioCopy.s4f86df3ebb3c", { p0: episode.number })}
            okText={translateStudio("studioCopy.s8bbbf2450b0d")}
            cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
            okButtonProps={{ danger: true, disabled: !canSubmit }}
            confirmLoading={remove.isPending}
            onOk={submit}
            onCancel={onClose}
        >
            <div className="drama-episode-delete">
                <p>
                    「{episode.title}
                    {translateStudio("studioCopy.s81cf9c57a6ec")}
                </p>
                {confirmText !== null ? (
                    <>
                        <div className="drama-episode-delete-warn" role="alert">
                            <AlertTriangle className="size-4 shrink-0" />
                            <span>
                                {translateStudio("studioCopy.s4e4551579a29")}
                                {videos > 0 ? translateStudio("studioCopy.s55e5ac1903b3", { p0: videos }) : ""}
                                {episode.finalResourceId ? translateStudio("studioCopy.s5f507b0d68f5") : ""}
                                {translateStudio("studioCopy.sfb02202e2d5b")}
                            </span>
                        </div>
                        <label className="drama-episode-delete-field">
                            <span>
                                {translateStudio("studioCopy.s60120ff05f5c")}
                                <b>{confirmText}</b>
                                {translateStudio("account.ui.delete.confirm")}
                            </span>
                            <Input
                                autoFocus
                                value={typed}
                                placeholder={confirmText}
                                aria-label={translateStudio("studioCopy.s26738fdca991", { p0: confirmText })}
                                disabled={Boolean(blockedReason)}
                                onChange={(event) => setTyped(event.target.value)}
                                onPressEnter={submit}
                            />
                        </label>
                    </>
                ) : null}
                {blockedReason ? (
                    <div className="drama-composer-notice">
                        <AlertTriangle className="size-4 shrink-0" />
                        {blockedReason}
                    </div>
                ) : null}
            </div>
        </AppModal>
    );
}
