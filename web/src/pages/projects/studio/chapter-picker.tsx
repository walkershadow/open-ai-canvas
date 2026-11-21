import { translate as translateStudio } from "@/i18n";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { App, Button, InputNumber } from "antd";
import { AlertTriangle, X } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { DEFAULT_SELECTED_CHAPTERS, groupChapterEpisodes } from "@/lib/drama/chapter-selection";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import { EPISODE_GROUP_CHARS, EPISODE_SOURCE_CHARS } from "@/lib/drama/novel-parse";
import { getDramaChapter, listDramaChapters, produceDramaChapters } from "@/services/api/drama";

import { ChapterPickList, type ChapterPickItem } from "../chapter-pick-list";
import { formatCount } from "../drama-shared";
import { ChapterRenameButton } from "./chapter-rename-button";

const MAX_CHAPTERS_PER_EPISODE = 12;

/**
 * 原著章节：导入时没选中的章节保存为预留章节，在这里继续加入制作。加入后按章节顺序建成新的集追加在末尾，
 * 调度循环随后写剧本；新出现的角色、道具与场景在写剧本时即时建档。
 */
export function ChapterPickerModal({
    open,
    projectId,
    defaultPerEpisode,
    blockedReason,
    onClose,
    onProduced,
}: {
    open: boolean;
    projectId: string;
    defaultPerEpisode: number;
    blockedReason?: string;
    onClose: () => void;
    onProduced: (episodeIds: string[]) => void;
}) {
    const { message } = App.useApp();
    const chaptersQuery = useQuery({ queryKey: dramaKeys.chapters(projectId), queryFn: ({ signal }) => listDramaChapters(projectId, signal), enabled: open });
    const chapters = useMemo(() => chaptersQuery.data?.chapters || [], [chaptersQuery.data]);
    // 默认选“接下来”的几章：从第一个预留章节起连续的预留章节。
    const selectionSource = chapters.map((chapter) => `${chapter.id}:${Boolean(chapter.reserved)}`).join(",");
    const [picked, setPicked] = useState<{ source: string; chapters: Set<number> } | null>(null);
    const selection = useMemo(() => {
        if (picked?.source === selectionSource) return picked.chapters;
        const reserved = chapters.flatMap((chapter, index) => (chapter.reserved ? [index] : []));
        return new Set(reserved.slice(0, DEFAULT_SELECTED_CHAPTERS));
    }, [chapters, picked, selectionSource]);
    const [perEpisode, setPerEpisode] = useState<number | null>(null);
    const size = perEpisode ?? Math.max(1, defaultPerEpisode);
    const [previewIndex, setPreviewIndex] = useState<number>();
    const firstReserved = chapters.findIndex((chapter) => chapter.reserved);
    const preview = chapters[previewIndex ?? (firstReserved >= 0 ? firstReserved : 0)];
    const previewQuery = useQuery({ queryKey: [...dramaKeys.chapters(projectId), preview?.id], queryFn: ({ signal }) => getDramaChapter(projectId, preview!.id, signal), enabled: open && Boolean(preview), staleTime: 60_000 });

    const items = useMemo<ChapterPickItem[]>(
        () =>
            chapters.map((chapter) => ({
                key: chapter.id,
                title: chapter.title,
                words: chapter.wordCount,
                warn: chapter.reserved && chapter.wordCount > EPISODE_SOURCE_CHARS,
                disabled: !chapter.reserved,
                note: chapter.reserved ? undefined : chapter.episodeNumber ? translateStudio("studioCopy.s0b19929d3fd2", { p0: chapter.episodeNumber }) : translateStudio("studioCopy.s4ac953404a4e"),
            })),
        [chapters],
    );
    const chosen = useMemo(() => [...selection].filter((index) => chapters[index]?.reserved).sort((left, right) => left - right), [chapters, selection]);
    const groups = useMemo(
        () =>
            groupChapterEpisodes(
                chosen.map((index) => ({ position: chapters[index].position, chars: chapters[index].wordCount })),
                size,
            ),
        [chapters, chosen, size],
    );
    const longChapters = chosen.filter((index) => chapters[index].wordCount > EPISODE_SOURCE_CHARS).length;
    const oversized = groups.find((group) => group.chars > EPISODE_GROUP_CHARS);
    const reservedCount = items.filter((item) => !item.disabled).length;
    const problem = blockedReason
        ? blockedReason
        : longChapters
          ? translateStudio("studioCopy.sfcc0207987f3", { p0: longChapters, p1: EPISODE_SOURCE_CHARS / 10_000 })
          : oversized
            ? translateStudio("studioCopy.s198715c82349", { p0: oversized.label, p1: formatCount(oversized.chars), p2: formatCount(EPISODE_GROUP_CHARS) })
            : "";

    const produce = useMutation({
        mutationFn: () => produceDramaChapters(projectId, { chapterIds: chosen.map((index) => chapters[index].id), chaptersPerEpisode: size }),
        onSuccess: (result) => {
            message.success(translateStudio("studioCopy.s14e5c2a4409c", { p0: chosen.length, p1: result.episodeIds.length }));
            setPicked(null);
            onProduced(result.episodeIds);
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s961901af283c")),
    });

    return (
        <AppModal open={open} onCancel={onClose} footer={null} title={null} closable={false} flush centered width="min(1120px, calc(100vw - 48px))" rootClassName="drama-root" aria-label={translateStudio("studioCopy.s5b050d133cce")}>
            <div className="drama-composer">
                <header className="drama-composer-head">
                    <div className="min-w-0">
                        <strong>{translateStudio("studioCopy.s5b050d133cce")}</strong>
                        <span>{translateStudio("studioCopy.s389959df2355")}</span>
                    </div>
                    <Button type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s3fd47edce45b")} onClick={onClose} />
                </header>
                <div className="drama-composer-body drama-chapter-picker-body">
                    <aside className="drama-chapter-picker-side">
                        {chaptersQuery.isLoading ? (
                            <div className="drama-empty is-compact">{translateStudio("studioCopy.s6008a465c838")}</div>
                        ) : chaptersQuery.isError ? (
                            <div className="drama-empty is-compact">
                                {translateStudio("studioCopy.s8ca34f465ac4")}
                                <Button size="small" onClick={() => void chaptersQuery.refetch()}>
                                    {translateStudio("studioCopy.sb8784c8dd563")}
                                </Button>
                            </div>
                        ) : (
                            <ChapterPickList
                                items={items}
                                selected={selection}
                                onChange={(next) => setPicked({ source: selectionSource, chapters: next })}
                                previewIndex={previewIndex ?? firstReserved}
                                onPreview={setPreviewIndex}
                                quickLabel={translateStudio("studioCopy.sa52d704cc3ac")}
                            />
                        )}
                    </aside>
                    <section className="drama-composer-editor">
                        {problem ? (
                            <div className="drama-composer-notice" role="alert">
                                <AlertTriangle className="size-4 shrink-0" />
                                {problem}
                            </div>
                        ) : null}
                        <div className="drama-chapter-picker-preview thin-scrollbar" aria-label={translateStudio("studioCopy.sa2d63a1a3abd")}>
                            {preview ? (
                                <>
                                    <h3 className="flex-wrap">
                                        <span className="min-w-0 break-words">{preview.title}</span>
                                        <ChapterRenameButton key={preview.id} projectId={projectId} chapter={preview} />
                                        <small>
                                            {formatCount(preview.wordCount)}
                                            {translateStudio("studioCopy.sc55038b272b1")}
                                            {preview.reserved ? translateStudio("studioCopy.s7fea7ccee069") : preview.episodeNumber ? translateStudio("studioCopy.sd79449be53d6", { p0: preview.episodeNumber }) : ""}
                                        </small>
                                    </h3>
                                    <p>{previewQuery.isLoading ? translateStudio("studioCopy.s4e8dbea41eda") : previewQuery.isError ? translateStudio("studioCopy.sd523c90ef009") : (previewQuery.data?.chapter.sourceText || "").slice(0, 8000)}</p>
                                </>
                            ) : (
                                <p>{translateStudio("studioCopy.s47e11b730ce5")}</p>
                            )}
                        </div>
                    </section>
                </div>
                <footer className="drama-composer-foot">
                    <span className="drama-chapter-picker-size">
                        {translateStudio("studioCopy.sf518f3840973")}
                        <InputNumber size="small" min={1} max={MAX_CHAPTERS_PER_EPISODE} precision={0} value={size} onChange={(value) => setPerEpisode(value || 1)} aria-label={translateStudio("studioCopy.s18991ca6a0aa")} />
                        {translateStudio("studioCopy.s7b5a5d75887b")}
                    </span>
                    <span className="drama-composer-count">
                        {reservedCount ? translateStudio("studioCopy.se37b82411439", { p0: formatCount(reservedCount), p1: formatCount(chosen.length), p2: formatCount(groups.length) }) : translateStudio("studioCopy.sa8c5ad34e5b1")}
                    </span>
                    <span className="flex-1" />
                    <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                    <Button type="primary" disabled={!chosen.length || Boolean(problem)} loading={produce.isPending} onClick={() => produce.mutate()}>
                        {translateStudio("studioCopy.s5fcbfab9158d")}
                    </Button>
                </footer>
            </div>
        </AppModal>
    );
}
