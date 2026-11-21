import { translate as translateStudio } from "@/i18n";
import { App, Button, InputNumber, Select } from "antd";
import { Clapperboard, Plus, Route, Trash2 } from "lucide-react";
import { useState } from "react";

import { addPrevisCameraMoves, buildPrevisCameraRecipeMoves, createPrevisCameraMove } from "@/lib/canvas/previs/previs-camera-moves";
import { PREVIS_PATH_EASINGS } from "@/lib/canvas/previs/previs-motion-path";
import {
    describePrevisCameraMove,
    PREVIS_CAMERA_FOLLOW_SHOT_SIZES,
    PREVIS_CAMERA_FOLLOW_SIDES,
    PREVIS_CAMERA_MAX_MOVES,
    PREVIS_CAMERA_RECIPES,
    PREVIS_CAMERA_TECHNIQUE_GROUPS,
    PREVIS_CAMERA_TECHNIQUES,
    resolvePrevisCameraTechnique,
    type PrevisCameraNumberParamKey,
    type PrevisCameraRecipe,
} from "@/lib/canvas/previs/previs-camera-techniques";
import type { PrevisCamera, PrevisCameraFollowSide, PrevisCameraMoveParams, PrevisCameraMoveSegment, PrevisCameraTechnique, PrevisPathEasing, PrevisScene, PrevisShotSize } from "@/types/previs";

/**
 * 摄影机「运镜」：view=technique 选单个手法（推拉摇移、环绕、希区柯克变焦、跟拍…）与主体，从播放头开始添加一段；
 * view=recipe 一键套用大师手法整套。两种视图共用同一份主体选择，切换时不丢。
 * 结果写进 camera.moves，视口、录制和提示词共用。
 */
