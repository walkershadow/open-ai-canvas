import { translate as translateStudio } from "@/i18n";
import type { PrevisCameraFollowSide, PrevisCameraMove, PrevisCameraMoveParams, PrevisCameraMoveSegment, PrevisCameraTechnique, PrevisPathEasing, PrevisScene, PrevisShot, PrevisShotSize } from "@/types/previs";

/**
 * 世界引擎运镜手法表（纯数据，不依赖 three，画布页也可以引用）。
 *
 * 摄影机的 moves 是按开始时间排列的运镜段，求值见 previs-camera-moves.ts。
 * 后端 cloud_agent_previs_camera.go 用同一份手法 ID、参数键与范围校验 Agent 写入，两边改动需同步；
 * web/test/previs-camera-moves.test.ts 会逐项比对。
 */

export type PrevisCameraNumberParamKey = Exclude<keyof PrevisCameraMoveParams, "side" | "shotSize">;

export type PrevisCameraParamSpec =
    | { kind: "number"; key: PrevisCameraNumberParamKey; label: string; unit: string; min: number; max: number; step: number; defaultValue?: number; autoHint?: string }
    | { kind: "side"; key: "side"; label: string }
    | { kind: "shotSize"; key: "shotSize"; label: string };

export type PrevisCameraTechniqueGroup = "dolly" | "pan" | "crane" | "follow" | "texture";

export type PrevisCameraTechniqueInfo = {
    id: PrevisCameraTechnique;
    label: string;
    group: PrevisCameraTechniqueGroup;
    hint: string;
    /** none：不需要主体；optional：给了主体就围绕 / 盯住它；required：必须指定主体。 */
    subject: "none" | "optional" | "required";
    /** 叠加层（手持、震动）：只在时间窗内生效，可与其他运镜重叠。 */
    layer?: boolean;
    /** 默认时长（秒）；省略表示到镜头结束。 */
    duration?: number;
    params: PrevisCameraParamSpec[];
};

export const PREVIS_CAMERA_MAX_MOVES = 24;

export const PREVIS_CAMERA_TECHNIQUE_GROUPS: Array<{ id: PrevisCameraTechniqueGroup; label: string }> = [
    { id: "dolly", label: translateStudio("studioCopy.sc3a7c8a2c13f") },
    { id: "pan", label: translateStudio("studioCopy.sc790c8c22f2a") },
    { id: "crane", label: translateStudio("studioCopy.s89b47cef1073") },
    { id: "follow", label: translateStudio("studioCopy.s735d31ed2d1b") },
    { id: "texture", label: translateStudio("studioCopy.sa2830b1073b6") },
];

/** 跟拍方位的默认距离（米）与高度（相对主体脚底，按身高比例；飞行时随主体一起升空）。 */
export const PREVIS_CAMERA_FOLLOW_SIDES: Array<{ value: PrevisCameraFollowSide; label: string; distance: number; heightRatio: number }> = [
    { value: "behind", label: translateStudio("studioCopy.se5e60431de51"), distance: 4.5, heightRatio: 1.05 },
    { value: "front", label: translateStudio("studioCopy.s79d668460ef0"), distance: 4, heightRatio: 0.88 },
    { value: "left", label: translateStudio("studioCopy.s01a683e4fc87"), distance: 4.5, heightRatio: 0.82 },
    { value: "right", label: translateStudio("studioCopy.sdac805ea9345"), distance: 4.5, heightRatio: 0.82 },
    { value: "above", label: translateStudio("studioCopy.s0676d9ae07ee"), distance: 1.5, heightRatio: 5 },
    { value: "shoulder", label: translateStudio("studioCopy.sa84d157ceee2"), distance: 1.1, heightRatio: 0.95 },
    { value: "pov", label: translateStudio("studioCopy.s5a23d4acf284"), distance: 0.3, heightRatio: 0.93 },
];

/**
 * 跟拍景别：画面短边要框住的主体高度比例（extent）、画面中心高度（aim）与机位高度（eye），都按身高比例。
 * 距离按当时焦段与镜头画幅换算（previsFramingDistance），所以同一景别换焦段、换画幅仍然框住同样的范围。
 * 只对后方、前方、左右侧生效；俯拍、过肩、主观视角有自己的几何。
 */
