import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { App, Button, Dropdown, Input, InputNumber, Popover, Select } from "antd";
import { CachedResourceImage } from "@/components/cached-resource-image";
import { AntTooltip as Tooltip } from "@/components/ui/base/tooltip/ant-tooltip";
import { AlertTriangle, Box, Brush, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Film, Info, Loader2, MessageCircle, Pencil, Play, Plus, RotateCcw, Trash2, X, PenLine } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { TRANSITION_LABEL } from "@/lib/drama/storyboard";
import type { DramaCast, DramaEpisodeDetail, DramaModelChoice, DramaSegment, DramaSegmentReferencePatch, DramaShot, DramaShotPatch, DramaTake, DramaTransition } from "@/services/api/drama";
import { ReferenceBoard } from "./segment-references";
import { SegmentPromptRewrite } from "./segment-prompt-rewrite";
import { dramaChoiceKey, dramaVideoResolutionValue } from "@/lib/drama/model-choice";
import { formatVideoResolutionLabel } from "@/lib/video-generation-options";

import { DramaModelPicker, useDramaModelCatalog } from "../drama-model-picker";
import { useEffectiveConfig } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";
import { dramaSegmentQuoteMissing, dramaSegmentVideoRequirements, dramaVideoOptionFor, SEGMENT_NO_QUOTE_HINT } from "./segment-quote";

import { CAST_KIND_LABEL, formatCredits, mediaBusy, MediaThumb } from "../drama-shared";
import { promptReady, secondsLabel, SegmentStatus, SegmentVideo, videoWaitLabel } from "./segment-parts";
import { DramaTakeList, shortModelName } from "./take-list";
import { CanvasResourceMentionTextarea } from "@/components/canvas/canvas-resource-mention-textarea";
import { buildDramaPromptReferences, DRAMA_ASSET_KIND_LABEL } from "@/lib/drama/asset-references";
import "./asset-kind.css";

const SHOT_SIZES = [translateStudio("studioCopy.s1ea74a0fc83a"), translateStudio("studioCopy.s4c5520c4cf6f"), translateStudio("studioCopy.s9f5579e35c8b"), translateStudio("studioCopy.s3daa593fc128"), translateStudio("studioCopy.s813c670d5c33")];
const CAMERAS = [
    translateStudio("studio.lockedOffCamera"),
    translateStudio("studioCopy.s7e92752bff47"),
    translateStudio("studioCopy.sf48ed2bf98a0"),
    translateStudio("studioCopy.s390211f48fca"),
    translateStudio("studioCopy.s383a53d95c2c"),
    translateStudio("studioCopy.sb88b3a190b39"),
    translateStudio("studioCopy.sea3c55730077"),
    translateStudio("studioCopy.s4d678069287d"),
];

const PROMPT_NOTICE: Record<DramaSegment["promptStatus"], string> = {
    none: translateStudio("studioCopy.s42f22c30d551"),
    queued: translateStudio("studioCopy.sda09c5eb2cff"),
    running: translateStudio("studioCopy.s09eb59f78e44"),
    ready: "",
    stale: translateStudio("studioCopy.s981366fc6687"),
    conflict: translateStudio("studioCopy.s790def89d077"),
    review: translateStudio("studioCopy.s7f018d818d4a"),
    failed: translateStudio("studioCopy.sa610f691bac4"),
};

const OPERATION_LABEL: Record<DramaSegment["request"]["operation"], string> = {
    image_to_video: translateStudio("studioCopy.s82fe43ac3392"),
    reference_to_video: translateStudio("studioCopy.s981e0ed2927a"),
    text_to_video: translateStudio("canvasC.videoPromptTools.textMode"),
    "": translateStudio("studioCopy.s898f3c720c27"),
};

type Props = {
    detail?: DramaEpisodeDetail;
    segmentIndex?: number;
    shotId?: string;
    castById: Map<string, DramaCast>;
    aspectRatio: string;
    busy: boolean;
    writing: boolean;
    onClose: () => void;
    onNavigate: (segmentIndex: number, shotId?: string) => void;
    onPatchShot: (shot: DramaShot, patch: DramaShotPatch) => void;
    /** 在镜头前后插入空镜头；不传时不显示插入入口。 */
    onInsertShot?: (shot: DramaShot, position: "before" | "after") => void;
    /** 删除镜头；剧情段唯一的镜头不能删。 */
    onDeleteShot?: (shot: DramaShot) => void;
    onDiscussShot?: (shot: DramaShot) => void;
    onSavePrompt: (segment: DramaSegment, override: string) => Promise<unknown>;
    /** 指定本段参考图；null 恢复按镜头自动取。 */
    onSaveReferences: (segment: DramaSegment, patch: DramaSegmentReferencePatch) => Promise<unknown>;
    onWritePrompt: (segment: DramaSegment) => void;
    onGenerate: (segment: DramaSegment, model?: DramaModelChoice) => void;
    reprocessing: boolean;
    onReprocess: (segment: DramaSegment) => void;
    defaultVideoModel: DramaModelChoice;
    promptModel?: DramaModelChoice;
    /** 作品指定的视频分辨率；换模型时给不出的置灰。 */
    videoResolution?: string;
    onOpenCast: (castId: string) => void;
    onOpenAssets: () => void;
    /** 把本段投送到精修画布（已投送则定位），在画布上换首尾帧、延长或重新生成后采用回来。 */
    onOpenCanvas: (segment: DramaSegment, target?: "canvas" | "previs" | "timeline") => void;
    canvasOpening: boolean;
};

/**
 * 剧情段弹窗（生成节点）：上方是本段的生成控制（视频模型、时长、画幅与操作），
 * 接着是本段使用的参考资产（可逐个勾选）、生成依据回执与按时间排开的镜头脚本，最后是提交时发送的完整提示词；
 * 右侧固定本段视频、处理状态与版本记录。
 */
