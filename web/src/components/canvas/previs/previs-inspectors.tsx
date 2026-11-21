import { translate as translateStudio } from "@/i18n";
// 世界引擎右侧检查器：物体、灯光、镜头、变换与骨骼旋转字段，以及场景列表的小控件。

import {
    type PrevisAspectRatio,
    type PrevisCamera,
    type PrevisCameraMove,
    type PrevisHumanoidBone,
    type PrevisLight,
    type PrevisObject,
    type PrevisActorArchetype,
    type PrevisPose,
    type PrevisQuat,
    type PrevisScene,
    type PrevisShot,
    type PrevisShotSize,
    type PrevisTransform,
    type PrevisVec3,
} from "@/types/previs";
import { type PrevisModeCapabilities } from "@/lib/canvas/previs/previs-modes";
import { PREVIS_ACTOR_ARCHETYPES, PREVIS_ACTOR_COLORS, previsActorArchetypeLabel, previsActorProfileForArchetype, previsBoneLabel, previsPoseLabel } from "@/lib/canvas/previs/previs-scene";
import { PREVIS_ASPECT_RATIOS, previsAspectOption, previsHorizontalFov } from "@/lib/canvas/previs/previs-optics";
import { Button, ColorPicker, Dropdown, Input, InputNumber, type MenuProps, Slider } from "antd";
import { Select } from "@/components/ui/base/select";
import { Switch } from "@/components/ui/base/switch";
import { Camera, Check, Copy, Focus, Pause, Play, Plus, Route, Trash2, TriangleAlert } from "lucide-react";
import { type ReactElement, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Euler, Quaternion } from "three";
import { releasePrevisFocusAfterPointer } from "@/lib/canvas/previs/previs-shortcuts";
import { isPrevisStandardActor, PREVIS_MANNEQUIN_HEIGHT } from "@/lib/canvas/previs/previs-mannequin";
import { previsPrimitiveHalfHeight } from "@/lib/canvas/previs/previs-prop-library";
import { dropPrevisObjectToGround, isPrevisObjectOnGround } from "@/lib/canvas/previs/previs-grounding";
import { PrevisLayoutInspectorGroup, PrevisPropVariantGroup } from "./previs-world-panel";
import { PrevisTravelSection } from "./previs-travel-section";
import { PrevisCameraMotionList, PrevisCameraMoveSection } from "./previs-camera-move-section";
import { PrevisPathSection, PrevisSketchPathList } from "./previs-path-section";
import type { PrevisPathCameraMode } from "@/lib/canvas/previs/previs-path-transfer";
import { resolvePrevisObjectBox } from "@/lib/canvas/previs/previs-frame-bounds";

/** 演员色板：一行 8 个高区分度颜色，其余颜色用取色器/十六进制输入，避免两行杂乱色块。 */
const PREVIS_ACTOR_SWATCHES: readonly string[] = ["#2f7de1", "#d84949", "#dfae3f", "#34a276", "#8b5cf6", "#f97316", "#06b6d4", "#8a93a0"];
import { PREVIS_MOTION_IDS, PREVIS_MOTIONS, previsMotionLabel, previsMotionsOverlap } from "@/lib/canvas/previs/previs-motion";
import type { PrevisActorMotion, PrevisMarker, PrevisMotionId, PrevisSketchPath } from "@/types/previs";

/**
 * 标准人偶的动作库：点击动作即在当前播放头插入片段；移动步态由走位自动推导，不需要手动添加。
 * 上半身动作（招手、说话…）可以叠加在走路上，整身动作同层互斥并给出冲突提示。
 */