export const PREVIS_CAMERA_FOLLOW_SHOT_SIZES: Array<{ value: PrevisShotSize; label: string; extent: number; aim: number; eye: number }> = [
    { value: "extreme_close_up", label: translateStudio("studioCopy.se55906624a73"), extent: 0.16, aim: 0.93, eye: 0.93 },
    { value: "close_up", label: translateStudio("studioCopy.s73a1932386f4"), extent: 0.3, aim: 0.88, eye: 0.9 },
    { value: "medium", label: translateStudio("studioCopy.sfbfa2a3194c4"), extent: 0.62, aim: 0.74, eye: 0.86 },
    { value: "full", label: translateStudio("studioCopy.s72e1dd00f72c"), extent: 1.3, aim: 0.52, eye: 0.82 },
    { value: "wide", label: translateStudio("studioCopy.s813c670d5c33"), extent: 3.2, aim: 0.5, eye: 0.9 },
    { value: "extreme_wide", label: translateStudio("studioCopy.s6c8fdaea6bfd"), extent: 9, aim: 0.5, eye: 2.5 },
];

export function resolvePrevisCameraFollowShotSize(value: string | undefined) {
    return value ? PREVIS_CAMERA_FOLLOW_SHOT_SIZES.find((item) => item.value === value) : undefined;
}

const number = (key: PrevisCameraNumberParamKey, label: string, unit: string, min: number, max: number, step: number, extra: { defaultValue?: number; autoHint?: string } = {}): PrevisCameraParamSpec => ({
    kind: "number",
    key,
    label,
    unit,
    min,
    max,
    step,
    ...extra,
});
const AIM = number("aim", translateStudio("studioCopy.s6bc3b97b7a5e"), translateStudio("studioCopy.s1aac8b956f80"), 0, 20, 0.1, { autoHint: translateStudio("studioCopy.s85a285cab37b") });
const INTENSITY = number("intensity", translateStudio("studioCopy.sa2846644a638"), "", 0.1, 3, 0.1, { defaultValue: 1 });
const SIDE: PrevisCameraParamSpec = { kind: "side", key: "side", label: translateStudio("studioCopy.s2f7be71fe217") };
const SHOT_SIZE: PrevisCameraParamSpec = { kind: "shotSize", key: "shotSize", label: translateStudio("studioCopy.sa17a09842c33") };