export function SegmentDialog({
    detail,
    segmentIndex,
    shotId,
    castById,
    aspectRatio,
    busy,
    writing,
    reprocessing,
    defaultVideoModel,
    promptModel,
    videoResolution,
    onClose,
    onNavigate,
    onPatchShot,
    onInsertShot,
    onDeleteShot,
    onDiscussShot,
    onSavePrompt,
    onSaveReferences,
    onWritePrompt,
    onGenerate,
    onReprocess,
    onOpenCast,
    onOpenAssets,
    onOpenCanvas,
    canvasOpening,
}: Props) {
    const segments = detail?.segments || [];
    const position = segments.findIndex((item) => item.index === segmentIndex);
    const segment = position >= 0 ? segments[position] : undefined;
    const shots = segment ? (detail?.shots || []).filter((shot) => shot.segmentIndex === segment.index) : [];
    const [previewTake, setPreviewTake] = useState<DramaTake>();
    useEffect(() => {
        setPreviewTake(undefined);
    }, [segment?.id]);
    const previewResourceId = previewTake && segment && previewTake.resourceId !== segment.videoResourceId ? previewTake.resourceId : undefined;
    return (
        <AppModal
            open={Boolean(segment)}
            onCancel={onClose}
            footer={null}
            title={null}
            closable={false}
            flush
            centered
            width="min(1360px, calc(100vw - 48px))"
            rootClassName="drama-root drama-sd-root"
            aria-label={segment ? translateStudio("studioCopy.sfd3c19b92e94", { p0: segment.index + 1 }) : translateStudio("canvasA.dramaAdopt.segment")}
        >
            {segment && detail ? (
                // 整棵内容树用本段 id 做 key：左右切换时一次卸掉旧段。不要给同级子组件复用同一个 segment.id，React 会把旧卡片留在树上。
                <div className="drama-sd" key={segment.id}>
                    <header className="drama-sd-head">
                        <div className="min-w-0">
                            <div className="drama-eyebrow">
                                {translateStudio("studioCopy.saf50a0fe2a50")}
                                {detail.episode.number}
                                {translateStudio("studioCopy.s355a2c8cd780")}
                                {segment.index + 1} / {segments.length}
                                {translateStudio("studioCopy.sc74bcc4f599c")}
                                {shots.length ? `${shots[0].position + 1}–${shots[shots.length - 1].position + 1}` : "—"}
                            </div>
                            <div className="drama-sd-title">
                                <h2>{segment.title}</h2>
                                <span className="drama-sdx-total">
                                    {translateStudio("studioCopy.s9b1830480c80")}
                                    {secondsLabel(segment.durationMs)}
                                </span>
                                <SegmentStatus segment={segment} />
                            </div>
                        </div>
                        <div className="drama-sd-nav">
                            <Dropdown
                                trigger={["click"]}
                                menu={{
                                    items: [
                                        { key: "previs", label: translateStudio("studioCopy.s41e832a8e4d9"), icon: <Box className="size-4" />, onClick: () => onOpenCanvas(segment, "previs") },
                                        { key: "timeline", label: translateStudio("studioCopy.safa334745736"), icon: <Film className="size-4" />, onClick: () => onOpenCanvas(segment, "timeline") },
                                        { key: "canvas", label: translateStudio("studioCopy.se5bde6750622"), icon: <Brush className="size-4" />, onClick: () => onOpenCanvas(segment, "canvas") },
                                    ],
                                }}
                            >
                                <Button icon={<Brush className="size-4" />} loading={canvasOpening}>
                                    {translateStudio("studioCopy.s269475951c92")}
                                    <ChevronDown className="size-3.5" />
                                </Button>
                            </Dropdown>
                            <Tooltip title={translateStudio("studioCopy.s5c73eb92d825")}>
                                <Button icon={<ChevronLeft className="size-4" />} aria-label={translateStudio("studioCopy.s5c73eb92d825")} disabled={position <= 0} onClick={() => onNavigate(segments[position - 1].index)} />
                            </Tooltip>
                            <Tooltip title={translateStudio("studioCopy.s4cd4dc1f03d6")}>
                                <Button icon={<ChevronRight className="size-4" />} aria-label={translateStudio("studioCopy.s4cd4dc1f03d6")} disabled={position >= segments.length - 1} onClick={() => onNavigate(segments[position + 1].index)} />
                            </Tooltip>
                            <Button type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s3fd47edce45b")} onClick={onClose} />
                        </div>
                    </header>
                    <div className="drama-sdx-body">
                        <main className="drama-sdx-main thin-scrollbar">
                            <SegmentToolbar
                                segment={segment}
                                aspectRatio={aspectRatio}
                                busy={busy}
                                writing={writing}
                                defaultVideoModel={defaultVideoModel}
                                videoResolution={videoResolution}
                                onGenerate={(model) => onGenerate(segment, model)}
                                onWritePrompt={() => onWritePrompt(segment)}
                            />
                            <ReferenceBoard projectId={detail.episode.projectId} segment={segment} shots={shots} castById={castById} busy={busy} onSave={(patch) => onSaveReferences(segment, patch)} onOpenCast={onOpenCast} onOpenAssets={onOpenAssets} />
                            <SegmentPrompt
                                segment={segment}
                                projectId={detail.episode.projectId}
                                episodeId={detail.episode.id}
                                promptModel={promptModel}
                                castById={castById}
                                disabled={busy}
                                writing={writing}
                                onSave={(override) => onSavePrompt(segment, override)}
                                onWrite={() => onWritePrompt(segment)}
                            />
                            <SegmentReceipt segment={segment} />
                            <section className="drama-sdx-section" aria-label={translateStudio("studioCopy.s5327351b5844")}>
                                <div className="drama-sdx-section-head">
                                    <strong>{translateStudio("studioCopy.s5327351b5844")}</strong>
                                    <small>{translateStudio("studioCopy.sc4d6d794758d")}</small>
                                </div>
                                <ol className="drama-sdx-shots">
                                    {shots.map((item, index) => (
                                        <ShotCard
                                            key={item.id}
                                            shot={item}
                                            number={index + 1}
                                            startMs={shots.slice(0, index).reduce((sum, previous) => sum + previous.durationMs, 0)}
                                            castById={castById}
                                            editing={item.id === shotId}
                                            busy={busy}
                                            deletable={shots.length > 1}
                                            onEdit={() => onNavigate(segment.index, item.id === shotId ? undefined : item.id)}
                                            onPatch={(patch) => onPatchShot(item, patch)}
                                            onInsert={onInsertShot ? (where) => onInsertShot(item, where) : undefined}
                                            onDelete={onDeleteShot ? () => onDeleteShot(item) : undefined}
                                            onDiscuss={onDiscussShot ? () => onDiscussShot(item) : undefined}
                                        />
                                    ))}
                                </ol>
                            </section>
                        </main>
                        <aside className="drama-sdx-side thin-scrollbar" aria-label={translateStudio("studioCopy.s44bd0fc799b2")}>
                            <div className="drama-sdx-side-head">
                                <strong>
                                    {translateStudio("studioCopy.saf50a0fe2a50")}
                                    {segment.index + 1}
                                    {translateStudio("studioCopy.s9efc43a43914")}
                                </strong>
                                <SegmentStatus segment={segment} />
                            </div>
                            <SegmentVideo segment={segment} aspectRatio={aspectRatio} previewResourceId={previewResourceId} />
                            {previewResourceId && previewTake ? (
                                <div className="drama-sdx-preview-banner" role="status">
                                    <span>
                                        {translateStudio("studioCopy.sce1c95ee12b0")}
                                        {previewTake.version}
                                        {previewTake.durationMs ? ` · ${secondsLabel(previewTake.durationMs).replace(/s$/, translateStudio("studioCopy.s9dcdc2b289b9"))}` : ""}
                                        {previewTake.model ? ` · ${shortModelName(previewTake.model)}` : ""}
                                        {translateStudio("studioCopy.s06956123093b")}
                                    </span>
                                    <Button size="small" onClick={() => setPreviewTake(undefined)}>
                                        {translateStudio("studioCopy.sed6efdb1ae8c")}
                                    </Button>
                                </div>
                            ) : null}
                            {segment.videoStatus === "failed" && segment.videoError ? (
                                <div className="drama-sd-error">
                                    <strong>{segment.videoReprocessable ? translateStudio("studioCopy.scb5dcb93c12d") : translateStudio("studioCopy.s5a586025ef2c")}</strong>
                                    <span>{segment.videoError}</span>
                                    {segment.videoReprocessable ? (
                                        <>
                                            <span>{translateStudio("studioCopy.s17322000f7ee")}</span>
                                            <div className="drama-sd-error-actions">
                                                <Button size="small" icon={<RotateCcw className="size-3.5" />} loading={reprocessing} disabled={busy} onClick={() => onReprocess(segment)}>
                                                    {translateStudio("studioCopy.s1c6614af6152")}
                                                </Button>
                                            </div>
                                        </>
                                    ) : null}
                                </div>
                            ) : null}
                            {segment.videoStatus === "queued" && segment.videoWait ? (
                                <div className="drama-sd-error is-wait" role="status">
                                    <strong>{translateStudio("studioCopy.s25e00a4083c8")}</strong>
                                    <span>{segment.videoWait}</span>
                                </div>
                            ) : null}
                            <dl className="drama-sdx-facts">
                                <div>
                                    <dt>{translateStudio("studioCopy.s3f94f7b4263e")}</dt>
                                    <dd>{segment.videoSeconds ? translateStudio("studioCopy.s6b820b047c58", { p0: segment.videoSeconds }) : "—"}</dd>
                                </div>
                                <div>
                                    <dt>{translateStudio("studioCopy.sae7c2a86010c")}</dt>
                                    <dd>{segment.videoJob ? translateStudio("studioCopy.s0a6a955d1273", { p0: formatCredits(segment.videoJob.costMicrocredits) }) : "—"}</dd>
                                </div>
                            </dl>
                            <DramaTakeList
                                projectId={detail.episode.projectId}
                                ownerId={segment.id}
                                kind="video"
                                previewTakeId={previewTake?.id}
                                onPreview={setPreviewTake}
                                switchCurrent={{ episodeId: detail.episode.id, segmentIndex: segment.index, expectedRevision: segment.revision }}
                            />
                        </aside>
                    </div>
                </div>
            ) : null}
        </AppModal>
    );
}