function ActorMotionSection({ object, playhead, onUpdate }: { object: PrevisObject; playhead: number; onUpdate: (patch: Partial<PrevisObject>) => void }) {
    const motions = object.motions || [];
    const sorted = motions.toSorted((left, right) => left.start - right.start);
    const add = (motion: PrevisMotionId) => {
        const definition = PREVIS_MOTIONS[motion];
        const next: PrevisActorMotion = { id: `motion-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, motion, start: Math.max(0, Number(playhead.toFixed(2))), duration: definition.duration, intensity: 1 };
        onUpdate({ motions: [...motions, next] });
    };
    const patch = (id: string, value: Partial<PrevisActorMotion>) => onUpdate({ motions: motions.map((item) => (item.id === id ? { ...item, ...value } : item)) });
    const remove = (id: string) => onUpdate({ motions: motions.filter((item) => item.id !== id) });
    return (
        <section className="previs-pose-section" aria-label={translateStudio("studioCopy.s594f6b7f046a")}>
            <div className="previs-pose-grid">
                {PREVIS_MOTION_IDS.map((id) => (
                    <button
                        key={id}
                        type="button"
                        className="previs-pose-button"
                        title={`${previsMotionLabel(id)}（${PREVIS_MOTIONS[id].layer === "upper" ? translateStudio("studioCopy.s49c3d7479fca") : translateStudio("studioCopy.sa7c579970387")}）`}
                        onClick={(event) => {
                            releasePrevisFocusAfterPointer(event);
                            add(id);
                        }}
                    >
                        {previsMotionLabel(id)}
                    </button>
                ))}
            </div>
            <div className="text-[var(--fs-tiny)] opacity-55">{translateStudio("studioCopy.sefb43c6fb33e")}</div>
            {sorted.length ? (
                <ul className="previs-motion-list">
                    {sorted.map((item) => {
                        const conflict = previsMotionsOverlap(motions, item, item.id);
                        return (
                            <li key={item.id} className={`previs-motion-row ${conflict ? "is-conflict" : ""}`}>
                                <span className="previs-motion-row__name" title={conflict ? translateStudio("studioCopy.sb53f43a8db0c") : undefined}>
                                    {previsMotionLabel(item.motion)}
                                    {conflict ? <TriangleAlert role="img" aria-label={translateStudio("studioCopy.sdd2f78f1e194")} className="ml-1 inline-block size-3.5 align-[-0.125em] text-[var(--status-warning)]" /> : null}
                                </span>
                                <InputNumber
                                    size="small"
                                    aria-label={translateStudio("studioCopy.sfee2076675e1")}
                                    min={0}
                                    max={60}
                                    step={0.1}
                                    value={item.start}
                                    addonAfter="s"
                                    onChange={(start) => patch(item.id, { start: Math.max(0, Number(start) || 0) })}
                                />
                                <InputNumber
                                    size="small"
                                    aria-label={translateStudio("studioCopy.s04c1647c43dd")}
                                    min={0.2}
                                    max={60}
                                    step={0.1}
                                    value={item.duration}
                                    addonAfter={translateStudio("studioCopy.s597ae23d84d4")}
                                    onChange={(duration) => patch(item.id, { duration: Math.max(0.2, Number(duration) || 0.2) })}
                                />
                                <Slider
                                    className="previs-motion-row__intensity"
                                    aria-label={translateStudio("studioCopy.sec01a9a0dc04")}
                                    min={0.2}
                                    max={1.6}
                                    step={0.05}
                                    value={item.intensity ?? 1}
                                    onChange={(intensity) => patch(item.id, { intensity })}
                                />
                                <button type="button" className="previs-motion-row__remove" aria-label={translateStudio("studioCopy.sc0fa32b5885c", { p0: previsMotionLabel(item.motion) })} onClick={() => remove(item.id)}>
                                    <Trash2 className="size-3" />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            ) : null}
        </section>
    );
}

const PREVIS_HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function normalizePrevisHexColor(value: string, fallback = "#ffffff") {
    const trimmed = value.trim().toLowerCase();
    if (!PREVIS_HEX_COLOR_PATTERN.test(trimmed)) return fallback;
    if (trimmed.length === 4)
        return `#${trimmed
            .slice(1)
            .split("")
            .map((part) => part + part)
            .join("")}`;
    return trimmed;
}

function HexColorInput({ value, onChange, label = translateStudio("studioCopy.sa1c2723caa06") }: { value: string; onChange: (value: string) => void; label?: string }) {
    const normalized = normalizePrevisHexColor(value);
    const [draft, setDraft] = useState(normalized);
    useEffect(() => setDraft(normalized), [normalized]);
    const commit = () => {
        const next = normalizePrevisHexColor(draft, "");
        if (!next) {
            setDraft(normalized);
            return;
        }
        setDraft(next);
        onChange(next);
    };
    return <Input size="small" aria-label={label} value={draft} maxLength={9} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onPressEnter={commit} placeholder="#RRGGBB" />;
}

export const poseOptions: Array<{ label: string; value: PrevisPose }> = [
    { label: translateStudio("studioCopy.s464fbc400e8a"), value: "stand" },
    { label: translateStudio("studioCopy.s221adf01ca40"), value: "t_pose" },
    { label: translateStudio("studioCopy.s65b5d7cf7468"), value: "walk" },
    { label: translateStudio("studioCopy.s591052c73349"), value: "run" },
    { label: translateStudio("studioCopy.s9f5a6eca3399"), value: "sit" },
    { label: translateStudio("studioCopy.s8054d404ca33"), value: "squat" },
    { label: translateStudio("studioCopy.s4eb4619ed2d2"), value: "kneel_single" },
    { label: translateStudio("studioCopy.s23209eb3a1c8"), value: "kneel_double" },
    { label: translateStudio("studioCopy.sb7e82098b30a"), value: "hands_hips" },
    { label: translateStudio("studioCopy.sd5fe330b48b2"), value: "lean" },
    { label: translateStudio("studioCopy.s9dd94a11d9c7"), value: "bow" },
    { label: translateStudio("studioCopy.s8cf0105d35ee"), value: "think" },
    { label: translateStudio("studioCopy.s6efa526f558b"), value: "fight" },
    { label: translateStudio("studioCopy.s07fb68a19df0"), value: "kick" },
    { label: translateStudio("studioCopy.s9d1ca4b9b361"), value: "throw" },
    { label: translateStudio("studioCopy.se0ff6ac57af5"), value: "push" },
    { label: translateStudio("studioCopy.s7c9e37acfca5"), value: "wave" },
    { label: translateStudio("studioCopy.sdeb264fd6ee4"), value: "reach" },
    { label: translateStudio("studioCopy.s82cd57f39aaf"), value: "arms_crossed" },
    { label: translateStudio("studioCopy.s1ffb4cfdd290"), value: "phone" },
];

export const poseEditBones: PrevisHumanoidBone[] = ["head", "spine", "leftUpperArm", "leftLowerArm", "rightUpperArm", "rightLowerArm", "leftUpperLeg", "rightUpperLeg"];

export const shotSizeOptions = [
    { label: translateStudio("studioCopy.s6c8fdaea6bfd"), value: "extreme_wide" },
    { label: translateStudio("studioCopy.s813c670d5c33"), value: "wide" },
    { label: translateStudio("studioCopy.s50499054487c"), value: "full" },
    { label: translateStudio("studioCopy.s9f5579e35c8b"), value: "medium" },
    { label: translateStudio("studioCopy.s4c5520c4cf6f"), value: "close_up" },
    { label: translateStudio("studioCopy.s30a5ac89867c"), value: "extreme_close_up" },
];

export const cameraMoveOptions = [
    { label: translateStudio("studioCopy.sd4b3f49cd2e4"), value: "static" },
    { label: translateStudio("studioCopy.se0ff6ac57af5"), value: "push_in" },
    { label: translateStudio("studioCopy.sbd4091831155"), value: "pull_out" },
    { label: translateStudio("studioCopy.s32f456659419"), value: "pan_left" },
    { label: translateStudio("studioCopy.s973cb1d8a74b"), value: "pan_right" },
    { label: translateStudio("studioCopy.se05255ee6c54"), value: "tilt_up" },
    { label: translateStudio("studioCopy.sb8a32b03922d"), value: "tilt_down" },
    { label: translateStudio("studioCopy.sbab58d692599"), value: "orbit_left" },
    { label: translateStudio("studioCopy.sfba7f439415b"), value: "orbit_right" },
    { label: translateStudio("studioCopy.s4d678069287d"), value: "handheld" },
];

type ObjectInspectorTab = "animate" | "pose" | "props";

/**
 * 对象检查器：按标签分组，而不是一长串字段。
 * - 摆场：属性（变换/体型/外观）+ 姿态（演员）。
 * - 动画：动画（引导式三步：走位 → 动作 → 预览，手动关键帧收在「高级」）+ 姿态 + 属性。
 */
export function ObjectInspector({
    object,
    rendered,
    playhead,
    selectedBone,
    capabilities,
    playing,
    pathDrawing,
    onSelectBone,
    onUpdate,
    onTransformEdit,
    onBoneRotationStage,
    onBoneRotationCommit,
    onAddKeyframe,
    onTogglePlay,
    onToggleDrawPath,
    onClearPath,
    onDuplicate,
    onDelete,
    markers = [],
    sketchPaths = [],
    onDeleteSketchPath,
    shotDuration = 5,
}: {
    object: PrevisObject;
    onDeleteSketchPath?: (id: string) => void;
    /** 画好的参考轨迹，可以套用到对象上。 */
    sketchPaths?: PrevisSketchPath[];
    /** 右键标记的坐标点，供「A → B」位移选择。 */
    markers?: PrevisMarker[];
    shotDuration?: number;
    rendered: PrevisTransform;
    playhead: number;
    selectedBone: string | null;
    capabilities: PrevisModeCapabilities;
    playing: boolean;
    pathDrawing: boolean;
    onSelectBone: (bone: string | null) => void;
    onUpdate: (patch: Partial<PrevisObject>) => void;
    onTransformEdit: (transform: PrevisTransform) => void;
    onBoneRotationStage: (rotation: PrevisQuat) => void;
    onBoneRotationCommit: () => void;
    onAddKeyframe: () => void;
    onTogglePlay: () => void;
    onToggleDrawPath: () => void;
    onClearPath: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
}) {
    const motionClips = object.motionClips || [];
    const activeMotionClip = motionClips.find((clip) => clip.id === object.activeMotionClipId);
    const isActor = object.kind === "actor" || object.primitive === "character";
    const mappedBones = Object.keys(object.rig?.boneMap || {}) as PrevisHumanoidBone[];
    const poseBones = mappedBones.length ? mappedBones : poseEditBones;
    const selectedBoneId = selectedBone as PrevisHumanoidBone | null;
    const selectedBoneRotation = selectedBoneId ? object.boneOverrides?.[selectedBoneId] || ([0, 0, 0, 1] as PrevisQuat) : null;
    const updateActiveMotion = (patch: Partial<NonNullable<PrevisObject["motionClips"]>[number]>) => activeMotionClip && onUpdate({ motionClips: motionClips.map((clip) => (clip.id === activeMotionClip.id ? { ...clip, ...patch } : clip)) });
    const applyPose = (pose: PrevisPose) => onUpdate({ pose, activeMotionClipId: undefined, boneOverrides: {} });
    const resetSelectedBone = () => {
        if (!selectedBoneId) return;
        const boneOverrides = { ...(object.boneOverrides || {}) };
        delete boneOverrides[selectedBoneId];
        onUpdate({ boneOverrides });
    };
    const profile = { ...previsActorProfileForArchetype(object.archetype || "adult"), ...(object.actorProfile || {}) };
    const updateProfile = (patch: Partial<typeof profile>) => onUpdate({ actorProfile: { ...profile, ...patch } });
    const grounded = isPrevisObjectOnGround(object, rendered);
    const hasPath = Boolean(object.motionPath) || object.keyframes.length > 1;
    const motionCount = object.motions?.length || 0;
    const boneKeyCount = object.boneTracks?.reduce((sum, track) => sum + track.keyframes.length, 0) || 0;

    const tabs: Array<{ id: ObjectInspectorTab; label: string }> = [
        ...(capabilities.timeline ? [{ id: "animate" as const, label: translateStudio("studioCopy.sb15435ced2c9") }] : []),
        { id: "props", label: translateStudio("studioCopy.s86de52d17820") },
        ...(isActor && capabilities.bones ? [{ id: "pose" as const, label: translateStudio("studioCopy.sc8228f7c40cd") }] : []),
    ];
    const [tab, setTab] = useState<ObjectInspectorTab>(tabs[0].id);
    // 换对象或换模式时回到该模式的首个标签：进入动画默认看动画步骤。
    useEffect(() => setTab(capabilities.timeline ? "animate" : "props"), [capabilities.timeline, object.id]);
    const activeTab = tabs.some((item) => item.id === tab) ? tab : tabs[0].id;

    return (
        <Inspector title={object.name} onTitleChange={(name) => onUpdate({ name })} onDuplicate={onDuplicate} onDelete={onDelete}>
            {tabs.length > 1 ? (
                <div className="previs-inspector-tabs" role="tablist" aria-label={translateStudio("studioCopy.s35cacddedd9d")}>
                    {tabs.map((item) => (
                        <button key={item.id} type="button" role="tab" aria-selected={activeTab === item.id} className={`previs-inspector-tab ${activeTab === item.id ? "is-active" : ""}`} onClick={() => setTab(item.id)}>
                            {item.label}
                        </button>
                    ))}
                </div>
            ) : null}

            {activeTab === "animate" ? (
                <>
                    {isActor ? (
                        <div className="previs-anim-guide">
                            <GuideStep index={1} title={translateStudio("studioCopy.sf39ab61cbce5")} done={hasPath} hint={translateStudio("studioCopy.s0bbf6c5b3f0c")}>
                                <div className="previs-anim-guide__actions">
                                    <Button size="small" type={pathDrawing ? "primary" : "default"} icon={<Route className="size-3.5" />} onClick={onToggleDrawPath}>
                                        {pathDrawing ? translateStudio("studioCopy.s4d086cb81c8c") : hasPath ? translateStudio("studioCopy.s954aad3188dd") : translateStudio("studioCopy.s580c6689a07d")}
                                    </Button>
                                    {hasPath && !object.motionPath ? (
                                        <Button size="small" type="text" onClick={onClearPath}>
                                            {translateStudio("studioCopy.s413921cf72d9")}
                                        </Button>
                                    ) : null}
                                </div>
                                <PrevisPathSection
                                    owner={object}
                                    locked
                                    origin={[rendered.position[0], 0, rendered.position[2]]}
                                    shotDuration={shotDuration}
                                    playhead={playhead}
                                    markers={markers}
                                    sketchPaths={sketchPaths}
                                    onDeleteSketchPath={onDeleteSketchPath}
                                    onUpdate={onUpdate}
                                />
                            </GuideStep>
                            <GuideStep index={2} title={translateStudio("studioCopy.s7cab703105c2")} done={Boolean(object.travels?.length)} hint={translateStudio("studioCopy.sbfa67513e696")}>
                                <PrevisTravelSection object={object} markers={markers} playhead={playhead} shotDuration={shotDuration} onUpdate={onUpdate} />
                            </GuideStep>
                            {isPrevisStandardActor(object) ? (
                                <GuideStep index={3} title={translateStudio("studioCopy.sbe37d84119d6")} done={motionCount > 0} hint={translateStudio("studioCopy.s51f2609bf873", { p0: playhead.toFixed(1) })}>
                                    <ActorMotionSection object={object} playhead={playhead} onUpdate={onUpdate} />
                                </GuideStep>
                            ) : null}
                            <GuideStep index={isPrevisStandardActor(object) ? 4 : 3} title={translateStudio("studioCopy.s13d61fea9f17")} hint={translateStudio("studioCopy.s070ba634e926")}>
                                <Button size="small" block icon={playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />} onClick={onTogglePlay}>
                                    {playing ? translateStudio("studioCopy.s8d12fc0d4eb2") : translateStudio("studioCopy.s40b2fd213cef")}
                                </Button>
                            </GuideStep>
                        </div>
                    ) : (
                        <>
                            <InspectorGroup title={translateStudio("studioCopy.s77e1ea5c5688")} hint={translateStudio("studioCopy.s0e9d40207439")}>
                                <div className="previs-anim-guide__actions">
                                    <Button size="small" type={pathDrawing ? "primary" : "default"} icon={<Route className="size-3.5" />} onClick={onToggleDrawPath}>
                                        {pathDrawing ? translateStudio("studioCopy.s4d086cb81c8c") : object.motionPath ? translateStudio("studioCopy.s02be546fd304") : translateStudio("studioCopy.sa0f4d74c00a0")}
                                    </Button>
                                </div>
                                <PrevisPathSection
                                    owner={object}
                                    locked={false}
                                    origin={rendered.position}
                                    shotDuration={shotDuration}
                                    playhead={playhead}
                                    markers={markers}
                                    sketchPaths={sketchPaths}
                                    onDeleteSketchPath={onDeleteSketchPath}
                                    onUpdate={onUpdate}
                                />
                            </InspectorGroup>
                            <div className="previs-inspector-note">{translateStudio("studioCopy.sc4190d3d09d0")}</div>
                        </>
                    )}
                    {motionClips.length ? (
                        <InspectorGroup title={translateStudio("studioCopy.sb1c502077ae5")}>
                            <Select
                                className="w-full"
                                size="small"
                                value={object.activeMotionClipId || ""}
                                options={[{ label: translateStudio("studioCopy.s51de4b76a685"), value: "" }, ...motionClips.map((clip) => ({ label: clip.name, value: clip.id }))]}
                                onChange={(activeMotionClipId) => onUpdate({ activeMotionClipId: activeMotionClipId || undefined })}
                            />
                            {activeMotionClip ? (
                                <div className="grid grid-cols-2 gap-2">
                                    <Field label={translateStudio("studioCopy.sc114a632b201")}>
                                        <InputNumber className="w-full" size="small" min={0.1} max={4} step={0.1} value={activeMotionClip.playbackRate} onChange={(playbackRate) => updateActiveMotion({ playbackRate: playbackRate || 1 })} />
                                    </Field>
                                    <Field label={translateStudio("studioCopy.sad3221dd6681")}>
                                        <Switch checked={activeMotionClip.loop} onChange={(loop) => updateActiveMotion({ loop })} />
                                    </Field>
                                </div>
                            ) : null}
                        </InspectorGroup>
                    ) : null}
                    {/* 记录关键帧属于动画模式；摆场不默认制造关键帧。 */}
                    {capabilities.keyframes ? (
                        <details className="previs-inspector-advanced" open={!isActor}>
                            <summary>{isActor ? translateStudio("studioCopy.s0c90f48689b4") : translateStudio("studioCopy.s178fd037ae24")}</summary>
                            <div className="previs-inspector-advanced__body">
                                <Button size="small" block icon={<Focus className="size-3.5" />} onClick={onAddKeyframe}>
                                    {selectedBone ? translateStudio("studioCopy.s5681ce60849c", { p0: playhead.toFixed(1) }) : translateStudio("studioCopy.s6b235ea1beff", { p0: playhead.toFixed(1) })}
                                </Button>
                                <div className="previs-inspector-note">
                                    {translateStudio("studioCopy.s1fb4d574da92")}
                                    {object.keyframes.length}
                                    {translateStudio("studioCopy.s6a8ea18d2198")}
                                    {boneKeyCount}
                                    {translateStudio("studioCopy.sab69ae2f18ee")}
                                </div>
                            </div>
                        </details>
                    ) : null}
                </>
            ) : null}

            {activeTab === "pose" ? (
                <InspectorGroup title={translateStudio("studioCopy.s94049dba4d26")} hint={previsPoseLabel(object.pose || "stand")}>
                    <div className="previs-pose-grid">
                        {poseOptions.map((option) => (
                            <button key={option.value} type="button" className={`previs-pose-button ${object.pose === option.value && !object.activeMotionClipId ? "is-active" : ""}`} title={option.label} onClick={() => applyPose(option.value)}>
                                {option.label}
                            </button>
                        ))}
                    </div>
                    {poseBones.length ? (
                        <Field label={translateStudio("studioCopy.s51d4211bda5f")}>
                            <Select
                                className="w-full"
                                size="small"
                                allowClear
                                placeholder={translateStudio("studioCopy.s7a5f1b4b179f")}
                                value={selectedBone || undefined}
                                options={poseBones.map((bone) => ({ label: previsBoneLabel(bone), value: bone }))}
                                onChange={(bone) => onSelectBone(bone || null)}
                            />
                        </Field>
                    ) : null}
                    {selectedBoneId && selectedBoneRotation ? (
                        <>
                            <BoneRotationFields rotation={selectedBoneRotation} onChange={onBoneRotationStage} onChangeComplete={onBoneRotationCommit} />
                            <Button size="small" block onClick={resetSelectedBone}>
                                {translateStudio("studioCopy.s57914abfb9f7")}
                            </Button>
                        </>
                    ) : null}
                    <Button size="small" block onClick={() => applyPose("stand")}>
                        {translateStudio("studioCopy.s11103eafc409")}
                    </Button>
                </InspectorGroup>
            ) : null}

            {activeTab === "props" ? (
                <>
                    {/* 摆场模式没有「动画」页，但视口里仍画着这条路径：删除入口必须在这里。 */}
                    {!capabilities.timeline && object.motionPath ? (
                        <InspectorGroup title={isActor ? translateStudio("studioCopy.sf39ab61cbce5") : translateStudio("studioCopy.s77e1ea5c5688")} hint={translateStudio("studioCopy.s57bf564fd43d")}>
                            <div className="pv-path__head">
                                <span className="previs-inspector-note">
                                    {translateStudio("studioCopy.sa9158eaf65d2")}
                                    {isActor ? translateStudio("studioCopy.sf39ab61cbce5") : translateStudio("studioCopy.sfc6bb436b8ca")}
                                    {translateStudio("studioCopy.s4cce6a738b53")}
                                    {object.motionPath.points.length}
                                    {translateStudio("studioCopy.s7e1b255db622")}
                                </span>
                                <Button size="small" danger icon={<Trash2 className="size-3.5" />} onClick={onClearPath}>
                                    {translateStudio("studioCopy.s752848e8042f")}
                                </Button>
                            </div>
                        </InspectorGroup>
                    ) : null}
                    <InspectorGroup title={translateStudio("studioCopy.s1fb4d574da92")} hint={isActor ? translateStudio("studioCopy.s77c687e5a489") : undefined}>
                        <TransformFields
                            transform={rendered}
                            onChange={onTransformEdit}
                            scaleLabel={isActor ? translateStudio("studioCopy.s82a59f3d1c16") : translateStudio("studioCopy.s246df7d8db84")}
                            scaleUnit={isActor ? "×" : translateStudio("studioCopy.s16729fb40af5")}
                            scaleAxisLabels={isActor ? undefined : ["W", "H", "D"]}
                        />
                        <Button size="small" block disabled={grounded} onClick={() => onTransformEdit(dropPrevisObjectToGround({ ...object, transform: rendered, keyframes: [] }).transform)}>
                            {translateStudio("studioCopy.s1cd7fc7d71f9")}
                        </Button>
                    </InspectorGroup>
                    {isActor || object.kind === "layout" ? null : <PrevisObjectSizeGroup object={object} rendered={rendered} onTransformEdit={onTransformEdit} />}
                    {isActor ? (
                        <InspectorGroup title={translateStudio("studioCopy.sc8900ba2f5a4")}>
                            <Field label={translateStudio("studioCopy.s15ce08bd22eb")}>
                                <Select
                                    className="w-full"
                                    size="small"
                                    value={object.archetype || "adult"}
                                    options={PREVIS_ACTOR_ARCHETYPES.map((item) => ({ label: item.label, value: item.value }))}
                                    onChange={(archetype: PrevisActorArchetype) => onUpdate({ archetype, actorProfile: previsActorProfileForArchetype(archetype) })}
                                />
                            </Field>
                            <ProfileSlider
                                label={translateStudio("studioCopy.s2763b73dd129")}
                                min={0.5}
                                max={1.5}
                                value={profile.height}
                                suffix={`${(profile.height * PREVIS_MANNEQUIN_HEIGHT).toFixed(2)}m`}
                                onChange={(height) => updateProfile({ height })}
                            />
                            <ProfileSlider label={translateStudio("studioCopy.s1cee23f073a9")} min={0.6} max={1.5} value={profile.shoulderWidth} onChange={(shoulderWidth) => updateProfile({ shoulderWidth })} />
                            <ProfileSlider label={translateStudio("studioCopy.s89e702ec48ab")} min={0.7} max={1.3} value={profile.torsoRatio} onChange={(torsoRatio) => updateProfile({ torsoRatio })} />
                            <ProfileSlider label={translateStudio("studioCopy.sae549a2e68a7")} min={0.7} max={1.5} value={profile.headRatio} onChange={(headRatio) => updateProfile({ headRatio })} />
                        </InspectorGroup>
                    ) : null}
                    {object.kind === "layout" ? <PrevisLayoutInspectorGroup object={object} onUpdate={onUpdate} /> : null}
                    {object.kind === "prop" ? <PrevisPropVariantGroup object={object} onUpdate={onUpdate} /> : null}
                    <InspectorGroup title={translateStudio("studioCopy.s86a63f23a076")}>
                        {object.kind === "layout" ? null : (
                            <ColorRow
                                value={object.color}
                                swatches={isActor ? PREVIS_ACTOR_SWATCHES : undefined}
                                label={isActor ? translateStudio("studioCopy.s7d9483cd5a81") : translateStudio("studioCopy.sa1c2723caa06")}
                                onChange={(color) => onUpdate({ color })}
                            />
                        )}
                        <div className="previs-inspector-toggles">
                            <label className="previs-inspector-toggle">
                                <span>{translateStudio("studioCopy.s41417f490b88")}</span>
                                <Switch checked={object.visible} onChange={(visible) => onUpdate({ visible })} />
                            </label>
                            <label className="previs-inspector-toggle">
                                <span>{translateStudio("studioCopy.seddb92cad478")}</span>
                                <Switch checked={object.castShadow} onChange={(castShadow) => onUpdate({ castShadow })} />
                            </label>
                        </div>
                    </InspectorGroup>
                </>
            ) : null}
        </Inspector>
    );
}

/**
 * 真实尺寸（米）：按包围盒显示宽、高、深与离地高度。改「高」等比缩放保持物体比例，改「离地」只抬高或放低。
 */
function PrevisObjectSizeGroup({ object, rendered, onTransformEdit }: { object: PrevisObject; rendered: PrevisTransform; onTransformEdit: (transform: PrevisTransform) => void }) {
    const box = resolvePrevisObjectBox({ ...object, transform: rendered });
    const width = box.max.x - box.min.x;
    const height = box.max.y - box.min.y;
    const depth = box.max.z - box.min.z;
    const base = box.min.y;
    const setHeight = (value: number | null) => {
        if (!value || value <= 0 || height <= 1e-6) return;
        const factor = value / height;
        // 等比缩放后底面保持原离地高度（中心原点的几何体要同步抬高）。
        const scaled: PrevisTransform = { ...rendered, scale: rendered.scale.map((axis) => axis * factor) as PrevisVec3 };
        const nextBase = resolvePrevisObjectBox({ ...object, transform: scaled }).min.y;
        onTransformEdit({ ...scaled, position: [rendered.position[0], rendered.position[1] + base - nextBase, rendered.position[2]] });
    };
    const setBase = (value: number | null) => {
        if (value === null || !Number.isFinite(value)) return;
        onTransformEdit({ ...rendered, position: [rendered.position[0], rendered.position[1] + Math.max(0, value) - base, rendered.position[2]] });
    };
    return (
        <InspectorGroup title={translateStudio("studioCopy.s2fd01584c36c")} hint={`${width.toFixed(2)} × ${height.toFixed(2)} × ${depth.toFixed(2)}`}>
            <div className="grid grid-cols-2 gap-2">
                <Field label={translateStudio("studioCopy.sb2c638422955")}>
                    <InputNumber className="w-full" size="small" min={0.01} max={2000} step={0.1} value={Number(height.toFixed(2))} suffix="m" onChange={setHeight} />
                </Field>
                <Field label={translateStudio("studioCopy.s373c5a11cb2f")}>
                    <InputNumber className="w-full" size="small" min={0} max={2000} step={0.1} value={Number(Math.max(0, base).toFixed(2))} suffix="m" onChange={setBase} />
                </Field>
            </div>
        </InspectorGroup>
    );
}

/** 引导步骤：编号 + 标题 + 一句话说明 + 操作。完成后编号变成对勾。 */
function GuideStep({ index, title, hint, done = false, children }: { index: number; title: string; hint: string; done?: boolean; children: ReactNode }) {
    return (
        <section className={`previs-anim-step ${done ? "is-done" : ""}`} aria-label={translateStudio("studioCopy.s6ef97f6e0dd4", { p0: index, p1: title })}>
            <div className="previs-anim-step__head">
                <span className="previs-anim-step__index" aria-hidden="true">
                    {done ? <Check className="size-3" /> : index}
                </span>
                <span className="previs-anim-step__title">{title}</span>
                {done ? <span className="previs-anim-step__state">{translateStudio("studioCopy.se025f1ff7199")}</span> : <span className="previs-anim-step__state">{translateStudio("studioCopy.s537352400c49")}</span>}
            </div>
            <p className="previs-anim-step__hint">{hint}</p>
            {children}
        </section>
    );
}

function ColorRow({ value, swatches, label, onChange }: { value: string; swatches?: readonly string[]; label: string; onChange: (color: string) => void }) {
    return (
        <div className="previs-color-row">
            {swatches?.map((color) => (
                <button
                    key={color}
                    type="button"
                    className={`previs-actor-color ${value.toLowerCase() === color ? "is-active" : ""}`}
                    style={{ background: color }}
                    aria-label={translateStudio("studioCopy.sd796e222794e", { p0: color })}
                    aria-pressed={value.toLowerCase() === color}
                    onClick={() => onChange(color)}
                />
            ))}
            <ColorPicker value={normalizePrevisHexColor(value)} size="small" onChange={(color) => onChange(color.toHexString())} />
            <div className="previs-color-row__hex">
                <HexColorInput value={value} onChange={onChange} label={label} />
            </div>
        </div>
    );
}

const LIGHT_TYPE_OPTIONS = [
    { label: translateStudio("studioCopy.s829d581c57c3"), value: "directional" },
    { label: translateStudio("studioCopy.sddf789554920"), value: "point" },
    { label: translateStudio("studioCopy.s80c213d63602"), value: "spot" },
    { label: translateStudio("studioCopy.s0c171b220f38"), value: "ambient" },
];

export function LightInspector({ light, onUpdate, onDelete }: { light: PrevisLight; onUpdate: (patch: Partial<PrevisLight>) => void; onDelete: () => void }) {
    return (
        <Inspector title={light.name} onTitleChange={(name) => onUpdate({ name })} onDelete={onDelete}>
            <InspectorGroup title={translateStudio("studioCopy.s3b579010a041")}>
                <Field label={translateStudio("studioCopy.sba40014ff496")}>
                    <Select className="w-full" size="small" value={light.type} options={LIGHT_TYPE_OPTIONS} onChange={(type) => onUpdate({ type })} />
                </Field>
                <ProfileSlider label={translateStudio("studioCopy.sa2846644a638")} min={0} max={10} step={0.1} value={light.intensity} suffix={light.intensity.toFixed(1)} onChange={(intensity) => onUpdate({ intensity })} />
                <ColorRow value={light.color} swatches={LIGHT_SWATCHES} label={translateStudio("studioCopy.s1b7ee0d82d72")} onChange={(color) => onUpdate({ color })} />
                {light.type !== "ambient" ? (
                    <label className="previs-inspector-toggle">
                        <span>{translateStudio("studioCopy.seddb92cad478")}</span>
                        <Switch checked={light.castShadow} onChange={(castShadow) => onUpdate({ castShadow })} />
                    </label>
                ) : null}
            </InspectorGroup>
            {light.type !== "ambient" ? (
                <InspectorGroup title={translateStudio("studioCopy.s1fb4d574da92")}>
                    <Vec3Field label={translateStudio("studioCopy.s1fb4d574da92")} unit="m" value={light.transform.position} onChange={(position) => onUpdate({ transform: { ...light.transform, position } })} />
                </InspectorGroup>
            ) : null}
        </Inspector>
    );
}

const LIGHT_SWATCHES: readonly string[] = ["#ffffff", "#ffe2b8", "#ffc58a", "#9cc7ff", "#c3b5ff", "#ff9b8a"];

type CameraMotionTab = "technique" | "recipe" | "path";
const CAMERA_MOTION_TABS: Array<{ id: CameraMotionTab; label: string; hint: string }> = [
    { id: "technique", label: translateStudio("studioCopy.s373a9ef4a6a7"), hint: translateStudio("studioCopy.s4a2fd3a00bf0") },
    { id: "recipe", label: translateStudio("studioCopy.s147152fdc206"), hint: translateStudio("studioCopy.s5915a1b8059b") },
    { id: "path", label: translateStudio("studioCopy.sa0f4d74c00a0"), hint: translateStudio("studioCopy.s82ee287c28e8") },
];
const FOCAL_PRESETS = [18, 24, 35, 50, 85, 135];

/**
 * 镜头检查器：没选中对象时显示。
 * 画面（机位/景别/画幅/时长）→ 镜头（焦段/光圈）→ 机位（对齐视图/坐标）→ 运镜 → 镜头意图。
 * 运镜时间线（推拉摇移、环绕、跟拍、大师手法）与关键帧只在动画模式出现；摆场模式只选运镜语义（会写进提示词）。
 */
export function ShotInspector({
    shot,
    camera,
    cameras,
    scene,
    playhead,
    capabilities,
    pathDrawing,
    onUpdateShot,
    onUpdateCamera,
    onAddCameraKeyframe,
    onAlignCameraToView,
    onToggleDrawPath,
    onSeek,
    onTransferCameraPath,
    onDeleteSketchPath,
}: {
    shot: PrevisShot;
    camera: PrevisCamera | null;
    cameras: PrevisScene["cameras"];
    scene: Pick<PrevisScene, "objects" | "markers" | "paths">;
    playhead: number;
    capabilities: PrevisModeCapabilities;
    pathDrawing: boolean;
    onUpdateShot: (patch: Partial<PrevisShot>) => void;
    onUpdateCamera: (patch: Partial<PrevisCamera>) => void;
    onAddCameraKeyframe: () => void;
    onAlignCameraToView: () => void;
    onToggleDrawPath: () => void;
    onSeek: (time: number) => void;
    onTransferCameraPath?: (input: { actorId: string; keepHeight: boolean; cameraMode: PrevisPathCameraMode }) => void;
    onDeleteSketchPath?: (id: string) => void;
}) {
    const setFocal = (focalLength: number) => onUpdateCamera({ focalLength, fov: previsHorizontalFov(focalLength) });
    const hasCameraPath = Boolean(camera?.motionPath);
    const [motionTab, setMotionTab] = useState<CameraMotionTab>(() => (hasCameraPath && !camera?.moves?.length ? "path" : "technique"));
    // 刚画出一条运镜路径（从无到有）时切到「画路径」页，直接看到它的速率、开始时间和途经点。
    const hadCameraPathRef = useRef(hasCameraPath);
    useEffect(() => {
        if (hasCameraPath && !hadCameraPathRef.current) setMotionTab("path");
        hadCameraPathRef.current = hasCameraPath;
    }, [hasCameraPath]);
    return (
        <Inspector title={shot.name} onTitleChange={(name) => onUpdateShot({ name })}>
            <InspectorGroup title={translateStudio("studioCopy.sd051df30a636")}>
                <Field label={translateStudio("studioCopy.s3821d541965e")}>
                    <Select className="w-full" size="small" value={shot.cameraId} options={cameras.map((item) => ({ label: item.name, value: item.id }))} onChange={(cameraId) => onUpdateShot({ cameraId })} />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                    <Field label={translateStudio("studioCopy.sa17a09842c33")}>
                        <Select className="w-full" size="small" value={shot.shotSize} options={shotSizeOptions} onChange={(shotSize: PrevisShotSize) => onUpdateShot({ shotSize })} />
                    </Field>
                    <Field label={translateStudio("studioCopy.s9b7a0bf8b525")}>
                        <Select
                            className="w-full"
                            size="small"
                            value={previsAspectOption(shot.aspectRatio).value}
                            options={PREVIS_ASPECT_RATIOS.map((item) => ({ label: item.label, value: item.value }))}
                            onChange={(aspectRatio: PrevisAspectRatio) => onUpdateShot({ aspectRatio })}
                        />
                    </Field>
                    <Field label={translateStudio("studioCopy.s04a95e0654d3")}>
                        <InputNumber className="w-full" size="small" min={0.5} max={60} step={0.5} value={shot.duration} addonAfter={translateStudio("studioCopy.s9dcdc2b289b9")} onChange={(value) => onUpdateShot({ duration: value || 5 })} />
                    </Field>
                    <Field label={translateStudio("studioCopy.sf9404bf335bc")}>
                        <Select className="w-full" size="small" value={shot.fps} options={[24, 25, 30].map((fps) => ({ label: `${fps} fps`, value: fps }))} onChange={(fps: 24 | 25 | 30) => onUpdateShot({ fps })} />
                    </Field>
                </div>
            </InspectorGroup>
            {camera ? (
                <>
                    <InspectorGroup title={translateStudio("studioCopy.sbec5dd6e9068")} hint={`${camera.focalLength}mm · f/${camera.aperture}`}>
                        <div className="previs-focal-chips" role="group" aria-label={translateStudio("studioCopy.s3c0c11da6415")}>
                            {FOCAL_PRESETS.map((value) => (
                                <button key={value} type="button" className={`previs-focal-chip ${camera.focalLength === value ? "is-active" : ""}`} aria-pressed={camera.focalLength === value} onClick={() => setFocal(value)}>
                                    {value}
                                </button>
                            ))}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                            <Field label={translateStudio("studioCopy.s9084e1064dab")}>
                                <InputNumber className="w-full" size="small" min={12} max={200} value={camera.focalLength} onChange={(focalLength) => setFocal(focalLength || 35)} />
                            </Field>
                            <Field label={translateStudio("studioCopy.s12440e9dd225")}>
                                <InputNumber className="w-full" size="small" min={0.7} max={32} step={0.1} value={camera.aperture} onChange={(aperture) => onUpdateCamera({ aperture: aperture || 2.8 })} />
                            </Field>
                            <Field label={translateStudio("studioCopy.s01befc914b11")}>
                                <InputNumber className="w-full" size="small" min={0.1} max={200} step={0.1} value={camera.focusDistance} onChange={(focusDistance) => onUpdateCamera({ focusDistance: focusDistance || 5 })} />
                            </Field>
                        </div>
                    </InspectorGroup>
                    <InspectorGroup title={translateStudio("studioCopy.sf43578c9ee0f")}>
                        <Button size="small" block icon={<Camera className="size-3.5" />} onClick={onAlignCameraToView}>
                            {translateStudio("studioCopy.sc7bd4e634c75")}
                        </Button>
                        <div className="previs-inspector-note">{translateStudio("studioCopy.sb689115b4733")}</div>
                        <details className="previs-inspector-advanced">
                            <summary>{translateStudio("studioCopy.sd33c62ce1cca")}</summary>
                            <div className="previs-inspector-advanced__body">
                                <Vec3Field label={translateStudio("studioCopy.s9d479173ecb9")} unit="m" value={camera.transform.position} onChange={(position) => onUpdateCamera({ transform: { ...camera.transform, position } })} />
                                <Vec3Field label={translateStudio("studioCopy.sb4929391ad6f")} unit="m" value={camera.target} onChange={(target) => onUpdateCamera({ target })} />
                            </div>
                        </details>
                    </InspectorGroup>
                </>
            ) : null}
            <InspectorGroup title={translateStudio("studioCopy.scfcc288e1d3d")} hint={capabilities.timeline ? undefined : translateStudio("studioCopy.s648f33fb7131")}>
                {/* 已有运镜放在最上面：删除不必翻过下方整块添加区。 */}
                {camera && !capabilities.timeline && (camera.moves?.length || camera.motionPath) ? <div className="previs-inspector-note">{translateStudio("studioCopy.scb5f9ff99e26")}</div> : null}
                {camera ? <PrevisCameraMotionList camera={camera} scene={scene} onChange={onUpdateCamera} onSeek={onSeek} /> : null}
                {(capabilities.timeline && camera) || camera?.moves?.length ? null : <Select className="w-full" size="small" value={shot.cameraMove} options={cameraMoveOptions} onChange={(cameraMove: PrevisCameraMove) => onUpdateShot({ cameraMove })} />}
                {/* 动画模式的路径编辑区自带参考轨迹列表；摆场模式只在这里列出并删除。 */}
                {capabilities.timeline && camera ? null : <PrevisSketchPathList paths={scene.paths ?? []} onDelete={onDeleteSketchPath} />}
                {capabilities.timeline && camera ? (
                    <>
                        {/* 三种加运镜的方式一次只摊开一种，参数不再上下堆在一起。 */}
                        <div className="pv-motion-tabs" role="tablist" aria-label={translateStudio("studioCopy.s0c92cb448e9d")}>
                            {CAMERA_MOTION_TABS.map((item) => (
                                <button key={item.id} type="button" role="tab" aria-selected={motionTab === item.id} title={item.hint} onClick={() => setMotionTab(item.id)}>
                                    {item.label}
                                </button>
                            ))}
                        </div>
                        {motionTab === "path" ? (
                            <>
                                <Button size="small" block type={pathDrawing ? "primary" : "default"} icon={<Route className="size-3.5" />} onClick={onToggleDrawPath}>
                                    {pathDrawing ? translateStudio("studioCopy.s4d086cb81c8c") : camera.motionPath ? translateStudio("studioCopy.s63e64b8017c9") : translateStudio("studioCopy.s7f8aa4e67000")}
                                </Button>
                                <PrevisPathSection
                                    owner={camera}
                                    locked={false}
                                    origin={camera.transform.position}
                                    shotDuration={shot.duration}
                                    playhead={playhead}
                                    markers={scene.markers ?? []}
                                    sketchPaths={scene.paths ?? []}
                                    actors={scene.objects.filter((object) => object.kind === "actor" || object.primitive === "character").map((object) => ({ id: object.id, name: object.name }))}
                                    onUpdate={(patch) => onUpdateCamera(patch)}
                                    onTransferToActor={onTransferCameraPath}
                                    onDeleteSketchPath={onDeleteSketchPath}
                                    showDelete={false}
                                />
                            </>
                        ) : (
                            <PrevisCameraMoveSection camera={camera} scene={scene} playhead={playhead} shotDuration={shot.duration} view={motionTab} onChange={(moves) => onUpdateCamera({ moves })} />
                        )}
                        {capabilities.keyframes ? (
                            <details className="previs-inspector-advanced">
                                <summary>{translateStudio("studioCopy.s0c90f48689b4")}</summary>
                                <div className="previs-inspector-advanced__body">
                                    <Button size="small" block icon={<Focus className="size-3.5" />} onClick={onAddCameraKeyframe}>
                                        {translateStudio("studioCopy.s9b747df5b929")}
                                    </Button>
                                    <div className="previs-inspector-note">{translateStudio("studioCopy.s23eba915d3cb")}</div>
                                </div>
                            </details>
                        ) : null}
                    </>
                ) : null}
            </InspectorGroup>
            <InspectorGroup title={translateStudio("studioCopy.sfd59c31b819c")}>
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} value={shot.prompt} placeholder={translateStudio("studioCopy.s02fabf54767c")} onChange={(event) => onUpdateShot({ prompt: event.target.value })} />
            </InspectorGroup>
        </Inspector>
    );
}

export function Inspector({ title, children, onTitleChange, onDuplicate, onDelete }: { title: string; children: ReactNode; onTitleChange: (value: string) => void; onDuplicate?: () => void; onDelete?: () => void }) {
    return (
        <div className="space-y-3 p-3">
            <div className="flex items-center gap-2">
                <Input variant="borderless" value={title} className="min-w-0 flex-1 px-0 font-medium" onChange={(event) => onTitleChange(event.target.value)} />
                {onDuplicate ? (
                    <IconButton label={translateStudio("studioCopy.s63d90d977348")} onClick={onDuplicate}>
                        <Copy className="size-4" />
                    </IconButton>
                ) : null}
                {onDelete ? (
                    <IconButton label={translateStudio("studioCopy.s2f9daa828907")} onClick={onDelete}>
                        <Trash2 className="size-4" />
                    </IconButton>
                ) : null}
            </div>
            {children}
        </div>
    );
}

const RAD_TO_DEG = 180 / Math.PI;

/**
 * 位置（米）、旋转（度，存档仍是弧度）、比例三行，每个输入都带 X/Y/Z 轴标记。
 * 低于地面的高度在提交时由落地规则拉回，这里不做只读限制。
 */
export function TransformFields({
    transform,
    onChange,
    scaleLabel = translateStudio("studioCopy.sb762aec769a3"),
    scaleUnit,
    scaleAxisLabels,
}: {
    transform: PrevisTransform;
    onChange: (transform: PrevisTransform) => void;
    scaleLabel?: string;
    scaleUnit?: string;
    scaleAxisLabels?: [string, string, string];
}) {
    const degrees = transform.rotation.map((value) => value * RAD_TO_DEG) as PrevisVec3;
    return (
        <>
            <Vec3Field label={translateStudio("studioCopy.s1fb4d574da92")} unit="m" value={transform.position} onChange={(position) => onChange({ ...transform, position })} />
            <Vec3Field label={translateStudio("studioCopy.s68eb90fa809e")} unit="°" value={degrees} step={5} precision={1} onChange={(rotation) => onChange({ ...transform, rotation: rotation.map((value) => value / RAD_TO_DEG) as PrevisVec3 })} />
            <Vec3Field label={scaleLabel} unit={scaleUnit} value={transform.scale} step={0.1} axisLabels={scaleAxisLabels} onChange={(scale) => onChange({ ...transform, scale })} />
        </>
    );
}

/** 检查器分组：小标题 + 可选右侧提示，组间留白与分隔线由 CSS 负责。 */
export function InspectorGroup({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <section className="previs-inspector-group" aria-label={title}>
            <div className="previs-inspector-group__title">
                <span>{title}</span>
                {hint ? <span className="previs-inspector-group__hint">{hint}</span> : null}
            </div>
            <div className="previs-inspector-group__body">{children}</div>
        </section>
    );
}

function ProfileSlider({ label, min, max, step = 0.01, value, suffix, onChange }: { label: string; min: number; max: number; step?: number; value: number; suffix?: string; onChange: (value: number) => void }) {
    return (
        <div className="previs-profile-slider">
            <span className="previs-profile-slider__label">{label}</span>
            <Slider className="m-0" min={min} max={max} step={step} value={value} aria-label={label} onChange={(next) => onChange(Array.isArray(next) ? (next[0] ?? value) : next)} />
            <span className="previs-profile-slider__value">{suffix ?? value.toFixed(2)}</span>
        </div>
    );
}

export function BoneRotationFields({ rotation, onChange, onChangeComplete }: { rotation: PrevisQuat; onChange: (rotation: PrevisQuat) => void; onChangeComplete: () => void }) {
    const initialDegrees = useMemo(() => {
        const euler = new Euler().setFromQuaternion(new Quaternion(...rotation), "XYZ");
        return [euler.x, euler.y, euler.z].map((value) => Number(((value * 180) / Math.PI).toFixed(1))) as PrevisVec3;
    }, [rotation]);
    const [degrees, setDegrees] = useState<PrevisVec3>(initialDegrees);
    const lastEmittedRotation = useRef<PrevisQuat | null>(null);
    useEffect(() => {
        if (lastEmittedRotation.current && samePrevisQuaternion(rotation, lastEmittedRotation.current)) {
            lastEmittedRotation.current = null;
            return;
        }
        setDegrees(initialDegrees);
    }, [initialDegrees, rotation]);
    const updateAxis = (index: number, value: number) => {
        const next = degrees.map((entry, entryIndex) => (entryIndex === index ? value : entry)) as PrevisVec3;
        const radians = next.map((entry) => (entry * Math.PI) / 180) as PrevisVec3;
        const nextRotation = new Quaternion().setFromEuler(new Euler(radians[0], radians[1], radians[2], "XYZ")).toArray() as PrevisQuat;
        setDegrees(next);
        lastEmittedRotation.current = nextRotation;
        onChange(nextRotation);
    };
    return (
        <Field label={translateStudio("studioCopy.s46b58535b777")}>
            <div className="space-y-2">
                {degrees.map((value, index) => (
                    <div key={index} className="grid grid-cols-[18px_minmax(0,1fr)_48px] items-center gap-2">
                        <span className="text-[var(--fs-tiny)] font-medium opacity-65">{["X", "Y", "Z"][index]}</span>
                        <Slider className="m-0" min={-180} max={180} step={1} value={value} onChange={(next) => updateAxis(index, Array.isArray(next) ? (next[0] ?? 0) : next)} onChangeComplete={onChangeComplete} />
                        <span className="text-right text-[var(--fs-tiny)] tabular-nums opacity-65">{value.toFixed(1)}°</span>
                    </div>
                ))}
            </div>
        </Field>
    );
}

export function samePrevisQuaternion(left: PrevisQuat, right: PrevisQuat) {
    const directDistance = left.reduce((sum, value, index) => sum + Math.abs(value - right[index]), 0);
    const inverseDistance = left.reduce((sum, value, index) => sum + Math.abs(value + right[index]), 0);
    return Math.min(directDistance, inverseDistance) < 0.0001;
}

const VEC3_AXES = ["X", "Y", "Z"] as const;

export function Vec3Field({
    label,
    value,
    step = 0.1,
    precision = 2,
    unit,
    axisLabels,
    onChange,
}: {
    label: string;
    value: PrevisVec3;
    step?: number;
    precision?: number;
    unit?: string;
    axisLabels?: [string, string, string];
    onChange: (value: PrevisVec3) => void;
}) {
    return (
        <div className="previs-vec3">
            <span className="previs-vec3__label">
                {label}
                {unit ? <span className="previs-vec3__unit">{unit}</span> : null}
            </span>
            <div className="previs-vec3__inputs">
                {value.map((item, index) => {
                    const axis = axisLabels?.[index] ?? VEC3_AXES[index];
                    return (
                        <label key={index} className={`previs-vec3__axis previs-vec3__axis--${VEC3_AXES[index].toLowerCase()}`}>
                            <span className="previs-vec3__axis-tag" aria-hidden="true">
                                {axis}
                            </span>
                            <InputNumber
                                className="w-full"
                                size="small"
                                variant="borderless"
                                step={step}
                                aria-label={`${label} ${axis}`}
                                value={Number(item.toFixed(precision))}
                                onChange={(next) => onChange(value.map((entry, itemIndex) => (itemIndex === index ? Number(next) || 0 : entry)) as PrevisVec3)}
                            />
                        </label>
                    );
                })}
            </div>
        </div>
    );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="block">
            <span className="mb-1 block text-[var(--fs-label)] opacity-55">{label}</span>
            {children}
        </label>
    );
}

export function PanelTitle({ title, action }: { title: string; action?: ReactNode }) {
    return (
        <div className="flex h-9 items-center px-3 text-[var(--fs-tiny)] font-semibold uppercase opacity-55">
            <span className="flex-1">{title}</span>
            {action}
        </div>
    );
}

/**
 * 场景列表行。选择按钮点完必须释放焦点：
 *「点选对象 -> 按 Delete」是 delete-selected 快捷键的主流程，
 * 焦点留在按钮上会让守卫把 Delete 吃掉。
 */
export function SceneRow({ active, icon, label, onClick, onDelete }: { active?: boolean; icon: ReactElement; label: string; onClick: () => void; onDelete?: () => void }) {
    return (
        <div className={`flex h-8 w-full items-center gap-1 px-1 text-left text-xs transition ${active ? "bg-black/10 dark:bg-white/10" : "hover:bg-black/5 dark:hover:bg-white/5"}`}>
            <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 px-1 text-left"
                onClick={(event) => {
                    onClick();
                    releasePrevisFocusAfterPointer(event);
                }}
            >
                <span className="[&>svg]:size-3.5">{icon}</span>
                <span className="truncate">{label}</span>
            </button>
            {onDelete ? (
                <button
                    type="button"
                    aria-label={translateStudio("studioCopy.s389b1195ca8f", { p0: label })}
                    title={translateStudio("studioCopy.s389b1195ca8f", { p0: label })}
                    className="grid size-6 shrink-0 place-items-center rounded opacity-60 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                    onClick={(event) => {
                        event.stopPropagation();
                        onDelete();
                        releasePrevisFocusAfterPointer(event);
                    }}
                >
                    <Trash2 className="size-3.5" />
                </button>
            ) : null}
        </div>
    );
}

export function AddMenuButton({ label, items }: { label: string; items: MenuProps["items"] }) {
    return (
        <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items }}>
            <button type="button" aria-label={label} title={label} className="grid size-8 shrink-0 place-items-center rounded-md transition hover:bg-black/5 dark:hover:bg-white/10">
                <Plus className="size-3.5" />
            </button>
        </Dropdown>
    );
}

export function QuickAdd({ label, icon, onClick }: { label: string; icon: ReactElement; onClick: () => void }) {
    return (
        <button
            type="button"
            className="flex h-8 items-center gap-2 border px-2 text-[var(--fs-tiny)] transition hover:bg-black/5 dark:hover:bg-white/5"
            onClick={(event) => {
                onClick();
                releasePrevisFocusAfterPointer(event);
            }}
        >
            <span className="[&>svg]:size-3.5">{icon}</span>
            <span className="truncate">{label}</span>
        </button>
    );
}

export function IconButton({ label, disabled, children, onClick }: { label: string; disabled?: boolean; children: ReactNode; onClick: () => void }) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled}
            className="grid size-8 shrink-0 place-items-center rounded-md transition hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
            onClick={(event) => {
                onClick();
                releasePrevisFocusAfterPointer(event);
            }}
        >
            {children}
        </button>
    );
}
