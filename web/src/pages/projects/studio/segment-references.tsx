import { translate as translateStudio } from "@/i18n";
import { useRef, useState, type ReactNode } from "react";
import { App, Button, Input } from "antd";
import { ArrowDown, ArrowUp, Check, Library, Plus, RotateCcw, Search, Upload, ZoomIn } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { CanvasImagePreview } from "@/components/canvas/canvas-image-preview";
import { AppDrawer } from "@/components/ui/product/app-drawer";
import { SegmentedControl } from "@/components/ui/base/segmented-control";
import type { DramaCast, DramaSegment, DramaSegmentReferencePatch, DramaShot } from "@/services/api/drama";
import { uploadResourceFile } from "@/services/api/resources";
import { linkProjectAsset } from "@/services/api/projects";
import { MediaThumb, parseList } from "../drama-shared";
import { CastLibraryPicker } from "./cast-library-picker";
import { CastVoicePreview } from "./cast-voice";
import { referenceMissingReason } from "./segment-parts";
import { EpisodeReferencePicker, ProjectReferencePicker, type ReferenceImageAsset } from "./segment-project-images";
import "./asset-kind.css";

const ASSET_KINDS = ["character", "scene", "prop"] as const;
const KIND_LABEL = { character: translateStudio("studioCopy.sc47b54e84e79"), scene: translateStudio("studioCopy.s904dd029c768"), prop: translateStudio("studioCopy.s7483f8ec95d8"), image: translateStudio("studioCopy.s9af69965f173") };
type AssetKind = keyof typeof KIND_LABEL;
type Reference = DramaSegment["request"]["references"][number];

function moved<T>(items: T[], from: number, to: number) {
    const result = [...items];
    const [item] = result.splice(from, 1);
    result.splice(to, 0, item);
    return result;
}

function castName(cast: DramaCast) {
    return `${cast.name}${cast.lookName ? ` · ${cast.lookName}` : ""}`;
}