/** 生成控制条：本段视频模型（只对本段生效）、时长与画幅，以及撰写提示词、复制全文与生成视频。 */
function SegmentToolbar({
    segment,
    aspectRatio,
    busy,
    writing,
    defaultVideoModel,
    videoResolution,
    onGenerate,
    onWritePrompt,
}: {
    segment: DramaSegment;
    aspectRatio: string;
    busy: boolean;
    writing: boolean;
    defaultVideoModel: DramaModelChoice;
    videoResolution?: string;
    onGenerate: (model?: DramaModelChoice) => void;
    onWritePrompt: () => void;
}) {
    const { message } = App.useApp();
    const baseline = segment.videoModel?.logicalModelId || segment.videoModel?.modelKey ? segment.videoModel : defaultVideoModel;
    const [choice, setChoice] = useState<DramaModelChoice>(baseline);
    const changed = dramaChoiceKey(choice) !== dramaChoiceKey(baseline);
    const config = useEffectiveConfig();
    const creditsEnabled = useUserStore((state) => state.features.creditsEnabled);
    const catalogQuery = useDramaModelCatalog();
    const chosenOption = dramaVideoOptionFor(catalogQuery.data?.options.video, choice);
    const chosenAudioLimit = changed ? chosenOption?.maxAudios : segment.request.modelMaxAudios;
    // 本段实际出片分辨率：没换模型用服务端预演结果；换了模型且新模型给不出作品分辨率时，按模型默认。
    const supportedResolution = dramaVideoResolutionValue(chosenOption, videoResolution);
    const effectiveResolution = changed ? supportedResolution || chosenOption?.defaultVideoResolution || "" : segment.request.resolution || supportedResolution || chosenOption?.defaultVideoResolution || "";
    const resolutionFallback = Boolean(changed && videoResolution && chosenOption && !supportedResolution);
    const requirements = dramaSegmentVideoRequirements(segment.request, chosenOption, changed, videoResolution);
    const quoteMissing = creditsEnabled && dramaSegmentQuoteMissing(config, choice, requirements);
    const running = mediaBusy(segment.videoStatus);
    const writingNow = segment.promptStatus === "queued" || segment.promptStatus === "running";
    const sent = [segment.request.header, segment.videoPrompt.trim()].filter(Boolean).join("\n\n");
    const generateLabel = running
        ? segment.videoStatus === "queued" && segment.videoWait
            ? videoWaitLabel(segment.videoWait)
            : segment.request.firstFramePending
              ? translateStudio("studioCopy.s6883bd72a884", { p0: segment.index })
              : translateStudio("studioCopy.s1b9e939c3695")
        : segment.videoResourceId && segment.videoStatus !== ""
          ? translateStudio("studioCopy.s4bbdab044eb3")
          : translateStudio("studioCopy.s20013285cf18");
    return (
        <section className="drama-sdx-toolbar" aria-label={translateStudio("studioCopy.sfe9746d71aeb")}>
            <div className="drama-sdx-toolbar-row">
                <DramaModelPicker capability="video" size="sm" value={choice} onChange={setChoice} placeholder={translateStudio("studioCopy.sa0afda31af33")} className="drama-sdx-model" aspectRatio={aspectRatio} requirements={requirements} />
                <Tooltip title={segment.request.maxVideoSeconds ? translateStudio("studioCopy.s705e9c76172b", { p0: segment.request.maxVideoSeconds }) : translateStudio("studioCopy.se69b906d413d")}>
                    <span className="drama-sdx-chip">{segment.request.seconds ? `${segment.request.seconds}s` : secondsLabel(segment.durationMs)}</span>
                </Tooltip>
                <Tooltip title={translateStudio("studioCopy.sa2a596720324")}>
                    <span className="drama-sdx-chip">{aspectRatio}</span>
                </Tooltip>
                <Tooltip title={translateStudio("studioCopy.s76237a65fe5b")}>
                    <span className="drama-sdx-chip">{effectiveResolution ? formatVideoResolutionLabel(effectiveResolution) : translateStudio("studioCopy.s9a36b187cea4")}</span>
                </Tooltip>
                {changed ? <span className="drama-sdx-chip is-accent">{translateStudio("studioCopy.sf1644c09a4ca")}</span> : null}
            </div>
            <div className="drama-sdx-toolbar-row">
                <Button size="small" icon={<PenLine className="size-3.5" />} loading={writing} disabled={busy || writingNow} onClick={onWritePrompt}>
                    {segment.promptStatus === "none" ? translateStudio("studioCopy.s0b6b2ca04e31") : translateStudio("studioCopy.s4053b218d96f")}
                </Button>
                <Button
                    size="small"
                    icon={<Copy className="size-3.5" />}
                    disabled={!segment.videoPrompt}
                    onClick={() =>
                        void navigator.clipboard.writeText(sent).then(
                            () => message.success(translateStudio("studioCopy.s266f88c619e7")),
                            () => message.error(translateStudio("canvasB.common.copyFailed")),
                        )
                    }
                >
                    {translateStudio("canvasA.artCritique.copyPrompt")}
                </Button>
                <span className="drama-sdx-spacer" />
                <Button
                    type="primary"
                    size="small"
                    icon={running ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Play className="size-3.5" />}
                    disabled={busy || !promptReady(segment) || running || Boolean(segment.request.unknownReferences?.length) || quoteMissing}
                    onClick={() => onGenerate(changed ? choice : undefined)}
                >
                    {generateLabel}
                </Button>
            </div>
            {!promptReady(segment) && !running ? <p className="drama-sdx-hint">{translateStudio("studioCopy.s6180f55293c3")}</p> : null}
            {changed && chosenAudioLimit !== undefined ? (
                <p className="drama-sdx-hint">
                    {translateStudio("studioCopy.s75fdd01c2979")}
                    {chosenAudioLimit ? translateStudio("studioCopy.s7709248d2ab2", { p0: chosenAudioLimit }) : translateStudio("studioCopy.scbbbc5550af1")}
                    {translateStudio("studioCopy.sa2140bfd2ccf")}
                </p>
            ) : null}
            {resolutionFallback ? (
                <p className="drama-sdx-hint">
                    {translateStudio("studioCopy.s5e095e1bf240")}
                    {videoResolution ? formatVideoResolutionLabel(videoResolution) : ""}
                    {translateStudio("studioCopy.sa574a8d2019c")}
                    {chosenOption?.defaultVideoResolution ? ` ${formatVideoResolutionLabel(chosenOption.defaultVideoResolution)}` : ""}
                    {translateStudio("studioCopy.s6920912112fc")}
                </p>
            ) : null}
            {quoteMissing && !running ? <p className="drama-sdx-hint is-error">{SEGMENT_NO_QUOTE_HINT}</p> : null}
            {segment.request.unknownReferences?.length ? (
                <p className="drama-sdx-hint is-error">
                    {translateStudio("studioCopy.s83c942cfc6b0")}
                    {segment.request.unknownReferences.join("、")}
                    {translateStudio("studioCopy.s24f95068a48a")}
                </p>
            ) : null}
        </section>
    );
}