export const PREVIS_CAMERA_TECHNIQUES: PrevisCameraTechniqueInfo[] = [
    {
        id: "push_in",
        label: translateStudio("studioCopy.s01854a5ed4b3"),
        group: "dolly",
        hint: translateStudio("studioCopy.sa1a378e574e8"),
        subject: "none",
        params: [number("distance", translateStudio("studioCopy.s821476a72bd3"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 200, 0.5, { autoHint: translateStudio("studioCopy.s2be8b61b6931") })],
    },
    {
        id: "pull_out",
        label: translateStudio("studioCopy.sd66dc688af54"),
        group: "dolly",
        hint: translateStudio("studioCopy.sadf8ec1d5bd1"),
        subject: "none",
        params: [number("distance", translateStudio("studioCopy.sbd4091831155"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 200, 0.5, { autoHint: translateStudio("studioCopy.s560b45f7a8b4") })],
    },
    {
        id: "dolly_zoom_out",
        label: translateStudio("studioCopy.sbe556e290967"),
        group: "dolly",
        hint: translateStudio("studioCopy.sbe822e40770d"),
        subject: "optional",
        params: [number("distance", translateStudio("studioCopy.s2d1d8c1e3895"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 200, 0.5, { autoHint: translateStudio("studioCopy.sd5b48f83952a") }), AIM],
    },
    {
        id: "dolly_zoom_in",
        label: translateStudio("studioCopy.s9bd4db83e485"),
        group: "dolly",
        hint: translateStudio("studioCopy.s766d4bcbc9c7"),
        subject: "optional",
        params: [number("distance", translateStudio("studioCopy.s821476a72bd3"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 200, 0.5, { autoHint: translateStudio("studioCopy.sdb2ba5aeae05") }), AIM],
    },
    {
        id: "zoom_in",
        label: translateStudio("studioCopy.s0e82e5f4123f"),
        group: "dolly",
        hint: translateStudio("studioCopy.s10a22d6add6f"),
        subject: "none",
        params: [number("focalLength", translateStudio("studioCopy.s5e9031144d4f"), "mm", 8, 300, 1, { autoHint: translateStudio("studioCopy.s264e2742314f") })],
    },
    {
        id: "zoom_out",
        label: translateStudio("studioCopy.s62a52579742e"),
        group: "dolly",
        hint: translateStudio("studioCopy.s9cbda7496b5f"),
        subject: "none",
        params: [number("focalLength", translateStudio("studioCopy.sd7fab2fcba28"), "mm", 8, 300, 1, { autoHint: translateStudio("studioCopy.s873474595363") })],
    },
    {
        id: "pan_left",
        label: translateStudio("studioCopy.s32f456659419"),
        group: "pan",
        hint: translateStudio("studioCopy.sdc244578c496"),
        subject: "none",
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 1, 360, 5, { defaultValue: 30 })],
    },
    {
        id: "pan_right",
        label: translateStudio("studioCopy.s973cb1d8a74b"),
        group: "pan",
        hint: translateStudio("studioCopy.s3ebae72a9dc4"),
        subject: "none",
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 1, 360, 5, { defaultValue: 30 })],
    },
    {
        id: "tilt_up",
        label: translateStudio("studioCopy.se05255ee6c54"),
        group: "pan",
        hint: translateStudio("studioCopy.sb46bbc61e781"),
        subject: "none",
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 1, 80, 1, { defaultValue: 15 })],
    },
    {
        id: "tilt_down",
        label: translateStudio("studioCopy.sb8a32b03922d"),
        group: "pan",
        hint: translateStudio("studioCopy.s2f12f50a80a4"),
        subject: "none",
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 1, 80, 1, { defaultValue: 15 })],
    },
    {
        id: "whip_pan_left",
        label: translateStudio("studioCopy.s6dc0fcd616c5"),
        group: "pan",
        hint: translateStudio("studioCopy.se53d54d7beb7"),
        subject: "none",
        duration: 0.5,
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 15, 270, 5, { defaultValue: 90 })],
    },
    {
        id: "whip_pan_right",
        label: translateStudio("studioCopy.s9c0f6d18f5e0"),
        group: "pan",
        hint: translateStudio("studioCopy.se53d54d7beb7"),
        subject: "none",
        duration: 0.5,
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 15, 270, 5, { defaultValue: 90 })],
    },
    {
        id: "truck_left",
        label: translateStudio("studioCopy.sab52c89c199d"),
        group: "pan",
        hint: translateStudio("studioCopy.se1d1962b9443"),
        subject: "none",
        params: [number("distance", translateStudio("studioCopy.s3865483de52d"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 200, 0.5, { defaultValue: 2 })],
    },
    {
        id: "truck_right",
        label: translateStudio("studioCopy.s5cb1517e101e"),
        group: "pan",
        hint: translateStudio("studioCopy.s46e003a7c0ec"),
        subject: "none",
        params: [number("distance", translateStudio("studioCopy.s3865483de52d"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 200, 0.5, { defaultValue: 2 })],
    },
    {
        id: "roll",
        label: translateStudio("studioCopy.s68eb90fa809e"),
        group: "pan",
        hint: translateStudio("studioCopy.s02745c3b485f"),
        subject: "none",
        params: [number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", -180, 180, 1, { defaultValue: 15 })],
    },
    {
        id: "pedestal_up",
        label: translateStudio("studioCopy.saa65429cd42b"),
        group: "crane",
        hint: translateStudio("studioCopy.s8d9c2f166c12"),
        subject: "none",
        params: [number("distance", translateStudio("studioCopy.s32d30e422f96"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 100, 0.5, { defaultValue: 1 })],
    },
    {
        id: "pedestal_down",
        label: translateStudio("studioCopy.s42432e177334"),
        group: "crane",
        hint: translateStudio("studioCopy.s556bfd9efa10"),
        subject: "none",
        params: [number("distance", translateStudio("studioCopy.sc5ec0b489a76"), translateStudio("studioCopy.s1aac8b956f80"), 0.1, 100, 0.5, { defaultValue: 1 })],
    },
    {
        id: "crane_up",
        label: translateStudio("studioCopy.sfff909b8b9d9"),
        group: "crane",
        hint: translateStudio("studioCopy.sd7168dbe4509"),
        subject: "none",
        params: [
            number("height", translateStudio("studioCopy.s32d30e422f96"), translateStudio("studioCopy.s1aac8b956f80"), 0.2, 100, 0.5, { defaultValue: 2.5 }),
            number("distance", translateStudio("studioCopy.sded75ca018a4"), translateStudio("studioCopy.s1aac8b956f80"), 0, 200, 0.5, { defaultValue: 0 }),
        ],
    },
    {
        id: "crane_down",
        label: translateStudio("studioCopy.sb37118e6509e"),
        group: "crane",
        hint: translateStudio("studioCopy.sc5ec0b43accc"),
        subject: "none",
        params: [
            number("height", translateStudio("studioCopy.sc5ec0b489a76"), translateStudio("studioCopy.s1aac8b956f80"), 0.2, 100, 0.5, { defaultValue: 2 }),
            number("distance", translateStudio("studioCopy.sb4f7a967a3cf"), translateStudio("studioCopy.s1aac8b956f80"), 0, 200, 0.5, { defaultValue: 0 }),
        ],
    },
    {
        id: "orbit_left",
        label: translateStudio("studioCopy.sbab58d692599"),
        group: "crane",
        hint: translateStudio("studioCopy.s28188d0b8384"),
        subject: "optional",
        params: [
            number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 5, 720, 5, { defaultValue: 90 }),
            number("rise", translateStudio("studioCopy.s02931dd539b1"), translateStudio("studioCopy.s1aac8b956f80"), -50, 50, 0.5, { defaultValue: 0 }),
            AIM,
        ],
    },
    {
        id: "orbit_right",
        label: translateStudio("studioCopy.sfba7f439415b"),
        group: "crane",
        hint: translateStudio("studioCopy.sfe22d448a9ad"),
        subject: "optional",
        params: [
            number("angle", translateStudio("studioCopy.s8d855790e87a"), "°", 5, 720, 5, { defaultValue: 90 }),
            number("rise", translateStudio("studioCopy.s02931dd539b1"), translateStudio("studioCopy.s1aac8b956f80"), -50, 50, 0.5, { defaultValue: 0 }),
            AIM,
        ],
    },
    {
        id: "follow",
        label: translateStudio("studioCopy.s3069fbf8e741"),
        group: "follow",
        hint: translateStudio("studioCopy.s6ca43388690d"),
        subject: "required",
        params: [
            SIDE,
            SHOT_SIZE,
            number("distance", translateStudio("studioCopy.s3865483de52d"), translateStudio("studioCopy.s1aac8b956f80"), 0, 60, 0.5, { autoHint: translateStudio("studioCopy.s88db1b82352e") }),
            number("height", translateStudio("studioCopy.s968dd036cbb1"), translateStudio("studioCopy.s1aac8b956f80"), -5, 100, 0.1, { autoHint: translateStudio("studioCopy.s88db1b82352e") }),
            number("lag", translateStudio("studioCopy.sd7718e74c3af"), translateStudio("studioCopy.s9dcdc2b289b9"), 0, 2, 0.05, { defaultValue: 0.25 }),
            number("blend", translateStudio("studioCopy.s90c77fc9f5ad"), translateStudio("studioCopy.s9dcdc2b289b9"), 0, 10, 0.1, { autoHint: translateStudio("studioCopy.s8473792f5d8f") }),
            AIM,
        ],
    },
    { id: "look_at", label: translateStudio("studioCopy.s717fe9e27ded"), group: "follow", hint: translateStudio("studioCopy.sf43424781f16"), subject: "required", params: [AIM] },
    { id: "handheld", label: translateStudio("studioCopy.s4d678069287d"), group: "texture", hint: translateStudio("studioCopy.s69c9ef4cda82"), subject: "none", layer: true, params: [INTENSITY] },
    { id: "shake", label: translateStudio("studioCopy.s44349279c202"), group: "texture", hint: translateStudio("studioCopy.s4b8ab46193e4"), subject: "none", layer: true, duration: 0.6, params: [INTENSITY] },
];

const TECHNIQUE_BY_ID = new Map(PREVIS_CAMERA_TECHNIQUES.map((item) => [item.id, item]));

export function resolvePrevisCameraTechnique(id: string | undefined): PrevisCameraTechniqueInfo | undefined {
    return id ? TECHNIQUE_BY_ID.get(id as PrevisCameraTechnique) : undefined;
}

export function resolvePrevisCameraFollowSide(side: string | undefined) {
    return PREVIS_CAMERA_FOLLOW_SIDES.find((item) => item.value === side) ?? PREVIS_CAMERA_FOLLOW_SIDES[0];
}

/** 读一个数值参数：越界按手法范围截断，非法值视为未填（走自动取值）。 */
export function previsCameraMoveNumber(move: Pick<PrevisCameraMoveSegment, "technique" | "params">, key: PrevisCameraNumberParamKey): number | undefined {
    const value = move.params?.[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
    const spec = resolvePrevisCameraTechnique(move.technique)?.params.find((item) => item.key === key);
    if (!spec || spec.kind !== "number") return undefined;
    return Math.min(spec.max, Math.max(spec.min, value));
}

/** 只保留手法支持的参数，数值按范围截断；用于 UI 与配方写入。 */
export function sanitizePrevisCameraMoveParams(technique: PrevisCameraTechnique, params: PrevisCameraMoveParams | undefined): PrevisCameraMoveParams | undefined {
    const info = resolvePrevisCameraTechnique(technique);
    if (!info || !params) return undefined;
    const result: PrevisCameraMoveParams = {};
    for (const spec of info.params) {
        if (spec.kind === "side") {
            if (params.side && PREVIS_CAMERA_FOLLOW_SIDES.some((item) => item.value === params.side)) result.side = params.side;
            continue;
        }
        if (spec.kind === "shotSize") {
            if (resolvePrevisCameraFollowShotSize(params.shotSize)) result.shotSize = params.shotSize;
            continue;
        }
        const value = params[spec.key];
        if (typeof value === "number" && Number.isFinite(value)) result[spec.key] = Math.min(spec.max, Math.max(spec.min, value));
    }
    return Object.keys(result).length ? result : undefined;
}

export type PrevisCameraRecipeInput = { start: number; duration: number; subjectId?: string };

/**
 * 配方里的一段运镜，时间按配方总时长的比例写：at 开始、span 时长，max 是时长上限（秒），
 * alignEnd 让这段贴着配方结尾；blendSpan 是跟拍切入用时占总时长的比例（展开成 params.blend 秒数）。
 * 需要或可选主体的手法自动带上配方主体。
 */
export type PrevisCameraRecipeSegment = {
    technique: PrevisCameraTechnique;
    at: number;
    span: number;
    max?: number;
    alignEnd?: boolean;
    easing?: PrevisPathEasing;
    blendSpan?: number;
    params?: PrevisCameraMoveParams;
};

/**
 * 大师手法：一组运镜段的组合（纯数据）。
 * 后端 cloud_agent_previs_camera_recipes.go 有同一张表，Agent 用 camera_move 的 recipe 一次写入整套；
 * 两边按 backend/internal/app/testdata/previs_camera_recipes.json 的展开结果互相校验。
 */
export type PrevisCameraRecipe = {
    id: string;
    label: string;
    source: string;
    hint: string;
    subject: "none" | "optional" | "required";
    segments: PrevisCameraRecipeSegment[];
};

export const PREVIS_CAMERA_RECIPES: PrevisCameraRecipe[] = [
    {
        id: "ots_to_closeup",
        label: translateStudio("studioCopy.sc526c0f1fad8"),
        source: translateStudio("studioCopy.s4cd9315bc345"),
        hint: translateStudio("studioCopy.se786ff2782fb"),
        subject: "required",
        segments: [
            { technique: "follow", at: 0, span: 0.75, params: { side: "shoulder" } },
            { technique: "follow", at: 0.4, span: 0.6, blendSpan: 0.35, params: { side: "front", shotSize: "close_up", lag: 0.1 } },
            { technique: "follow", at: 0.78, span: 0.22, blendSpan: 0.18, params: { side: "front", shotSize: "extreme_close_up", lag: 0.1 } },
            { technique: "handheld", at: 0, span: 1, params: { intensity: 0.35 } },
        ],
    },
    {
        id: "walk_and_talk",
        label: translateStudio("studioCopy.sc3b9ee75f583"),
        source: translateStudio("studioCopy.s8d20b78935af"),
        hint: translateStudio("studioCopy.sfa1acef70822"),
        subject: "required",
        segments: [
            { technique: "follow", at: 0, span: 1, params: { side: "front", shotSize: "medium", lag: 0.2 } },
            { technique: "follow", at: 0.6, span: 0.4, blendSpan: 0.3, params: { side: "front", shotSize: "close_up", lag: 0.2 } },
            { technique: "handheld", at: 0, span: 1, params: { intensity: 0.3 } },
        ],
    },
    {
        id: "hero_reveal",
        label: translateStudio("studioCopy.s50f16b567cee"),
        source: translateStudio("studioCopy.saa80834a0e47"),
        hint: translateStudio("studioCopy.sf4627a8c2b95"),
        subject: "required",
        segments: [
            { technique: "follow", at: 0, span: 0.85, params: { side: "behind", shotSize: "full", lag: 0.15 } },
            { technique: "follow", at: 0.3, span: 0.7, blendSpan: 0.55, params: { side: "front", shotSize: "close_up", height: 0.9, lag: 0.15 } },
        ],
    },
    {
        id: "vertigo",
        label: translateStudio("studioCopy.sc778d0d63e81"),
        source: translateStudio("studioCopy.s78e8ea34099d"),
        hint: translateStudio("studioCopy.sb1685b71417e"),
        subject: "optional",
        segments: [{ technique: "dolly_zoom_out", at: 0, span: 1 }],
    },
    {
        id: "emotional_push",
        label: translateStudio("studioCopy.s2c6aeb2d8fb7"),
        source: translateStudio("studioCopy.sb5c33250e1dd"),
        hint: translateStudio("studioCopy.sda68334d8ef7"),
        subject: "none",
        segments: [{ technique: "push_in", at: 0, span: 1 }],
    },
    {
        id: "hero_orbit",
        label: translateStudio("studioCopy.s8bb94028dca4"),
        source: translateStudio("studioCopy.s0dcf59c41d9c"),
        hint: translateStudio("studioCopy.s96ed79c9b4bb"),
        subject: "optional",
        segments: [{ technique: "orbit_right", at: 0, span: 1, params: { angle: 180 } }],
    },
    {
        id: "aerial_reveal",
        label: translateStudio("studioCopy.scdef3695d60d"),
        source: translateStudio("studioCopy.sd859efc7d7b0"),
        hint: translateStudio("studioCopy.scf437f1255e2"),
        subject: "none",
        segments: [{ technique: "crane_up", at: 0, span: 1, params: { height: 12, distance: 16 } }],
    },
    {
        id: "intimate_handheld",
        label: translateStudio("studioCopy.s6f6422ce0c04"),
        source: translateStudio("studioCopy.s414aee5562c3"),
        hint: translateStudio("studioCopy.s6a7676659258"),
        subject: "required",
        segments: [
            { technique: "follow", at: 0, span: 1, params: { side: "behind", distance: 2.2, lag: 0.12 } },
            { technique: "handheld", at: 0, span: 1, params: { intensity: 1.6 } },
        ],
    },
    {
        id: "symmetric_follow",
        label: translateStudio("studioCopy.s66f8a50ade0f"),
        source: translateStudio("studioCopy.sc2debe976487"),
        hint: translateStudio("studioCopy.scb14d5bd4a81"),
        subject: "required",
        segments: [{ technique: "follow", at: 0, span: 1, params: { side: "behind", distance: 5, lag: 0.3 } }],
    },
    {
        id: "side_track",
        label: translateStudio("studioCopy.sa2c7333f81b1"),
        source: translateStudio("studioCopy.sc5dab579ebf3"),
        hint: translateStudio("studioCopy.scecce8d17b58"),
        subject: "required",
        segments: [{ technique: "follow", at: 0, span: 1, params: { side: "left", distance: 6, lag: 0.2 } }],
    },
    {
        id: "whip_transition",
        label: translateStudio("studioCopy.s1864c6204ed9"),
        source: translateStudio("studioCopy.s445314d594e9"),
        hint: translateStudio("studioCopy.s37e1b3872aef"),
        subject: "none",
        segments: [
            { technique: "truck_right", at: 0, span: 1, params: { distance: 2.5 } },
            { technique: "whip_pan_right", at: 0, span: 0.5, max: 0.5, alignEnd: true },
        ],
    },
    {
        id: "sword_chase",
        label: translateStudio("studioCopy.s7917e8bb1b83"),
        source: translateStudio("studioCopy.s91be670392df"),
        hint: translateStudio("studioCopy.sb0e574c4695e"),
        subject: "required",
        segments: [
            { technique: "follow", at: 0, span: 1, params: { side: "behind", distance: 6, lag: 0.35 } },
            { technique: "orbit_left", at: 0.5, span: 0.5, params: { angle: 120 } },
        ],
    },
    {
        id: "spiral_rise",
        label: translateStudio("studioCopy.sc0ff2e9dce41"),
        source: translateStudio("studioCopy.sad2ad9efc73a"),
        hint: translateStudio("studioCopy.s1792bcb450eb"),
        subject: "optional",
        segments: [{ technique: "orbit_left", at: 0, span: 1, params: { angle: 360, rise: 4 } }],
    },
    {
        id: "crash_zoom",
        label: translateStudio("studioCopy.s1866f27820d3"),
        source: translateStudio("studioCopy.s8fb665ccd050"),
        hint: translateStudio("studioCopy.s93c911bc9f7e"),
        subject: "none",
        segments: [{ technique: "zoom_in", at: 0, span: 1, max: 0.4, easing: "linear" }],
    },
    {
        id: "impact_shake",
        label: translateStudio("studioCopy.s9e3bcca9e15c"),
        source: translateStudio("studioCopy.s9f99ab6a6403"),
        hint: translateStudio("studioCopy.s49bed306e66f"),
        subject: "none",
        segments: [{ technique: "shake", at: 0, span: 1, max: 0.6, params: { intensity: 1.2 } }],
    },
];

const roundRecipeTime = (value: number) => Math.round(value * 1000) / 1000;

/** 配方按开始时间与总时长展开成运镜段（未截断、未分配 id）；后端同名函数逐项一致。 */
export function expandPrevisCameraRecipe(recipe: PrevisCameraRecipe, input: PrevisCameraRecipeInput): Array<Omit<PrevisCameraMoveSegment, "id">> {
    return recipe.segments.map((segment) => {
        const duration = segment.max ? Math.min(segment.span * input.duration, segment.max) : segment.span * input.duration;
        const start = segment.alignEnd ? input.start + input.duration - duration : input.start + segment.at * input.duration;
        const params: PrevisCameraMoveParams | undefined = segment.blendSpan ? { ...segment.params, blend: roundRecipeTime(segment.blendSpan * input.duration) } : segment.params;
        const move: Omit<PrevisCameraMoveSegment, "id"> = { technique: segment.technique, start, duration };
        if (segment.easing) move.easing = segment.easing;
        if (input.subjectId && resolvePrevisCameraTechnique(segment.technique)?.subject !== "none") move.subjectId = input.subjectId;
        if (params) move.params = { ...params };
        return move;
    });
}

export function resolvePrevisCameraRecipe(id: string) {
    return PREVIS_CAMERA_RECIPES.find((item) => item.id === id);
}

function formatNumber(value: number) {
    return Number(value.toFixed(2));
}

function subjectName(scene: Pick<PrevisScene, "objects"> | undefined, subjectId: string | undefined) {
    if (!subjectId) return undefined;
    return scene?.objects.find((item) => item.id === subjectId)?.name;
}

/** 列表与时间轴上的一行说明：「0–3s 推镜头 2m」。 */
export function describePrevisCameraMove(move: PrevisCameraMoveSegment, scene?: Pick<PrevisScene, "objects">) {
    const info = resolvePrevisCameraTechnique(move.technique);
    const parts = [`${formatNumber(move.start)}–${formatNumber(move.start + move.duration)}s`, info?.label ?? move.technique];
    const subject = subjectName(scene, move.subjectId);
    if (subject) parts.push(subject);
    if (move.technique === "follow") {
        parts.push(resolvePrevisCameraFollowSide(move.params?.side).label);
        const size = resolvePrevisCameraFollowShotSize(move.params?.shotSize);
        if (size) parts.push(size.label);
    }
    for (const spec of info?.params ?? []) {
        if (spec.kind !== "number" || spec.key === "aim" || spec.key === "lag" || spec.key === "blend") continue;
        const value = previsCameraMoveNumber(move, spec.key);
        if (value !== undefined && value !== 0) parts.push(`${formatNumber(value)}${spec.unit}`);
    }
    return parts.join(" ");
}

/** 写进视频提示词的运镜短语（不含时间）。跟拍的飞行描述由提示词编译器补充。 */
export function previsCameraMovePhrase(move: PrevisCameraMoveSegment, scene?: Pick<PrevisScene, "objects">) {
    const value = (key: Parameters<typeof previsCameraMoveNumber>[1]) => previsCameraMoveNumber(move, key);
    const subject = subjectName(scene, move.subjectId);
    const slow = move.duration >= 3 ? translateStudio("studioCopy.s002b4b0bd251") : "";
    const meters = (amount: number | undefined, prefix = translateStudio("studioCopy.s5890c084b931")) => (amount ? translateStudio("studioCopy.se6412be634f1", { p0: prefix, p1: formatNumber(amount) }) : "");
    const degrees = (fallback: number) => `${formatNumber(Math.abs(value("angle") ?? fallback))}°`;
    switch (move.technique) {
        case "push_in":
            return translateStudio("studioCopy.s323c5fd273fd", { p0: slow, p1: meters(value("distance")) });
        case "pull_out":
            return translateStudio("studioCopy.sfd1aa6ec29a4", { p0: slow, p1: meters(value("distance")) });
        case "dolly_zoom_out":
            return translateStudio("studioCopy.sd9b92cd24bd1", { p0: subject ?? "主体" });
        case "dolly_zoom_in":
            return translateStudio("studioCopy.s6e61c5b6ff57", { p0: subject ?? "主体" });
        case "zoom_in":
            return translateStudio("studioCopy.s55d54f0da923", { p0: value("focalLength") ? `至 ${formatNumber(value("focalLength")!)}mm` : "" });
        case "zoom_out":
            return translateStudio("studioCopy.s94f3532a4ecd", { p0: value("focalLength") ? `至 ${formatNumber(value("focalLength")!)}mm` : "" });
        case "pan_left":
        case "pan_right":
            return translateStudio("studioCopy.s1df32304505d", { p0: move.technique === "pan_left" ? "左" : "右", p1: degrees(30) });
        case "tilt_up":
        case "tilt_down":
            return translateStudio("studioCopy.s5509a42f6d6f", { p0: move.technique === "tilt_up" ? "向上仰摇" : "向下俯摇", p1: degrees(15) });
        case "whip_pan_left":
        case "whip_pan_right":
            return translateStudio("studioCopy.s0c4c98588b3c", { p0: move.technique === "whip_pan_left" ? "左" : "右", p1: degrees(90) });
        case "roll":
            return translateStudio("studioCopy.s5e95aed565b6", { p0: (value("angle") ?? 15) >= 0 ? "右" : "左", p1: degrees(15) });
        case "truck_left":
        case "truck_right":
            return translateStudio("studioCopy.s7df1ac6519b0", { p0: move.technique === "truck_left" ? "左" : "右", p1: meters(value("distance") ?? 2, " ") });
        case "pedestal_up":
        case "pedestal_down":
            return translateStudio("studioCopy.s3a059845b537", { p0: move.technique === "pedestal_up" ? "升高" : "降低", p1: meters(value("distance") ?? 1, " ") });
        case "crane_up":
            return translateStudio("studioCopy.s2b9ea1d77d01", { p0: meters(value("height") ?? 2.5, " "), p1: value("distance") ? `并后退 ${formatNumber(value("distance")!)} 米` : "" });
        case "crane_down":
            return translateStudio("studioCopy.s79a1796a427b", { p0: meters(value("height") ?? 2, " "), p1: value("distance") ? `并前推 ${formatNumber(value("distance")!)} 米` : "" });
        case "orbit_left":
        case "orbit_right": {
            const rise = value("rise");
            return translateStudio("studioCopy.s4c66da1fd21a", { p0: subject ?? "画面主体", p1: move.technique === "orbit_left" ? "左" : "右", p2: degrees(90), p3: rise ? `，同时${rise > 0 ? "升高" : "降低"} ${formatNumber(Math.abs(rise))} 米` : "" });
        }
        case "follow": {
            const who = subject ?? translateStudio("studioCopy.sd6a7576b7962");
            const at = value("distance") ? translateStudio("studioCopy.s1d4b6b396ddc", { p0: formatNumber(value("distance")!) }) : "";
            const size = resolvePrevisCameraFollowShotSize(move.params?.shotSize);
            const framed = size ? translateStudio("studioCopy.sec38476f5b92", { p0: size.label }) : "";
            const blend = value("blend");
            // 切入用时较长的跟拍是一次可见的机位过渡：镜头绕着人物走到新方位，而不是硬切。
            const arrive = blend && blend >= 0.8 ? translateStudio("studioCopy.s97473f3eb8bc", { p0: formatNumber(blend), p1: who }) : translateStudio("studioCopy.sb3ff49817f79");
            switch (resolvePrevisCameraFollowSide(move.params?.side).value) {
                case "front":
                    return translateStudio("studioCopy.sb90474277df7", { p0: arrive, p1: who, p2: at, p3: framed });
                case "left":
                case "right":
                    return translateStudio("studioCopy.s28da472a635d", { p0: arrive, p1: who, p2: move.params?.side === "left" ? "左" : "右", p3: at, p4: framed });
                case "above":
                    return translateStudio("studioCopy.s5c4512a0b1b2", { p0: arrive, p1: who });
                case "shoulder":
                    return translateStudio("studioCopy.sd37353041704", { p0: blend && blend >= 0.8 ? arrive + who + "肩后，" : "", p1: who });
                case "pov":
                    return translateStudio("studioCopy.sca79ec027d06", { p0: who });
                default:
                    return translateStudio("studioCopy.s8b646c40e1dc", { p0: arrive, p1: who, p2: at, p3: framed });
            }
        }
        case "look_at":
            return translateStudio("studioCopy.s662b71a7cdc1", { p0: subject ?? "主体" });
        case "handheld":
            return translateStudio("studioCopy.scafd5702463a");
        case "shake":
            return translateStudio("studioCopy.s011d76d1a560");
        default:
            return "";
    }
}

/** 运镜段映射到旧的镜头运镜标签，供节点元数据（videoCameraMoveId）与没有运镜段的旧流程使用。 */
const LABEL_BY_TECHNIQUE: Partial<Record<PrevisCameraTechnique, PrevisCameraMove>> = {
    push_in: "push_in",
    dolly_zoom_in: "push_in",
    zoom_in: "push_in",
    pull_out: "pull_out",
    dolly_zoom_out: "pull_out",
    zoom_out: "pull_out",
    crane_up: "tilt_up",
    pedestal_up: "tilt_up",
    tilt_up: "tilt_up",
    crane_down: "tilt_down",
    pedestal_down: "tilt_down",
    tilt_down: "tilt_down",
    pan_left: "pan_left",
    whip_pan_left: "pan_left",
    truck_left: "pan_left",
    pan_right: "pan_right",
    whip_pan_right: "pan_right",
    truck_right: "pan_right",
    orbit_left: "orbit_left",
    orbit_right: "orbit_right",
    handheld: "handheld",
    shake: "handheld",
};

/** 镜头的主运镜标签：取最长的非叠加运镜段；没有可映射的运镜段时沿用镜头上手选的标签。 */
export function resolvePrevisShotCameraMove(scene: Pick<PrevisScene, "cameras">, shot: Pick<PrevisShot, "cameraId" | "cameraMove">): PrevisCameraMove {
    const moves = scene.cameras.find((item) => item.id === shot.cameraId)?.moves ?? [];
    const ranked = moves.toSorted((left, right) => Number(Boolean(resolvePrevisCameraTechnique(left.technique)?.layer)) - Number(Boolean(resolvePrevisCameraTechnique(right.technique)?.layer)) || right.duration - left.duration);
    for (const move of ranked) {
        const label = LABEL_BY_TECHNIQUE[move.technique];
        if (label) return label;
    }
    return shot.cameraMove;
}
