import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { App, Button } from "antd";
import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { AlertTriangle, ArrowDownToLine, ArrowUpToLine, BookOpen, BookOpenText, CheckCircle2, Clapperboard, MessageCircle, PanelRightClose, PanelRightOpen, Pencil, PenLine, Quote, ScanSearch, Trash2 } from "lucide-react";

import { averageShotSeconds, normalizeStoryboard, PACING_LABEL, TRANSITION_LABEL } from "@/lib/drama/storyboard";
import { getDramaChapter, type DramaDialogueCheck, type DramaEpisodeDetail, type DramaShot, type DramaShotPatch, type DramaStoryboardSettings } from "@/services/api/drama";

import { formatCount, SOURCE_FORMAT_LABEL, sourceFormatOf } from "../drama-shared";
import { SourceEditModal } from "./episode-source";
import { ChapterRenameButton } from "./chapter-rename-button";
import { JobDetailModal } from "./job-detail";
import { ShotEditor } from "./segment-dialog";
import type { EpisodeEmpty } from "./storyboard";

function storyboardSummary(value: DramaStoryboardSettings) {
    const rules = normalizeStoryboard(value);
    const dialogue =
        rules.dialogue === "custom"
            ? translateStudio("studioCopy.s3e6a88da567f", { p0: rules.speechRate, p1: rules.lineSeconds })
            : { dense: translateStudio("studioCopy.s638668bac9d5"), standard: translateStudio("library.assets.density.standard"), sparse: translateStudio("studioCopy.s1228949e418e") }[rules.dialogue];
    const duration = translateStudio("studioCopy.sa5d61bcfee55", {
        p0: PACING_LABEL[rules.pacing],
        p1: averageShotSeconds(rules),
        p2: dialogue,
        p3: {
            auto: translateStudio("studioCopy.s6bbb9a905c2c"),
            fixed: translateStudio("studioCopy.s13c19d7513a5", { p0: rules.segmentSeconds }),
            range: translateStudio("studioCopy.s1f6950b83ddb", { p0: rules.segmentMinSeconds, p1: rules.segmentMaxSeconds }),
        }[rules.segmentMode],
    });
    const transition = rules.transition === "auto" ? translateStudio("studioCopy.sff253c14a429") : translateStudio("studioCopy.s755777eccdd5", { p0: TRANSITION_LABEL[rules.transition] });
    return `${duration} · ${transition}`;
}

type SceneGroup = { key: string; scene: string; shots: DramaShot[] };

function groupScenes(shots: DramaShot[]): SceneGroup[] {
    const groups: SceneGroup[] = [];
    for (const shot of shots) {
        const last = groups[groups.length - 1];
        if (last && last.scene === shot.scene) last.shots.push(shot);
        else groups.push({ key: shot.id, scene: shot.scene, shots: [shot] });
    }
    return groups;
}

/** 在原文里定位镜头出处；整句找不到时退回前 16 个字，仍找不到就不标注。 */
function locateQuote(text: string, quote: string) {
    const needle = quote.trim().replace(/^[「“"]+|[」”"]+$/g, "");
    if (!needle) return -1;
    const index = text.indexOf(needle);
    if (index >= 0 || needle.length <= 16) return index >= 0 ? index : -1;
    return text.indexOf(needle.slice(0, 16));
}

