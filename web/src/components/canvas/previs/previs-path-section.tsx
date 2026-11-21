import { translate as translateStudio } from "@/i18n";
import { App, Button, InputNumber, Select } from "antd";
import { Footprints, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Switch } from "@/components/ui/base/switch";
import {
    applyPrevisMotionPath,
    describePrevisMotionPath,
    insertPrevisPathPoint,
    planPrevisMotionPath,
    PREVIS_PATH_EASINGS,
    PREVIS_PATH_MAX_POINTS,
    PREVIS_PATH_SPEED_PRESETS,
    removePrevisPathPoint,
    resolvePrevisPathSpeed,
    updatePrevisPathPoint,
} from "@/lib/canvas/previs/previs-motion-path";
import { PREVIS_PATH_CAMERA_MODES, type PrevisPathCameraMode } from "@/lib/canvas/previs/previs-path-transfer";
import type { PrevisKeyframe, PrevisMarker, PrevisMotionPath, PrevisSketchPath, PrevisTransform, PrevisVec3 } from "@/types/previs";

type PathOwner = { id: string; transform: PrevisTransform; keyframes: PrevisKeyframe[]; motionPath?: PrevisMotionPath };

/**
 * 参考轨迹（没选对象时画下的紫色虚线）：每条一行，可删除；给了 onApply 时点一行套用到当前对象。
 * 摆场模式没有路径编辑区，镜头页直接用这个列表删除。
 */
export function PrevisSketchPathList({ paths, onApply, onDelete }: { paths: PrevisSketchPath[]; onApply?: (path: PrevisSketchPath) => void; onDelete?: (id: string) => void }) {
    if (!paths.length) return null;
    return (
        <div className="pv-camera-move__group">
            <span className="pv-camera-move__group-label">{translateStudio("studioCopy.s734e42c2db9e")}</span>
            <ul className="pv-travel__list" aria-label={translateStudio("studioCopy.s3d8d0643ea20")}>
                {paths.map((item) => (
                    <li key={item.id}>
                        {onApply ? (
                            <button type="button" className="pv-camera-move__seek" title={translateStudio("studioCopy.s2c7eb229d92b")} onClick={() => onApply(item)}>
                                <span>
                                    {item.label} · {item.points.length}
                                    {translateStudio("studioCopy.se1747f45cf45")}
                                </span>
                            </button>
                        ) : (
                            <span>
                                {item.label} · {item.points.length}
                                {translateStudio("studioCopy.s40e66d7a7437")}
                            </span>
                        )}
                        {onDelete ? (
                            <button type="button" aria-label={translateStudio("studioCopy.se9e35f2adf54", { p0: item.label })} title={translateStudio("studioCopy.se6c8416ff74f")} onClick={() => onDelete(item.id)}>
                                <Trash2 className="size-3.5" />
                            </button>
                        ) : null}
                    </li>
                ))}
            </ul>
        </div>
    );
}

/**
 * 路径编辑：速率（米/秒或用时）、运动规律、开始时间、折线 / 平滑曲线，逐个途经点的坐标、离地高度、
 * 段速度倍率与停留。每次修改都重新展开关键帧；高度以地面为 0 米。
 * 演员的高度写进关键帧 lift（人偶悬空移动），摄影机与道具直接作为位置高度。
 */
