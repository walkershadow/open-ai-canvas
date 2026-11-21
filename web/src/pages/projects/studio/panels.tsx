import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { App, Button, Checkbox, Input, InputNumber, Select, Switch } from "antd";
import {
    AlertCircle,
    ArrowRight,
    Brush,
    CheckCheck,
    Clapperboard,
    Film,
    FolderOpen,
    Gem,
    Inbox,
    Lock,
    MapPinned,
    Maximize2,
    PauseCircle,
    RefreshCw,
    RotateCcw,
    ScrollText,
    Upload,
    UserRound,
    UsersRound,
    Cpu,
    PackageCheck,
    Play,
    Plus,
    Link2,
    Shirt,
    Trash2,
} from "lucide-react";

import { CanvasImagePreview } from "@/components/canvas/canvas-image-preview";
import { dramaChoiceKey, dramaResolutionAfterModelChange, dramaVideoRatioIssue, dramaVideoResolutionIssue } from "@/lib/drama/model-choice";
import { formatVideoResolutionLabel } from "@/lib/video-generation-options";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import {
    getDramaCastImpact,
    regenerateDramaCast,
    regenerateDramaCasts,
    setDramaCastImage,
    updateDramaCast,
    updateDramaCastLook,
    deleteDramaCastLook,
    updateDramaSettings,
    type DramaCapability,
    type DramaCast,
    type DramaCastKind,
    type DramaEpisodeMode,
    type DramaSettings,
    formatDramaInboxCount,
    type DramaInboxItem,
    type DramaMediaMode,
    type DramaModelChoice,
    type DramaReviewMode,
    type DramaSummary,
    type DramaTextThinking,
    type DramaVideoContinuity,
} from "@/services/api/drama";

import { aspectRatioValue, CAST_KIND_LABEL, EpisodeGroupField, formatCredits, MEDIA_MODE_LABEL, mediaBusy, MediaThumb, parseList, VIDEO_CONTINUITY_LABEL } from "../drama-shared";
import { AssetSchemePicker } from "../asset-scheme";
import { DramaModelPicker, useDramaModelCatalog } from "../drama-model-picker";
import { DramaAssetImageModels, DramaTextSteps, VideoResolutionField } from "../step-settings";
import { StoryboardRules } from "../storyboard-rules";
import { progressFillStyle } from "@/lib/progress-fill";
import { uploadResourceFile } from "@/services/api/resources";
import { DramaTakeList } from "./take-list";
import { CastLibraryPicker } from "./cast-library-picker";
import { CastVoiceField, CastVoicePreview } from "./cast-voice";
import { CastLooks } from "./cast-looks";
import { CastImageFields, type CastImageFieldsValue } from "./cast-image-fields";
import { CastCreateDialog } from "./cast-create-dialog";
import { CastProjectImport } from "./cast-project-import";

// 制作台的三个整页视图：设定（角色 / 道具 / 场景）、待处理、制作设置。都在主区域内展示，不使用抽屉遮挡。

// ===== 设定 =====

const CAST_KIND_ICON: Record<DramaCastKind, ReactNode> = { character: <UserRound className="size-6 opacity-30" />, prop: <Gem className="size-6 opacity-30" />, scene: <MapPinned className="size-6 opacity-30" /> };
const CAST_KINDS: DramaCastKind[] = ["character", "prop", "scene"];
const CAST_TABS = ["character", "look", "prop", "scene"] as const;
type CastTab = (typeof CAST_TABS)[number];

type CastFilter = "all" | "failed" | "busy" | "locked";

/** 资产参考图统一横版 16:9；角色按参考图方案的画幅（内置方案均为 16:9）。图片完整显示不裁切，占位与成图同尺寸。 */
const ASSET_IMAGE_RATIO = "16:9";

function castRatio(kind: DramaCastKind, ratios: CastRatios) {
    const ratio = (kind === "character" && ratios.character) || ASSET_IMAGE_RATIO;
    const [width, height] = ratio.split(":").map(Number);
    const orientation = width && height ? (width > height ? "is-wide" : width < height ? "is-tall" : "is-square") : "is-tall";
    return { style: { "--drama-cast-ratio": aspectRatioValue(ratio) } as CSSProperties, orientation };
}

export type CastRatios = { character: string };

const castImageLoading = <span className="drama-cast-media-state is-loading" role="status" aria-label={translateStudio("studioCopy.s4a655cc3a794")} />;
const castImageFailed = (
    <span className="drama-cast-media-state">
        <AlertCircle className="size-3.5" />
        {translateStudio("studioCopy.s572993f5820a")}
    </span>
);

