import { translate as t } from "@/i18n";
import { modelCapabilityConfigFor, type ModelCapabilityConfig } from "@/lib/model-capabilities";
import { modelOptionName, resolveModelChannel, type AiConfig, type ModelCapability, type ModelChannel } from "@/stores/use-config-store";

/** Capability prose uses the effective profile only; prices belong to separate pricing UI. */
export function modelConfigDescription(config: AiConfig, model: string, capability?: ModelCapability): string {
    const cost = resolveModelChannel(config, model).modelCosts?.find((item) => item.model === modelOptionName(model));
    const kind = capability || cost?.capability;
    const profile = modelCapabilityConfigFor(config, model);
    return modelConfigDescriptionParts(profile, kind).join(" · ");
}

export function modelConfigDescriptionParts(profile: ModelCapabilityConfig, kind?: string): string[] {
    const parts: string[] = [];
    const video = kind === "video" ? profile.video : undefined;
    const image = kind === "image" ? profile.image : undefined;
    const resolutions = video?.resolutions || (image?.resolution.supported ? image.resolution.values : []);
    const ratios = video?.ratios || image?.size.values || [];
    if (resolutions.length) parts.push(t("modelPicker.resolution", { value: resolutions.join(" / ").toUpperCase() }));
    if (ratios.length) parts.push(t("modelPicker.ratios", { value: ratios.join(" / ") }));
    if (video && video.durationSupported !== false) {
        const d = video.duration;
        parts.push(t("modelPicker.duration", { value: d.selection === "enum" ? d.values?.join(" / ") : `${d.min}–${d.max}` }));
    }
    const refs = video?.references || image?.references || (kind === "text" ? profile.text?.references : undefined);
    if (refs) parts.push(t("modelPicker.references", { images: refs.maxImages || 0, audios: "maxAudios" in refs ? refs.maxAudios || 0 : 0, videos: "maxVideos" in refs ? refs.maxVideos || 0 : 0 }));
    if (video?.references.maxReferences) parts.push(t("modelPicker.totalReferences", { count: video.references.maxReferences }));
    return parts;
}

export function modelConfigPriceParts(cost?: NonNullable<ModelChannel["modelCosts"]>[number]): string[] {
    const parts: string[] = [];
    if (cost) {
        const tiers = cost.logicalPriceTiers?.length ? cost.logicalPriceTiers : [cost];
        const number = (value?: number) => String((value || 0) / 1_000_000);
        const prices = tiers.map((tier) => {
            const selector =
                "selector" in tier
                    ? Object.entries(tier.selector || {})
                          .filter(([, value]) => value && value !== "*")
                          .map(([key, value]) => {
                              if (["size", "aspectRatio"].includes(key)) return t("modelPicker.ratios", { value });
                              if (["resolution", "vquality", "imageResolution"].includes(key)) return t("modelPicker.resolution", { value });
                              if (["videoSeconds", "duration"].includes(key)) return t("modelPicker.duration", { value });
                              return `${key}=${value}`;
                          })
                    : [];
            if ("resolution" in tier && tier.resolution && tier.resolution !== "*" && !("selector" in tier && (tier.selector?.resolution || tier.selector?.vquality))) selector.push(t("modelPicker.resolution", { value: tier.resolution.toUpperCase() }));
            if ("videoSeconds" in tier && tier.videoSeconds) selector.push(`${tier.videoSeconds}s`);
            const price =
                tier.billingMode === "token"
                    ? t("modelPicker.token", { input: number(tier.inputTokenPriceMicrocredits), output: number(tier.outputTokenPriceMicrocredits), cached: number(tier.cachedTokenPriceMicrocredits), write: number(tier.cacheWriteTokenPriceMicrocredits) })
                    : tier.billingMode === "image_usage"
                      ? t("modelPicker.imageUsage")
                      : t(tier.billingMode === "per_second" ? "modelPicker.perSecond" : "modelPicker.perRequest", { price: number(tier.unitPriceMicrocredits) });
            const reference =
                cost.referenceVideoBilling && "referenceVideoUnitPriceMicrocredits" in tier && tier.billingMode !== "token"
                    ? `; ${t("modelPicker.videoReference", { price: t(tier.billingMode === "per_second" ? "modelPicker.perSecond" : "modelPicker.perRequest", { price: number(tier.referenceVideoUnitPriceMicrocredits) }) })}`
                    : "";
            return `${selector.join(" / ") || t("modelPicker.all")}: ${reference ? t("modelPicker.withoutVideoReference", { price }) : price}${reference}`;
        });
        parts.push(...new Set(prices));
        parts.push(t("modelPicker.configured"));
    }
    return parts;
}
