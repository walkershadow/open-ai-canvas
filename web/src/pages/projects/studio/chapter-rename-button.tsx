import { translate as translateStudio } from "@/i18n";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { App, Button, Input } from "antd";
import { Pencil } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import { updateDramaChapter, type DramaChapterRef } from "@/services/api/drama";

export function ChapterRenameButton({ projectId, chapter }: { projectId: string; chapter: DramaChapterRef }) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState(chapter.title);
    const trimmed = title.trim();
    const rename = useMutation({
        mutationFn: () => updateDramaChapter(projectId, chapter.id, { title: trimmed }),
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: dramaKeys.chapters(projectId) }),
                queryClient.invalidateQueries({ queryKey: dramaKeys.episodes(projectId) }),
                queryClient.invalidateQueries({ queryKey: ["drama", projectId, "chapter", chapter.id] }),
            ]);
            setOpen(false);
            message.success(translateStudio("studioCopy.s9665fd2df603"));
        },
        onError: (error) => {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s4d0dcc58483d"));
        },
    });
    const canSave = Boolean(trimmed) && trimmed !== chapter.title && !rename.isPending;
    const save = () => {
        if (canSave) rename.mutate();
    };

    return (
        <>
            <Button
                size="small"
                type="text"
                className="shrink-0"
                icon={<Pencil className="size-3.5" />}
                aria-label={translateStudio("studioCopy.s1f42b9af8470", { p0: chapter.title })}
                onClick={() => {
                    setTitle(chapter.title);
                    setOpen(true);
                }}
            >
                {translateStudio("studioCopy.s83c37e8a4a5f")}
            </Button>
            <AppModal
                open={open}
                title={translateStudio("studioCopy.s8d62ebe18c41")}
                onCancel={() => {
                    if (!rename.isPending) setOpen(false);
                }}
                onOk={save}
                okText={translateStudio("studioCopy.sa759dd2529f1")}
                cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                confirmLoading={rename.isPending}
                okButtonProps={{ disabled: !canSave }}
                cancelButtonProps={{ disabled: rename.isPending }}
                closable={!rename.isPending}
                centered
                width={440}
            >
                <Input
                    aria-label={translateStudio("studioCopy.s149d5094ad13")}
                    autoFocus
                    value={title}
                    maxLength={200}
                    showCount
                    disabled={rename.isPending}
                    onChange={(event) => setTitle(event.target.value)}
                    onFocus={(event) => event.currentTarget.select()}
                    onPressEnter={save}
                />
            </AppModal>
        </>
    );
}