export function PrevisCameraMoveSection({
    camera,
    scene,
    playhead,
    shotDuration,
    view = "technique",
    onChange,
}: {
    camera: PrevisCamera;
    scene: Pick<PrevisScene, "objects">;
    playhead: number;
    shotDuration: number;
    view?: "technique" | "recipe";
    onChange: (moves: PrevisCameraMoveSegment[] | undefined) => void;
}) {
    const { message } = App.useApp();
    const subjects = scene.objects.filter((object) => object.visible && object.kind !== "layout").toSorted((left, right) => Number(isActor(right)) - Number(isActor(left)));
    const [technique, setTechnique] = useState<PrevisCameraTechnique>("push_in");
    const [subjectId, setSubjectId] = useState<string | undefined>(() => subjects.find(isActor)?.id);
    const [params, setParams] = useState<PrevisCameraMoveParams>({});
    const [duration, setDuration] = useState<number | null>(null);
    const [easing, setEasing] = useState<PrevisPathEasing>("smooth");
    const info = resolvePrevisCameraTechnique(technique) ?? PREVIS_CAMERA_TECHNIQUES[0];
    const start = Math.min(Math.max(0, playhead), Math.max(0, shotDuration - 0.1));
    const remaining = Math.max(0.1, shotDuration - start);
    const activeSubject = subjects.some((item) => item.id === subjectId) ? subjectId : undefined;
    const moves = camera.moves ?? [];
    const needsSubject = info.subject === "required" && !activeSubject;

    const commit = (next: PrevisCameraMoveSegment[]) => {
        const updated = addPrevisCameraMoves(camera, next);
        if (!updated) {
            message.warning(translateStudio("studioCopy.sd4a3d79e57ef", { p0: PREVIS_CAMERA_MAX_MOVES }));
            return;
        }
        onChange(updated.moves);
    };
    const add = () => {
        if (needsSubject) return;
        commit([createPrevisCameraMove({ technique, start, duration: duration ?? undefined, subjectId: info.subject === "none" ? undefined : activeSubject, params, easing: easing === "smooth" ? undefined : easing }, shotDuration)]);
    };
    const applyRecipe = (recipe: PrevisCameraRecipe) => {
        const built = buildPrevisCameraRecipeMoves(recipe, { start, duration: remaining, subjectId: recipe.subject === "none" ? undefined : activeSubject, shotDuration });
        if (built.length) commit(built);
    };
    const selectTechnique = (next: PrevisCameraTechnique) => {
        setTechnique(next);
        setParams({});
        setDuration(null);
    };
    const setNumber = (key: PrevisCameraNumberParamKey, value: number | null) => setParams((current) => ({ ...current, [key]: value ?? undefined }));

    const subjectSelect = ({ label, placeholder, clearable }: { label: string; placeholder: string; clearable: boolean }) => (
        <div className="pv-travel__row">
            <span className="pv-travel__hint">{label}</span>
            <Select
                size="small"
                className="pv-travel__select"
                value={activeSubject}
                allowClear={clearable}
                placeholder={placeholder}
                onChange={(value) => setSubjectId(value)}
                options={subjects.map((item) => ({ value: item.id, label: item.name }))}
                aria-label={translateStudio("studioCopy.sa1a938a82ebb")}
            />
        </div>
    );

    if (view === "recipe") {
        const blockedCount = PREVIS_CAMERA_RECIPES.filter((recipe) => recipe.subject === "required").length;
        return (
            <div className="pv-travel pv-camera-move">
                <div className="previs-inspector-note">
                    {translateStudio("studioCopy.s7fd2875ae6a5")}
                    {start.toFixed(1)}
                    {translateStudio("studioCopy.s58d9ca463692")}
                    {remaining.toFixed(1)}s。
                </div>
                {subjectSelect({ label: translateStudio("studioCopy.sd6a7576b7962"), placeholder: subjects.length ? translateStudio("studioCopy.sd43560acff27") : translateStudio("studioCopy.s3c0a2991d50a"), clearable: true })}
                {!activeSubject && blockedCount ? <div className="previs-inspector-note">{translateStudio("studioCopy.sddc57d372a1d")}</div> : null}
                <div className="pv-world__presets" role="group" aria-label={translateStudio("studioCopy.s147152fdc206")}>
                    {PREVIS_CAMERA_RECIPES.map((recipe) => {
                        const blocked = recipe.subject === "required" && !activeSubject;
                        return (
                            <button key={recipe.id} type="button" className="pv-world__chip" disabled={blocked} title={`${recipe.source}：${recipe.hint}${blocked ? translateStudio("studioCopy.sc83475becf02") : ""}`} onClick={() => applyRecipe(recipe)}>
                                {recipe.label}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    return (
        <div className="pv-travel pv-camera-move">
            {PREVIS_CAMERA_TECHNIQUE_GROUPS.map((group) => (
                <div key={group.id} className="pv-camera-move__group">
                    <span className="pv-camera-move__group-label">{group.label}</span>
                    <div className="pv-world__presets" role="group" aria-label={group.label}>
                        {PREVIS_CAMERA_TECHNIQUES.filter((item) => item.group === group.id).map((item) => (
                            <button key={item.id} type="button" aria-pressed={technique === item.id} title={item.hint} className={`pv-world__chip ${technique === item.id ? "is-active" : ""}`} onClick={() => selectTechnique(item.id)}>
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>
            ))}
            <div className="previs-inspector-note">{info.hint}</div>
            {info.subject !== "none"
                ? subjectSelect(
                      info.subject === "required"
                          ? { label: translateStudio("studioCopy.sd6a7576b7962"), placeholder: translateStudio("studioCopy.sf0bcb45c1341"), clearable: false }
                          : { label: translateStudio("studioCopy.s5b92e085ddaa"), placeholder: translateStudio("studioCopy.se6147cb22cdb"), clearable: true },
                  )
                : null}
            {info.params.length ? (
                <div className="pv-camera-move__params">
                    {info.params.map((spec) =>
                        spec.kind === "side" ? (
                            <label key={spec.key} className="pv-camera-move__param">
                                <span>{spec.label}</span>
                                <Select
                                    size="small"
                                    value={params.side ?? "behind"}
                                    onChange={(side: PrevisCameraFollowSide) => setParams((current) => ({ ...current, side }))}
                                    options={PREVIS_CAMERA_FOLLOW_SIDES.map((item) => ({ value: item.value, label: item.label }))}
                                    aria-label={translateStudio("studioCopy.s69fcec109e1e")}
                                />
                            </label>
                        ) : spec.kind === "shotSize" ? (
                            <label key={spec.key} className="pv-camera-move__param">
                                <span>{spec.label}</span>
                                <Select
                                    size="small"
                                    allowClear
                                    value={params.shotSize}
                                    placeholder={translateStudio("studioCopy.sac66a2199d85")}
                                    onChange={(shotSize: PrevisShotSize | undefined) => setParams((current) => ({ ...current, shotSize }))}
                                    options={PREVIS_CAMERA_FOLLOW_SHOT_SIZES.map((item) => ({ value: item.value, label: item.label }))}
                                    aria-label={translateStudio("studioCopy.s288996727adc")}
                                />
                            </label>
                        ) : (
                            <label key={spec.key} className="pv-camera-move__param">
                                <span>
                                    {spec.label}
                                    {spec.unit ? ` · ${spec.unit}` : ""}
                                </span>
                                <InputNumber
                                    size="small"
                                    min={spec.min}
                                    max={spec.max}
                                    step={spec.step}
                                    value={params[spec.key] ?? null}
                                    placeholder={spec.defaultValue !== undefined ? String(spec.defaultValue) : (spec.autoHint ?? translateStudio("studioCopy.s7eb336e42cb5"))}
                                    onChange={(value) => setNumber(spec.key, value)}
                                    aria-label={spec.label}
                                />
                            </label>
                        ),
                    )}
                </div>
            ) : null}
            {info.layer ? null : (
                <div className="pv-camera-move__group">
                    <span className="pv-camera-move__group-label">{translateStudio("studioCopy.s6d772a5f561e")}</span>
                    <div className="pv-world__presets" role="group" aria-label={translateStudio("studioCopy.s84ad850b6ce2")}>
                        {PREVIS_PATH_EASINGS.map((item) => (
                            <button key={item.value} type="button" title={item.hint} aria-pressed={easing === item.value} className={`pv-world__chip ${easing === item.value ? "is-active" : ""}`} onClick={() => setEasing(item.value)}>
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            <div className="pv-travel__row">
                <span className="pv-travel__hint">
                    {start.toFixed(1)}
                    {translateStudio("studioCopy.s897cfd6debb1")}
                </span>
                <InputNumber
                    size="small"
                    min={0.1}
                    max={remaining}
                    step={0.5}
                    value={duration}
                    placeholder={String(Number(Math.min(info.duration ?? remaining, remaining).toFixed(2)))}
                    suffix={translateStudio("studioCopy.s9dcdc2b289b9")}
                    onChange={(value) => setDuration(value)}
                    aria-label={translateStudio("studioCopy.s0f93139b7eb9")}
                />
                <Button
                    size="small"
                    type="primary"
                    icon={<Plus className="size-3.5" />}
                    disabled={needsSubject}
                    title={needsSubject ? translateStudio("studioCopy.s6890c7c149a4") : translateStudio("studioCopy.saf12e4e4c3be", { p0: start.toFixed(1), p1: info.label })}
                    onClick={add}
                >
                    {translateStudio("studioCopy.s7a8a11ead507")}
                </Button>
            </div>
            {moves.length ? null : <div className="previs-inspector-note">{translateStudio("studioCopy.scf8bda755063")}</div>}
        </div>
    );
}

/** 删除画出的运镜路径：与右键菜单的「删除整条路径」同一语义，路径展开的关键帧一并清掉。每次返回新数组，避免共享引用。 */
function clearedCameraPath(): Pick<PrevisCamera, "keyframes" | "motionPath"> {
    return { keyframes: [], motionPath: undefined };
}

/**
 * 摄影机已有的运镜：画出的运镜路径与每段运镜各占一行。点一行把播放头移到开始，垃圾桶删除，
 * 多于一项时可一键清空。摆场与动画模式都放在「运镜」分组最上方，删运镜不必翻到添加区下面。
 */
export function PrevisCameraMotionList({
    camera,
    scene,
    onChange,
    onSeek,
}: {
    camera: PrevisCamera;
    scene: Pick<PrevisScene, "objects">;
    onChange: (patch: Pick<Partial<PrevisCamera>, "moves" | "keyframes" | "motionPath">) => void;
    onSeek: (time: number) => void;
}) {
    const moves = (camera.moves ?? []).toSorted((left, right) => left.start - right.start);
    const path = camera.motionPath;
    const count = moves.length + (path ? 1 : 0);
    if (!count) return null;
    return (
        <>
            <ul className="pv-travel__list" aria-label={translateStudio("studioCopy.scb8a42d12920")}>
                {path ? (
                    <li>
                        <button type="button" className="pv-camera-move__seek" title={translateStudio("studioCopy.sf8bc785d1264")} onClick={() => onSeek(path.startDelay)}>
                            <Route className="size-3" aria-hidden />
                            <span>
                                {translateStudio("studioCopy.sfc0687e5f069")}
                                {path.points.length}
                                {translateStudio("studioCopy.s5c875db2eb7c")}
                                {path.startDelay.toFixed(1)}
                                {translateStudio("studioCopy.s4260a5bd599c")}
                            </span>
                        </button>
                        <button type="button" aria-label={translateStudio("studioCopy.sd42d5495df73")} title={translateStudio("studioCopy.sd42d5495df73")} onClick={() => onChange(clearedCameraPath())}>
                            <Trash2 className="size-3.5" />
                        </button>
                    </li>
                ) : null}
                {moves.map((move) => (
                    <li key={move.id}>
                        <button type="button" className="pv-camera-move__seek" title={translateStudio("studioCopy.sb6d66a01c649")} onClick={() => onSeek(move.start)}>
                            <Clapperboard className="size-3" aria-hidden />
                            <span>{describePrevisCameraMove(move, scene)}</span>
                        </button>
                        <button
                            type="button"
                            aria-label={translateStudio("studioCopy.sbf14a68ea207")}
                            title={translateStudio("studioCopy.sbf14a68ea207")}
                            onClick={() => {
                                const rest = moves.filter((item) => item.id !== move.id);
                                onChange({ moves: rest.length ? rest : undefined });
                            }}
                        >
                            <Trash2 className="size-3.5" />
                        </button>
                    </li>
                ))}
            </ul>
            {count > 1 ? (
                <Button size="small" danger icon={<Trash2 className="size-3.5" />} onClick={() => onChange({ moves: undefined, ...(path ? clearedCameraPath() : {}) })}>
                    {translateStudio("studioCopy.sfa77c985017d")}
                    {count}
                    {translateStudio("studioCopy.s1f41b36769ce")}
                </Button>
            ) : null}
        </>
    );
}

function isActor(object: { kind: string; primitive?: string }) {
    return object.kind === "actor" || object.primitive === "character";
}
