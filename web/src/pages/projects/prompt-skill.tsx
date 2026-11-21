import { translate as translateStudio } from "@/i18n";
import { useUserStore } from "@/stores/use-user-store";
import { useSkillAdministrationAccess, useSkillLibraryAccess } from "@/lib/skill-access";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Input } from "antd";
import { BookMarked, FileText, PenLine, Search, X } from "lucide-react";
import { Link } from "react-router";

import { AppModal } from "@/components/ui/product/app-modal";
import type { DramaSkillRef } from "@/services/api/drama";
import { getSkillFile, listAddedSkills, listSkillFiles } from "@/services/api/skills";

/** 加载写作技能的文字步骤：资产提取（作品圣经）、分镜拆分（每集剧本）、剧情段视频提示词。 */
export type DramaSkillStep = "bible" | "script" | "prompt";

const STEP_COPY: Record<DramaSkillStep, { title: string; detail: string; empty: string; foot: string }> = {
    bible: {
        title: translateStudio("studioCopy.s4a8b34d2148f"),
        detail: translateStudio("studioCopy.sc8931976efc3"),
        empty: translateStudio("studioCopy.saa2b24135239"),
        foot: translateStudio("studioCopy.s6b0977114032"),
    },
    script: {
        title: translateStudio("studioCopy.sdb43772fce03"),
        detail: translateStudio("studioCopy.s59c1a3cd42d0"),
        empty: translateStudio("studioCopy.s7b1128951887"),
        foot: translateStudio("studioCopy.s43694b01cdc6"),
    },
    prompt: {
        title: translateStudio("studioCopy.saaabefa62602"),
        detail: translateStudio("studioCopy.s6d3846a937c5"),
        empty: translateStudio("studioCopy.seeaa55d6cfd4"),
        foot: translateStudio("studioCopy.s4ec47896d156"),
    },
};

/**
 * 文字步骤的写作技能：选一个已添加技能里的文本文件，执行该步骤时把全文交给文本模型作为写作方法。
 * 保存的是技能与文件引用，在技能库里修改自己的技能后，下一次执行就会读到新内容。
 */
export function PromptSkillField(props: Parameters<typeof AuthorizedPromptSkillField>[0]) {
    const allowed = useSkillLibraryAccess();
    const hydrated = useUserStore((state) => state.hydrated);
    const userId = useUserStore((state) => state.user?.id);
    useEffect(() => {
        if (hydrated && !allowed && props.value) props.onChange(undefined);
    }, [allowed, hydrated, props.value, props.onChange]);
    return allowed ? <AuthorizedPromptSkillField key={userId} {...props} /> : null;
}

function AuthorizedPromptSkillField({ value, onChange, step = "prompt", compact }: { value?: DramaSkillRef; onChange: (value?: DramaSkillRef) => void; step?: DramaSkillStep; compact?: boolean }) {
    const canManage = useSkillAdministrationAccess();
    const [open, setOpen] = useState(false);
    const copy = STEP_COPY[step];
    return (
        <div className={`drama-pskill ${compact ? "is-compact" : ""}`}>
            {value ? (
                <div className="drama-pskill-current">
                    <BookMarked className="size-4 shrink-0 text-[var(--workspace-accent)]" aria-hidden />
                    <div className="min-w-0">
                        <strong>{value.skillName || value.skillId}</strong>
                        <span title={value.path}>{value.path}</span>
                    </div>
                    {canManage ? (
                        <Link
                            to={`/skills/${encodeURIComponent(value.skillId)}/edit`}
                            target="_blank"
                            rel="noreferrer"
                            className="drama-pskill-edit"
                            aria-label={translateStudio("studioCopy.s2bf313f90eb0")}
                            title={translateStudio("studioCopy.s2bf313f90eb0")}
                        >
                            <PenLine className="size-3.5" />
                        </Link>
                    ) : null}
                    <Button size="small" onClick={() => setOpen(true)}>
                        {translateStudio("studioCopy.s916afcd85322")}
                    </Button>
                    <Button size="small" type="text" icon={<X className="size-3.5" />} aria-label={translateStudio("studioCopy.s52eb0fd1e0bf")} onClick={() => onChange(undefined)} />
                </div>
            ) : (
                <div className="drama-pskill-current is-empty">
                    <span>{compact ? translateStudio("studioCopy.s1451caf902f8") : copy.empty}</span>
                    <Button size="small" icon={<BookMarked className="size-3.5" />} onClick={() => setOpen(true)}>
                        {translateStudio("studioCopy.s483728107058")}
                    </Button>
                </div>
            )}
            <PromptSkillModal
                open={open}
                step={step}
                initial={value}
                onClose={() => setOpen(false)}
                onPick={(ref) => {
                    onChange(ref);
                    setOpen(false);
                }}
            />
        </div>
    );
}

