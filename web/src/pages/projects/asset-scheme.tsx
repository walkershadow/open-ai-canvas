import { translate as translateStudio } from "@/i18n";
import { studioDisplayText, skillDisplayText } from "@/lib/studio-display-text";
import { useSkillLibraryAccess } from "@/lib/skill-access";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { App, Button, Input } from "antd";
import type { TextAreaRef } from "antd/es/input/TextArea";
import { BookMarked, Check, Eye, FileText, PenLine, RotateCcw, Search, TriangleAlert, Blocks } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { CHARACTER_VARIABLES, PROP_VARIABLES, renderAssetPrompt, SCENE_VARIABLES, unknownAssetVariables } from "@/lib/drama/asset-prompt";
import { cn } from "@/lib/utils";
import { getDramaAssetSchemes, type DramaAssetMode, type DramaAssetSchemeCatalog, type DramaAssetSettings, type DramaModelOption } from "@/services/api/drama";
import { getSkillFile, listAddedSkills, listSkillFiles } from "@/services/api/skills";

// 角色/场景/道具参考图方案：开工前选定，设置页可改。保存的是全文提示词，预览就是实际发送的内容。

const PROMPT_LIMIT = 4000;
const CUSTOM_RATIOS = ["16:9", "4:3", "1:1", "3:4", "9:16"];

export function useAssetSchemes() {
    return useQuery({ queryKey: ["drama-asset-schemes"], queryFn: getDramaAssetSchemes, staleTime: 10 * 60_000 });
}

export function defaultAssetSettings(catalog?: DramaAssetSchemeCatalog): DramaAssetSettings | undefined {
    const scheme = catalog?.schemes.find((item) => item.mode === "fourview") || catalog?.schemes[0];
    if (!catalog || !scheme) return undefined;
    return { mode: scheme.mode, characterPrompt: scheme.characterPrompt, scenePrompt: catalog.scenePrompt, propPrompt: catalog.propPrompt, characterRatio: scheme.ratio };
}

export type AssetPreviewSample = { characterName: string; characterAppearance: string; sceneName: string; sceneAppearance: string; propName: string; propAppearance: string; style: string; rules: string };

const FALLBACK_SAMPLE: AssetPreviewSample = {
    characterName: translateStudio("studioCopy.sffe5afc5549f"),
    characterAppearance: translateStudio("studioCopy.s63abb8e7cbd5"),
    sceneName: translateStudio("studioCopy.sb3c2ecb2fd1b"),
    sceneAppearance: translateStudio("studioCopy.s602c9a4772e4"),
    propName: translateStudio("studioCopy.s8755ac1ad44c"),
    propAppearance: translateStudio("studioCopy.s1437a83357dc"),
    style: translateStudio("studioCopy.s03f0d6930a93"),
    rules: "",
};

type AssetTab = "character" | "scene" | "prop";
const TAB_SUBJECT: Record<AssetTab, "角色" | "场景" | "道具"> = { character: "角色", scene: "场景", prop: "道具" };

/** 方案示意：用色块画出版式，比文字更快看懂差别。 */
function SchemeGlyph({ mode }: { mode: DramaAssetMode }) {
    if (mode === "portrait")
        return (
            <span className="drama-glyph is-portrait">
                <i />
            </span>
        );
    if (mode === "turnaround")
        return (
            <span className="drama-glyph is-turnaround">
                <i />
                <i />
                <i />
            </span>
        );
    if (mode === "fourview")
        return (
            <span className="drama-glyph is-fourview">
                <i className="is-face" />
                <i />
                <i />
                <i />
                <b />
            </span>
        );
    return (
        <span className="drama-glyph is-custom">
            <PenLine className="size-4" />
        </span>
    );
}

/**
 * imageModel 是当前选中的图片模型：用来只列出它能给出的画幅与分辨率档位，并提前提示保存时会被拒绝的组合。
 */