type ReceiptRow = { tone: "ok" | "warn" | "info"; label: string; value: ReactNode };

/** 生成依据回执：本段实际会发送什么、按什么方式生成；与提交时同一函数计算。 */
function SegmentReceipt({ segment }: { segment: DramaSegment }) {
    const { request } = segment;
    const references = request.references.length;
    const sent = request.references.filter((ref) => ref.sent).length;
    const first = segment.index === 0 && !request.firstFrameResourceId && !request.firstFramePending;
    const promptText =
        segment.promptStatus === "conflict" || segment.promptStatus === "review"
            ? translateStudio("studioCopy.s884ca53f183a")
            : segment.custom
              ? translateStudio("studioCopy.sbf4dd6b2a365")
              : {
                    none: translateStudio("studioCopy.sedb2983d4d47"),
                    queued: translateStudio("studioCopy.s81d031ec3c5d"),
                    running: translateStudio("studioCopy.s5f6bfe31d646"),
                    ready: translateStudio("studioCopy.sab27f80d046f"),
                    stale: translateStudio("studioCopy.s884ca53f183a"),
                    failed: translateStudio("studioCopy.sa610f691bac4"),
                }[segment.promptStatus];
    // 读到视频模型能力时才有画面与声音参数（aspectRatio 与它们一起填写）。
    const outputRows: ReceiptRow[] = request.aspectRatio
        ? [
              {
                  tone: request.size || request.resolution ? "ok" : "warn",
                  label: translateStudio("studioCopy.sd051df30a636"),
                  value: request.resolution ? translateStudio("studioCopy.sfef27c634273", { p0: request.aspectRatio, p1: request.resolution }) : request.size ? request.aspectRatio : translateStudio("studioCopy.s5ebd2b970d86", { p0: request.aspectRatio }),
              },
              { tone: request.generateAudio ? "ok" : "warn", label: translateStudio("canvasA.characterStudio.tabVoice"), value: request.generateAudio ? translateStudio("studioCopy.sbbd83b0cdddb") : translateStudio("studioCopy.s2005bda1262d") },
          ]
        : [];
    const rows: ReceiptRow[] = [
        {
            tone: sent === references ? "ok" : "warn",
            label: translateStudio("studioCopy.s7fcf9644b598"),
            value: translateStudio("studioCopy.sf5f011da2086", { p0: sent, p1: references, p2: references > sent ? translateStudio("studioCopy.sa6a1217cab5d") : "" }),
        },
        {
            tone: first || request.firstFrameResourceId ? "ok" : "warn",
            label: request.tailFrameAsReference ? translateStudio("studioCopy.seaff87f1167e") : translateStudio("canvasC.videoPromptTools.startFrame"),
            value: first ? translateStudio("studioCopy.s00e39bce1882") : request.firstFrameResourceId ? translateStudio("studioCopy.s7ec2327e86bc", { p0: segment.index }) : translateStudio("studioCopy.s103b50d774e9", { p0: segment.index }),
        },
        { tone: "info", label: translateStudio("studioCopy.saf40652cd54b"), value: OPERATION_LABEL[request.operation] },
        {
            tone: "info",
            label: translateStudio("studioCopy.s04a95e0654d3"),
            value: translateStudio("studioCopy.s7c00bb9fea2a", { p0: request.seconds || Math.round(segment.durationMs / 1000), p1: request.maxVideoSeconds ? translateStudio("studioCopy.sd60971bd9119", { p0: request.maxVideoSeconds }) : "" }),
        },
        ...outputRows,
        { tone: "info", label: translateStudio("studioCopy.sa0afda31af33"), value: segment.videoModel?.label || translateStudio("studioCopy.sc2c8cc876e0b") },
        { tone: promptReady(segment) ? "ok" : "warn", label: translateStudio("studioCopy.s4b47dbae97ba"), value: promptText },
    ];
    return (
        <section className="drama-sdx-receipt" aria-label={translateStudio("studioCopy.s056ff5e9562a")}>
            <strong>{translateStudio("studioCopy.s056ff5e9562a")}</strong>
            <ul>
                {rows.map((row) => (
                    <li key={row.label} className={`is-${row.tone}`}>
                        {row.tone === "ok" ? <Check className="size-3.5" aria-hidden /> : row.tone === "warn" ? <AlertTriangle className="size-3.5" aria-hidden /> : <Info className="size-3.5" aria-hidden />}
                        <span>{row.label}：</span>
                        <b>{row.value}</b>
                    </li>
                ))}
                {request.warning ? (
                    <li className="is-warn">
                        <AlertTriangle className="size-3.5" aria-hidden />
                        <b>{request.warning}</b>
                    </li>
                ) : null}
            </ul>
        </section>
    );
}

