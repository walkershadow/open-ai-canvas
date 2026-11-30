/** FrameIsle has a fixed bilingual brand; custom deployment names stay unchanged. */
export function localizedBrandName(name: string, slug: string, locale: string): string {
    if (!locale.startsWith("zh") && (slug === "frameisle" || name === "帧屿")) return "FrameIsle";
    return name;
}