export function AssetSchemePicker({
    value,
    onChange,
    sample,
    layout = "wide",
    imageModel,
}: {
    value?: DramaAssetSettings;
    onChange: (value: DramaAssetSettings) => void;
    sample?: Partial<AssetPreviewSample>;
    layout?: "wide" | "compact";
    imageModel?: DramaModelOption;
}) {
    const { modal } = App.useApp();
    const canUseSkills = useSkillLibraryAccess();
    const catalogQuery = useAssetSchemes();
    const catalog = catalogQuery.data;
    const [tab, setTab] = useState<AssetTab>("character");
    const [importOpen, setImportOpen] = useState(false);
    const editorRef = useRef<TextAreaRef>(null);
    const preview = { ...FALLBACK_SAMPLE, ...Object.fromEntries(Object.entries(sample || {}).filter(([, item]) => item)) } as AssetPreviewSample;
    if (!catalog || !value) return <div className="drama-assets is-loading">{translateStudio("studioCopy.sf72ab44796a7")}</div>;
    // imageModel 是角色参考图实际使用的图片模型；能力未知（模型列表未加载）时不做限制，交给服务端保存时校验。
    // 道具与场景固定 16:9，能列入短剧模型目录的图片模型都给得出。
    const ratios = imageModel?.imageRatios;
    const ratioProblems = ratios && !ratios.includes(value.characterRatio) ? [value.characterRatio] : [];

    const scheme = catalog.schemes.find((item) => item.mode === value.mode);
    const prompt = tab === "character" ? value.characterPrompt : tab === "scene" ? value.scenePrompt : (value.propPrompt ?? catalog.propPrompt);
    const variables = tab === "character" ? CHARACTER_VARIABLES : tab === "scene" ? SCENE_VARIABLES : PROP_VARIABLES;
    const defaultPrompt = tab === "character" ? scheme?.characterPrompt || catalog.schemes[0].characterPrompt : tab === "scene" ? catalog.scenePrompt : catalog.propPrompt;
    const unknown = unknownAssetVariables(prompt, variables);
    const modified = prompt.trim() !== defaultPrompt.trim();
    const subject = TAB_SUBJECT[tab];
    const sampleName = tab === "character" ? preview.characterName : tab === "scene" ? preview.sceneName : preview.propName;
    const sampleAppearance = tab === "character" ? preview.characterAppearance : tab === "scene" ? preview.sceneAppearance : preview.propAppearance;
    const rendered = renderAssetPrompt(prompt, { [`${subject}名称`]: sampleName, [`${subject}设定`]: sampleAppearance, 项目画风: preview.style, 画面规则: preview.rules });

    const setPrompt = (next: string) => onChange(tab === "character" ? { ...value, characterPrompt: next } : tab === "scene" ? { ...value, scenePrompt: next } : { ...value, propPrompt: next });
    const chooseMode = (mode: DramaAssetMode) => {
        if (mode === value.mode) return;
        const target = catalog.schemes.find((item) => item.mode === mode);
        const apply = () =>
            onChange({
                ...value,
                mode,
                characterPrompt: target ? target.characterPrompt : value.characterPrompt,
                characterRatio: target ? target.ratio : value.characterRatio,
                sourceSkillId: target ? undefined : value.sourceSkillId,
                sourceSkillName: target ? undefined : value.sourceSkillName,
                sourcePath: target ? undefined : value.sourcePath,
            });
        const characterModified = scheme ? value.characterPrompt.trim() !== scheme.characterPrompt.trim() : true;
        if (target && characterModified) {
            modal.confirm({
                title: translateStudio("studioCopy.sdfaa400ef2b8", { p0: target.name }),
                content: translateStudio("studioCopy.s061f6708837d"),
                okText: translateStudio("canvasB.mediaVersion.switch"),
                cancelText: translateStudio("studioCopy.s470100783625"),
                centered: true,
                onOk: apply,
            });
            return;
        }
        apply();
    };
    const insertVariable = (variable: string) => {
        const element = editorRef.current?.resizableTextArea?.textArea;
        const start = element?.selectionStart ?? prompt.length;
        const end = element?.selectionEnd ?? prompt.length;
        setPrompt(prompt.slice(0, start) + variable + prompt.slice(end));
        window.requestAnimationFrame(() => {
            element?.focus();
            element?.setSelectionRange(start + variable.length, start + variable.length);
        });
    };

    const schemes: Array<{ mode: DramaAssetMode; name: string; description: string; ratio: string }> = [
        ...catalog.schemes,
        { mode: "custom", name: translateStudio("studioCopy.s4eafa9e925b3"), description: translateStudio("studioCopy.sac2fe6e9cd5c"), ratio: value.mode === "custom" ? value.characterRatio : translateStudio("studioCopy.s98ccf4fad39a") },
    ];

    return (
        <section className={cn("drama-assets", layout === "compact" && "is-compact")} aria-label={translateStudio("studioCopy.s3d7a7d95ab51")}>
            <div className="drama-assets-schemes" role="radiogroup" aria-label={translateStudio("studioCopy.s432eb186fd53")}>
                {schemes.map((item) => (
                    <button key={item.mode} type="button" role="radio" aria-checked={value.mode === item.mode} className="drama-assets-scheme" onClick={() => chooseMode(item.mode)}>
                        <SchemeGlyph mode={item.mode} />
                        <span className="drama-assets-scheme-copy">
                            <strong>
                                {studioDisplayText(item.name)}
                                <em>{item.ratio}</em>
                            </strong>
                            <span>{studioDisplayText(item.description)}</span>
                        </span>
                        {value.mode === item.mode ? (
                            <span className="drama-assets-check" aria-hidden>
                                <Check className="size-3" />
                            </span>
                        ) : null}
                    </button>
                ))}
            </div>
            {value.mode === "custom" ? (
                <div className="drama-assets-ratio">
                    <span>{translateStudio("studioCopy.sb1f503cdb32d")}</span>
                    <div className="drama-tabs" role="radiogroup" aria-label={translateStudio("studioCopy.sb1f503cdb32d")}>
                        {CUSTOM_RATIOS.map((ratio) => {
                            const unsupported = Boolean(ratios && !ratios.includes(ratio));
                            return (
                                <button
                                    key={ratio}
                                    type="button"
                                    role="radio"
                                    className="drama-tab"
                                    aria-checked={value.characterRatio === ratio}
                                    disabled={unsupported && value.characterRatio !== ratio}
                                    title={unsupported ? translateStudio("studioCopy.s3210a256d528") : undefined}
                                    onClick={() => onChange({ ...value, characterRatio: ratio })}
                                >
                                    {ratio}
                                </button>
                            );
                        })}
                    </div>
                    <small>{translateStudio("studioCopy.s65c5b7581903")}</small>
                </div>
            ) : null}
            {ratioProblems.length ? (
                <p className="drama-assets-warning" role="alert">
                    <TriangleAlert className="size-3.5" />
                    {translateStudio("studioCopy.sfe27849e2128")}
                    {ratioProblems.join("、")}
                    {translateStudio("studioCopy.s036aba2c0ebe")}
                    {value.mode === "custom" ? translateStudio("studioCopy.se46c369874c4") : ""}。
                </p>
            ) : null}

            <div className="drama-assets-editor">
                <p className="text-xs text-foreground/50">{translateStudio("studio.promptOriginalNotice")}</p>
                <div className="drama-assets-editor-head">
                    <div className="drama-tabs" role="tablist" aria-label={translateStudio("studioCopy.sb17738690eeb")}>
                        <button type="button" role="tab" className="drama-tab" aria-selected={tab === "character"} onClick={() => setTab("character")}>
                            {translateStudio("studioCopy.s420e5f407c6d")}
                        </button>
                        <button type="button" role="tab" className="drama-tab" aria-selected={tab === "scene"} onClick={() => setTab("scene")}>
                            {translateStudio("studioCopy.s9c8728653665")}
                        </button>
                        <button type="button" role="tab" className="drama-tab" aria-selected={tab === "prop"} onClick={() => setTab("prop")}>
                            {translateStudio("studioCopy.s53a14ba2c69e")}
                        </button>
                    </div>
                    {modified ? <span className="drama-assets-badge">{translateStudio("studioCopy.s682d211b7142")}</span> : <span className="drama-assets-badge is-muted">{translateStudio("library.skills.curation.icons.shapes")}</span>}
                    <div className="ml-auto flex gap-2">
                        {canUseSkills && (
                            <Button size="small" type="text" icon={<BookMarked className="size-3.5" />} onClick={() => setImportOpen(true)}>
                                {translateStudio("studioCopy.sc7a7154c3746")}
                            </Button>
                        )}
                        <Button size="small" type="text" icon={<RotateCcw className="size-3.5" />} disabled={!modified} onClick={() => setPrompt(defaultPrompt)}>
                            {translateStudio("studioCopy.sba2e93e73037")}
                        </Button>
                    </div>
                </div>
                <div className="drama-assets-variables" aria-label={translateStudio("studioCopy.sf2326a33d384")}>
                    <span>{translateStudio("studioCopy.sf2326a33d384")}</span>
                    {variables.map((variable) => (
                        <button key={variable} type="button" onClick={() => insertVariable(variable)}>
                            {studioDisplayText(variable.slice(2, -2))}
                        </button>
                    ))}
                </div>
                <Input.TextArea
                    ref={editorRef}
                    value={prompt}
                    maxLength={PROMPT_LIMIT}
                    showCount
                    autoSize={{ minRows: layout === "compact" ? 5 : 6, maxRows: 16 }}
                    onChange={(event) => setPrompt(event.target.value)}
                    aria-label={translateStudio("studioCopy.s39ff1accb47c", { p0: studioDisplayText(subject) })}
                    status={unknown.length ? "error" : undefined}
                />
                {unknown.length ? (
                    <p className="drama-assets-warning">
                        <TriangleAlert className="size-3.5" />
                        {translateStudio("studioCopy.s0cdac6e4dac1")}
                        {unknown.join("、")}
                        {translateStudio("studioCopy.sa085e1003dd7")}
                    </p>
                ) : null}
                {canUseSkills && tab === "character" && value.sourceSkillName ? (
                    <p className="drama-assets-source">
                        <Blocks className="size-3.5" />
                        {translateStudio("studioCopy.s0ab7c93b810b")}
                        {value.sourceSkillName}」{value.sourcePath ? ` · ${value.sourcePath}` : ""}
                    </p>
                ) : null}
                <div className="drama-assets-preview">
                    <div className="drama-assets-preview-head">
                        <Eye className="size-3.5" />
                        {translateStudio("studioCopy.s58657f416eb5")}
                        <span>
                            {translateStudio("studioCopy.s3e21707a0972")}
                            {sampleName}
                            {translateStudio("studioCopy.s381def80c829")}
                        </span>
                    </div>
                    <p>{rendered}</p>
                    {tab === "character" && scheme ? (
                        <small>
                            {translateStudio("studioCopy.s6be0d008df70")}
                            {studioDisplayText(scheme.frameHint)}
                        </small>
                    ) : null}
                </div>
            </div>
            {canUseSkills && (
                <SkillPromptImportModal
                    open={importOpen}
                    subject={subject}
                    onClose={() => setImportOpen(false)}
                    onImport={({ text, skillId, skillName, path }) => {
                        // 导入到当前所在的页；来源技能只记录角色约束（角色页显示），场景、道具页只替换本页提示词。
                        if (tab === "character") {
                            const next = /\{\{角色名称\}\}|\{\{角色设定\}\}/.test(text) ? text : `${text.trim()}\n\n【本角色】{{角色名称}}：{{角色设定}}。画风：{{项目画风}}。{{画面规则}}`;
                            onChange({ ...value, mode: value.mode === "custom" ? "custom" : value.mode, characterPrompt: next.slice(0, PROMPT_LIMIT), sourceSkillId: skillId, sourceSkillName: skillName, sourcePath: path });
                        } else {
                            const next = text.includes(`{{${subject}名称}}`) || text.includes(`{{${subject}设定}}`) ? text : `${text.trim()}\n\n【本${subject}】{{${subject}名称}}：{{${subject}设定}}。画风：{{项目画风}}。`;
                            onChange(tab === "scene" ? { ...value, scenePrompt: next.slice(0, PROMPT_LIMIT) } : { ...value, propPrompt: next.slice(0, PROMPT_LIMIT) });
                        }
                        setImportOpen(false);
                    }}
                />
            )}
        </section>
    );
}

