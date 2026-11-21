import { translate as translateStudio } from "@/i18n";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Dropdown } from "antd";
import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { ArrowDownToLine, ArrowUpToLine, BookOpenText, Grid3x3, List, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";

import type { DramaEpisodeRow } from "@/services/api/drama";

import { episodeStatusText, episodeTone, StagePips, STAGE_LABEL } from "../drama-shared";

type Filter = "all" | "ready" | "attention" | "active" | "done";

const FILTERS: Array<{ key: Filter; label: string }> = [
    { key: "all", label: translateStudio("studioCopy.s5c55a67935af") },
    { key: "ready", label: translateStudio("studioCopy.s49933a195350") },
    { key: "attention", label: translateStudio("create.historySync.unresolved") },
    { key: "active", label: translateStudio("studioCopy.s3af7842f0a65") },
    { key: "done", label: translateStudio("studioCopy.sf28461bb49c8") },
];

function matchesFilter(episode: DramaEpisodeRow, filter: Filter) {
    const tone = episodeTone(episode);
    if (filter === "ready") return tone === "ready";
    if (filter === "attention") return tone === "error" || tone === "review";
    if (filter === "active") return tone === "active";
    if (filter === "done") return tone === "done";
    return true;
}

/** 列表行右上角的更多操作：在本集前后插入新的一集、删除本集。悬停、聚焦或当前集时显示，触屏常显。 */
function EpisodeMenu({
    episode,
    onRename,
    onInsert,
    onDelete,
}: {
    episode: DramaEpisodeRow;
    onRename?: (episode: DramaEpisodeRow) => void;
    onInsert?: (episode: DramaEpisodeRow, position: "before" | "after") => void;
    onDelete?: (episode: DramaEpisodeRow) => void;
}) {
    const items = [
        ...(onRename ? [{ key: "rename", icon: <Pencil className="size-3.5" />, label: translateStudio("library.ark.group.rename"), onClick: () => onRename(episode) }] : []),
        ...(onInsert
            ? [
                  { key: "before", icon: <ArrowUpToLine className="size-3.5" />, label: translateStudio("studioCopy.s603d3fc05732"), onClick: () => onInsert(episode, "before") },
                  { key: "after", icon: <ArrowDownToLine className="size-3.5" />, label: translateStudio("studioCopy.s3a829b43688b"), onClick: () => onInsert(episode, "after") },
              ]
            : []),
        ...((onRename || onInsert) && onDelete ? [{ type: "divider" as const }] : []),
        ...(onDelete ? [{ key: "delete", danger: true, icon: <Trash2 className="size-3.5" />, label: translateStudio("studioCopy.s8bbbf2450b0d"), onClick: () => onDelete(episode) }] : []),
    ];
    return (
        <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items }}>
            <button type="button" className="drama-ep-more" aria-label={translateStudio("studioCopy.s62f0b86fed90", { p0: episode.number })}>
                <MoreHorizontal className="size-4" />
            </button>
        </Dropdown>
    );
}

