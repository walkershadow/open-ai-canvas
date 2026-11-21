import { translate as translateStudio } from "@/i18n";
import type { PrevisObject, PrevisVec3 } from "@/types/previs";

/**
 * 道具库（语义化尺寸，单位米）。
 * 几何体以中心为原点：box 边长 1、sphere 半径 0.6、cylinder 高 1.2，scale 把它们拉成真实尺寸。
 * 放置高度由 previsPrimitiveHalfHeight 求出，保证道具底面落在地面上。
 */
export type PrevisPropPrimitive = "box" | "sphere" | "cylinder";
export type PrevisPropItem = { id: string; name: string; primitive: PrevisPropPrimitive; size: PrevisVec3 };
export type PrevisPropCategory = { id: string; label: string; items: PrevisPropItem[] };

/** 单位几何体的尺寸（scale=1 时的宽/高/深）。 */
const UNIT_SIZE: Record<PrevisPropPrimitive, PrevisVec3> = { box: [1, 1, 1], sphere: [1.2, 1.2, 1.2], cylinder: [1, 1.2, 1] };

const item = (id: string, name: string, primitive: PrevisPropPrimitive, size: PrevisVec3): PrevisPropItem => ({ id, name, primitive, size });

export const PREVIS_PROP_LIBRARY: PrevisPropCategory[] = [
    {
        id: "furniture",
        label: translateStudio("studioCopy.s62bd927cebc0"),
        items: [
            item("sofa-1", translateStudio("studioCopy.s7b5861161e07"), "box", [0.9, 0.85, 0.85]),
            item("sofa-3", translateStudio("studioCopy.s4f5a48a7210d"), "box", [2.2, 0.85, 0.85]),
            item("dining-table", translateStudio("studioCopy.sdad8cc7cba89"), "box", [1.6, 0.75, 0.9]),
            item("coffee-table", translateStudio("studioCopy.s863c7f5444c5"), "box", [1.0, 0.45, 0.6]),
            item("stool", translateStudio("studioCopy.s88562ece818c"), "cylinder", [0.4, 0.45, 0.4]),
            item("bed", translateStudio("studioCopy.sfea9265304cb"), "box", [1.8, 0.5, 2.1]),
        ],
    },
    {
        id: "structure",
        label: translateStudio("studioCopy.s451fc454de54"),
        items: [
            item("wall", translateStudio("studioCopy.s38d640cc309b"), "box", [3, 2.8, 0.2]),
            item("door", translateStudio("studioCopy.sa407325e0081"), "box", [0.9, 2.1, 0.1]),
            item("window", translateStudio("studioCopy.s5a96de1994c8"), "box", [1.2, 1.4, 0.1]),
            item("floor", translateStudio("studioCopy.s1fcf504cbc21"), "box", [4, 0.1, 4]),
            item("step", translateStudio("studioCopy.s6a300c6528a5"), "box", [1, 0.2, 0.3]),
        ],
    },
    {
        id: "nature",
        label: translateStudio("studioCopy.sc4be59fcd300"),
        items: [
            item("hill", translateStudio("studioCopy.s2a90d6d9a658"), "box", [8, 4, 6]),
            item("rock", translateStudio("studioCopy.s9074f394383a"), "sphere", [1.5, 1, 1.2]),
            item("trunk", translateStudio("studioCopy.s612ce7731d68"), "cylinder", [0.3, 3, 0.3]),
            // 旧版用竖直 plane，放下去是一块立着的板；地面背板应当是平铺的薄板。
            item("ground", translateStudio("studioCopy.s25c388559d81"), "box", [6, 0.05, 6]),
        ],
    },
    {
        id: "props",
        label: translateStudio("studioCopy.s7483f8ec95d8"),
        items: [
            item("car", translateStudio("studioCopy.s0c9975f4b4ca"), "box", [4.5, 1.5, 2]),
            item("pillar", translateStudio("studioCopy.s59e7813d7e6f"), "cylinder", [0.4, 3, 0.4]),
            item("crate", translateStudio("studioCopy.sf6834b63f863"), "box", [0.6, 0.6, 0.6]),
            item("ball", translateStudio("studioCopy.sbe3ace344386"), "sphere", [0.5, 0.5, 0.5]),
        ],
    },
];

export function previsPropScale(prop: PrevisPropItem): PrevisVec3 {
    const unit = UNIT_SIZE[prop.primitive];
    return [prop.size[0] / unit[0], prop.size[1] / unit[1], prop.size[2] / unit[2]];
}

export function formatPrevisPropSize(size: PrevisVec3) {
    const fmt = (value: number) => String(Number(value.toFixed(2)));
    return `${fmt(size[0])}×${fmt(size[1])}×${fmt(size[2])}m`;
}

/**
 * 几何体中心到底面的距离（米）。只对中心原点的程序化几何体有意义；
 * 模型、背板、平面返回 null，由调用方退回「原点不低于地面」规则。
 */
export function previsPrimitiveHalfHeight(object: Pick<PrevisObject, "kind" | "primitive" | "transform">): number | null {
    if (object.kind !== "primitive") return null;
    const primitive = object.primitive;
    if (primitive !== "box" && primitive !== "sphere" && primitive !== "cylinder") return null;
    const sy = Math.abs(object.transform.scale[1]);
    if (!Number.isFinite(sy)) return null;
    return (UNIT_SIZE[primitive][1] / 2) * sy;
}
