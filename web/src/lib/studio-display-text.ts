import { currentLocale } from "@/i18n";
import metadata from "@/i18n/studio-metadata-en.json";

/** Display-only translations of shipped metadata; never apply to prompts or saved objects. */
export function studioDisplayText(value: string | undefined): string {
    if (!value) return "";
    if (currentLocale() === "zh-CN") return value;
    const text = metadata.text as Record<string, string>;
    if (!text[value] && value.includes("。")) return (value.match(/[^。]+。?/g) || [value]).map((part) => text[part] || part).join(" ");
    return (
        text[value] ||
        value
            .split(/( · | \/ |；)/)
            .map((part) => (part === "；" ? "; " : text[part] || part))
            .join("")
    );
}

/** A changed or user-created skill keeps its own text, even when its ID is familiar. */
export function skillDisplayText(skill: { skillId: string; skillName: string; description?: string }, field: "skillName" | "description" = "skillName"): string {
    const value = skill[field] || "";
    const source = (metadata.skills as Record<string, { skillName: string; description: string }>)[skill.skillId];
    return source?.[field] === value ? studioDisplayText(value) : value;
}