export function EpisodeRail({
    episodes,
    currentId,
    planning,
    reservedChapters = 0,
    onSelect,
    onAdd,
    onRename,
    onInsert,
    onDelete,
    onPickChapters,
}: {
    episodes: DramaEpisodeRow[];
    currentId: string;
    planning: boolean;
    /** 导入时未加入制作的原著章节数；大于 0 时提供“继续选章”入口。 */
    reservedChapters?: number;
    onSelect: (id: string) => void;
    onAdd: () => void;
    onRename?: (episode: DramaEpisodeRow) => void;
    /** 在某一集前或后插入新的一集；不传时列表行不显示插入入口。 */
    onInsert?: (episode: DramaEpisodeRow, position: "before" | "after") => void;
    onDelete?: (episode: DramaEpisodeRow) => void;
    onPickChapters?: () => void;
}) {
    const nextNumber = (episodes[episodes.length - 1]?.number || 0) + 1;
    const [filter, setFilter] = useState<Filter>("all");
    const [query, setQuery] = useState("");
    const [matrix, setMatrix] = useState(() => localStorage.getItem("drama-rail-matrix") === "1");
    const deferredQuery = useDeferredValue(query.trim());
    const listRef = useRef<HTMLDivElement>(null);
    const counts = useMemo(() => Object.fromEntries(FILTERS.map((item) => [item.key, episodes.filter((episode) => matchesFilter(episode, item.key)).length])) as Record<Filter, number>, [episodes]);
    const visible = useMemo(
        () =>
            episodes.filter((episode) => {
                if (!matchesFilter(episode, filter)) return false;
                if (!deferredQuery) return true;
                return String(episode.number) === deferredQuery.replace(/^第|集$/g, "") || episode.title.includes(deferredQuery) || episode.synopsis.includes(deferredQuery);
            }),
        [deferredQuery, episodes, filter],
    );
    const virtualizer = useVirtualizer({ count: visible.length, getScrollElement: () => listRef.current, estimateSize: () => 62, overscan: 10 });

    useEffect(() => {
        localStorage.setItem("drama-rail-matrix", matrix ? "1" : "0");
    }, [matrix]);
    // 切换集时让当前集保持在可视范围内，长列表里不会“丢失”位置。
    useEffect(() => {
        if (matrix) return;
        const index = visible.findIndex((episode) => episode.id === currentId);
        if (index >= 0) virtualizer.scrollToIndex(index, { align: "auto" });
    }, [currentId, matrix, virtualizer, visible]);

    return (
        <aside className="drama-rail" aria-label={translateStudio("canvasA.dramaAdopt.episode")}>
            <div className="drama-rail-head">
                <div className="flex items-center gap-2">
                    <label className="drama-search flex-1">
                        <Search className="size-3.5 shrink-0 opacity-40" />
                        <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" && visible[0]) onSelect(visible[0].id);
                            }}
                            placeholder={translateStudio("studioCopy.s0ac28e1a289c")}
                            aria-label={translateStudio("studioCopy.s339375e61da5")}
                        />
                        {query ? (
                            <button type="button" onClick={() => setQuery("")} aria-label={translateStudio("canvasPage.shortcuts.clearSearch")}>
                                <X className="size-3.5 opacity-40" />
                            </button>
                        ) : null}
                    </label>
                    <Tooltip title={translateStudio("studioCopy.sf04e7d431310", { p0: nextNumber })}>
                        <button type="button" className="drama-title-edit !h-8 !w-8" aria-label={translateStudio("studioCopy.s8cde2c3311a3", { p0: nextNumber })} onClick={onAdd}>
                            <Plus className="size-4" />
                        </button>
                    </Tooltip>
                    {onPickChapters ? (
                        <Tooltip title={reservedChapters > 0 ? translateStudio("studioCopy.s032a37847574", { p0: reservedChapters }) : translateStudio("studioCopy.s5e938948885d")}>
                            <button type="button" className="drama-title-edit !h-8 !w-8" aria-label={translateStudio("studioCopy.s5b050d133cce")} onClick={onPickChapters}>
                                <BookOpenText className="size-4" />
                            </button>
                        </Tooltip>
                    ) : null}
                    <Tooltip title={matrix ? translateStudio("library.tasks.page.listView") : translateStudio("studioCopy.sfbf3ed4dde1e")}>
                        <button type="button" className="drama-title-edit !h-8 !w-8" aria-pressed={matrix} aria-label={translateStudio("studioCopy.sd9846df13b29")} onClick={() => setMatrix((value) => !value)}>
                            {matrix ? <List className="size-4" /> : <Grid3x3 className="size-4" />}
                        </button>
                    </Tooltip>
                </div>
                <div className="drama-filters" role="group" aria-label={translateStudio("studioCopy.sa692d07dfab0")}>
                    {FILTERS.filter((item) => item.key !== "ready" || counts.ready || filter === "ready").map((item) => (
                        <button key={item.key} type="button" className={`drama-filter ${item.key === "attention" && counts.attention ? "is-alert" : ""}`} aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}>
                            {item.label}
                            <b>{counts[item.key]}</b>
                        </button>
                    ))}
                </div>
            </div>
            {matrix ? (
                <div className="drama-rail-list thin-scrollbar">
                    <div className="drama-matrix">
                        <div className="drama-matrix-legend">
                            <span>
                                <i style={{ background: "var(--status-success)" }} />
                                {translateStudio("studioCopy.sc0b3fbff51cc")}
                            </span>
                            <span>
                                <i style={{ background: "var(--workspace-accent)" }} />
                                {translateStudio("studioCopy.s3af7842f0a65")}
                            </span>
                            <span>
                                <i className="is-ready" />
                                {translateStudio("studioCopy.s49933a195350")}
                            </span>
                            <span>
                                <i style={{ background: "var(--status-warning)" }} />
                                {translateStudio("studioCopy.sb92b1ce488db")}
                            </span>
                            <span>
                                <i style={{ background: "var(--status-error)" }} />
                                {translateStudio("library.assets.batch.failed")}
                            </span>
                        </div>
                        <div className="drama-matrix-grid">
                            {visible.map((episode) => (
                                <Tooltip key={episode.id} title={translateStudio("studioCopy.sd4861fdacc4a", { p0: episode.number, p1: episode.title, p2: episodeStatusText(episode) })} mouseEnterDelay={0.25}>
                                    <button
                                        type="button"
                                        className={`drama-cell is-${episodeTone(episode)}`}
                                        aria-current={episode.id === currentId}
                                        aria-label={translateStudio("studioCopy.s0d742d3e4803", { p0: episode.number, p1: STAGE_LABEL[episode.stage] })}
                                        onClick={() => onSelect(episode.id)}
                                    >
                                        {episode.number}
                                    </button>
                                </Tooltip>
                            ))}
                        </div>
                    </div>
                </div>
            ) : (
                <div ref={listRef} className="drama-rail-list thin-scrollbar">
                    {visible.length ? (
                        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                            {virtualizer.getVirtualItems().map((item) => {
                                const episode = visible[item.index];
                                const tone = episodeTone(episode);
                                return (
                                    <div
                                        key={episode.id}
                                        className={`absolute left-0 top-0 w-full pb-[2px] ${onRename || onInsert || onDelete ? "drama-ep-row" : ""} ${onRename ? "has-rename" : ""} ${episode.id === currentId ? "is-current" : ""}`}
                                        style={{ height: item.size, transform: `translateY(${item.start}px)` }}
                                    >
                                        <button type="button" className={`drama-ep is-${tone}`} aria-current={episode.id === currentId} onClick={() => onSelect(episode.id)}>
                                            <span className="drama-ep-num">{String(episode.number).padStart(episodes.length >= 100 ? 3 : 2, "0")}</span>
                                            <span className="min-w-0">
                                                <span className="drama-ep-title block" title={episode.title}>
                                                    {episode.title}
                                                </span>
                                                <span className="drama-ep-meta">
                                                    <span>{episodeStatusText(episode)}</span>
                                                    <StagePips episode={episode} />
                                                </span>
                                            </span>
                                        </button>
                                        {onRename || onInsert || onDelete ? (
                                            <div className="drama-ep-actions">
                                                {onRename ? (
                                                    <button
                                                        type="button"
                                                        className="drama-ep-more"
                                                        aria-label={translateStudio("studioCopy.s0ee613199a65", { p0: episode.number })}
                                                        title={translateStudio("library.ark.group.rename")}
                                                        onClick={() => onRename(episode)}
                                                    >
                                                        <Pencil className="size-3.5" />
                                                    </button>
                                                ) : null}
                                                <EpisodeMenu episode={episode} onRename={onRename} onInsert={onInsert} onDelete={onDelete} />
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="px-3 py-10 text-center text-[var(--fs-tiny)] text-foreground/40">{translateStudio("studioCopy.sf7e6d42698ee")}</div>
                    )}
                    {planning ? <div className="px-3 py-3 text-center text-[var(--fs-micro)] text-foreground/40">{translateStudio("studioCopy.s558b5ee4d2af")}</div> : null}
                    {!planning && filter === "all" && !deferredQuery && reservedChapters > 0 && onPickChapters ? (
                        <button type="button" className="drama-rail-add is-accent" onClick={onPickChapters}>
                            <BookOpenText className="size-3.5" />
                            {translateStudio("studioCopy.s3c850afd0401")}
                            {reservedChapters}
                            {translateStudio("studioCopy.s1fa359d2e60b")}
                        </button>
                    ) : null}
                    {!planning && filter === "all" && !deferredQuery ? (
                        <button type="button" className="drama-rail-add" onClick={onAdd}>
                            <Plus className="size-3.5" />
                            {translateStudio("studioCopy.se9ad46ccd1ad")}
                            {nextNumber}
                            {translateStudio("studioCopy.s5bbadd8f8c4f")}
                        </button>
                    ) : null}
                </div>
            )}
        </aside>
    );
}