export function ScriptView({
    projectId,
    detail,
    storyboard,
    currentId,
    busy,
    onCurrent,
    onRescript,
    onPatchShot,
    onInsertShot,
    onDeleteShot,
    onDiscussShot,
    onSourceSaved,
    empty,
}: {
    projectId: string;
    detail: DramaEpisodeDetail;
    storyboard: DramaStoryboardSettings;
    currentId: string;
    busy: boolean;
    onCurrent: (id: string) => void;
    onRescript: () => void;
    onPatchShot: (shot: DramaShot, patch: DramaShotPatch) => void;
    onInsertShot: (shot: DramaShot, position: "before" | "after") => void;
    onDeleteShot: (shot: DramaShot) => void;
    onDiscussShot: (shot: DramaShot) => void;
    /** 原文已保存；rescript=true 时需要按新原文重新改编。 */
    onSourceSaved: (rescript: boolean) => void;
    empty: EpisodeEmpty;
}) {
    const [processOpen, setProcessOpen] = useState(false);
    const [editingChapterId, setEditingChapterId] = useState("");
    const { modal } = App.useApp();
    const { episode, shots, chapters } = detail;
    const format = sourceFormatOf(episode.sourceFormat);
    const [sourceOpen, setSourceOpen] = useState(true);
    const current = shots.find((shot) => shot.id === currentId);
    const scenes = useMemo(() => groupScenes(shots), [shots]);
    const segmentSizes = useMemo(() => {
        const sizes = new Map<number, number>();
        for (const shot of shots) sizes.set(shot.segmentIndex, (sizes.get(shot.segmentIndex) || 0) + 1);
        return sizes;
    }, [shots]);
    const confirmDelete = (shot: DramaShot) =>
        modal.confirm({
            title: translateStudio("studioCopy.s6c51e6ed0e2b", { p0: String(shot.position + 1).padStart(2, "0") }),
            content: shot.dialogue ? translateStudio("studioCopy.s75f3adb26604", { p0: shot.dialogue }) : translateStudio("studioCopy.s2a932dd9a7db"),
            okText: translateStudio("studioCopy.s2f9daa828907"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            centered: true,
            onOk: () => onDeleteShot(shot),
        });
    const confirmRescript = () =>
        modal.confirm({
            title: translateStudio("studioCopy.s33f6ea8e929e", { p0: episode.number }),
            content: translateStudio("studioCopy.s3ef188256ae0"),
            okText: translateStudio("studioCopy.s774aa1955094"),
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            centered: true,
            onOk: onRescript,
        });

    return (
        <div className={`drama-scriptv ${sourceOpen ? "" : "is-source-hidden"}`}>
            <div className="drama-scriptv-main thin-scrollbar">
                <section className="drama-scriptv-brief">
                    <div className="drama-scriptv-brief-head">
                        <span className="drama-eyebrow">{translateStudio("studioCopy.sfd719fc2daf8")}</span>
                        <span className="drama-scriptv-format" title={SOURCE_FORMAT_LABEL[format].detail}>
                            {translateStudio("studioCopy.s305c79efd96f")}
                            {SOURCE_FORMAT_LABEL[format].title}
                        </span>
                        <div className="ml-auto flex items-center gap-2">
                            {detail.scriptJob ? (
                                <Button size="small" type="text" icon={<ScanSearch className="size-3.5" />} onClick={() => setProcessOpen(true)}>
                                    {translateStudio("studioCopy.sfb3a79385e7b")}
                                </Button>
                            ) : null}
                            <Button size="small" type="text" icon={<PenLine className="size-3.5" />} disabled={busy} onClick={confirmRescript}>
                                {translateStudio("studioCopy.s774aa1955094")}
                            </Button>
                            <Tooltip title={sourceOpen ? translateStudio("studioCopy.sb5269ef5aea2") : translateStudio("studioCopy.s61139b7a82e1")}>
                                <Button
                                    size="small"
                                    type="text"
                                    icon={sourceOpen ? <PanelRightClose className="size-3.5" /> : <PanelRightOpen className="size-3.5" />}
                                    aria-pressed={sourceOpen}
                                    aria-label={sourceOpen ? translateStudio("studioCopy.sb5269ef5aea2") : translateStudio("studioCopy.s61139b7a82e1")}
                                    onClick={() => setSourceOpen((open) => !open)}
                                />
                            </Tooltip>
                        </div>
                    </div>
                    <p className="drama-scriptv-synopsis">{episode.synopsis || translateStudio("studioCopy.sfdb2b92ef8f9")}</p>
                    <div className="drama-scriptv-beats">
                        <div>
                            <span>{translateStudio("studioCopy.seb7bc873c8cd")}</span>
                            <p>{episode.hook || "—"}</p>
                        </div>
                        <div>
                            <span>{translateStudio("studioCopy.s0a98808b97b5")}</span>
                            <p>{episode.cliffhanger || "—"}</p>
                        </div>
                    </div>
                    <div className="drama-scriptv-rules">
                        <span>{translateStudio("studioCopy.scff64d1df754")}</span>
                        <b>{storyboardSummary(storyboard)}</b>
                        <span>
                            {translateStudio("studioCopy.s8785492f1943")}
                            {shots.length}
                            {translateStudio("studioCopy.s145096351986")}
                            {(shots.reduce((sum, shot) => sum + shot.durationMs, 0) / 1000).toFixed(0)}
                            {translateStudio("studioCopy.s9dcdc2b289b9")}
                        </span>
                    </div>
                    {detail.dialogueCheck ? <DialogueCheckNotice check={detail.dialogueCheck} busy={busy} onRescript={confirmRescript} /> : null}
                </section>

                {shots.length ? (
                    <div className="drama-screenplay">
                        {scenes.map((group, sceneIndex) => (
                            <section key={group.key} className="drama-screenplay-scene">
                                <header>
                                    <span className="drama-screenplay-scene-no">
                                        {translateStudio("studioCopy.s62e299326e5f")}
                                        {sceneIndex + 1}
                                    </span>
                                    <strong>{group.scene || translateStudio("studioCopy.se5bd38f46b7c")}</strong>
                                    <span className="drama-screenplay-scene-meta">
                                        {group.shots.length}
                                        {translateStudio("studioCopy.s145096351986")}
                                        {(group.shots.reduce((sum, shot) => sum + shot.durationMs, 0) / 1000).toFixed(0)}
                                        {translateStudio("studioCopy.s9dcdc2b289b9")}
                                    </span>
                                </header>
                                {group.shots.map((shot) => (
                                    <div
                                        key={shot.id}
                                        className="drama-screenplay-shot"
                                        role="button"
                                        tabIndex={0}
                                        aria-current={shot.id === currentId}
                                        onClick={() => {
                                            if (shot.id !== currentId) onCurrent(shot.id);
                                        }}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" && event.target === event.currentTarget) onCurrent(shot.id);
                                        }}
                                    >
                                        <span className="drama-screenplay-index">{String(shot.position + 1).padStart(2, "0")}</span>
                                        <div className="min-w-0">
                                            {shot.id === currentId ? null : (
                                                <span className="drama-screenplay-edit" aria-hidden>
                                                    <Pencil className="size-3.5" />
                                                </span>
                                            )}
                                            <div className="drama-screenplay-tags">
                                                {shot.shotSize ? <span>{shot.shotSize}</span> : null}
                                                {shot.camera && shot.camera !== "固定" ? <span>{shot.camera}</span> : null}
                                                <span>{(shot.durationMs / 1000).toFixed(1)}s</span>
                                                {shot.transition && shot.transition !== "cut" ? (
                                                    <span className="is-transition">
                                                        {TRANSITION_LABEL[shot.transition as keyof typeof TRANSITION_LABEL]}
                                                        {translateStudio("studioCopy.sf88182fcd575")}
                                                    </span>
                                                ) : null}
                                                {shot.sourceQuote ? (
                                                    <span className="is-source">
                                                        <Quote className="size-3" />
                                                        {translateStudio("studioCopy.s5c123575d14b")}
                                                    </span>
                                                ) : null}
                                            </div>
                                            {shot.id === currentId ? (
                                                // 选中的镜头直接在剧本里改：失焦保存，改动只让本段提示词与视频过期。
                                                <div className="drama-screenplay-editor" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                                                    <ShotEditor shot={shot} onPatch={(patch) => onPatchShot(shot, patch)} />
                                                    <div className="drama-screenplay-editor-actions">
                                                        <Button size="small" icon={<ArrowUpToLine className="size-3.5" />} disabled={busy} onClick={() => onInsertShot(shot, "before")}>
                                                            {translateStudio("studioCopy.s94aedb3d0955")}
                                                        </Button>
                                                        <Button size="small" icon={<ArrowDownToLine className="size-3.5" />} disabled={busy} onClick={() => onInsertShot(shot, "after")}>
                                                            {translateStudio("studioCopy.s3509718974eb")}
                                                        </Button>
                                                        <Button size="small" type="text" icon={<MessageCircle className="size-3.5" />} disabled={busy} onClick={() => onDiscussShot(shot)}>
                                                            {translateStudio("studioCopy.s22948061b91b")}
                                                        </Button>
                                                        <span className="flex-1" />
                                                        <Tooltip title={(segmentSizes.get(shot.segmentIndex) || 0) <= 1 ? translateStudio("studioCopy.s43c4180b71b0") : ""}>
                                                            <Button size="small" danger type="text" icon={<Trash2 className="size-3.5" />} disabled={busy || (segmentSizes.get(shot.segmentIndex) || 0) <= 1} onClick={() => confirmDelete(shot)}>
                                                                {translateStudio("studioCopy.s382c8d6e426c")}
                                                            </Button>
                                                        </Tooltip>
                                                    </div>
                                                </div>
                                            ) : (
                                                <>
                                                    {shot.action ? <p className="drama-screenplay-action">{shot.action}</p> : null}
                                                    {shot.dialogue ? (
                                                        <div className="drama-screenplay-line">
                                                            <b>{shot.speaker || translateStudio("studioCopy.s101f6e6d6095")}</b>
                                                            <p>{shot.dialogue}</p>
                                                        </div>
                                                    ) : null}
                                                    {!shot.action && !shot.dialogue ? <p className="drama-screenplay-action is-empty">{translateStudio("studioCopy.sc8c6ecd775ce")}</p> : null}
                                                </>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </section>
                        ))}
                    </div>
                ) : (
                    <div className="drama-scriptv-pending">
                        <Clapperboard className="size-7" />
                        <strong>{empty.title}</strong>
                        <span>
                            {empty.text}
                            {translateStudio("studioCopy.se8f9c42830de")}
                        </span>
                        {empty.action}
                    </div>
                )}
            </div>
            <JobDetailModal projectId={projectId} job={processOpen ? detail.scriptJob : undefined} onClose={() => setProcessOpen(false)} onLocate={() => undefined} />
            {sourceOpen ? <SourcePane projectId={projectId} chapters={chapters} quote={current?.sourceQuote || ""} onEdit={setEditingChapterId} /> : null}
            <SourceEditModal
                open={Boolean(editingChapterId)}
                projectId={projectId}
                episodeId={episode.id}
                episodeFormat={format}
                chapter={chapters.find((chapter) => chapter.id === editingChapterId)}
                onClose={() => setEditingChapterId("")}
                onSaved={(rescript) => {
                    setEditingChapterId("");
                    onSourceSaved(rescript);
                }}
            />
        </div>
    );
}

/** 原文台词逐句核对：列出没有逐字出现在镜头台词里的原文台词（被删或被改写）。 */
function DialogueCheckNotice({ check, busy, onRescript }: { check: DramaDialogueCheck; busy: boolean; onRescript: () => void }) {
    const [expanded, setExpanded] = useState(false);
    if (!check.sourceLines) return null;
    if (!check.missingCount) {
        return (
            <div className="drama-dialogue-check is-ok">
                <CheckCircle2 className="size-3.5 shrink-0" />
                {translateStudio("studioCopy.s354b28c85333")}
                {check.sourceLines}
                {translateStudio("studioCopy.sa2cfcf04b04f")}
            </div>
        );
    }
    const shown = expanded ? check.missing : check.missing.slice(0, 3);
    return (
        <div className="drama-dialogue-check" role="status">
            <div className="drama-dialogue-check-head">
                <AlertTriangle className="size-4 shrink-0" />
                <strong>
                    {translateStudio("studioCopy.s354b28c85333")}
                    {check.sourceLines}
                    {translateStudio("studioCopy.s716b2f68ee46")}
                    {check.missingCount}
                    {translateStudio("studioCopy.s3604ca153765")}
                </strong>
                <span className="flex-1" />
                <Button size="small" disabled={busy} onClick={onRescript}>
                    {translateStudio("studioCopy.s774aa1955094")}
                </Button>
            </div>
            <span className="drama-dialogue-check-hint">{translateStudio("studioCopy.s93ee25e462f0")}</span>
            <ul>
                {shown.map((line) => (
                    <li key={line}>「{line}」</li>
                ))}
            </ul>
            {check.missing.length > 3 ? (
                <button type="button" className="drama-link" onClick={() => setExpanded((value) => !value)}>
                    {expanded ? translateStudio("nav.sidebar.showLess") : translateStudio("studioCopy.s1ec002df632e", { p0: check.missingCount > check.missing.length ? translateStudio("studioCopy.sddf89ae91f21", { p0: check.missing.length }) : "" })}
                </button>
            ) : null}
        </div>
    );
}

function SourcePane({ projectId, chapters, quote, onEdit }: { projectId: string; chapters: DramaEpisodeDetail["chapters"]; quote: string; onEdit: (chapterId: string) => void }) {
    const [chapterId, setChapterId] = useState(chapters[0]?.id || "");
    const activeChapter = chapters.find((chapter) => chapter.id === chapterId) || chapters[0];
    const activeId = activeChapter?.id || "";
    const query = useQuery({ queryKey: ["drama", projectId, "chapter", activeId], queryFn: ({ signal }) => getDramaChapter(projectId, activeId, signal), enabled: Boolean(activeId), staleTime: 300_000 });
    const text = query.data?.chapter.sourceText || "";
    const hit = text && quote ? locateQuote(text, quote) : -1;
    const markRef = useRef<HTMLElement>(null);
    const needleLength = hit >= 0 ? Math.min(quote.trim().length, text.length - hit) : 0;

    useEffect(() => {
        markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, [hit, activeId]);

    if (!chapters.length) {
        return (
            <aside className="drama-source">
                <div className="drama-source-empty">
                    <BookOpenText className="size-6" />
                    {translateStudio("studioCopy.s80577e0dc40f")}
                </div>
            </aside>
        );
    }
    return (
        <aside className="drama-source" aria-label={translateStudio("studioCopy.sbf238681c693")}>
            <header className="drama-source-head">
                <div className="drama-source-title">
                    <span className="drama-eyebrow">
                        <BookOpen className="size-3.5" />
                        {translateStudio("studioCopy.se1cb0e32ebb6")}
                    </span>
                    {activeChapter ? (
                        <div className="flex items-center gap-1">
                            <ChapterRenameButton key={activeChapter.id} projectId={projectId} chapter={activeChapter} />
                            <Button size="small" type="text" icon={<Pencil className="size-3.5" />} onClick={() => onEdit(activeId)}>
                                {translateStudio("studioCopy.sedd6fd715398")}
                            </Button>
                        </div>
                    ) : null}
                </div>
                <div className="drama-source-tabs thin-scrollbar" role="tablist" aria-label={translateStudio("studioCopy.s0b85432cb031")}>
                    {chapters.map((chapter) => (
                        <button key={chapter.id} type="button" role="tab" aria-selected={chapter.id === activeId} onClick={() => setChapterId(chapter.id)}>
                            {chapter.title}
                            <span>
                                {formatCount(chapter.wordCount)}
                                {translateStudio("studioCopy.sc55038b272b1")}
                            </span>
                        </button>
                    ))}
                </div>
            </header>
            <div className="drama-source-text thin-scrollbar">
                {query.isLoading ? (
                    <div className="drama-source-empty">{translateStudio("studioCopy.s4e8dbea41eda")}</div>
                ) : hit >= 0 ? (
                    <>
                        {text.slice(0, hit)}
                        <mark ref={markRef}>{text.slice(hit, hit + needleLength)}</mark>
                        {text.slice(hit + needleLength)}
                    </>
                ) : (
                    text
                )}
            </div>
            {quote && hit < 0 && text ? (
                <footer className="drama-source-foot">{translateStudio("studioCopy.sbf28f88d36f7")}</footer>
            ) : quote ? (
                <footer className="drama-source-foot is-hit">{translateStudio("studioCopy.sde2185316ea0")}</footer>
            ) : (
                <footer className="drama-source-foot">{translateStudio("studioCopy.s2b166706286a")}</footer>
            )}
        </aside>
    );
}
