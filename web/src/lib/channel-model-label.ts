/** Display names identify families; modelKey identifies the actual callable model. */
export function channelModelLabel(model: { modelKey: string; displayName?: string }) {
    const name = model.displayName?.trim();
    return name && name !== model.modelKey ? `${model.modelKey} · ${name}` : model.modelKey;
}