function PromptSkillModal({ open, step, initial, onClose, onPick }: { open: boolean; step: DramaSkillStep; initial?: DramaSkillRef; onClose: () => void; onPick: (value: DramaSkillRef) => void }) {
    const copy = STEP_COPY[step];
    const [keyword, setKeyword] = useState("");
    const [skillId, setSkillId] = useState(initial?.skillId || "");
    const [path, setPath] = useState(initial?.path || "");
    useEffect(() => {
        if (!open) return;
        setSkillId(initial?.skillId || "");
        setPath(initial?.path || "");
    }, [initial, open]);
    const skillsQuery = useQuery({ queryKey: ["skills", "added"], queryFn: listAddedSkills, enabled: open, staleTime: 30_000 });
    const skills = useMemo(() => (skillsQuery.data?.skills || []).filter((skill) => !keyword.trim() || `${skill.skillName} ${skill.description}`.toLowerCase().includes(keyword.trim().toLowerCase())), [keyword, skillsQuery.data]);
    const skill = skillsQuery.data?.skills.find((item) => item.skillId === skillId);
    const filesQuery = useQuery({ queryKey: ["skills", skillId, "files"], queryFn: () => listSkillFiles(skillId), enabled: open && Boolean(skillId), staleTime: 60_000 });
    const files = (filesQuery.data?.files || []).filter((file) => file.kind === "markdown" || file.kind === "text");
    // 选中技能后默认定位到 SKILL.md，这是技能的主说明。
    useEffect(() => {
        if (!skillId || path || !files.length) return;
        setPath((files.find((file) => file.path.toLowerCase() === "skill.md") || files[0]).path);
    }, [files, path, skillId]);
    const fileQuery = useQuery({ queryKey: ["skills", skillId, "file", path], queryFn: () => getSkillFile(skillId, path), enabled: open && Boolean(skillId && path), staleTime: 60_000 });
    const content = fileQuery.data?.file.content || "";
    return (
        <AppModal open={open} onCancel={onClose} footer={null} width={1080} flush title={null} centered>
            <div className="drama-skill-import">
                <header className="drama-skill-import-head">
                    <div>
                        <strong>{copy.title}</strong>
                        <span>{copy.detail}</span>
                    </div>
                </header>
                <div className="drama-skill-import-body">
                    <aside>
                        <Input size="small" prefix={<Search className="size-3.5" />} allowClear placeholder={translateStudio("studioCopy.sa255b2880691")} value={keyword} onChange={(event) => setKeyword(event.target.value)} />
                        <div className="drama-skill-import-list thin-scrollbar">
                            {skills.map((item) => (
                                <button
                                    key={item.skillId}
                                    type="button"
                                    aria-pressed={item.skillId === skillId}
                                    onClick={() => {
                                        setSkillId(item.skillId);
                                        setPath("");
                                    }}
                                >
                                    <strong>{item.skillName}</strong>
                                    <span>{item.description || "—"}</span>
                                </button>
                            ))}
                            {!skillsQuery.isLoading && !skills.length ? <div className="drama-skill-import-empty">{translateStudio("studioCopy.sae5b3d0bcf73")}</div> : null}
                        </div>
                    </aside>
                    <aside>
                        <div className="drama-skill-import-caption">{skill ? translateStudio("studioCopy.s794bf5a0920d", { p0: skill.skillName, p1: files.length }) : translateStudio("studioCopy.s39932f24fe11")}</div>
                        <div className="drama-skill-import-list thin-scrollbar">
                            {files.map((file) => (
                                <button key={file.path} type="button" className="is-file" aria-pressed={file.path === path} onClick={() => setPath(file.path)}>
                                    <FileText className="size-3.5 shrink-0" />
                                    <span title={file.path}>{file.path}</span>
                                </button>
                            ))}
                            {skillId && !filesQuery.isLoading && !files.length ? <div className="drama-skill-import-empty">{translateStudio("studioCopy.sad1f89877f21")}</div> : null}
                            {!skillId ? <div className="drama-skill-import-empty">{translateStudio("studioCopy.s46559a5ec45a")}</div> : null}
                        </div>
                    </aside>
                    <section>
                        <div className="drama-skill-import-caption">
                            {path || translateStudio("studioCopy.s354b28c85333")}
                            {content ? (
                                <span>
                                    {content.length.toLocaleString("zh-CN")}
                                    {translateStudio("studioCopy.sc55038b272b1")}
                                    {content.length > 16000 ? translateStudio("studioCopy.sc3f9c0e6e72d") : ""}
                                </span>
                            ) : null}
                        </div>
                        <pre className="drama-skill-import-content thin-scrollbar">{fileQuery.isLoading ? translateStudio("studioCopy.s86b6d0d63062") : content || translateStudio("studioCopy.s8317fad9b4e9")}</pre>
                    </section>
                </div>
                <footer className="drama-skill-import-foot">
                    <span>{copy.foot}</span>
                    <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                    <Button type="primary" disabled={!skill || !path || !content} onClick={() => skill && onPick({ skillId: skill.skillId, skillName: skill.skillName, path })}>
                        {translateStudio("studioCopy.s8fefe0c260f2")}
                    </Button>
                </footer>
            </div>
        </AppModal>
    );
}
