import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { App, Input } from "antd";

import { AppModal } from "@/components/ui/product/app-modal";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import { renameDramaEpisode, type DramaEpisodeRow } from "@/services/api/drama";

export function EpisodeRenameModal({ projectId, episode, onClose }: { projectId: string; episode: DramaEpisodeRow; onClose: () => void }) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const [title, setTitle] = useState(episode.title);
    const trimmed = title.trim();
    const rename = useMutation({
        mutationFn: () => renameDramaEpisode(projectId, episode.id, trimmed),
        onSuccess: async () => {
            await Promise.all([queryClient.invalidateQueries({ queryKey: dramaKeys.summary(projectId), exact: true }), queryClient.invalidateQueries({ queryKey: dramaKeys.episode(projectId, episode.id), exact: true })]);
            message.success(translateStudio("studioCopy.s3190461a4a6a"));
            onClose();
        },
    });
    const canSave = Boolean(trimmed) && trimmed !== episode.title && !rename.isPending;
    const save = () => {
        if (canSave) rename.mutate();
    };

    return (
        <AppModal
            open
            centered
            width={440}
            rootClassName="drama-root"
            title={translateStudio("library.ark.group.rename")}
            okText={translateStudio("studioCopy.sa759dd2529f1")}
            cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
            confirmLoading={rename.isPending}
            okButtonProps={{ disabled: !canSave }}
            cancelButtonProps={{ disabled: rename.isPending }}
            closable={!rename.isPending}
            onOk={save}
            onCancel={() => {
                if (!rename.isPending) onClose();
            }}
        >
            <Input
                aria-label={translateStudio("studioCopy.sdc81b16a2af1")}
                autoFocus
                value={title}
                maxLength={60}
                showCount
                disabled={rename.isPending}
                onChange={(event) => setTitle(event.target.value)}
                onFocus={(event) => event.currentTarget.select()}
                onPressEnter={save}
            />
            {rename.error ? (
                <p className="mt-2 text-sm text-destructive" role="alert">
                    {rename.error instanceof Error ? rename.error.message : translateStudio("studioCopy.s851fa3901f32")}
                </p>
            ) : null}
        </AppModal>
    );
}