/** 分组只改变展示；保存的 ID 顺序仍是提示词编号和模型发送顺序。 */
export function ReferenceBoard({
    projectId,
    segment,
    shots,
    castById,
    busy: saving,
    onSave,
    onOpenCast,
    onOpenAssets,
}: {
    projectId: string;
    segment: DramaSegment;
    shots: DramaShot[];
    castById: Map<string, DramaCast>;
    busy: boolean;
    onSave: (patch: DramaSegmentReferencePatch) => Promise<unknown>;
    onOpenCast: (id: string) => void;
    onOpenAssets: () => void;
}) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const [menuOpen, setMenuOpen] = useState(false);
    const [libraryOpen, setLibraryOpen] = useState(false);
    const [projectSource, setProjectSource] = useState<"project" | "episode" | null>(null);
    const [uploading, setUploading] = useState(false);
    const [addingImage, setAddingImage] = useState(false);
    const [uploadDraft, setUploadDraft] = useState<{ resourceId: string; name: string }>();
    const [voiceDraft, setVoiceDraft] = useState<string[] | null>(null);
    const [preview, setPreview] = useState<{ resourceId: string; name: string }>();
    const fileRef = useRef<HTMLInputElement>(null);
    const busy = saving || uploading || addingImage;
    const openPreview = (image: { resourceId: string; name: string }) => {
        setMenuOpen(false);
        setPreview(image);
    };
    const { request } = segment;
    const ids = request.references.filter((ref) => ref.castId).map((ref) => ref.castId);
    const images = request.references.filter((ref) => !ref.castId && ref.resourceId).map((ref) => ({ resourceId: ref.resourceId!, name: ref.name }));
    const refsById = new Map(request.references.filter((ref) => ref.castId).map((ref) => [ref.castId, ref]));
    const selectedVoices = voiceDraft ?? (request.audioReferences || []).map((voice) => voice.castId);
    const audioLimit = request.modelMaxAudios || 0;
    const save = (patch: DramaSegmentReferencePatch) => {
        // 父层 mutation 显示错误；失败后保留服务端选择和本地尚未保存的音色。
        void onSave(patch).catch(() => {});
    };
    const saveIDs = (next: string[]) => save({ referenceCastIds: next });
    const toggleCast = (cast: DramaCast) => {
        if (ids.includes(cast.id)) saveIDs(ids.filter((id) => id !== cast.id));
        else {
            const last = ids.findLastIndex((id) => castById.get(id)?.kind === cast.kind);
            const next = [...ids];
            next.splice(last < 0 ? next.length : last + 1, 0, cast.id);
            saveIDs(next);
        }
    };
    const addImage = async (resourceId: string, name: string, asset?: ReferenceImageAsset) => {
        if (!projectId || !resourceId) throw new Error(translateStudio("studioCopy.s06d1029050b0"));
        setAddingImage(true);
        try {
            await linkProjectAsset(projectId, { assetId: asset?.assetId || resourceId, category: asset?.category || "material", title: name, source: "uploaded" });
            void queryClient.invalidateQueries({ queryKey: ["project-asset-picker", projectId] });
            if (request.references.some((ref) => ref.resourceId === resourceId)) {
                message.info(translateStudio("studioCopy.s0dec0ba0aa9a"));
                return;
            }
            await onSave({ referenceImages: [...images, { resourceId, name }] });
        } finally {
            setAddingImage(false);
        }
    };
    const upload = async (file: File) => {
        if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
            message.error(translateStudio("studioCopy.sb184df5bf195"));
            return;
        }
        setUploading(true);
        try {
            const resource = await uploadResourceFile(file, "image", { fileName: file.name });
            const draft = { resourceId: resource.id, name: file.name.replace(/\.[^.]+$/, "") };
            setUploadDraft(draft);
            await addImage(draft.resourceId, draft.name);
            setUploadDraft(undefined);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sa169bd9ab2c2"));
        } finally {
            setUploading(false);
        }
    };

    const activeKinds = [...new Set(ids.map((id) => castById.get(id)?.kind).filter((kind): kind is DramaCast["kind"] => Boolean(kind)))];
    const groupOrder = [...activeKinds, ...ASSET_KINDS.filter((kind) => !activeKinds.includes(kind))];
    const groupedIDs = (kind: DramaCast["kind"]) => ids.filter((id) => castById.get(id)?.kind === kind);
    const moveGroup = (kind: DramaCast["kind"], direction: number) => {
        const index = activeKinds.indexOf(kind);
        saveIDs(moved(activeKinds, index, index + direction).flatMap(groupedIDs));
    };
    const moveCast = (cast: DramaCast, direction: number) => {
        const group = groupedIDs(cast.kind);
        const reordered = moved(group, group.indexOf(cast.id), group.indexOf(cast.id) + direction);
        saveIDs(activeKinds.flatMap((kind) => (kind === cast.kind ? reordered : groupedIDs(kind))));
    };

    const visible = new Set(ids);
    for (const shot of shots) {
        for (const id of [...parseList(shot.castIdsJson), ...parseList(shot.lookCastIdsJson), ...parseList(shot.propIdsJson), shot.sceneCastId || ""]) {
            if (id) visible.add(id);
        }
    }
    // 没选参考图的说话人仍需保留人物卡，让音色可以独立关闭。
    for (const id of new Set([...selectedVoices, ...(request.audioReferences || []).map((voice) => voice.castId)])) {
        if (!ids.some((castId) => (castById.get(castId)?.parentId || castId) === id)) visible.add(id);
    }
    for (const id of visible) {
        const parentId = castById.get(id)?.parentId;
        if (parentId && !ids.includes(parentId)) visible.delete(parentId);
    }
    const voiceControls = (cast: DramaCast) => {
        const character = cast.parentId ? castById.get(cast.parentId) : cast;
        if (!character || character.kind !== "character") return null;
        const selected = selectedVoices.includes(character.id);
        const audio = request.audioReferences?.find((voice) => voice.castId === character.id);
        return (
            <div className="drama-sdx-asset-voice" aria-label={translateStudio("studioCopy.see012ddee9ee", { p0: character.name })}>
                <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={translateStudio("studioCopy.sc129a7e1d23e", { p0: selected ? translateStudio("studioCopy.s3fd47edce45b") : translateStudio("studioCopy.s8da97ddda990"), p1: character.name })}
                    disabled={busy || (!selected && (!character.voiceSampleResourceId || selectedVoices.length >= audioLimit))}
                    onClick={() => setVoiceDraft(selected ? selectedVoices.filter((id) => id !== character.id) : [...selectedVoices, character.id])}
                >
                    {selected ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                    {translateStudio("library.tasks.params.voice")}
                    {selected ? translateStudio("studioCopy.s8a4ef3e48e4e") : translateStudio("account.payment.status.closed")}
                </button>
                <CastVoicePreview resourceId={character.voiceSampleResourceId} name={character.name} />
                <small>
                    {voiceDraft !== null
                        ? translateStudio("studioCopy.s192a61bb15de")
                        : audio
                          ? audio.sent
                              ? translateStudio("studioCopy.sad1153788a35", { p0: audio.label })
                              : audio.note
                          : !character.voiceSampleResourceId
                            ? translateStudio("studioCopy.s001bc873992f")
                            : cast.parentId
                              ? translateStudio("studioCopy.s98e80988b763")
                              : ""}
                </small>
            </div>
        );
    };
    const renderCast = (cast: DramaCast) => {
        const ref = refsById.get(cast.id);
        const group = groupedIDs(cast.kind);
        const index = group.indexOf(cast.id);
        return (
            <AssetCard
                key={cast.id}
                name={castName(cast)}
                kind={KIND_LABEL[cast.kind]}
                assetKind={cast.kind}
                resourceId={ref?.resourceId || cast.imageResourceId}
                badge={ref?.label}
                checked={Boolean(ref)}
                disabled={busy}
                note={ref ? (ref.sent ? translateStudio("studioCopy.saf8c2506f224") : translateStudio("studioCopy.sc84da134341d", { p0: referenceMissingReason(segment, cast, ref.resourceId) })) : translateStudio("studioCopy.s0ed75a373cc7")}
                onToggle={() => toggleCast(cast)}
                onOpen={() => onOpenCast(cast.id)}
                onPreview={openPreview}
                onRaise={index > 0 ? () => moveCast(cast, -1) : undefined}
                onLower={index >= 0 && index < group.length - 1 ? () => moveCast(cast, 1) : undefined}
            >
                {voiceControls(cast)}
            </AssetCard>
        );
    };
    const renderImage = (ref: Reference) => {
        const index = images.findIndex((image) => image.resourceId === ref.resourceId);
        return (
            <AssetCard
                key={ref.resourceId}
                name={ref.name}
                kind={KIND_LABEL.image}
                assetKind="image"
                resourceId={ref.resourceId}
                badge={ref.label}
                checked
                disabled={busy}
                note={ref.sent ? translateStudio("studioCopy.saf8c2506f224") : translateStudio("studioCopy.sc84da134341d", { p0: referenceMissingReason(segment, undefined, ref.resourceId) })}
                onToggle={() => save({ referenceImages: images.filter((image) => image.resourceId !== ref.resourceId) })}
                onPreview={openPreview}
                onRaise={index > 0 ? () => save({ referenceImages: moved(images, index, index - 1) }) : undefined}
                onLower={index < images.length - 1 ? () => save({ referenceImages: moved(images, index, index + 1) }) : undefined}
            />
        );
    };
    const first = segment.index === 0 && !request.firstFrameResourceId && !request.firstFramePending;
    const voiceActions = (
        <>
            {segment.audioReferenceMode === "custom" ? (
                <Button size="small" type="text" disabled={busy || voiceDraft !== null} onClick={() => save({ autoAudioReferences: true })}>
                    {translateStudio("studioCopy.s7af74e1b84a8")}
                </Button>
            ) : null}
            {voiceDraft !== null ? (
                <>
                    <Button
                        size="small"
                        disabled={busy || selectedVoices.length > audioLimit}
                        onClick={() => {
                            void onSave({ audioCastIds: selectedVoices })
                                .then(() => setVoiceDraft(null))
                                .catch(() => {});
                        }}
                    >
                        {translateStudio("studioCopy.sd52afbb7b9dd")}
                    </Button>
                    <Button size="small" type="text" disabled={busy} onClick={() => setVoiceDraft(null)}>
                        {translateStudio("studioCopy.s6127f5413ba6")}
                    </Button>
                </>
            ) : null}
        </>
    );
    return (
        <section className="drama-sdx-section" aria-label={translateStudio("studioCopy.sb0332e8d0281")}>
            <div className="drama-sdx-section-head">
                <strong>{translateStudio("studioCopy.s8bb9d2a9861d")}</strong>
                <span className="drama-sdx-count">
                    {request.references.length}
                    {translateStudio("studioCopy.sc8e5f749b259")}
                    {request.references.filter((ref) => ref.sent).length}
                    {translateStudio("studioCopy.sf56a049fcc23")}
                </span>
                <small>
                    {segment.referenceMode === "custom" ? translateStudio("studioCopy.s3fafbd5dffd1") : translateStudio("studioCopy.s0edb541a6e6c")}
                    {translateStudio("studioCopy.sbaa0677523f2")}
                    {request.referenceCapacity}
                    {translateStudio("studioCopy.sf56a049fcc23")}
                    {request.modelMaxImages ? translateStudio("studioCopy.sda9fad161320", { p0: request.modelMaxImages }) : ""}
                </small>
                {segment.referenceMode === "custom" ? (
                    <Button size="small" type="text" disabled={busy} icon={<RotateCcw className="size-3.5" />} onClick={() => save({ autoReferences: true })}>
                        {translateStudio("studioCopy.s09df5cd375ee")}
                    </Button>
                ) : null}
            </div>
            <div className="drama-sdx-assets-foot">
                <Button size="small" icon={<Library className="size-3.5" />} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
                    {translateStudio("studioCopy.s018c9425d129")}
                </Button>
                <AppDrawer
                    open={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    title={translateStudio("studioCopy.s1748e2818948")}
                    size="min(1040px, 100vw)"
                    rootClassName="drama-root drama-asset-drawer"
                    extra={
                        <Button
                            onClick={() => {
                                setMenuOpen(false);
                                onOpenAssets();
                            }}
                        >
                            {translateStudio("studioCopy.s4f7c8b3a62f9")}
                        </Button>
                    }
                >
                    <AssetMenu
                        casts={[...castById.values()]}
                        images={request.references.filter((ref) => !ref.castId)}
                        ids={ids}
                        busy={busy}
                        renderCast={renderCast}
                        renderImage={renderImage}
                        voiceActions={
                            voiceDraft !== null ? (
                                <>
                                    <small>
                                        {translateStudio("library.tasks.params.voice")}
                                        {selectedVoices.length}/{audioLimit}
                                    </small>
                                    {voiceActions}
                                </>
                            ) : null
                        }
                        onLibrary={() => {
                            setMenuOpen(false);
                            setLibraryOpen(true);
                        }}
                        onUpload={() => fileRef.current?.click()}
                        onProject={(source) => {
                            setMenuOpen(false);
                            setProjectSource(source);
                        }}
                    />
                </AppDrawer>
                <Button size="small" icon={<Library className="size-3.5" />} disabled={busy} onClick={() => setLibraryOpen(true)}>
                    {translateStudio("studioCopy.s808590547f85")}
                </Button>
                <Button size="small" icon={<Upload className="size-3.5" />} loading={uploading} disabled={busy} onClick={() => fileRef.current?.click()}>
                    {translateStudio("library.assets.page.uploadImages")}
                </Button>
                <Button size="small" type="text" onClick={onOpenAssets}>
                    {translateStudio("studioCopy.s4f7c8b3a62f9")}
                </Button>
            </div>
            {uploadDraft && !busy ? (
                <div className="drama-sdx-assets-foot" role="status">
                    <span>
                        「{uploadDraft.name}
                        {translateStudio("studioCopy.sb326240546bf")}
                    </span>
                    <Button
                        size="small"
                        onClick={() => {
                            void addImage(uploadDraft.resourceId, uploadDraft.name)
                                .then(() => setUploadDraft(undefined))
                                .catch((error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sa169bd9ab2c2")));
                        }}
                    >
                        {translateStudio("studioCopy.sa7db2480deba")}
                    </Button>
                    <Button size="small" type="text" onClick={() => setUploadDraft(undefined)}>
                        {translateStudio("studioCopy.scbe76a3a3aae")}
                    </Button>
                </div>
            ) : null}
            {request.references.length ? (
                <div className="drama-reference-strip" aria-label={translateStudio("studioCopy.s5797a8453202")}>
                    {request.references.map((ref) => {
                        const cast = castById.get(ref.castId);
                        const resourceId = ref.resourceId || cast?.imageResourceId;
                        const name = cast ? castName(cast) : ref.name;
                        return (
                            <button
                                type="button"
                                key={ref.castId || ref.resourceId || ref.label}
                                className="drama-reference-tile"
                                data-asset-kind={ref.kind}
                                disabled={!resourceId}
                                aria-label={`${name} · ${ref.label} · ${ref.sent ? translateStudio("studioCopy.saf8c2506f224") : translateStudio("studioCopy.s0decc7cf494c")}`}
                                title={ref.sent ? translateStudio("studioCopy.s6609710aa3b9", { p0: name }) : referenceMissingReason(segment, cast, ref.resourceId)}
                                onClick={() => resourceId && openPreview({ resourceId, name })}
                            >
                                <span className="drama-reference-tile-image">
                                    <MediaThumb resourceId={resourceId} alt={name} fallback={<Library className="size-5" />} />
                                </span>
                                <strong>{name}</strong>
                                <span>
                                    <span className="drama-asset-kind">{KIND_LABEL[ref.kind]}</span>
                                    <span>{ref.label}</span>
                                </span>
                                {!ref.sent ? <small>{translateStudio("studioCopy.s0decc7cf494c")}</small> : null}
                            </button>
                        );
                    })}
                </div>
            ) : (
                <p className="drama-sdx-hint">{translateStudio("studioCopy.s617eea8a27f3")}</p>
            )}
            <div className="drama-sdx-frame-note">
                {request.firstFrameResourceId ? (
                    <button type="button" aria-label={translateStudio("studioCopy.s0b8b197f7866")} onClick={() => setPreview({ resourceId: request.firstFrameResourceId!, name: translateStudio("studioCopy.s8bac7ae57174") })}>
                        <MediaThumb resourceId={request.firstFrameResourceId} alt={translateStudio("studioCopy.s8bac7ae57174")} />
                    </button>
                ) : null}
                <span>
                    {first
                        ? translateStudio("studioCopy.s3ffd76e271e3")
                        : `${request.tailFrameAsReference ? translateStudio("studioCopy.seaff87f1167e") : translateStudio("canvasC.videoPromptTools.startFrame")}：${request.firstFrameResourceId ? translateStudio("studioCopy.sdae8a7c49417", { p0: segment.index }) : translateStudio("studioCopy.s2b2b1dba700d", { p0: segment.index })}`}
                </span>
            </div>
            <details className="drama-reference-settings">
                <summary>
                    {translateStudio("studioCopy.s9c706bfecb0e")}
                    {voiceDraft !== null ? translateStudio("studioCopy.s68cea7d02b54") : ""}
                </summary>
                {groupOrder.map((kind) => {
                    const group = [...ids.map((id) => castById.get(id)).filter((cast): cast is DramaCast => Boolean(cast)), ...[...castById.values()].filter((cast) => visible.has(cast.id) && !ids.includes(cast.id))].filter((cast) => cast.kind === kind);
                    const index = activeKinds.indexOf(kind);
                    return (
                        <section className="drama-sdx-asset-group" aria-label={translateStudio("studioCopy.s9761022a0f98", { p0: KIND_LABEL[kind] })} key={kind}>
                            <div className="drama-sdx-group-head">
                                <strong className="drama-asset-kind" data-asset-kind={kind}>
                                    {KIND_LABEL[kind]}
                                </strong>
                                <small>
                                    {groupedIDs(kind).length}
                                    {translateStudio("studioCopy.sc451572736ed")}
                                </small>
                                <Button
                                    size="small"
                                    type="text"
                                    disabled={busy || index <= 0}
                                    aria-label={translateStudio("studioCopy.s0beb8ce9affb", { p0: KIND_LABEL[kind] })}
                                    icon={<ArrowUp className="size-3.5" />}
                                    onClick={() => moveGroup(kind, -1)}
                                />
                                <Button
                                    size="small"
                                    type="text"
                                    disabled={busy || index < 0 || index === activeKinds.length - 1}
                                    aria-label={translateStudio("studioCopy.sbc96c82386d8", { p0: KIND_LABEL[kind] })}
                                    icon={<ArrowDown className="size-3.5" />}
                                    onClick={() => moveGroup(kind, 1)}
                                />
                            </div>
                            {kind === "character" ? (
                                <div className="drama-sdx-assets-foot">
                                    <small>
                                        {translateStudio("library.tasks.params.voice")}
                                        {selectedVoices.length}/{audioLimit} · {segment.audioReferenceMode === "custom" ? translateStudio("studioCopy.s187b88cd44e4") : translateStudio("studioCopy.s1652c27d6684")} ·{" "}
                                        {audioLimit ? translateStudio("studioCopy.s9f1a402aba46", { p0: audioLimit }) : translateStudio("studioCopy.s30182f2cd1f0")}
                                    </small>
                                    {voiceActions}
                                </div>
                            ) : null}
                            {kind === "character" && selectedVoices.length > audioLimit ? <p className="drama-sdx-hint is-error">{translateStudio("studioCopy.sba350f7289bf")}</p> : null}
                            {group.length ? (
                                <div className="drama-sdx-assets">{group.map(renderCast)}</div>
                            ) : (
                                <p className="drama-sdx-hint">
                                    {translateStudio("account.settings.memory.none")}
                                    {KIND_LABEL[kind]}
                                    {translateStudio("studioCopy.s58c4f9d14180")}
                                </p>
                            )}
                        </section>
                    );
                })}
                {images.length ? (
                    <section className="drama-sdx-asset-group" aria-label={translateStudio("studioCopy.s5e1740348d9b")}>
                        <div className="drama-sdx-group-head">
                            <strong>{translateStudio("studioCopy.s828cd5b24871")}</strong>
                            <small>{translateStudio("studioCopy.s720af9febe9c")}</small>
                        </div>
                        <div className="drama-sdx-assets">{request.references.filter((ref) => !ref.castId).map(renderImage)}</div>
                    </section>
                ) : null}
                <small className="drama-sdx-hint">{translateStudio("studioCopy.sd8de6c9c9571")}</small>
            </details>
            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void upload(file);
                }}
            />
            <CastLibraryPicker open={libraryOpen} cast={{ kind: "character", name: segment.title }} segment onClose={() => setLibraryOpen(false)} onPick={addImage} />
            {projectSource === "project" ? <ProjectReferencePicker projectId={projectId} onClose={() => setProjectSource(null)} onPick={addImage} /> : null}
            {projectSource === "episode" ? <EpisodeReferencePicker projectId={projectId} onClose={() => setProjectSource(null)} onPick={addImage} /> : null}
            {preview ? <CanvasImagePreview storageKey={`resource:${preview.resourceId}`} alt={preview.name} onClose={() => setPreview(undefined)} /> : null}
        </section>
    );
}

/** 二级资产菜单保留已选项；搜索角色名、别名或造型名后可直接添加或移除。 */
function AssetMenu({
    casts,
    images,
    ids,
    busy,
    renderCast,
    renderImage,
    voiceActions,
    onLibrary,
    onUpload,
    onProject,
}: {
    casts: DramaCast[];
    images: Reference[];
    ids: string[];
    busy: boolean;
    renderCast: (cast: DramaCast) => ReactNode;
    renderImage: (ref: Reference) => ReactNode;
    voiceActions: ReactNode;
    onLibrary: () => void;
    onUpload: () => void;
    onProject: (source: "project" | "episode") => void;
}) {
    const [kind, setKind] = useState<AssetKind | "all">("all");
    const [query, setQuery] = useState("");
    const needle = query.trim().toLocaleLowerCase();
    const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
    const filteredCasts = casts.filter((cast) => (kind === "all" || cast.kind === kind) && matches(`${castName(cast)} ${parseList(cast.aliasesJson).join(" ")}`));
    const filteredImages = kind === "all" || kind === "image" ? images.filter((ref) => matches(ref.name)) : [];
    return (
        <div className="drama-root drama-sdx-asset-menu" aria-label={translateStudio("studioCopy.s42f7601f8df0")}>
            <Input
                allowClear
                value={query}
                prefix={<Search className="size-3.5" />}
                placeholder={translateStudio("studioCopy.sf7d659a92a8b")}
                aria-label={translateStudio("canvasA.assetView.searchPlaceholder")}
                onChange={(event) => setQuery(event.target.value)}
            />
            <SegmentedControl<AssetKind | "all">
                ariaLabel={translateStudio("studioCopy.s8e14f176fa77")}
                value={kind}
                onChange={setKind}
                options={(["all", ...ASSET_KINDS, "image"] as const).map((value) => ({
                    value,
                    label: (
                        <>
                            <span data-asset-kind={value === "all" ? undefined : value} className={value === "all" ? undefined : "drama-asset-kind"}>
                                {value === "all" ? translateStudio("studioCopy.s5c55a67935af") : KIND_LABEL[value]}
                            </span>
                            <span className="app-segmented-count">{value === "all" ? casts.length + images.length : value === "image" ? images.length : casts.filter((cast) => cast.kind === value).length}</span>
                        </>
                    ),
                }))}
            />
            <div className="drama-sdx-asset-menu-results">
                {filteredCasts.map(renderCast)}
                {filteredImages.map(renderImage)}
                {!filteredCasts.length && !filteredImages.length ? <p className="drama-sdx-hint">{translateStudio("studioCopy.s471ca58619d9")}</p> : null}
            </div>
            <div className="drama-sdx-assets-foot">
                <small>
                    {translateStudio("studioCopy.s889839915c3f")}
                    {ids.length + images.length}
                    {translateStudio("studioCopy.s27f8aac56b4b")}
                </small>
                <Button size="small" disabled={busy} onClick={() => onProject("project")}>
                    {translateStudio("studioCopy.sd22367c9e67c")}
                </Button>
                <Button size="small" disabled={busy} onClick={() => onProject("episode")}>
                    {translateStudio("studioCopy.sfe7a941e3bdf")}
                </Button>
                <Button size="small" disabled={busy} onClick={onLibrary}>
                    {translateStudio("studioCopy.s808590547f85")}
                </Button>
                <Button size="small" disabled={busy} onClick={onUpload}>
                    {translateStudio("canvasPage.batchReferences.uploadLabel")}
                </Button>
            </div>
            {voiceActions ? <div className="drama-sdx-assets-foot">{voiceActions}</div> : null}
        </div>
    );
}

function AssetCard({
    name,
    kind,
    assetKind,
    resourceId,
    badge,
    checked,
    disabled,
    note,
    onToggle,
    onOpen,
    onPreview,
    onRaise,
    onLower,
    children,
}: {
    name: string;
    kind: string;
    assetKind: AssetKind;
    resourceId?: string;
    badge?: string;
    checked: boolean;
    disabled: boolean;
    note: string;
    onToggle: () => void;
    onOpen?: () => void;
    onPreview: (image: { resourceId: string; name: string }) => void;
    onRaise?: () => void;
    onLower?: () => void;
    children?: ReactNode;
}) {
    return (
        <article className={`drama-sdx-asset ${checked ? "is-checked" : ""}`} data-asset-kind={assetKind} aria-label={translateStudio("studioCopy.s34840b4f65ed", { p0: name })}>
            <button
                type="button"
                className="drama-sdx-asset-thumb"
                disabled={!resourceId}
                aria-label={translateStudio("studioCopy.s876516e613af", { p0: name })}
                onClick={() => {
                    if (resourceId) onPreview({ resourceId, name });
                }}
            >
                <MediaThumb resourceId={resourceId} alt={name} fallback={<span>{resourceId ? translateStudio("studioCopy.s62cab5ebabfe") : translateStudio("studioCopy.sef3bcb6ae148", { p0: kind })}</span>} />
                {badge ? <em>{badge}</em> : null}
                {resourceId ? <ZoomIn className="drama-sdx-asset-zoom size-4" /> : null}
            </button>
            {onOpen ? (
                <button type="button" className="drama-sdx-asset-text" onClick={onOpen} aria-label={translateStudio("studioCopy.sba31b8137947", { p0: name })}>
                    <b>{name}</b>
                </button>
            ) : (
                <strong className="drama-sdx-asset-text">{name}</strong>
            )}
            <span className="drama-asset-kind">{kind}</span>
            <small className="drama-sdx-asset-note">{note}</small>
            <div className="drama-sdx-asset-actions">
                <Button
                    size="small"
                    type="text"
                    icon={checked ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                    disabled={disabled}
                    aria-pressed={checked}
                    aria-label={checked ? translateStudio("studioCopy.s80191155f863", { p0: name }) : translateStudio("studioCopy.s4afa51585486", { p0: name })}
                    onClick={onToggle}
                >
                    {checked ? translateStudio("studioCopy.sbf155b927585") : translateStudio("studioCopy.s0877e4e7b85f")}
                </Button>
                {checked ? (
                    <>
                        <Button size="small" type="text" disabled={disabled || !onRaise} icon={<ArrowUp className="size-3.5" />} aria-label={translateStudio("studioCopy.s33682815fc09", { p0: name })} onClick={onRaise} />
                        <Button size="small" type="text" disabled={disabled || !onLower} icon={<ArrowDown className="size-3.5" />} aria-label={translateStudio("studioCopy.s664b134782c4", { p0: name })} onClick={onLower} />
                    </>
                ) : null}
            </div>
            {children}
        </article>
    );
}