export function PrevisPathSection({
    owner,
    locked,
    origin,
    shotDuration,
    playhead,
    markers,
    sketchPaths,
    actors = [],
    onUpdate,
    onTransferToActor,
    onDeleteSketchPath,
    showDelete = true,
}: {
    owner: PathOwner;
    /** 演员：高度不低于 0，写进 lift。 */
    locked: boolean;
    /** 新建路径时的起点（对象当前所在位置，含高度）。 */
    origin: PrevisVec3;
    shotDuration: number;
    playhead: number;
    markers: PrevisMarker[];
    sketchPaths: PrevisSketchPath[];
    onUpdate: (patch: { keyframes: PrevisKeyframe[]; motionPath?: PrevisMotionPath }) => void;
    /** 场景里的演员；提供 onTransferToActor 时显示「让人物走这条轨迹」。 */
    actors?: Array<{ id: string; name: string }>;
    /** 把这条路径交给演员，并按 cameraMode 让镜头跟随（只在摄影机路径上提供）。 */
    onTransferToActor?: (input: { actorId: string; keepHeight: boolean; cameraMode: PrevisPathCameraMode }) => void;
    onDeleteSketchPath?: (id: string) => void;
    /** 摄影机的删除入口在「已有运镜」列表里，这里不再重复一个。 */
    showDelete?: boolean;
}) {
    const { message } = App.useApp();
    const path = owner.motionPath;
    const [sequence, setSequence] = useState<string[]>([]);
    const [transferActorId, setTransferActorId] = useState<string | undefined>(actors[0]?.id);
    const [transferMode, setTransferMode] = useState<PrevisPathCameraMode>("trail");
    const [keepHeight, setKeepHeight] = useState(false);
    const write = (next: PrevisMotionPath) => {
        try {
            const updated = applyPrevisMotionPath(owner, next, shotDuration, locked);
            onUpdate({ keyframes: updated.keyframes, motionPath: updated.motionPath });
        } catch (error) {
            message.warning(error instanceof Error ? error.message : translateStudio("studioCopy.s1f83ecf93757"));
        }
    };
    const start = Math.min(Math.max(0, playhead), Math.max(0, shotDuration - 0.1));
    const fromPoints = (points: PrevisVec3[]) => write({ points, speed: "walk", metersPerSecond: locked ? 1.4 : 1.2, startDelay: start, orientToPath: locked });
    const markerOptions = markers.map((marker) => ({ value: marker.id, label: translateStudio("studioCopy.s902018b7f806", { p0: marker.label }) }));
    const markerPoint = (id: string): PrevisVec3 | null => {
        const marker = markers.find((item) => item.id === id);
        return marker ? [marker.position[0], path?.points.at(-1)?.[1] ?? origin[1], marker.position[2]] : null;
    };

    const sketchList = <PrevisSketchPathList paths={sketchPaths} onApply={(item) => fromPoints(item.points.map((point) => [...point] as PrevisVec3))} onDelete={onDeleteSketchPath} />;

    if (!path) {
        return (
            <div className="pv-travel pv-path">
                <div className="previs-inspector-note">{translateStudio("studioCopy.s9217472ab7d4")}</div>
                {markers.length ? (
                    <div className="pv-camera-move__group">
                        <span className="pv-camera-move__group-label">
                            {translateStudio("studioCopy.sd130570eb8c8")}
                            {sequence.length ? `：${sequence.map((id) => markers.find((marker) => marker.id === id)?.label).join(" → ")}` : ""}
                        </span>
                        <div className="pv-world__presets" role="group" aria-label={translateStudio("studioCopy.s117cbf380a87")}>
                            {markers.map((marker) => (
                                <button key={marker.id} type="button" className="pv-world__chip" onClick={() => setSequence((items) => [...items, marker.id])}>
                                    {translateStudio("studioCopy.s08dddeac1319")}
                                    {marker.label}
                                </button>
                            ))}
                        </div>
                        <div className="pv-travel__row">
                            <Button size="small" disabled={!sequence.length} onClick={() => setSequence([])}>
                                {translateStudio("studioCopy.s1ef3de06b32e")}
                            </Button>
                            <Button
                                size="small"
                                type="primary"
                                disabled={!sequence.length}
                                onClick={() => {
                                    const points = sequence.map((id) => markerPoint(id)).filter((point): point is PrevisVec3 => Boolean(point));
                                    fromPoints([origin, ...points.map((point) => [point[0], origin[1], point[2]] as PrevisVec3)]);
                                    setSequence([]);
                                }}
                            >
                                {translateStudio("studioCopy.s08c0717fbf1b")}
                            </Button>
                        </div>
                    </div>
                ) : null}
                {sketchList}
            </div>
        );
    }

    let plan: ReturnType<typeof planPrevisMotionPath> | null = null;
    try {
        plan = planPrevisMotionPath(path, shotDuration);
    } catch {
        plan = null;
    }
    const speed = resolvePrevisPathSpeed(path);
    const segmentSpeed = (index: number) => path.speeds?.[index] ?? 1;
    const hold = (index: number) => path.holds?.[index] ?? 0;
    const setArray = (key: "speeds" | "holds", index: number, value: number, fill: number, length: number) => {
        const values = Array.from({ length }, (_, item) => path[key]?.[item] ?? fill);
        values[index] = value;
        write({ ...path, [key]: values });
    };

    return (
        <div className="pv-travel pv-path">
            <div className="pv-path__head">
                <div className="pv-path__summary">{describePrevisMotionPath(path, plan)}</div>
                {showDelete ? (
                    <Button size="small" danger icon={<Trash2 className="size-3.5" />} onClick={() => onUpdate({ keyframes: [], motionPath: undefined })}>
                        {translateStudio("studioCopy.s752848e8042f")}
                    </Button>
                ) : null}
            </div>
            {plan?.compressed ? (
                <div className="previs-inspector-note">
                    {translateStudio("studioCopy.sb1541a675fa6")}
                    {plan.end.toFixed(1)}
                    {translateStudio("studioCopy.sca5f23adb703")}
                </div>
            ) : null}
            <div className="pv-camera-move__group">
                <span className="pv-camera-move__group-label">{translateStudio("studioCopy.sa918a345eb43")}</span>
                <div className="pv-world__presets" role="group" aria-label={translateStudio("studioCopy.s53f955049546")}>
                    {PREVIS_PATH_SPEED_PRESETS.map((item) => (
                        <button
                            key={item.value}
                            type="button"
                            aria-pressed={!path.duration && Math.abs(speed - item.value) < 0.01}
                            className={`pv-world__chip ${!path.duration && Math.abs(speed - item.value) < 0.01 ? "is-active" : ""}`}
                            onClick={() => write({ ...path, metersPerSecond: item.value, duration: undefined })}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            </div>
            <div className="pv-camera-move__params pv-path__timing">
                <label className="pv-camera-move__param">
                    <span>{translateStudio("studioCopy.s5c488615984d")}</span>
                    <InputNumber
                        size="small"
                        min={0.05}
                        max={100}
                        step={0.1}
                        value={path.duration ? null : Number(speed.toFixed(2))}
                        placeholder={path.duration ? translateStudio("studioCopy.s53c8c5766bbb") : undefined}
                        onChange={(value) => value && write({ ...path, metersPerSecond: value, duration: undefined })}
                        aria-label={translateStudio("studioCopy.s0e14d148b46b")}
                    />
                </label>
                <label className="pv-camera-move__param">
                    <span>{translateStudio("studioCopy.s260c22f5c991")}</span>
                    <InputNumber
                        size="small"
                        min={0.1}
                        max={60}
                        step={0.5}
                        value={path.duration ?? null}
                        placeholder={plan ? plan.travel.toFixed(1) : translateStudio("studioCopy.s7eb336e42cb5")}
                        onChange={(value) => write({ ...path, duration: value ?? undefined })}
                        aria-label={translateStudio("studioCopy.sc319e89cc7f5")}
                    />
                </label>
                <label className="pv-camera-move__param">
                    <span className="pv-path__start-label">
                        {translateStudio("studioCopy.s306ea4fbdabe")}
                        {Math.abs(path.startDelay - start) > 0.01 ? (
                            <button type="button" className="pv-path__link" title={translateStudio("studioCopy.s901b2a76d9ab", { p0: start.toFixed(1) })} onClick={() => write({ ...path, startDelay: start })}>
                                {translateStudio("studioCopy.s5594d7bfc8d0")}
                            </button>
                        ) : null}
                    </span>
                    <InputNumber size="small" min={0} max={shotDuration} step={0.1} value={path.startDelay} onChange={(value) => write({ ...path, startDelay: value ?? 0 })} aria-label={translateStudio("studioCopy.s6a9906c79f26")} />
                </label>
            </div>
            <div className="pv-camera-move__group">
                <span className="pv-camera-move__group-label">{translateStudio("studioCopy.s6d772a5f561e")}</span>
                <div className="pv-world__presets" role="group" aria-label={translateStudio("studioCopy.s6d772a5f561e")}>
                    {PREVIS_PATH_EASINGS.map((item) => (
                        <button
                            key={item.value}
                            type="button"
                            title={item.hint}
                            aria-pressed={(path.easing ?? "linear") === item.value}
                            className={`pv-world__chip ${(path.easing ?? "linear") === item.value ? "is-active" : ""}`}
                            onClick={() => write({ ...path, easing: item.value })}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            </div>
            <div className="previs-inspector-toggles">
                <label className="previs-inspector-toggle">
                    <span>{translateStudio("studioCopy.s128832d2bc7c")}</span>
                    <Switch checked={Boolean(path.curve)} onChange={(curve) => write({ ...path, curve })} />
                </label>
                {locked ? (
                    <label className="previs-inspector-toggle">
                        <span>{translateStudio("studioCopy.s3d9c15d385a5")}</span>
                        <Switch checked={path.orientToPath} onChange={(orientToPath) => write({ ...path, orientToPath })} />
                    </label>
                ) : null}
            </div>
            {/* 逐点坐标、段速和停留是精调：默认收起，视口里拖点就能改大部分。 */}
            <details className="previs-inspector-advanced">
                <summary>
                    {translateStudio("studioCopy.se1d77e08864f")}
                    {path.points.length}
                    {translateStudio("studioCopy.s22ba276c22bf")}
                </summary>
                <div className="previs-inspector-advanced__body">
                    <div className="previs-inspector-note">{translateStudio("studioCopy.s665a09e87204")}</div>
                    <ol className="pv-path__points">
                        {path.points.map((point, index) => (
                            <li key={index}>
                                <div className="pv-path__point-head">
                                    <b>{index === 0 ? translateStudio("studioCopy.s3f3ed24bab3f") : index === path.points.length - 1 ? translateStudio("studioCopy.sc5ba4844c77a") : index}</b>
                                    <InputNumber
                                        size="small"
                                        step={0.1}
                                        value={Number(point[0].toFixed(2))}
                                        prefix="X"
                                        onChange={(x) => x !== null && write(updatePrevisPathPoint(path, index, { x }))}
                                        aria-label={translateStudio("studioCopy.sf83cb254314d", { p0: index + 1 })}
                                    />
                                    <InputNumber
                                        size="small"
                                        step={0.1}
                                        min={0}
                                        value={Number(point[1].toFixed(2))}
                                        prefix={translateStudio("studioCopy.sb1c27820fec2")}
                                        suffix="m"
                                        onChange={(y) => y !== null && write(updatePrevisPathPoint(path, index, { y: Math.max(0, y) }))}
                                        aria-label={translateStudio("studioCopy.s1daa5b6fbb37", { p0: index + 1 })}
                                    />
                                    <InputNumber
                                        size="small"
                                        step={0.1}
                                        value={Number(point[2].toFixed(2))}
                                        prefix="Z"
                                        onChange={(z) => z !== null && write(updatePrevisPathPoint(path, index, { z }))}
                                        aria-label={translateStudio("studioCopy.s5198ba45a8ec", { p0: index + 1 })}
                                    />
                                </div>
                                <div className="pv-path__point-tail">
                                    {index < path.points.length - 1 ? (
                                        <>
                                            <InputNumber
                                                size="small"
                                                min={0.1}
                                                max={10}
                                                step={0.1}
                                                value={segmentSpeed(index)}
                                                prefix={translateStudio("studioCopy.s05c8aae3962a")}
                                                suffix="×"
                                                onChange={(value) => value && setArray("speeds", index, value, 1, path.points.length - 1)}
                                                aria-label={translateStudio("studioCopy.sfd0d15bb4f4d", { p0: index + 1 })}
                                            />
                                            <InputNumber
                                                size="small"
                                                min={0}
                                                max={60}
                                                step={0.5}
                                                value={hold(index)}
                                                prefix={translateStudio("studioCopy.s16833aa2becf")}
                                                suffix="s"
                                                onChange={(value) => setArray("holds", index, value ?? 0, 0, path.points.length)}
                                                aria-label={translateStudio("studioCopy.s71d856e1d3b3", { p0: index + 1 })}
                                            />
                                        </>
                                    ) : (
                                        <span className="pv-travel__hint pv-path__point-end">{translateStudio("studioCopy.s129b7f6241e0")}</span>
                                    )}
                                    <button
                                        type="button"
                                        disabled={path.points.length >= PREVIS_PATH_MAX_POINTS}
                                        title={translateStudio("studioCopy.sa31661197425")}
                                        aria-label={translateStudio("studioCopy.s6b21c88b5a9f")}
                                        onClick={() => write(insertPrevisPathPoint(path, index))}
                                    >
                                        <Plus className="size-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={path.points.length <= 2}
                                        title={translateStudio("studioCopy.s0edfca1aa179")}
                                        aria-label={translateStudio("studioCopy.seeb070925bd5")}
                                        onClick={() => write(removePrevisPathPoint(path, index))}
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ol>
                    {markers.length ? (
                        <Select
                            size="small"
                            placeholder={translateStudio("studioCopy.sf8341c4292b9")}
                            value={null}
                            options={markerOptions}
                            onChange={(id: string) => {
                                const point = markerPoint(id);
                                if (point) write(insertPrevisPathPoint(path, path.points.length - 1, point));
                            }}
                            aria-label={translateStudio("studioCopy.sf684463e1ce4")}
                        />
                    ) : null}
                </div>
            </details>
            {/* 把摄影机路径交给人物是另一件事：收起，不和路径参数挤在一起；没有人物时整块不显示。 */}
            {onTransferToActor && actors.length ? (
                <details className="previs-inspector-advanced">
                    <summary>{translateStudio("studioCopy.s3bec9492063a")}</summary>
                    <div className="previs-inspector-advanced__body pv-path__transfer">
                        {actors.length ? (
                            <>
                                <Select
                                    size="small"
                                    value={actors.some((actor) => actor.id === transferActorId) ? transferActorId : undefined}
                                    placeholder={translateStudio("studioCopy.s0797e1b26566")}
                                    options={actors.map((actor) => ({ value: actor.id, label: actor.name }))}
                                    onChange={setTransferActorId}
                                    aria-label={translateStudio("studioCopy.sc1a2cfdbeab9")}
                                />
                                <Select
                                    size="small"
                                    value={transferMode}
                                    options={PREVIS_PATH_CAMERA_MODES.map((item) => ({ value: item.value, label: item.label, title: item.hint }))}
                                    onChange={setTransferMode}
                                    aria-label={translateStudio("studioCopy.s122ea23ddb4a")}
                                />
                                <div className="previs-inspector-note">{PREVIS_PATH_CAMERA_MODES.find((item) => item.value === transferMode)?.hint}</div>
                                <label className="previs-inspector-toggle">
                                    <span>{translateStudio("studioCopy.s02909d8fa20f")}</span>
                                    <Switch checked={keepHeight} onChange={setKeepHeight} />
                                </label>
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<Footprints className="size-3.5" />}
                                    disabled={!actors.some((actor) => actor.id === transferActorId)}
                                    onClick={() => transferActorId && onTransferToActor({ actorId: transferActorId, keepHeight, cameraMode: transferMode })}
                                >
                                    {translateStudio("studioCopy.sdf638ca40582")}
                                </Button>
                            </>
                        ) : (
                            <div className="previs-inspector-note">{translateStudio("studioCopy.s7fb76f31f6ec")}</div>
                        )}
                    </div>
                </details>
            ) : null}
            {sketchList}
        </div>
    );
}