/** 文本里出现的设定名高亮显示，方便核对镜头里的人物、道具与场景。 */
function HighlightCast({ text, names }: { text: string; names: string[] }) {
    if (!text || !names.length) return <>{text}</>;
    const pattern = new RegExp(`(${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
    return (
        <>
            {text.split(pattern).map((part, index) =>
                names.includes(part) ? (
                    <mark key={index} className="drama-sdx-mention">
                        {part}
                    </mark>
                ) : (
                    part
                ),
            )}
        </>
    );
}

/** 一个镜头：类型、时间段与操作，下面直接列出景别、运镜、画面、动作与台词；编辑时展开表单。 */
function ShotCard({
    shot,
    number,
    startMs,
    castById,
    editing,
    busy,
    deletable,
    onEdit,
    onPatch,
    onInsert,
    onDelete,
    onDiscuss,
}: {
    shot: DramaShot;
    number: number;
    startMs: number;
    castById: Map<string, DramaCast>;
    editing: boolean;
    busy: boolean;
    deletable: boolean;
    onEdit: () => void;
    onPatch: (patch: DramaShotPatch) => void;
    onInsert?: (where: "before" | "after") => void;
    onDelete?: () => void;
    onDiscuss?: () => void;
}) {
    const { modal } = App.useApp();
    const names = useMemo(
        () =>
            [...castById.values()]
                .map((cast) => cast.name)
                .filter((name) => name.length >= 2)
                .sort((left, right) => right.length - left.length),
        [castById],
    );
    const rows: Array<[string, string]> = [
        [
            translateStudio("studioCopy.sa17a09842c33"),
            [
                shot.shotSize,
                shot.camera ? translateStudio("studioCopy.s8d2b394d4ed7", { p0: shot.camera }) : "",
                shot.transition && shot.transition !== "cut" && shot.position > 0 ? translateStudio("studioCopy.s3c556e3fde38", { p0: TRANSITION_LABEL[shot.transition] }) : "",
            ]
                .filter(Boolean)
                .join(" · "),
        ],
        [translateStudio("studioCopy.s7f72f06a8877"), shot.scene],
        [translateStudio("studioCopy.sd051df30a636"), shot.imagePrompt],
        [translateStudio("studioCopy.sbe37d84119d6"), shot.action],
        [translateStudio("studioCopy.sa9d130d79595"), shot.videoPrompt],
        [translateStudio("studioCopy.s8b42c4b64e94"), shot.dialogue ? `${shot.speaker || translateStudio("studioCopy.s101f6e6d6095")}：${shot.dialogue}` : translateStudio("library.tasks.detail.none")],
    ];
    return (
        <li className={`drama-sdx-shot ${editing ? "is-editing" : ""}`}>
            <div className="drama-sdx-shot-head">
                <b className="drama-sdx-shot-index">{number}</b>
                <span className="drama-sdx-chip">{shot.dialogue ? translateStudio("studioCopy.s271f256b3cb9") : translateStudio("studioCopy.se58e8ce8ad30")}</span>
                <span className="drama-sdx-shot-time">
                    {secondsLabel(startMs)}–{secondsLabel(startMs + shot.durationMs)}
                </span>
                <span className="drama-sdx-shot-duration">{secondsLabel(shot.durationMs)}</span>
                <span className="drama-sdx-spacer" />
                {onDiscuss ? (
                    <Button size="small" type="text" icon={<MessageCircle className="size-3.5" />} disabled={busy} onClick={onDiscuss}>
                        {translateStudio("studioCopy.s22948061b91b")}
                    </Button>
                ) : null}
                {onInsert ? (
                    <Tooltip title={translateStudio("studioCopy.sfbc909b7baa0")}>
                        <Button size="small" icon={<Plus className="size-3.5" />} disabled={busy} onClick={() => onInsert("after")}>
                            {translateStudio("studioCopy.s601e41f3ade6")}
                        </Button>
                    </Tooltip>
                ) : null}
                {onDelete ? (
                    <Tooltip title={deletable ? translateStudio("studioCopy.s382c8d6e426c") : translateStudio("studioCopy.s563407e151db")}>
                        <Button
                            size="small"
                            icon={<Trash2 className="size-3.5" />}
                            aria-label={translateStudio("studioCopy.s382c8d6e426c")}
                            disabled={busy || !deletable}
                            onClick={() =>
                                modal.confirm({
                                    title: translateStudio("studioCopy.s6c51e6ed0e2b", { p0: number }),
                                    content: translateStudio("studioCopy.s7371f8018d92"),
                                    okText: translateStudio("studioCopy.s2f9daa828907"),
                                    okButtonProps: { danger: true },
                                    cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                                    centered: true,
                                    onOk: onDelete,
                                })
                            }
                        />
                    </Tooltip>
                ) : null}
                <Button size="small" type={editing ? "primary" : "default"} icon={<Pencil className="size-3.5" />} aria-pressed={editing} onClick={onEdit}>
                    {editing ? translateStudio("studioCopy.sc0b3fbff51cc") : translateStudio("studioCopy.s051836569928")}
                </Button>
            </div>
            {editing ? (
                <ShotEditor key={shot.id} shot={shot} onPatch={onPatch} />
            ) : (
                <dl className="drama-sdx-shot-body">
                    {rows
                        .filter(([, value]) => value)
                        .map(([label, value]) => (
                            <div key={label}>
                                <dt>{label}</dt>
                                <dd>
                                    <HighlightCast text={value} names={names} />
                                </dd>
                            </div>
                        ))}
                </dl>
            )}
        </li>
    );
}

// 与服务端 production.referenceTokenPattern 一致：“@参考图1”“参考图 1”保存时都会归一成“参考图1”。
const REFERENCE_TOKEN = /@?参考图\s*(\d+)/g;

/** 正文里引用到的参考图编号，以及不属于本段的编号（超出参考图数量）。 */
function referenceUsage(text: string, count: number) {
    const used = new Set<number>();
    const unknown: string[] = [];
    for (const match of text.matchAll(REFERENCE_TOKEN)) {
        const number = Number(match[1]);
        if (number >= 1 && number <= count) used.add(number);
        else if (!unknown.includes(translateStudio("studioCopy.s5be0b2bef2a5", { p0: match[1] }))) unknown.push(translateStudio("studioCopy.s5be0b2bef2a5", { p0: match[1] }));
    }
    return { used, unknown };
}

const PROMPT_EDITOR_MIN = 260;
const PROMPT_EDITOR_MAX = 560;

/**
 * 完整视频提示词：与画布视频节点的提示词面板一致，正文里的“参考图N”显示为带缩略图的引用，输入 @ 可插入本段参考图。
 * 提交时按所选模型的实际图片顺序编译引用编号；编辑内容保留本段的资产编号。
 */
function SegmentPrompt({
    segment,
    projectId,
    episodeId,
    promptModel,
    castById,
    disabled,
    writing,
    onSave,
    onWrite,
}: {
    segment: DramaSegment;
    projectId: string;
    episodeId: string;
    promptModel?: DramaModelChoice;
    castById: Map<string, DramaCast>;
    disabled: boolean;
    writing: boolean;
    onSave: (override: string) => Promise<unknown>;
    onWrite: () => void;
}) {
    const [draft, setDraft] = useState(segment.videoPrompt);
    const [editorHeight, setEditorHeight] = useState(PROMPT_EDITOR_MIN);
    const [showHeader, setShowHeader] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const [saveVersion, setSaveVersion] = useState(0);
    // 服务端会规范化参考图写法；等值保存也要重新采用服务端正文。
    useEffect(() => setDraft(segment.videoPrompt), [segment.videoPrompt, saveVersion]);
    const busy = segment.promptStatus === "queued" || segment.promptStatus === "running";
    const editingDisabled = disabled || busy || writing || saving;
    const notice = segment.custom && segment.promptStatus === "stale" ? "" : PROMPT_NOTICE[segment.promptStatus];
    const dirty = draft.trim() !== segment.videoPrompt.trim();
    const { request } = segment;
    const references = useMemo(() => buildDramaPromptReferences(request.references, castById), [castById, request.references]);
    const usage = useMemo(() => referenceUsage(draft, request.references.length), [draft, request.references.length]);
    // 与服务端一致按字符（码点）计：参考图说明 + 空行 + 正文。
    const sentChars = Array.from([request.header, draft.trim()].filter(Boolean).join("\n\n")).length;
    const overLimit = Boolean(request.promptMaxChars && sentChars > request.promptMaxChars);
    const unmentioned = request.references.filter((_, index) => !usage.used.has(index + 1));
    const saveOverride = async (override: string) => {
        setSaving(true);
        setSaveError("");
        try {
            await onSave(override);
            setSaveVersion((version) => version + 1);
        } finally {
            setSaving(false);
        }
    };
    const savePrompt = (next: string) => saveOverride(next === segment.generated.trim() ? "" : next);
    const reportSaveError = (reason: unknown) => setSaveError(reason instanceof Error ? reason.message : translateStudio("studioCopy.sf42a1238b44a"));
    const commit = () => {
        const next = draft.trim();
        if (!dirty || editingDisabled) return;
        if (!next) {
            setDraft(segment.videoPrompt);
            return;
        }
        void savePrompt(next).catch(reportSaveError);
    };
    return (
        <section className="drama-sdx-section drama-sdx-prompt" aria-label={translateStudio("studioCopy.sc9667afc7e40")}>
            <div className="drama-sdx-section-head">
                <strong>{translateStudio("studioCopy.sc9667afc7e40")}</strong>
                {segment.custom ? <span className="drama-sdx-chip is-accent">{translateStudio("studioCopy.sbf4dd6b2a365")}</span> : null}
                <small>{translateStudio("studioCopy.sbd5a34c1b466")}</small>
                {segment.custom ? (
                    <Button size="small" type="text" icon={<RotateCcw className="size-3.5" />} disabled={editingDisabled} onClick={() => void saveOverride("").catch(reportSaveError)}>
                        {segment.promptStatus === "review" ? translateStudio("studioCopy.s459b87c450fa") : translateStudio("studioCopy.s4d2e5ee624a1")}
                    </Button>
                ) : null}
            </div>
            <div className="drama-asset-legend" aria-label={translateStudio("studioCopy.s684b6a472fda")}>
                {Object.entries(DRAMA_ASSET_KIND_LABEL).map(([kind, label]) => (
                    <span key={kind} className="drama-asset-kind" data-asset-kind={kind}>
                        {label}
                    </span>
                ))}
                <small>{translateStudio("studioCopy.sd1694f8bee5c")}</small>
            </div>
            {promptModel ? <SegmentPromptRewrite projectId={projectId} episodeId={episodeId} segment={segment} prompt={draft} model={promptModel} disabled={editingDisabled} onApply={savePrompt} /> : null}
            {notice && segment.videoPrompt ? <PromptNotice segment={segment} text={notice} /> : null}
            {segment.promptStatus === "review" ? (
                <details className="drama-sdx-prefix">
                    <summary>{translateStudio("studioCopy.sd95a721345fe")}</summary>
                    <pre>{segment.generated}</pre>
                </details>
            ) : null}
            {segment.promptStatus === "conflict" || segment.promptStatus === "review" || (segment.promptStatus === "stale" && !segment.custom) ? (
                <Button size="small" disabled={!draft.trim() || overLimit || usage.unknown.length > 0 || editingDisabled} onClick={() => void saveOverride(draft.trim()).catch(reportSaveError)}>
                    {translateStudio("studioCopy.s1583e1d97dec")}
                </Button>
            ) : null}
            {request.header ? (
                <div className="drama-sdx-prefix" aria-label={translateStudio("studioCopy.sbaf628923937")}>
                    <div className="drama-sdx-prefix-head">
                        <span>{translateStudio("studioCopy.sc6c6482752ae")}</span>
                        <button type="button" className="drama-sdx-link" aria-expanded={showHeader} onClick={() => setShowHeader((value) => !value)}>
                            {showHeader ? translateStudio("studioCopy.sb5269ef5aea2") : translateStudio("studioCopy.se8952ea03f91")}
                        </button>
                    </div>
                    <div className="drama-sdx-prefix-refs">
                        {segment.index > 0 ? <span className="drama-sdx-prefix-ref is-frame">{translateStudio("studioCopy.s343764e8ce5d")}</span> : null}
                        {request.references.map((ref, index) => {
                            const resourceId = ref.resourceId || castById.get(ref.castId)?.imageResourceId;
                            const caption = ref.sent ? `${ref.label}：${ref.name}` : translateStudio("studioCopy.s0e3f9914d96f", { p0: ref.label, p1: ref.name });
                            const chip = (
                                <span
                                    key={ref.castId || ref.resourceId}
                                    className={`drama-sdx-prefix-ref drama-asset-reference ${ref.sent ? "" : "is-missing"} ${usage.used.has(index + 1) ? "" : "is-unused"}`}
                                    data-asset-kind={ref.kind}
                                    title={resourceId ? undefined : caption}
                                    tabIndex={resourceId ? 0 : undefined}
                                    aria-label={caption}
                                >
                                    <span className="drama-sdx-prefix-thumb">{resourceId ? <MediaThumb resourceId={resourceId} alt="" /> : null}</span>
                                    <b>{DRAMA_ASSET_KIND_LABEL[ref.kind]}</b>
                                    {references[index].displayLabel}
                                    <small>{ref.label}</small>
                                </span>
                            );
                            if (!resourceId) return chip;
                            return (
                                <Popover
                                    key={ref.castId || ref.resourceId}
                                    trigger={["hover", "focus"]}
                                    mouseEnterDelay={0.2}
                                    placement="bottom"
                                    content={
                                        <figure className="drama-sdx-prefix-preview">
                                            <CachedResourceImage storageKey={`resource:${resourceId}`} alt={caption} eager draggable={false} />
                                            <figcaption>{caption}</figcaption>
                                        </figure>
                                    }
                                >
                                    {chip}
                                </Popover>
                            );
                        })}
                    </div>
                    {showHeader ? <pre>{request.header}</pre> : null}
                </div>
            ) : null}
            {!segment.videoPrompt && !draft && !busy ? (
                <div className="drama-sd-write">
                    <span>
                        {notice}
                        {segment.promptStatus === "failed" && segment.promptError ? `：${segment.promptError}` : ""}
                    </span>
                    <Button size="small" type="primary" icon={<PenLine className="size-3.5" />} loading={writing} onClick={onWrite}>
                        {segment.promptStatus === "none" ? translateStudio("studioCopy.s81baad7cfd5f") : translateStudio("studioCopy.sa952766ec558")}
                    </Button>
                </div>
            ) : null}
            {segment.videoPrompt || draft || !busy ? (
                <div className="drama-sdx-editor" style={{ height: Math.min(PROMPT_EDITOR_MAX, Math.max(PROMPT_EDITOR_MIN, editorHeight + 4)) }}>
                    <CanvasResourceMentionTextarea
                        value={draft}
                        references={references}
                        readOnly={editingDisabled}
                        onChange={(next) => {
                            setDraft(next);
                        }}
                        onSubmit={commit}
                        sendOnEnter={false}
                        onContentSizeChange={setEditorHeight}
                        mentionMenuLabels={{ connected: translateStudio("studioCopy.s130180634f6d") }}
                        className="drama-sdx-editor-input thin-scrollbar"
                        style={{ color: "var(--text-primary)" }}
                        aria-label={translateStudio("studioCopy.sc9667afc7e40")}
                        placeholder={translateStudio("studioCopy.sdb91c75e3a82")}
                        onBlur={commit}
                        onKeyDown={(event) => {
                            if (event.key === "Escape" && dirty && !editingDisabled) {
                                event.stopPropagation();
                                setDraft(segment.videoPrompt);
                            }
                        }}
                    />
                </div>
            ) : (
                <div className="drama-sd-empty">
                    <Loader2 className="size-5 animate-spin" aria-hidden />
                    <span>{notice}</span>
                    <small>{translateStudio("studioCopy.s1bd6362fa0c9")}</small>
                </div>
            )}
            {usage.unknown.length ? (
                <p className="drama-sg-note is-error" role="alert">
                    {translateStudio("studioCopy.s810303952c18")}
                    {usage.unknown.join("、")}
                    {translateStudio("studioCopy.s9c7e89bfc920")}
                    {request.references.length}
                    {translateStudio("studioCopy.sc62d39d8f0d8")}
                </p>
            ) : draft && unmentioned.length ? (
                <p className="drama-sg-note">
                    {translateStudio("studioCopy.s2c19bd763a63")}
                    {unmentioned.map((ref) => `${ref.label}（${ref.name}）`).join("、")}
                    {translateStudio("studioCopy.sd16c1fbaf89b")}
                </p>
            ) : null}
            {overLimit ? (
                <p className="drama-sg-note is-error" role="alert">
                    {translateStudio("studioCopy.sa5e03fe42d1b")}
                    {sentChars}
                    {translateStudio("studioCopy.s7b7a2dab242c")}
                    {request.promptMaxChars}
                    {translateStudio("studioCopy.s4667c13f0417")}
                    {segment.custom ? translateStudio("studioCopy.s4db7952c5b59") : translateStudio("studioCopy.s5a1c6e12dcfb")}
                </p>
            ) : null}
            {saveError ? (
                <p className="drama-sg-note is-error" role="alert">
                    {saveError}
                </p>
            ) : null}
            <div className="drama-sd-pane-foot">
                {saving ? <span role="status">{translateStudio("studioCopy.s5110640086b8")}</span> : dirty ? <span className="is-dirty">{translateStudio("studioCopy.sda8f43267001")}</span> : <span>{translateStudio("studioCopy.s01170d728a5f")}</span>}
                <span className={overLimit ? "is-over" : undefined} title={translateStudio("studioCopy.s3ee6bf03176e")}>
                    {translateStudio("studioCopy.s4b47dbae97ba")}
                    {sentChars}
                    {request.promptMaxChars ? ` / ${request.promptMaxChars}` : ""}
                    {translateStudio("studioCopy.sc55038b272b1")}
                </span>
            </div>
        </section>
    );
}

function PromptNotice({ segment, text }: { segment: DramaSegment; text: ReactNode }) {
    const busy = segment.promptStatus === "queued" || segment.promptStatus === "running";
    return (
        <div className={`drama-sd-notice is-${segment.promptStatus === "conflict" || segment.promptStatus === "review" ? "stale" : segment.promptStatus}`}>
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            <span>
                {text}
                {(segment.promptStatus === "failed" || segment.promptStatus === "conflict" || segment.promptStatus === "review") && segment.promptError ? `：${segment.promptError}` : ""}
            </span>
        </div>
    );
}

/** 单个镜头的剧本内容；镜头是撰写段提示词的素材，不再单独生成媒体。 */
export function ShotEditor({ shot, onPatch }: { shot: DramaShot; onPatch: (patch: DramaShotPatch) => void }) {
    return (
        <div className="drama-sd-form">
            <FieldText label={translateStudio("studioCopy.se7447595378a")} value={shot.dialogue} placeholder={translateStudio("studioCopy.sf993fa0eaff5")} onSave={(value) => onPatch({ dialogue: value })} />
            <div className="drama-sd-row">
                <label className="drama-sd-field">
                    <span className="drama-sd-label">
                        <span>{translateStudio("studioCopy.s0ac45e5afa71")}</span>
                    </span>
                    <Input
                        defaultValue={shot.speaker}
                        key={`${shot.id}-speaker-${shot.speaker}`}
                        placeholder={translateStudio("studioCopy.s101f6e6d6095")}
                        aria-label={translateStudio("studioCopy.s0ac45e5afa71")}
                        onBlur={(event) => {
                            if (event.target.value.trim() !== shot.speaker) onPatch({ speaker: event.target.value });
                        }}
                    />
                </label>
                <label className="drama-sd-field">
                    <span className="drama-sd-label">
                        <span>{translateStudio("studioCopy.s04a95e0654d3")}</span>
                    </span>
                    <InputNumber
                        key={`${shot.id}-${shot.durationMs}`}
                        className="!w-full"
                        min={1}
                        max={60}
                        step={0.5}
                        precision={1}
                        defaultValue={shot.durationMs / 1000}
                        suffix={translateStudio("studioCopy.s9dcdc2b289b9")}
                        aria-label={translateStudio("studioCopy.sbbec874fe996")}
                        onBlur={(event) => {
                            const seconds = Number(event.target.value);
                            if (Number.isFinite(seconds) && Math.abs(seconds * 1000 - shot.durationMs) >= 50) onPatch({ durationSeconds: seconds });
                        }}
                        onPressEnter={(event) => (event.target as HTMLInputElement).blur()}
                    />
                </label>
            </div>
            <div className="drama-sd-row is-three">
                <label className="drama-sd-field">
                    <span className="drama-sd-label">
                        <span>{translateStudio("studioCopy.sa17a09842c33")}</span>
                    </span>
                    <Select
                        className="w-full"
                        value={shot.shotSize || undefined}
                        placeholder={translateStudio("studioCopy.s7eb336e42cb5")}
                        aria-label={translateStudio("studioCopy.sa17a09842c33")}
                        options={SHOT_SIZES.map((value) => ({ value, label: value }))}
                        onChange={(value) => onPatch({ shotSize: value })}
                    />
                </label>
                <label className="drama-sd-field">
                    <span className="drama-sd-label">
                        <span>{translateStudio("canvasA.toolPicker.motion.short")}</span>
                    </span>
                    <Select
                        className="w-full"
                        value={shot.camera || undefined}
                        placeholder={translateStudio("studioCopy.s7eb336e42cb5")}
                        aria-label={translateStudio("canvasA.toolPicker.motion.short")}
                        options={CAMERAS.map((value) => ({ value, label: value }))}
                        onChange={(value) => onPatch({ camera: value })}
                    />
                </label>
                <label className="drama-sd-field">
                    <span className="drama-sd-label">
                        <span>{translateStudio("studioCopy.s12bb64579c19")}</span>
                    </span>
                    <Select
                        className="w-full"
                        value={(shot.transition || "cut") as DramaTransition}
                        aria-label={translateStudio("studioCopy.s12bb64579c19")}
                        options={(Object.keys(TRANSITION_LABEL) as DramaTransition[]).map((value) => ({ value, label: TRANSITION_LABEL[value] }))}
                        disabled={shot.position === 0}
                        onChange={(value) => onPatch({ transition: value })}
                    />
                </label>
            </div>
            <FieldText label={translateStudio("studioCopy.sbe37d84119d6")} value={shot.action} rows={2} onSave={(value) => onPatch({ action: value })} />
            <FieldText label={translateStudio("studioCopy.sf877fd93b5ec")} value={shot.imagePrompt} rows={2} onSave={(value) => onPatch({ imagePrompt: value })} />
            {shot.sourceQuote ? (
                <div className="drama-sd-quote">
                    <span className="drama-sd-label">
                        <span>{translateStudio("studioCopy.s354b28c85333")}</span>
                    </span>
                    <p>「{shot.sourceQuote}」</p>
                </div>
            ) : null}
        </div>
    );
}

function FieldText({ label, value, placeholder, rows = 1, onSave }: { label: string; value: string; placeholder?: string; rows?: number; onSave: (value: string) => void }) {
    const [draft, setDraft] = useState(value);
    useEffect(() => setDraft(value), [value]);
    return (
        <label className="drama-sd-field">
            <span className="drama-sd-label">
                <span>{label}</span>
                {draft !== value ? <small className="is-dirty">{translateStudio("library.workbench.explorer.unsaved")}</small> : null}
            </span>
            <Input.TextArea
                value={draft}
                placeholder={placeholder}
                autoSize={{ minRows: rows, maxRows: 5 }}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => {
                    if (draft.trim() !== value.trim()) onSave(draft);
                }}
            />
        </label>
    );
}