/** 从已添加技能里挑一份文本，选中段落导入为当前页（角色、场景或道具）的参考图提示词。 */
function SkillPromptImportModal({ open, subject, onClose, onImport }: { open: boolean; subject: "角色" | "场景" | "道具"; onClose: () => void; onImport: (input: { text: string; skillId: string; skillName: string; path: string }) => void }) {
    const { message } = App.useApp();
    const [keyword, setKeyword] = useState("");
    const [skillId, setSkillId] = useState("");
    const [path, setPath] = useState("");
    const contentRef = useRef<HTMLPreElement>(null);
    const skillsQuery = useQuery({ queryKey: ["skills", "added"], queryFn: listAddedSkills, enabled: open, staleTime: 30_000 });
    const skills = useMemo(() => (skillsQuery.data?.skills || []).filter((skill) => !keyword.trim() || `${skill.skillName} ${skill.description}`.toLowerCase().includes(keyword.trim().toLowerCase())), [keyword, skillsQuery.data]);
    const skill = skillsQuery.data?.skills.find((item) => item.skillId === skillId);
    const filesQuery = useQuery({ queryKey: ["skills", skillId, "files"], queryFn: () => listSkillFiles(skillId), enabled: open && Boolean(skillId), staleTime: 60_000 });
    const files = (filesQuery.data?.files || []).filter((file) => file.kind === "markdown" || file.kind === "text");
    const fileQuery = useQuery({ queryKey: ["skills", skillId, "file", path], queryFn: () => getSkillFile(skillId, path), enabled: open && Boolean(skillId && path), staleTime: 60_000 });
    const content = fileQuery.data?.file.content || "";

    const importText = (whole: boolean) => {
        const selection = window.getSelection();
        const selected = selection && contentRef.current && contentRef.current.contains(selection.anchorNode) ? selection.toString() : "";
        const text = whole ? content : selected;
        if (!text.trim()) {
            message.info(translateStudio("studioCopy.s2609db9b8772"));
            return;
        }
        if (text.length > PROMPT_LIMIT) message.warning(translateStudio("studioCopy.s006db38b2fae", { p0: PROMPT_LIMIT }));
        onImport({ text: text.slice(0, PROMPT_LIMIT), skillId, skillName: skill?.skillName || "", path });
    };

    return (
        <AppModal open={open} onCancel={onClose} footer={null} width={1080} flush title={null} centered>
            <div className="drama-skill-import">
                <header className="drama-skill-import-head">
                    <div>
                        <strong>{translateStudio("studioCopy.s5bb3d44604cf")}</strong>
                        <span>{translateStudio("studioCopy.s409326aa20ed")}</span>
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
                                    <strong>{skillDisplayText(item)}</strong>
                                    <span>{skillDisplayText(item, "description") || "—"}</span>
                                </button>
                            ))}
                            {!skillsQuery.isLoading && !skills.length ? <ImportEmpty>{translateStudio("studioCopy.s7288cc3f8983")}</ImportEmpty> : null}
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
                            {skillId && !filesQuery.isLoading && !files.length ? <ImportEmpty>{translateStudio("studioCopy.se8c1f52b2855")}</ImportEmpty> : null}
                            {!skillId ? <ImportEmpty>{translateStudio("studioCopy.s46559a5ec45a")}</ImportEmpty> : null}
                        </div>
                    </aside>
                    <section>
                        <div className="drama-skill-import-caption">
                            {path || translateStudio("studioCopy.s354b28c85333")}
                            {content ? (
                                <span>
                                    {content.length.toLocaleString("zh-CN")}
                                    {translateStudio("studioCopy.sc55038b272b1")}
                                </span>
                            ) : null}
                        </div>
                        <pre ref={contentRef} className="drama-skill-import-content thin-scrollbar">
                            {fileQuery.isLoading ? translateStudio("studioCopy.s86b6d0d63062") : content || translateStudio("studioCopy.s325c73cd0a74")}
                        </pre>
                    </section>
                </div>
                <footer className="drama-skill-import-foot">
                    <span>
                        {translateStudio("studioCopy.sa9fc80773d80")}
                        {subject}
                        {translateStudio("studioCopy.s99a44d53f86a")}
                        {translateStudio("studioCopy.s340bbcba48e9", { p0: subject })} / {translateStudio("studioCopy.s984958081bf7", { p0: subject })}
                        {translateStudio("studioCopy.sa21516fd6a23")}
                        {subject}
                        {translateStudio("studioCopy.s9c1db022c45b")}
                    </span>
                    <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                    <Button disabled={!content} onClick={() => importText(true)}>
                        {translateStudio("studioCopy.s0d3687981174")}
                    </Button>
                    <Button type="primary" disabled={!content} onClick={() => importText(false)}>
                        {translateStudio("studioCopy.seb43bc072a42")}
                    </Button>
                </footer>
            </div>
        </AppModal>
    );
}

function ImportEmpty({ children }: { children: ReactNode }) {
    return <div className="drama-skill-import-empty">{children}</div>;
}
