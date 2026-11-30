import type { PublicChannelCatalog, PublicChannelModel } from "@/services/api/logical-models";

export function isRecommended(model: PublicChannelModel) {
    return model.tags?.some((tag) => /^(recommended|推荐)$/i.test(tag.text.trim())) ?? false;
}

export function catalogGroups(channels: PublicChannelCatalog[], capability: string, search: string) {
    const query = search.trim().toLowerCase();
    const groups = new Map<string, { name: string; capability: string; models: PublicChannelModel[] }>();
    for (const channel of channels)
        for (const model of channel.models) {
            if (!model.available || (capability !== "all" && model.capability !== capability)) continue;
            const name = model.displayName || model.modelKey;
            if (query && !`${name} ${model.modelKey} ${model.id}`.toLowerCase().includes(query)) continue;
            const key = `${model.capability}:${name}`;
            const group = groups.get(key) || { name, capability: model.capability, models: [] };
            group.models.push(model);
            groups.set(key, group);
        }
    // Stable sorting preserves the catalog's configured channel/model order for ties.
    return [...groups.values()].map((group) => ({ ...group, models: group.models.sort((a, b) => Number(isRecommended(b)) - Number(isRecommended(a))) })).sort((a, b) => Number(b.models.some(isRecommended)) - Number(a.models.some(isRecommended)));
}