export function CastPanel({
    projectId,
    cast,
    ratios,
    focusId,
    retrying,
    assetsPending,
    releasing,
    onFocus,
    onRetry,
    onChanged,
    onReleaseAssets,
    onOpenCanvas,
    canvasOpening,
}: {
    projectId: string;
    cast: DramaCast[];
    ratios: CastRatios;
    focusId: string;
    retrying: boolean;
    assetsPending: boolean;
    releasing: boolean;
    onFocus: (id: string) => void;
    onRetry: () => void;
    onChanged: () => void;
    onReleaseAssets: () => void;
    /** 把设定投送到精修画布（已投送则定位）。 */
    onOpenCanvas: (castId: string) => void;
    /** 正在打开画布的设定 ID。 */
    canvasOpening?: string;
}) {
    const [kind, setKind] = useState<CastTab>("character");
    const [filter, setFilter] = useState<CastFilter>("all");
    const [creating, setCreating] = useState(false);
    const [importing, setImporting] = useState(false);
    const focused = cast.find((item) => item.id === focusId);
    const focusedKind = focused?.kind;
    const focusedParent = focused?.parentId;
    useEffect(() => {
        if (focusedKind) setKind((current) => (focusedParent ? (current === "character" ? current : "look") : focusedKind));
    }, [focusId, focusedKind, focusedParent]);
    const bases = cast.filter((item) => !item.parentId);
    const ofKind = kind === "look" ? cast.filter((item) => item.parentId) : bases.filter((item) => item.kind === kind);
    const failed = cast.filter((item) => item.imageStatus === "failed").length;
    const count = (predicate: (item: DramaCast) => boolean) => ofKind.filter(predicate).length;
    const filters: Array<[CastFilter, string, number]> = [
        ["all", translateStudio("studioCopy.s5c55a67935af"), ofKind.length],
        ["failed", translateStudio("library.assets.batch.failed"), count((item) => item.imageStatus === "failed")],
        ["busy", translateStudio("studioCopy.s969ef41f7e5b"), count((item) => mediaBusy(item.imageStatus))],
        ["locked", translateStudio("studioCopy.s56cee9095850"), count((item) => item.locked)],
    ];
    const list = ofKind.filter((item) => {
        if (filter === "failed") return item.imageStatus === "failed";
        if (filter === "busy") return mediaBusy(item.imageStatus);
        if (filter === "locked") return item.locked;
        return true;
    });
    const active = focused && (kind === "look" ? focused.parentId : focused.kind === kind) ? focused : list[0];
    const kindRatio = castRatio(kind === "look" ? "character" : kind, ratios);
    const tabLabel = (value: CastTab) => (value === "look" ? translateStudio("studioCopy.s345897933b2d") : CAST_KIND_LABEL[value]);
    // 导入或外部保存后回填新设定；媒体轮询和锁定状态变化不打断正在输入的表单。
    const activeFormKey = active
        ? JSON.stringify([
              active.id,
              active.name,
              active.lookName,
              active.appearance,
              active.aliasesJson,
              active.voiceInstructions,
              active.imagePrompt,
              active.imageStyleId,
              active.imageStyleName,
              active.imageStylePrompt,
              active.lookFromChapter,
              active.lookToChapter,
          ])
        : "";
    return (
        <div className="drama-view drama-cast-layout">
            <section className="drama-view-main">
                <div className="drama-view-head">
                    <div className="drama-tabs" role="tablist" aria-label={translateStudio("studioCopy.sabb13611a5fc")}>
                        {CAST_TABS.map((value) => (
                            <button
                                key={value}
                                type="button"
                                role="tab"
                                className="drama-tab"
                                aria-selected={kind === value}
                                onClick={() => {
                                    setKind(value);
                                    setFilter("all");
                                }}
                            >
                                {tabLabel(value)}
                                <span className="drama-tab-count">{value === "look" ? cast.filter((item) => item.parentId).length : bases.filter((item) => item.kind === value).length}</span>
                            </button>
                        ))}
                    </div>
                    <div className="drama-filters" role="group" aria-label={translateStudio("account.layout.list.filter")}>
                        {filters.map(([key, label, value]) => (
                            <button key={key} type="button" className={`drama-filter ${key === "failed" && value ? "is-alert" : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                                {label}
                                <b>{value}</b>
                            </button>
                        ))}
                    </div>
                    <div className="drama-cast-toolbar">
                        <Button icon={<Link2 className="size-4" />} onClick={() => setImporting(true)}>
                            {translateStudio("studioCopy.s2632b5ca0525")}
                        </Button>
                        <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
                            {translateStudio("studioCopy.sfb65ffaaf0cb")}
                        </Button>
                    </div>
                    {failed ? (
                        <Button className="!ml-auto" icon={<RotateCcw className="size-4" />} loading={retrying} onClick={onRetry}>
                            {translateStudio("studioCopy.s756e3ed5e0cc")}
                            {failed}
                            {translateStudio("studioCopy.s3a116815bc9d")}
                        </Button>
                    ) : null}
                </div>
                <div className="drama-view-scroll thin-scrollbar">
                    {assetsPending && cast.some((item) => item.imageStatus === "" || item.imageStatus === "draft") ? (
                        <div className="drama-banner is-ready is-flush">
                            <Clapperboard className="size-5 shrink-0 text-[var(--workspace-accent)]" />
                            <div className="drama-banner-text">
                                <strong>{translateStudio("studioCopy.s7ae9f813db8d")}</strong>
                                <span>{translateStudio("studioCopy.s2d145ad46bff")}</span>
                            </div>
                            <Button type="primary" icon={<Play className="size-4" />} loading={releasing} onClick={onReleaseAssets}>
                                {translateStudio("studioCopy.s3301c5c72d19")}
                            </Button>
                        </div>
                    ) : null}
                    <div className={`drama-cast-grid ${kindRatio.orientation}`}>
                        {list.map((item) => (
                            <div key={item.id} className="drama-cast-card" aria-current={item.id === active?.id || item.id === active?.parentId}>
                                <button type="button" className="block w-full text-left" aria-label={translateStudio("studioCopy.s81fd16a12933", { p0: item.lookName || item.name })} onClick={() => onFocus(item.id)}>
                                    <div className="drama-cast-card-media" style={kindRatio.style}>
                                        {item.imageResourceId ? <MediaThumb resourceId={item.imageResourceId} alt={item.name} loading={castImageLoading} failed={castImageFailed} /> : null}
                                        {!item.imageResourceId || mediaBusy(item.imageStatus) || item.imageStatus === "failed" || item.imageStatus === "" ? (
                                            <div className={`drama-shot-placeholder ${mediaBusy(item.imageStatus) ? "is-busy" : ""}`}>
                                                {item.imageStatus === "failed" ? (
                                                    <span className="drama-cast-card-failed">
                                                        <AlertCircle className="size-3.5" />
                                                        {translateStudio("studioCopy.s470f92db3d64")}
                                                    </span>
                                                ) : item.imageResourceId ? (
                                                    translateStudio("studioCopy.sa0bacec44f47")
                                                ) : (
                                                    CAST_KIND_ICON[item.kind]
                                                )}
                                            </div>
                                        ) : null}
                                        {item.locked ? (
                                            <span className="drama-shot-flags">
                                                <span className="drama-flag is-lock">
                                                    <Lock className="size-3" />
                                                </span>
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className="drama-cast-card-body">
                                        <strong>{item.lookName || item.name}</strong>
                                        <span>
                                            {item.parentId
                                                ? `${cast.find((base) => base.id === item.parentId)?.name || item.name} · ${item.imageStyleName || translateStudio("studioCopy.s5319ddc4f74d")}`
                                                : item.role || parseList(item.aliasesJson).join("、") || item.description || "—"}
                                        </span>
                                    </div>
                                </button>
                                {item.kind === "character" && !item.parentId && cast.some((look) => look.parentId === item.id) ? (
                                    <div className="drama-cast-look-switcher" role="group" aria-label={translateStudio("studioCopy.s9da317104f7c", { p0: item.name })}>
                                        {[item, ...cast.filter((look) => look.parentId === item.id)].map((look) => (
                                            <button
                                                type="button"
                                                key={look.id}
                                                aria-label={translateStudio("studioCopy.sd917366404dc", { p0: look.lookName || translateStudio("studioCopy.s2ecf1b056bdf") })}
                                                title={look.lookName || translateStudio("studioCopy.s2ecf1b056bdf")}
                                                aria-pressed={look.id === active?.id}
                                                onClick={() => onFocus(look.id)}
                                            >
                                                {look.imageResourceId ? <MediaThumb resourceId={look.imageResourceId} alt={look.lookName || translateStudio("studioCopy.s2ecf1b056bdf")} /> : <Shirt className="size-4 opacity-40" />}
                                            </button>
                                        ))}
                                    </div>
                                ) : null}
                                {item.kind === "character" && !item.parentId ? (
                                    <div className="px-2 pb-2">
                                        <CastVoicePreview resourceId={item.voiceSampleResourceId} name={item.name} />
                                    </div>
                                ) : null}
                            </div>
                        ))}
                    </div>
                    {!list.length ? (
                        <div className="drama-empty">
                            <UserRound className="size-7" />
                            <span>{ofKind.length ? translateStudio("studioCopy.sc6d39fdd74dc") : kind === "look" ? translateStudio("studioCopy.s747994bf7442") : translateStudio("studioCopy.s9817b0d0f0d6", { p0: CAST_KIND_LABEL[kind] })}</span>
                        </div>
                    ) : null}
                </div>
            </section>
            <aside className="drama-view-side thin-scrollbar">
                {active ? (
                    <CastEditor
                        key={activeFormKey}
                        projectId={projectId}
                        cast={active}
                        parent={active.parentId ? cast.find((item) => item.id === active.parentId) : undefined}
                        looks={cast.filter((item) => item.parentId === active.id)}
                        ratios={ratios}
                        onChanged={onChanged}
                        onOpenCanvas={() => onOpenCanvas(active.id)}
                        canvasOpening={canvasOpening === active.id}
                    />
                ) : (
                    <div className="drama-empty is-compact">
                        <span>{translateStudio("studioCopy.s76e0b8e67111")}</span>
                    </div>
                )}
            </aside>
            {creating ? (
                <CastCreateDialog
                    projectId={projectId}
                    initialKind={kind === "look" ? "character" : kind}
                    onClose={() => setCreating(false)}
                    onCreated={(item) => {
                        setKind(item.kind);
                        onFocus(item.id);
                        onChanged();
                    }}
                />
            ) : null}
            {importing ? <CastProjectImport projectId={projectId} currentCast={cast} onClose={() => setImporting(false)} onImported={onChanged} /> : null}
        </div>
    );
}

function CastEditor({
    projectId,
    cast,
    parent,
    looks,
    ratios,
    onChanged,
    onOpenCanvas,
    canvasOpening,
}: {
    projectId: string;
    cast: DramaCast;
    parent?: DramaCast;
    looks: DramaCast[];
    ratios: CastRatios;
    onChanged: () => void;
    onOpenCanvas: () => void;
    canvasOpening: boolean;
}) {
    const { message, modal } = App.useApp();
    const [previewing, setPreviewing] = useState(false);
    const [name, setName] = useState(cast.lookName || cast.name);
    const [aliases, setAliases] = useState(parseList(cast.aliasesJson));
    const [appearance, setAppearance] = useState(cast.appearance);
    const [voiceInstructions, setVoiceInstructions] = useState(cast.voiceInstructions);
    const [imageFields, setImageFields] = useState<CastImageFieldsValue>({ imagePrompt: cast.imagePrompt || "", imageStyleId: cast.imageStyleId || "", imageStyleName: cast.imageStyleName || "", imageStylePrompt: cast.imageStylePrompt || "" });
    const [from, setFrom] = useState<number | null>(cast.lookFromChapter || null);
    const [to, setTo] = useState<number | null>(cast.lookToChapter || null);
    const [restyle, setRestyle] = useState(true);
    const isLook = Boolean(cast.parentId);
    const impactQuery = useQuery({ queryKey: dramaKeys.castImpact(projectId, cast.id), queryFn: ({ signal }) => getDramaCastImpact(projectId, cast.id, signal) });
    const imageDirty = (["imagePrompt", "imageStyleId", "imageStyleName", "imageStylePrompt"] as const).some((key) => (imageFields[key] || "") !== (cast[key] || ""));
    const dirty =
        imageDirty ||
        name !== (cast.lookName || cast.name) ||
        appearance !== cast.appearance ||
        voiceInstructions !== cast.voiceInstructions ||
        aliases.join("|") !== parseList(cast.aliasesJson).join("|") ||
        (isLook && ((from || 0) !== (cast.lookFromChapter || 0) || (to || 0) !== (cast.lookToChapter || 0)));
    const fields = { name, aliases, appearance, voiceInstructions, ...imageFields };
    const saveFields = () => (isLook ? updateDramaCastLook(projectId, cast.id, { lookName: name, appearance, ...imageFields, fromChapter: from || 0, toChapter: to || 0, restyleSegments: restyle }) : updateDramaCast(projectId, cast.id, fields));
    const save = useMutation({
        mutationFn: async () => {
            await saveFields();
        },
        onSuccess: () => {
            message.success(translateStudio("studioCopy.s1ca65987ba9b"));
            onChanged();
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("account.settings.memory.saveFailed")),
    });
    const lock = useMutation({ mutationFn: (locked: boolean) => updateDramaCast(projectId, cast.id, { locked }), onSuccess: onChanged });
    const regenerate = useMutation({
        mutationFn: async () => {
            if (dirty) await saveFields();
            return regenerateDramaCast(projectId, cast.id, restyle);
        },
        onSuccess: (result) => {
            message.success(result.affectedSegments ? translateStudio("studioCopy.sce55f22856d5", { p0: result.affectedSegments }) : translateStudio("studioCopy.s716da7a97f92"));
            onChanged();
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("library.tasks.page.actionFailed")),
    });
    // 上传或从素材库选的形象图直接成为参考图并锁定：不会被重新生成覆盖，剧情段视频按这张图生成。
    const fileRef = useRef<HTMLInputElement>(null);
    const [libraryOpen, setLibraryOpen] = useState(false);
    const imageAdopted = (result: Awaited<ReturnType<typeof setDramaCastImage>>) => {
        if (result.unchanged) message.info(translateStudio("studioCopy.s164f9f2456ea"));
        else message.success(result.affectedSegments ? translateStudio("studioCopy.sd60c6c06ffcf", { p0: result.affectedSegments }) : translateStudio("studioCopy.s362b68e98062"));
        onChanged();
    };
    const upload = useMutation({
        mutationFn: async (file: File) => {
            const resource = await uploadResourceFile(file, "image", { fileName: file.name });
            return setDramaCastImage(projectId, cast.id, resource.id, restyle);
        },
        onSuccess: imageAdopted,
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("library.assets.batch.uploadFailed")),
    });
    // 素材库选图的失败由选择弹窗内联显示，这里只处理成功。
    const adoptLibraryImage = async (resourceId: string) => imageAdopted(await setDramaCastImage(projectId, cast.id, resourceId, restyle));
    const impact = impactQuery.data;
    const isCharacter = cast.kind === "character" && !isLook;
    const kindLabel = isLook ? translateStudio("studioCopy.s345897933b2d") : CAST_KIND_LABEL[cast.kind];
    const busy = save.isPending || regenerate.isPending || upload.isPending || mediaBusy(cast.imageStatus);
    const parentReady = !isLook || (parent?.imageStatus === "ready" && Boolean(parent.imageResourceId));
    return (
        <div className="drama-editor">
            <div className="drama-cast-hero" style={castRatio(cast.kind, ratios).style}>
                {cast.imageResourceId ? <MediaThumb resourceId={cast.imageResourceId} alt={cast.name} loading={castImageLoading} failed={castImageFailed} /> : null}
                {cast.imageResourceId ? (
                    <button
                        type="button"
                        className="drama-cast-hero-zoom"
                        aria-label={translateStudio("studioCopy.s30155f06f3f0", { p0: cast.lookName || cast.name })}
                        title={translateStudio("studioCopy.s771c680268c7")}
                        onClick={() => setPreviewing(true)}
                    >
                        <span className="drama-cast-hero-zoom-hint" aria-hidden="true">
                            <Maximize2 className="size-3.5" />
                        </span>
                    </button>
                ) : null}
                {!cast.imageResourceId || mediaBusy(cast.imageStatus) || cast.imageStatus === "failed" ? (
                    <div className={`drama-shot-placeholder ${mediaBusy(cast.imageStatus) ? "is-busy" : ""}`}>
                        {cast.imageStatus === "failed" ? (
                            <span className="drama-cast-card-failed">
                                <AlertCircle className="size-4" />
                                {translateStudio("studioCopy.s97a3666c8b9c")}
                            </span>
                        ) : mediaBusy(cast.imageStatus) ? (
                            translateStudio("studioCopy.sfaf0e15acbcc")
                        ) : (
                            translateStudio("studioCopy.sd53abcb6f23d")
                        )}
                    </div>
                ) : null}
            </div>
            <div className="drama-editor-row">
                <span className="drama-eyebrow">
                    {kindLabel}
                    {translateStudio("canvasA.dramaAdopt.cast")}
                </span>
                <label className="drama-switch-label">
                    <Lock className="size-3.5" />
                    {translateStudio("studioCopy.s2f03b0c4244f")}
                    <Switch size="small" checked={cast.locked} loading={lock.isPending} onChange={(checked) => lock.mutate(checked)} />
                </label>
            </div>
            {isLook ? (
                <p className="drama-editor-note">
                    {translateStudio("studioCopy.s4ce1e16a2154")}
                    {parent?.name || cast.name}
                    {translateStudio("studioCopy.s2c87ce6959c5")}
                </p>
            ) : null}
            {cast.sourceProjectId ? (
                <p className="drama-editor-note">
                    <Link2 className="inline size-3.5" />
                    {translateStudio("studioCopy.se8ecec653a63")}
                </p>
            ) : null}
            <Field label={isLook ? translateStudio("studioCopy.s52110dc27dc1") : translateStudio("studioCopy.sd44e9b3d3b31")}>
                <Input value={name} maxLength={60} disabled={busy} onChange={(event) => setName(event.target.value)} aria-label={isLook ? translateStudio("studioCopy.s52110dc27dc1") : translateStudio("studioCopy.sd44e9b3d3b31")} />
            </Field>
            {isCharacter ? (
                <Field label={translateStudio("studioCopy.s65f3f0a1a0d8")} hint={translateStudio("studioCopy.sabe41d97aab8")}>
                    <Select
                        mode="tags"
                        className="w-full"
                        value={aliases}
                        onChange={setAliases}
                        tokenSeparators={[",", "，", "、"]}
                        placeholder={translateStudio("library.assets.batch.tagsPlaceholder")}
                        open={false}
                        suffixIcon={null}
                        aria-label={translateStudio("studioCopy.s65f3f0a1a0d8")}
                    />
                </Field>
            ) : null}
            <Field label={APPEARANCE_LABEL[cast.kind]} hint={translateStudio("studioCopy.s2b6552dffd47")}>
                <Input.TextArea value={appearance} maxLength={1000} disabled={busy} autoSize={{ minRows: 4, maxRows: 10 }} onChange={(event) => setAppearance(event.target.value)} aria-label={APPEARANCE_LABEL[cast.kind]} />
            </Field>
            <CastImageFields projectId={projectId} castId={cast.id} appearance={appearance} value={imageFields} disabled={busy} onChange={(patch) => setImageFields((current) => ({ ...current, ...patch }))} />
            {isLook ? (
                <Field label={translateStudio("studioCopy.s29961ba3eb64")} hint={translateStudio("studioCopy.sab16559b3442")}>
                    <div className="drama-look-form-range">
                        <InputNumber aria-label={translateStudio("studioCopy.s5b765dae72e8")} min={0} precision={0} value={from} placeholder={translateStudio("studioCopy.s0d7a3e72696a")} disabled={busy} onChange={setFrom} />
                        <span>{translateStudio("studioCopy.s65edbf9f1c67")}</span>
                        <InputNumber aria-label={translateStudio("studioCopy.s66ccb2e0f18a")} min={0} precision={0} value={to} placeholder={translateStudio("studioCopy.s64ca7b6d0bc7")} disabled={busy} onChange={setTo} />
                    </div>
                </Field>
            ) : null}
            {isCharacter ? (
                <Field label={translateStudio("studioCopy.s53b7be078bbe")} hint={translateStudio("studioCopy.s279df4f25f8b")}>
                    <Input value={voiceInstructions} placeholder={translateStudio("studioCopy.sd09d1f813cd8")} onChange={(event) => setVoiceInstructions(event.target.value)} aria-label={translateStudio("studioCopy.s53b7be078bbe")} />
                </Field>
            ) : null}
            {isCharacter ? (
                <Field label={translateStudio("studioCopy.sab2d94db28b7")} hint={translateStudio("studioCopy.sa0af67be8579")}>
                    <CastVoiceField projectId={projectId} cast={cast} restyle={restyle} onChanged={onChanged} />
                </Field>
            ) : null}
            {isCharacter ? <CastLooks projectId={projectId} character={cast} looks={looks} restyle={restyle} onChanged={onChanged} /> : null}
            <div className="drama-editor-impact">
                <Checkbox checked={restyle} onChange={(event) => setRestyle(event.target.checked)}>
                    {translateStudio("canvasA.dramaAdopt.restyle")}
                </Checkbox>
                {impact ? (
                    <span>
                        {impact.episodes}
                        {translateStudio("studioCopy.s09d680a34617")}
                        {impact.segments}
                        {translateStudio("studioCopy.s0477dbbdee99")}
                    </span>
                ) : null}
            </div>
            <div className="drama-editor-actions">
                <Button disabled={!dirty || busy || !name.trim() || !appearance.trim()} loading={save.isPending} onClick={() => save.mutate()}>
                    {translateStudio("studioCopy.s8d6347cdac37")}
                </Button>
                <Button icon={<Upload className="size-4" />} loading={upload.isPending} onClick={() => fileRef.current?.click()}>
                    {translateStudio("studioCopy.s0698efef6d10")}
                </Button>
                <Button className="drama-editor-wide" icon={<FolderOpen className="size-4" />} onClick={() => setLibraryOpen(true)}>
                    {translateStudio("library.ark.group.fromLibrary")}
                </Button>
                {libraryOpen ? <CastLibraryPicker open={libraryOpen} cast={cast} onClose={() => setLibraryOpen(false)} onPick={adoptLibraryImage} /> : null}
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    aria-label={translateStudio("studioCopy.sd249b488a5cc", { p0: cast.name })}
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (!file) return;
                        if (!file.type.startsWith("image/")) {
                            message.warning(translateStudio("studioCopy.s96316e8a1048"));
                            return;
                        }
                        if (file.size > 20 * 1024 * 1024) {
                            message.warning(translateStudio("studioCopy.s97ec82181469"));
                            return;
                        }
                        upload.mutate(file);
                    }}
                />
                <Button
                    type="primary"
                    className="drama-editor-wide"
                    icon={<RefreshCw className="size-4" />}
                    disabled={cast.locked || busy || !parentReady || !name.trim() || !appearance.trim()}
                    title={!parentReady ? translateStudio("studioCopy.s1d6e01cd275f") : undefined}
                    loading={regenerate.isPending}
                    onClick={() => regenerate.mutate()}
                >
                    {cast.imageResourceId ? (dirty ? translateStudio("studioCopy.sba2c1b372a9d") : translateStudio("studioCopy.s3221a042ea36")) : dirty ? translateStudio("studioCopy.s331c7d136dcc") : translateStudio("studioCopy.s7327923f6dbc")}
                </Button>
                <Button className="drama-editor-wide" icon={<Brush className="size-4" />} loading={canvasOpening} onClick={onOpenCanvas}>
                    {translateStudio("studioCopy.s64422cd9b4ac")}
                </Button>
                {isLook ? (
                    <Button
                        danger
                        className="drama-editor-wide"
                        icon={<Trash2 className="size-4" />}
                        disabled={busy}
                        onClick={() =>
                            modal.confirm({
                                title: translateStudio("studioCopy.sb26492b704e5", { p0: cast.lookName }),
                                content: translateStudio("studioCopy.sae1c009e3421"),
                                okText: translateStudio("studioCopy.sf28f8ed52dbd"),
                                cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                                onOk: async () => {
                                    await deleteDramaCastLook(projectId, cast.id, restyle);
                                    onChanged();
                                },
                            })
                        }
                    >
                        {translateStudio("studioCopy.sf28f8ed52dbd")}
                    </Button>
                ) : null}
            </div>
            <p className="drama-editor-note">{translateStudio("studioCopy.s08e9304bcb7c")}</p>
            <DramaTakeList projectId={projectId} ownerId={cast.id} kind="cast" />
            {previewing && cast.imageResourceId ? (
                <CanvasImagePreview storageKey={`resource:${cast.imageResourceId}`} alt={translateStudio("studioCopy.s0fab63b4c219", { p0: cast.lookName || cast.name, p1: kindLabel })} onClose={() => setPreviewing(false)} />
            ) : null}
        </div>
    );
}

const APPEARANCE_LABEL: Record<DramaCastKind, string> = { character: translateStudio("studioCopy.s6c5493d08aaf"), prop: translateStudio("studioCopy.sd9df65165d9b"), scene: translateStudio("studioCopy.s4c5f6733e2f9") };

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <div className="drama-field">
            <div className="drama-field-label">
                <span>{label}</span>
                {hint ? <small>{hint}</small> : null}
            </div>
            {children}
        </div>
    );
}

// ===== 待处理 =====

type InboxGroup = {
    key: string;
    kind: DramaInboxItem["kind"];
    severity: DramaInboxItem["severity"];
    title: string;
    reason: string;
    items: DramaInboxItem[];
};

const KIND_ORDER: DramaInboxItem["kind"][] = ["paused", "media_ready", "review", "episode_error", "cast_failed", "segment_failed"];
const MEDIA_LABEL: Record<NonNullable<DramaInboxItem["media"]>, string> = { prompt: translateStudio("studioCopy.s4b47dbae97ba"), video: translateStudio("studioCopy.sc20f7618d330") };

/** 同类、同原因的问题折叠成一组：12 个角色同样的失败只占一张卡。 */
function groupInbox(items: DramaInboxItem[]): InboxGroup[] {
    const groups = new Map<string, InboxGroup>();
    for (const item of items) {
        const reason = item.kind === "review" ? "" : item.detail;
        const key = [item.kind, item.castKind || "", item.media || "", reason].join("|");
        const group = groups.get(key);
        if (group) group.items.push(item);
        else groups.set(key, { key, kind: item.kind, severity: item.severity, title: "", reason, items: [item] });
    }
    for (const group of groups.values()) {
        const count = group.items.length;
        const first = group.items[0];
        if (group.kind === "paused") group.title = translateStudio("studioCopy.s2719c5ce5ad4");
        else if (group.kind === "media_ready") group.title = first.title;
        else if (group.kind === "review") group.title = count > 1 ? translateStudio("studioCopy.sb3b6c138d20c", { p0: count }) : first.title;
        else if (group.kind === "episode_error") group.title = count > 1 ? translateStudio("studioCopy.s44ef58f32f7d", { p0: count }) : first.title;
        else if (group.kind === "cast_failed") group.title = translateStudio("studioCopy.sb354e9a6fc40", { p0: count, p1: CAST_KIND_LABEL[first.castKind || "character"] });
        else group.title = translateStudio("studioCopy.s1f63f18ba981", { p0: count, p1: MEDIA_LABEL[first.media || "video"] });
    }
    return [...groups.values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || b.items.length - a.items.length);
}

const GROUP_ICON: Record<DramaInboxItem["kind"], ReactNode> = {
    paused: <PauseCircle className="size-[18px]" />,
    media_ready: <PackageCheck className="size-[18px]" />,
    review: <CheckCheck className="size-[18px]" />,
    episode_error: <ScrollText className="size-[18px]" />,
    cast_failed: <UserRound className="size-[18px]" />,
    segment_failed: <Film className="size-[18px]" />,
};

const MEDIA_ICON: Record<NonNullable<DramaInboxItem["media"]>, ReactNode> = {
    prompt: <ScrollText className="size-3" />,
    video: <Film className="size-3" />,
};

const CHIP_LIMIT = 24;

export function InboxPanel({
    items,
    failureCount,
    castById,
    retrying,
    retryingGroup,
    releasing,
    onRetryAll,
    onRetryGroup,
    onOpen,
    onOpenSettings,
    onReleaseAll,
}: {
    items: DramaInboxItem[];
    failureCount?: number;
    castById: Map<string, DramaCast>;
    retrying: boolean;
    retryingGroup: string;
    onRetryAll: () => void;
    onRetryGroup: (key: string, items: DramaInboxItem[]) => void;
    onOpen: (item: DramaInboxItem) => void;
    onOpenSettings: () => void;
    releasing: boolean;
    onReleaseAll: () => void;
}) {
    const groups = useMemo(() => groupInbox(items), [items]);
    const listedFailures = items.filter((item) => item.severity === "error").length;
    const failures = failureCount ?? listedFailures;
    const reviews = items.filter((item) => item.kind === "review").length;
    return (
        <div className="drama-view">
            <section className="drama-view-main">
                <div className="drama-view-head">
                    <h2 className="drama-view-title">{translateStudio("create.historySync.unresolved")}</h2>
                    {items.length ? (
                        <div className="drama-inbox-summary">
                            {failures ? (
                                <span className="is-err">
                                    <AlertCircle className="size-3.5" />
                                    {formatDramaInboxCount(failures)}
                                    {translateStudio("studioCopy.s11301f0dc0cd")}
                                </span>
                            ) : null}
                            {reviews ? (
                                <span className="is-info">
                                    <CheckCheck className="size-3.5" />
                                    {reviews}
                                    {translateStudio("studioCopy.se8d93af2614e")}
                                </span>
                            ) : null}
                            <span>
                                {translateStudio("studioCopy.s76e547a8fa54")}
                                {groups.length}
                                {translateStudio("studioCopy.s4fb249b9d7ac")}
                            </span>
                            {failures > listedFailures ? <span>{translateStudio("studioCopy.sd5d1c10f2945")}</span> : null}
                        </div>
                    ) : null}
                    {failures ? (
                        <Button className="!ml-auto" icon={<RotateCcw className="size-4" />} loading={retrying} onClick={onRetryAll}>
                            {translateStudio("studioCopy.s57e916972640")}
                        </Button>
                    ) : null}
                </div>
                <div className="drama-view-scroll thin-scrollbar">
                    {groups.length ? (
                        <div className="drama-inbox">
                            {groups.map((group) => {
                                const retryable = group.kind === "cast_failed" || group.kind === "segment_failed";
                                return (
                                    <article key={group.key} className={`drama-inbox-card is-${group.severity}`}>
                                        <header className="drama-inbox-card-head">
                                            <span className={`drama-inbox-icon is-${group.severity}`}>{GROUP_ICON[group.kind]}</span>
                                            <div className="min-w-0 flex-1">
                                                <h3>{group.title}</h3>
                                                {group.kind === "review" ? (
                                                    <p>{translateStudio("studioCopy.sec63b0611e6c")}</p>
                                                ) : group.kind === "cast_failed" ? (
                                                    <p>{translateStudio("studioCopy.sb9c7823cb998")}</p>
                                                ) : group.kind === "media_ready" ? (
                                                    <p>{group.items[0].detail}</p>
                                                ) : null}
                                            </div>
                                            <div className="drama-inbox-card-actions">
                                                {group.kind === "paused" ? (
                                                    <Button size="small" onClick={onOpenSettings}>
                                                        {translateStudio("studioCopy.s93112c231d6a")}
                                                    </Button>
                                                ) : null}
                                                {group.kind === "media_ready" ? (
                                                    <Button size="small" type="primary" icon={<Play className="size-3.5" />} loading={releasing} onClick={onReleaseAll}>
                                                        {translateStudio("studioCopy.sfad1c77d4538")}
                                                    </Button>
                                                ) : null}
                                                {retryable ? (
                                                    <Button size="small" icon={<RotateCcw className="size-3.5" />} loading={retryingGroup === group.key} onClick={() => onRetryGroup(group.key, group.items)}>
                                                        {translateStudio("studioCopy.sb8784c8dd563")}
                                                        {group.items.length > 1 ? translateStudio("studioCopy.s53ff0e7214f2", { p0: group.items.length }) : ""}
                                                    </Button>
                                                ) : null}
                                                {group.items.length === 1 && group.kind !== "paused" && group.kind !== "media_ready" ? (
                                                    <Button size="small" type={group.kind === "review" ? "primary" : "default"} onClick={() => onOpen(group.items[0])}>
                                                        {group.kind === "review" ? translateStudio("studioCopy.sfffa3770d4a6") : translateStudio("studioCopy.sdb8db0530432")}
                                                        <ArrowRight className="size-3.5" />
                                                    </Button>
                                                ) : null}
                                            </div>
                                        </header>
                                        {group.reason && group.kind !== "media_ready" ? (
                                            <div className="drama-inbox-reason" title={group.reason}>
                                                <span>{translateStudio("studioCopy.sf029d9cb4a76")}</span>
                                                <code>{group.reason}</code>
                                            </div>
                                        ) : null}
                                        {group.items.length > 1 || group.kind === "cast_failed" ? (
                                            <div className="drama-inbox-chips">
                                                {group.items.slice(0, CHIP_LIMIT).map((item) => (
                                                    <InboxChip key={item.id} item={item} cast={item.castId ? castById.get(item.castId) : undefined} onOpen={onOpen} />
                                                ))}
                                                {group.items.length > CHIP_LIMIT ? (
                                                    <span className="drama-inbox-more">
                                                        {translateStudio("studioCopy.s268ec6902063")}
                                                        {group.items.length - CHIP_LIMIT}
                                                        {translateStudio("library.picker.itemUnit")}
                                                    </span>
                                                ) : null}
                                            </div>
                                        ) : null}
                                    </article>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="drama-empty is-tall">
                            <Inbox className="size-8" />
                            <strong>{translateStudio("studioCopy.sf00400ffc98e")}</strong>
                            <span>{translateStudio("studioCopy.sb6b6ae0bb048")}</span>
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}

function InboxChip({ item, cast, onOpen }: { item: DramaInboxItem; cast?: DramaCast; onOpen: (item: DramaInboxItem) => void }) {
    let content: ReactNode;
    if (item.kind === "cast_failed") {
        content = (
            <>
                <span className="drama-avatar">{cast?.imageResourceId ? <MediaThumb resourceId={cast.imageResourceId} alt="" /> : item.title.slice(0, 1)}</span>
                {item.title}
            </>
        );
    } else if (item.kind === "segment_failed") {
        content = (
            <>
                {item.media ? MEDIA_ICON[item.media] : null}
                {translateStudio("studioCopy.saf50a0fe2a50")}
                {item.episodeNumber}
                {translateStudio("studioCopy.s355a2c8cd780")}
                {item.segmentIndex + 1}
                {translateStudio("studioCopy.s0477dbbdee99")}
            </>
        );
    } else if (item.kind === "review") {
        content = (
            <>
                <Clapperboard className="size-3" />
                {item.title}
            </>
        );
    } else {
        content = item.title;
    }
    return (
        <button type="button" className={`drama-inbox-chip ${item.kind === "cast_failed" ? "has-avatar" : ""}`} title={item.detail} onClick={() => onOpen(item)}>
            {content}
        </button>
    );
}

// ===== 制作设置 =====

const CAPABILITY_META: Record<DramaCapability, { label: string; hint: string }> = {
    text: { label: translateStudio("studioCopy.s77f2438b8552"), hint: translateStudio("studioCopy.s6203c82308a1") },
    image: { label: translateStudio("studioCopy.s6f10af9918f8"), hint: translateStudio("studioCopy.s7d04bb0d4f03") },
    video: { label: translateStudio("studioCopy.sbb8d21452a8c"), hint: translateStudio("studioCopy.se4dc746cc2c6") },
};
const REVIEW_LABEL: Record<DramaReviewMode, { title: string; detail: string }> = {
    sample: { title: translateStudio("studioCopy.s031864b5f235"), detail: translateStudio("studioCopy.sa2e1fc76c5ae") },
    every: { title: translateStudio("studioCopy.s72d6a4a91a11"), detail: translateStudio("studioCopy.s47da7bca332b") },
    auto: { title: translateStudio("studioCopy.s8ca6d1cb260c"), detail: translateStudio("studioCopy.s4482977d4c2e") },
};
const CONCURRENCY = [2, 4, 6, 8, 12, 16];

export function SettingsPanel({ projectId, summary, cast, onChanged }: { projectId: string; summary: DramaSummary; cast: DramaCast[]; onChanged: () => void }) {
    const { message, modal } = App.useApp();
    const current = summary.production.settings;
    const [settings, setSettings] = useState(current);
    const [budget, setBudget] = useState(summary.production.budgetMicrocredits / 1_000_000);
    useEffect(() => {
        setSettings(summary.production.settings);
        setBudget(summary.production.budgetMicrocredits / 1_000_000);
    }, [summary.production.settings, summary.production.budgetMicrocredits]);
    const dirty = useMemo(() => JSON.stringify(settings) !== JSON.stringify(current) || Math.round(budget * 1_000_000) !== summary.production.budgetMicrocredits, [budget, current, settings, summary.production.budgetMicrocredits]);
    const save = useMutation({
        mutationFn: () => updateDramaSettings(projectId, { settings, budgetMicrocredits: Math.max(0, Math.round((budget || 0) * 1_000_000)) }),
        onSuccess: () => {
            message.success(translateStudio("studioCopy.sf42f813a44bf"));
            onChanged();
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("account.settings.memory.saveFailed")),
    });
    const [restyleSegments, setRestyleSegments] = useState(true);
    const regenerateAll = useMutation({
        mutationFn: (kind: DramaCastKind) => regenerateDramaCasts(projectId, kind, restyleSegments),
        onSuccess: (result, kind) => {
            message.success(
                translateStudio("studioCopy.scd6d4e01dbd2", {
                    p0: result.queued,
                    p1: CAST_KIND_LABEL[kind],
                    p2: result.skipped ? translateStudio("studioCopy.s7ab4f02e6726", { p0: result.skipped }) : "",
                    p3: result.affectedSegments ? translateStudio("studioCopy.seb8b89f31741", { p0: result.affectedSegments }) : "",
                }),
            );
            onChanged();
        },
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("library.tasks.page.actionFailed")),
    });
    const catalogQuery = useDramaModelCatalog();
    const videoOptionFor = (choice?: DramaModelChoice) => catalogQuery.data?.options.video?.find((option) => dramaChoiceKey(option.choice) === dramaChoiceKey(choice));
    const videoOption = videoOptionFor(settings.models.video);
    // 角色参考图用单独指定的模型，没有就用默认图片模型；参考图方案按它检查角色画幅。
    const characterImage = dramaChoiceKey(settings.models.characterImage) ? settings.models.characterImage : settings.models.image;
    const imageOption = catalogQuery.data?.options.image?.find((option) => dramaChoiceKey(option.choice) === dramaChoiceKey(characterImage));
    const videoRatioProblem = dramaVideoRatioIssue(videoOption, current.aspectRatio);
    const videoResolutionProblem = dramaVideoResolutionIssue(videoOption, settings.videoResolution);
    const setModels = (patch: Partial<DramaSettings["models"]>) => setSettings({ ...settings, models: { ...settings.models, ...patch } });
    const setModelChoice = (capability: DramaCapability, choice: DramaModelChoice) => {
        if (capability !== "video") {
            setModels({ [capability]: choice });
            return;
        }
        // 视频模型与分辨率一起更新：新模型支持就保留，不支持就清空，按新模型默认档出片。
        const next = videoOptionFor(choice);
        setSettings({ ...settings, models: { ...settings.models, video: choice }, ...(next ? { videoResolution: dramaResolutionAfterModelChange(next, settings.videoResolution) } : {}) });
    };
    const continuity: DramaVideoContinuity = settings.videoContinuity || "tail_frame";
    const sampleCharacter = cast.find((item) => item.kind === "character" && item.appearance);
    const sampleScene = cast.find((item) => item.kind === "scene" && item.appearance);
    const sampleProp = cast.find((item) => item.kind === "prop" && item.appearance);
    const countOf = (kind: DramaCastKind) => cast.filter((item) => item.kind === kind).length;
    const spent = summary.production.spentMicrocredits;
    const held = summary.production.heldMicrocredits || 0;
    const budgetMicro = Math.round((budget || 0) * 1_000_000);
    // 预算占用与后端判断同一口径：已扣费加冻结中的订单。
    const usage = budgetMicro > 0 ? Math.min(1, (spent + held) / budgetMicro) : 0;
    return (
        <div className="drama-view">
            <section className="drama-view-main">
                <div className="drama-view-head">
                    <h2 className="drama-view-title">{translateStudio("studioCopy.sebdce5c26834")}</h2>
                    <span className="drama-view-sub">{dirty ? translateStudio("studioCopy.sc2277872cdce") : translateStudio("studioCopy.s92033cc50670")}</span>
                    <div className="ml-auto flex gap-2">
                        <Button
                            disabled={!dirty}
                            onClick={() => {
                                setSettings(current);
                                setBudget(summary.production.budgetMicrocredits / 1_000_000);
                            }}
                        >
                            {translateStudio("canvasA.characterStudio.revert")}
                        </Button>
                        <Button type="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
                            {translateStudio("studioCopy.sc8550237ba70")}
                        </Button>
                    </div>
                </div>
                <div className="drama-view-scroll thin-scrollbar">
                    <div className="drama-cfg">
                        <div className="drama-cfg-main">
                            <EpisodeModeCard summary={summary} settings={settings} onChange={(patch) => setSettings({ ...settings, ...patch })} />
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.scff64d1df754")} detail={translateStudio("studioCopy.s94adfce0fb79")} icon={<Clapperboard className="size-4" />} />
                                <StoryboardRules
                                    value={settings.storyboard}
                                    onChange={(storyboard) => setSettings({ ...settings, storyboard })}
                                    episodeSeconds={settings.episodeSeconds}
                                    onEpisodeSecondsChange={(episodeSeconds) => setSettings({ ...settings, episodeSeconds })}
                                    maxVideoSeconds={videoOption?.maxVideoSeconds}
                                    videoModelLabel={settings.models.video?.label}
                                    bare
                                />
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.sf074a508d315")} detail={translateStudio("studioCopy.s53479b16e74a")} icon={<ScrollText className="size-4" />} />
                                <DramaTextSteps
                                    models={settings.models}
                                    onModelsChange={setModels}
                                    skills={{ bible: settings.bibleSkill, script: settings.scriptSkill, prompt: settings.promptSkill }}
                                    onSkillChange={(step, value) => setSettings({ ...settings, [step === "bible" ? "bibleSkill" : step === "script" ? "scriptSkill" : "promptSkill"]: value })}
                                    textThinking={settings.textThinking || {}}
                                    onThinkingChange={(step, level) => setSettings({ ...settings, textThinking: { ...settings.textThinking, [step]: level === "auto" ? undefined : level } as DramaTextThinking })}
                                />
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("canvasPage.connection.referenceImage")} detail={translateStudio("studioCopy.s9a41d8cdac1b")} icon={<UsersRound className="size-4" />} />
                                <DramaAssetImageModels models={settings.models} onModelsChange={setModels} assets={settings.assets} onAssetsChange={(assets) => setSettings({ ...settings, assets })} />
                                <AssetSchemePicker
                                    value={settings.assets}
                                    onChange={(assets) => setSettings({ ...settings, assets })}
                                    sample={{
                                        style: settings.stylePrompt,
                                        characterName: sampleCharacter?.name,
                                        characterAppearance: sampleCharacter?.appearance,
                                        sceneName: sampleScene?.name,
                                        sceneAppearance: sampleScene?.appearance,
                                        propName: sampleProp?.name,
                                        propAppearance: sampleProp?.appearance,
                                    }}
                                    imageModel={imageOption}
                                />
                                <div className="drama-settings-regen">
                                    <div>
                                        <strong>{translateStudio("studioCopy.s569ea8a53600")}</strong>
                                        <span>
                                            {CAST_KINDS.map((kind) => translateStudio("studioCopy.sfc15814fd272", { p0: countOf(kind), p1: CAST_KIND_LABEL[kind] })).join(" · ")}
                                            {translateStudio("studioCopy.s46875ba18789")}
                                            {dirty ? translateStudio("studioCopy.s4787b7453185") : ""}
                                        </span>
                                    </div>
                                    <Checkbox checked={restyleSegments} onChange={(event) => setRestyleSegments(event.target.checked)}>
                                        {translateStudio("studioCopy.sd330e64ec1e2")}
                                    </Checkbox>
                                    {CAST_KINDS.map((kind) => (
                                        <Button
                                            key={kind}
                                            disabled={dirty || !countOf(kind)}
                                            loading={regenerateAll.isPending && regenerateAll.variables === kind}
                                            onClick={() =>
                                                modal.confirm({
                                                    title: translateStudio("studioCopy.s568699677135", { p0: countOf(kind), p1: CAST_KIND_LABEL[kind] }),
                                                    content: translateStudio("studioCopy.s1265e8292187", { p0: restyleSegments ? translateStudio("studioCopy.sf0437f5c9d80") : "" }),
                                                    okText: translateStudio("studioCopy.see393bde0a2c"),
                                                    cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                                                    centered: true,
                                                    onOk: () => regenerateAll.mutateAsync(kind),
                                                })
                                            }
                                        >
                                            {translateStudio("studioCopy.s03717b6f1070")}
                                            {CAST_KIND_LABEL[kind]}
                                        </Button>
                                    ))}
                                </div>
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s3909481ae334")} detail={translateStudio("studioCopy.s99d61ed946b5")} icon={<Cpu className="size-4" />} />
                                <div className="drama-cfg-models">
                                    {(Object.keys(CAPABILITY_META) as DramaCapability[]).map((capability) => (
                                        <div key={capability} className="drama-cfg-model">
                                            <div className="drama-cfg-model-label">
                                                <strong>{CAPABILITY_META[capability].label}</strong>
                                                <small>{CAPABILITY_META[capability].hint}</small>
                                            </div>
                                            <DramaModelPicker
                                                capability={capability}
                                                value={settings.models[capability]}
                                                aspectRatio={current.aspectRatio}
                                                placeholder={translateStudio("studioCopy.s9318be163367", { p0: CAPABILITY_META[capability].label })}
                                                onChange={(choice) => setModelChoice(capability, choice)}
                                            />
                                        </div>
                                    ))}
                                    <div className="drama-cfg-model">
                                        <div className="drama-cfg-model-label">
                                            <strong>{translateStudio("studioCopy.s458920ec58f7")}</strong>
                                            <small>{translateStudio("studioCopy.s633af44b4f6f")}</small>
                                        </div>
                                        <VideoResolutionField option={videoOption} value={settings.videoResolution} onChange={(videoResolution) => setSettings({ ...settings, videoResolution })} />
                                    </div>
                                </div>
                                {videoRatioProblem ? (
                                    <p className="drama-cfg-note">
                                        {translateStudio("studioCopy.se7e533183789")}
                                        {videoRatioProblem}
                                        {translateStudio("studioCopy.sd2d4638c16cc")}
                                    </p>
                                ) : null}
                                {videoResolutionProblem ? (
                                    <p className="drama-cfg-note">
                                        {translateStudio("studioCopy.se7e533183789")}
                                        {videoResolutionProblem}
                                        {translateStudio("studioCopy.s300ea4ba2ddb")}
                                        {videoOption?.defaultVideoResolution ? ` ${formatVideoResolutionLabel(videoOption.defaultVideoResolution)}` : ""}
                                        {translateStudio("studioCopy.s6920912112fc")}
                                    </p>
                                ) : null}
                                {videoOption?.generateAudio === false ? <p className="drama-cfg-note">{translateStudio("studioCopy.s7675c1570691")}</p> : null}
                            </section>
                        </div>
                        <aside className="drama-cfg-side">
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s37a3a796866b")} detail={translateStudio("studioCopy.s87b903a2d82f")} />
                                <dl className="drama-cfg-kv">
                                    <div>
                                        <dt>{translateStudio("studioCopy.s9b7a0bf8b525")}</dt>
                                        <dd>{current.aspectRatio}</dd>
                                    </div>
                                    <div>
                                        <dt>{translateStudio("studioCopy.s106de8b95d02")}</dt>
                                        <dd title={current.styleName}>{current.styleName || "—"}</dd>
                                    </div>
                                    <div>
                                        <dt>{translateStudio("studioCopy.sf195d8a24591")}</dt>
                                        <dd>{current.language}</dd>
                                    </div>
                                </dl>
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s0d3a35ab8ea0")} detail={translateStudio("studioCopy.sabf9efda2936")} />
                                <CompactRadios
                                    label={translateStudio("studioCopy.s0d3a35ab8ea0")}
                                    value={settings.reviewMode}
                                    options={(Object.keys(REVIEW_LABEL) as DramaReviewMode[]).map((mode) => ({ value: mode, ...REVIEW_LABEL[mode] }))}
                                    onChange={(reviewMode) => setSettings({ ...settings, reviewMode })}
                                />
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle
                                    title={translateStudio("studioCopy.s18317b0d6746")}
                                    detail={settings.mediaMode === "manual" ? translateStudio("studioCopy.sac3d10155b6d", { p0: summary.episodes.filter((episode) => episode.awaitingMedia).length }) : undefined}
                                />
                                <CompactRadios
                                    label={translateStudio("studioCopy.s18317b0d6746")}
                                    value={settings.mediaMode}
                                    options={(Object.keys(MEDIA_MODE_LABEL) as DramaMediaMode[]).map((mode) => ({ value: mode, ...MEDIA_MODE_LABEL[mode] }))}
                                    onChange={(mediaMode) => setSettings({ ...settings, mediaMode })}
                                />
                                {settings.mediaMode !== current.mediaMode && settings.mediaMode === "manual" ? <p className="drama-cfg-note">{translateStudio("studioCopy.sdc0f4ef322c9")}</p> : null}
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s3656248ae83b")} detail={translateStudio("studioCopy.sf2c46b9045e6")} />
                                <CompactRadios
                                    label={translateStudio("studioCopy.s3656248ae83b")}
                                    value={continuity}
                                    options={(Object.keys(VIDEO_CONTINUITY_LABEL) as DramaVideoContinuity[]).map((mode) => ({ value: mode, ...VIDEO_CONTINUITY_LABEL[mode] }))}
                                    onChange={(videoContinuity) => setSettings({ ...settings, videoContinuity })}
                                />
                                {continuity === "tail_frame" && videoOption && !videoOption.tailFrameChain ? <p className="drama-cfg-note">{translateStudio("studioCopy.s73ae5805a664")}</p> : null}
                                {continuity !== (current.videoContinuity || "tail_frame") ? <p className="drama-cfg-note">{translateStudio("studioCopy.sf908ad23bb53")}</p> : null}
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s122ea1aa134c")} detail={translateStudio("studioCopy.s799e06fc7f30")} />
                                <div className="drama-tabs drama-cfg-seg" role="radiogroup" aria-label={translateStudio("studioCopy.s122ea1aa134c")}>
                                    {CONCURRENCY.map((value) => (
                                        <button key={value} type="button" role="radio" className="drama-tab" aria-checked={settings.concurrency === value} onClick={() => setSettings({ ...settings, concurrency: value })}>
                                            {value}
                                        </button>
                                    ))}
                                </div>
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s441c04f4f2ba")} detail={translateStudio("studioCopy.s8d8d4a761c64")} />
                                <InputNumber
                                    className="!w-full"
                                    min={0}
                                    max={20}
                                    precision={0}
                                    value={settings.referenceLimit || 0}
                                    onChange={(value) => setSettings({ ...settings, referenceLimit: value || 0 })}
                                    suffix={translateStudio("studioCopy.sf56a049fcc23")}
                                    aria-label={translateStudio("studioCopy.s441c04f4f2ba")}
                                />
                                <p className="drama-cfg-note">{translateStudio("studioCopy.s717116c8bb4c")}</p>
                            </section>
                            <section className="drama-cfg-card">
                                <SettingsTitle title={translateStudio("studioCopy.s6454a351fa4a")} detail={translateStudio("studioCopy.s07e438b0c255")} />
                                <InputNumber
                                    className="!w-full"
                                    min={0}
                                    precision={0}
                                    value={budget}
                                    onChange={(value) => setBudget(value || 0)}
                                    suffix={translateStudio("studioCopy.s10939f548645")}
                                    aria-label={translateStudio("studioCopy.s6454a351fa4a")}
                                />
                                <div className="drama-budget-meter">
                                    <div className="drama-budget-track">
                                        <span className={usage >= 0.9 ? "is-warn" : ""} style={progressFillStyle(budgetMicro ? Math.max(usage * 100, spent + held ? 2 : 0) : 0)} />
                                    </div>
                                    <span>
                                        {translateStudio("studioCopy.sc84b431ed39c")}
                                        <b>{formatCredits(spent)}</b>
                                        {held > 0 ? translateStudio("studioCopy.s4921ca982614", { p0: formatCredits(held) }) : ""}
                                        {budgetMicro ? ` / ${formatCredits(budgetMicro)}` : translateStudio("studioCopy.s273cf3eedf4e")}
                                    </span>
                                </div>
                                {summary.production.canvasSpentMicrocredits > 0 ? (
                                    <p className="drama-cfg-note">
                                        {translateStudio("studioCopy.s96cd63a80592")}
                                        {formatCredits(Math.max(0, spent - summary.production.canvasSpentMicrocredits))}
                                        {translateStudio("studioCopy.s6a551c595ea6")}
                                        {formatCredits(summary.production.canvasSpentMicrocredits)}。
                                    </p>
                                ) : null}
                            </section>
                        </aside>
                    </div>
                </div>
            </section>
        </div>
    );
}

const EPISODE_MODE_OPTIONS: Array<{ value: DramaEpisodeMode; title: string; detail: string }> = [
    { value: "chapter", title: translateStudio("studioCopy.seddb1c87d215"), detail: translateStudio("studioCopy.s43e7b0e87642") },
    { value: "auto", title: translateStudio("studioCopy.sa5f4e65e0c97"), detail: translateStudio("studioCopy.sa7ce62aaa4f1") },
];

/**
 * 分集方式：只影响还没分集的章节。分集完成后已有的集可能写好了剧本，不再重新分组，
 * 之后用“逐集追加”继续；剧本与分镜作品总是每章一集。
 */
function EpisodeModeCard({ summary, settings, onChange }: { summary: DramaSummary; settings: DramaSettings; onChange: (patch: Pick<DramaSettings, "episodeMode" | "chaptersPerEpisode">) => void }) {
    const { production, episodes } = summary;
    const novel = (summary.project.sourceType || "novel") === "novel";
    const editable = novel && !production.planDone;
    const mode = settings.episodeMode || (production.planDone ? undefined : "auto");
    const perEpisode = settings.chaptersPerEpisode || 1;
    const current = !novel
        ? translateStudio("studioCopy.sc5b32afedfe8")
        : settings.episodeMode === "chapter"
          ? perEpisode > 1
              ? translateStudio("studioCopy.s7b4cbfec0f76", { p0: perEpisode })
              : translateStudio("studioCopy.s1c00fe3e10c7")
          : settings.episodeMode === "auto"
            ? translateStudio("studioCopy.sa5f4e65e0c97")
            : translateStudio("studioCopy.s94a2179ad0ff");
    return (
        <section className="drama-cfg-card">
            <SettingsTitle title={translateStudio("studioCopy.sb2435b0eb2c1")} detail={editable ? translateStudio("studioCopy.s9d9edbf21cfc") : translateStudio("studioCopy.s65c687c0b965")} icon={<Film className="size-4" />} />
            {editable ? (
                <div className="grid gap-3">
                    <CompactRadios
                        label={translateStudio("studioCopy.sb2435b0eb2c1")}
                        value={mode || "auto"}
                        options={EPISODE_MODE_OPTIONS}
                        onChange={(value) => onChange({ episodeMode: value, chaptersPerEpisode: value === "chapter" ? perEpisode : undefined })}
                    />
                    {mode === "chapter" ? <EpisodeGroupField value={perEpisode} onChange={(value) => onChange({ episodeMode: "chapter", chaptersPerEpisode: value })} chapterCount={Math.max(0, production.chapterCount - production.planCursor)} /> : null}
                    {production.planCursor > 0 ? (
                        <p className="drama-cfg-note">
                            {translateStudio("studioCopy.s6044e9f095e0")}
                            {production.planCursor}
                            {translateStudio("studioCopy.s831b86883da6")}
                            {episodes.length}
                            {translateStudio("studioCopy.s2ffa8155be3e")}
                        </p>
                    ) : null}
                </div>
            ) : (
                <p className="drama-cfg-note">
                    {current}
                    {translateStudio("studioCopy.sc8b281787653")}
                    {production.chapterCount}
                    {translateStudio("studioCopy.s7b5a5d75887b")}
                    {episodes.length}
                    {translateStudio("studioCopy.s5bbadd8f8c4f")}
                </p>
            )}
        </section>
    );
}

/** 侧栏里的紧凑单选列表：一行标题，说明作为次要文字，选中态只改边框和底色。 */
function CompactRadios<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: Array<{ value: V; title: string; detail: string }>; onChange: (value: V) => void }) {
    return (
        <div className="drama-cfg-radios" role="radiogroup" aria-label={label}>
            {options.map((option) => (
                <button key={option.value} type="button" role="radio" aria-checked={value === option.value} className="drama-cfg-radio" onClick={() => onChange(option.value)}>
                    <span className="drama-radio" aria-hidden />
                    <span className="min-w-0">
                        <strong>{option.title}</strong>
                        <small>{option.detail}</small>
                    </span>
                </button>
            ))}
        </div>
    );
}

function SettingsTitle({ title, detail, icon }: { title: string; detail?: string; icon?: ReactNode }) {
    return (
        <div className="drama-settings-title">
            <h3>
                {icon}
                {title}
            </h3>
            {detail ? <span>{detail}</span> : null}
        </div>
    );
}
