import { translate as translateStudio } from "@/i18n";
import { useId, useState } from "react";
import { Button, Input, InputNumber } from "antd";
import { Check, Plus } from "lucide-react";
import { Switch } from "@/components/ui/base/switch";
import "./image-size-picker.css";
import type { ImageCapabilityConfig } from "@/lib/model-capabilities";
import { DEFAULT_IMAGE_RATIOS, IMAGE_RATIOS, imageResolutionTiers, imagePresetForRatio, imageResolutionUsesQuality, imageSizeConfigWithPresets, imageSizePresets, imageTierAvailable } from "@/lib/image-size-presets";
import { validateImageSize } from "@/services/api/image-validation";
import type { ImageResolutionOption, ImageResolutionTier } from "@/lib/image-resolution-tiers";

export function ImageSizePresetsEditor({
    profile,
    disabled,
    onChange,
    onClearDefault,
    tiers,
    ratios: allowedRatios,
    allowCustomRatio = true,
    grouped = true,
    defaultPresets = [],
}: {
    profile: ImageCapabilityConfig;
    disabled?: boolean;
    onChange: (size: ImageCapabilityConfig["size"]) => void;
    onClearDefault?: () => void;
    tiers?: string[];
    ratios?: string[];
    allowCustomRatio?: boolean;
    grouped?: boolean;
    defaultPresets?: ImageResolutionOption[];
}) {
    const IMAGE_RESOLUTIONS = tiers ?? imageResolutionTiers(profile);
    const presets = imageSizePresets(profile);
    const presetValue = (preset: ImageResolutionOption) => (profile.size.parameter === "aspect_ratio" ? preset.ratio : preset.size);
    const defaultOptions = profile.size.values.length ? profile.size.values : [...new Set(presets.map(presetValue).filter(Boolean))];
    const defaultTier = grouped && profile.resolution.supported && IMAGE_RESOLUTIONS.includes(profile.resolution.default) ? profile.resolution.default : undefined;
    const tierPresets = defaultTier ? presets.filter((preset) => preset.tier === defaultTier) : [];
    const allMapped = new Set(presets.map(presetValue));
    const tierValues = new Set(tierPresets.map(presetValue));
    const options = tierValues.size ? defaultOptions.filter((value) => value === profile.size.default || !allMapped.has(value) || tierValues.has(value)) : defaultOptions;
    const defaultSize = profile.parameters ? profile.parameters.find((field) => field.name === "size")?.default : profile.size.default;
    const id = useId();
    const [drafts, setDrafts] = useState<Partial<Record<ImageResolutionTier, string>>>({});
    const [errors, setErrors] = useState<Partial<Record<ImageResolutionTier, string>>>({});
    const candidate = (tier: string, ratio: string) => {
        const existing = presets.find((preset) => preset.tier === tier && preset.ratio === ratio) || defaultPresets.find((preset) => preset.tier === tier && preset.ratio === ratio);
        if (existing) return existing;
        try {
            return imagePresetForRatio(tier, ratio);
        } catch {
            return { tier, ratio, width: 0, height: 0, size: "" };
        }
    };
    const toggleTier = (tier: ImageResolutionTier, ratios: string[], enabled: boolean) => {
        if (disabled) return;
        update(tier, enabled ? ratios : []);
    };
    const update = (tier: ImageResolutionTier, ratios: string[]) => {
        if (disabled) return false;
        try {
            const next = [
                ...new Map(
                    ratios.map((ratio) => {
                        if (!/^\d+[:：]\d+$/.test(ratio) || ratio.split(/[:：]/).some((part) => Number(part) <= 0)) throw new Error(translateStudio("studioCopy.sbb73c8937e08"));
                        const preset = candidate(tier, ratio);
                        return [preset.ratio, preset] as const;
                    }),
                ).values(),
            ];
            onChange(imageSizeConfigWithPresets(profile, [...presets.filter((preset) => preset.tier !== tier), ...next]));
            setErrors((current) => ({ ...current, [tier]: "" }));
            return true;
        } catch (reason) {
            setErrors((current) => ({ ...current, [tier]: reason instanceof Error ? reason.message : translateStudio("studioCopy.s07040188899f") }));
            return false;
        }
    };
    const editDimensions = (tier: ImageResolutionTier, ratio: string, field: "width" | "height", rawValue: number | null) => {
        if (disabled) return;
        const value = rawValue == null ? NaN : Math.round(rawValue);
        const selected = presets.find((preset) => preset.tier === tier && preset.ratio === ratio);
        if (!selected || !Number.isInteger(value) || value <= 0) {
            setErrors((current) => ({ ...current, [tier]: translateStudio("studioCopy.sf631f7f15791") }));
            return;
        }
        const width = field === "width" ? value : selected.width;
        const height = field === "height" ? value : selected.height;
        try {
            if (width > 0 && height > 0) validateImageSize(width, height, !profile.parameters);
            const next = presets.map((preset) => (preset === selected ? { ...preset, width, height, size: `${width}x${height}` } : preset));
            onChange(imageSizeConfigWithPresets(profile, next));
            setErrors((current) => ({ ...current, [tier]: "" }));
        } catch (reason) {
            setErrors((current) => ({ ...current, [tier]: reason instanceof Error ? reason.message : translateStudio("studioCopy.s65c7753cf5b9") }));
        }
    };
    const addRatio = (tier: ImageResolutionTier) => {
        const ratios = (drafts[tier] || "")
            .split(/[,，\n]/)
            .map((value) => value.trim())
            .filter(Boolean);
        if (!ratios.length) return;
        if (update(tier, [...presets.filter((preset) => preset.tier === tier).map((preset) => preset.ratio), ...ratios])) {
            setDrafts((current) => ({ ...current, [tier]: "" }));
        }
    };
    const mappings = (
        <details className="image-size-mappings" open={presets.some((preset) => !preset.width || !preset.height || !preset.size) || undefined}>
            <summary>
                {translateStudio("studioCopy.scd042b288f4f")}{" "}
                <span>
                    {presets.length} {translateStudio("studioCopy.s72e99882f601")}
                </span>
            </summary>
            <p className="image-size-editor-intro">{translateStudio("studioCopy.s84066b78a3c6")}</p>
            {IMAGE_RESOLUTIONS.map((tier) => {
                const items = presets.filter((preset) => preset.tier === tier);
                const ratios = [...new Set([...(allowedRatios ?? IMAGE_RATIOS), ...items.map((item) => item.ratio)])];
                return (
                    <section key={tier} className={`image-size-preset-group${grouped ? "" : " is-ungrouped"}`} aria-label={grouped ? undefined : translateStudio("studioCopy.s7c4b4082e47a")} aria-labelledby={grouped ? `${id}-${tier}-title` : undefined}>
                        {grouped ? (
                            <header className="image-size-preset-heading">
                                <div className="image-size-preset-heading-label">
                                    <strong id={`${id}-${tier}-title`}>{tier.toUpperCase()}</strong>
                                    <span>{items.length ? translateStudio("studioCopy.s9d2b5aeaf020", { p0: items.length }) : translateStudio("studioCopy.sf95ea7f4c063")}</span>
                                    {!profile.parameters ? (
                                        <Switch size="sm" checked={items.length > 0} disabled={disabled} aria-label={translateStudio("studioCopy.s5e7075711595", { p0: tier.toUpperCase() })} onChange={(enabled) => toggleTier(tier, ratios, enabled)} />
                                    ) : null}
                                </div>
                                {!items.length && DEFAULT_IMAGE_RATIOS.some((ratio) => ratios.includes(ratio)) ? (
                                    <Button
                                        size="small"
                                        disabled={disabled}
                                        onClick={() =>
                                            update(
                                                tier,
                                                DEFAULT_IMAGE_RATIOS.filter((ratio) => ratios.includes(ratio)),
                                            )
                                        }
                                    >
                                        {translateStudio("studioCopy.sad15dffa4168")}
                                    </Button>
                                ) : null}
                            </header>
                        ) : null}
                        <div className="image-size-preset-body">
                            {items.some((item) => !item.width || !item.height || !item.size) ? (
                                <p role="alert" className="image-size-error">
                                    {translateStudio("studioCopy.s2419fb46fe4b")}
                                </p>
                            ) : null}
                            {imageResolutionUsesQuality(profile) && !imageTierAvailable(profile, tier) ? <p className="image-size-hint">{translateStudio("studioCopy.s5ccf9331f3c9")}</p> : null}
                            <div className="image-size-preset-options" role="group" aria-label={grouped ? translateStudio("studioCopy.s24364a208a5a", { p0: tier.toUpperCase() }) : translateStudio("studioCopy.s69d5e6e8166e")}>
                                {ratios.map((ratio) => {
                                    const selected = items.find((item) => item.ratio === ratio);
                                    const dimensions = selected || candidate(tier, ratio);
                                    return (
                                        <div key={ratio} className="image-size-preset-option-wrap">
                                            <button
                                                type="button"
                                                disabled={disabled}
                                                aria-pressed={Boolean(selected)}
                                                aria-label={grouped ? `${tier.toUpperCase()} ${ratio}` : ratio}
                                                className="image-size-preset-option"
                                                title={`${ratio}${dimensions.width && dimensions.height ? ` · ${dimensions.width} × ${dimensions.height} px` : ""}${selected ? translateStudio("studioCopy.s5b0b9e925d52") : translateStudio("studioCopy.s0eb16ab55cde")}`}
                                                onClick={() => update(tier, selected ? items.filter((item) => item.ratio !== ratio).map((item) => item.ratio) : [...items.map((item) => item.ratio), ratio])}
                                            >
                                                <span className="image-size-preset-option-label">
                                                    <span>{ratio}</span>
                                                    {selected ? <Check size={12} aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}
                                                </span>
                                                <small>{dimensions.width && dimensions.height ? `${dimensions.width} × ${dimensions.height}` : translateStudio("studioCopy.s1b851c5da904")}</small>
                                            </button>
                                            {selected ? (
                                                <div className="image-size-preset-dimensions" aria-label={translateStudio("studioCopy.sfd810d9010a6", { p0: tier.toUpperCase(), p1: ratio })}>
                                                    <label>
                                                        <span>{translateStudio("studioCopy.s8dd966ad496e")}</span>
                                                        <InputNumber
                                                            controls={false}
                                                            min={1}
                                                            precision={0}
                                                            value={selected.width || null}
                                                            disabled={disabled}
                                                            aria-label={translateStudio("studioCopy.s61b684a67cdc", { p0: grouped ? tier.toUpperCase() + " " : "", p1: ratio })}
                                                            onChange={(value) => editDimensions(tier, ratio, "width", value)}
                                                        />
                                                    </label>
                                                    <span aria-hidden="true">×</span>
                                                    <label>
                                                        <span>{translateStudio("studioCopy.sb1c27820fec2")}</span>
                                                        <InputNumber
                                                            controls={false}
                                                            min={1}
                                                            precision={0}
                                                            value={selected.height || null}
                                                            disabled={disabled}
                                                            aria-label={translateStudio("studioCopy.s8ad7943048e8", { p0: grouped ? tier.toUpperCase() + " " : "", p1: ratio })}
                                                            onChange={(value) => editDimensions(tier, ratio, "height", value)}
                                                        />
                                                    </label>
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                })}
                            </div>
                            {allowCustomRatio ? (
                                <div className="image-size-preset-add">
                                    <Input
                                        aria-label={translateStudio("studioCopy.s7567fac82596", { p0: tier.toUpperCase() })}
                                        aria-invalid={Boolean(errors[tier])}
                                        aria-describedby={errors[tier] ? `${id}-${tier}-error` : undefined}
                                        disabled={disabled}
                                        placeholder={translateStudio("studioCopy.s2075c6997bc2")}
                                        value={drafts[tier] || ""}
                                        onChange={(event) => {
                                            setDrafts((current) => ({ ...current, [tier]: event.target.value }));
                                            setErrors((current) => ({ ...current, [tier]: "" }));
                                        }}
                                        onPressEnter={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            addRatio(tier);
                                        }}
                                    />
                                    <Button disabled={disabled || !drafts[tier]?.trim()} icon={<Plus size={14} />} onClick={() => addRatio(tier)} aria-label={translateStudio("studioCopy.sdb51d62da476", { p0: tier.toUpperCase() })}>
                                        {translateStudio("studioCopy.s7a8a11ead507")}
                                    </Button>
                                </div>
                            ) : null}
                            {errors[tier] ? (
                                <p id={`${id}-${tier}-error`} role="alert" className="image-size-error">
                                    {errors[tier]}
                                </p>
                            ) : null}
                        </div>
                    </section>
                );
            })}
        </details>
    );
    return (
        <div className="image-size-presets-editor">
            <div className="image-size-defaults">
                <div className="image-size-defaults-heading">
                    <strong>{translateStudio("studioCopy.sa562171fe545")}</strong>
                    <span>{tierPresets.length ? translateStudio("studioCopy.se1da88508c1e", { p0: defaultTier?.toUpperCase() }) : translateStudio("studioCopy.s0c6be6f4185f")}</span>
                </div>
                <div className="image-size-default-options" role="group" aria-label={translateStudio("studioCopy.sa562171fe545")}>
                    {onClearDefault && (
                        <button type="button" disabled={disabled} aria-pressed={defaultSize === undefined} onClick={onClearDefault}>
                            {translateStudio("studioCopy.s362c80e23488")}
                        </button>
                    )}
                    {options.map((value) => {
                        const preset = presets.find((item) => presetValue(item) === value);
                        const label = value === "auto" ? translateStudio("studioCopy.s7eb336e42cb5") : preset && profile.size.parameter === "size" ? `${grouped ? preset.tier.toUpperCase() + " · " : ""}${preset.ratio}` : value;
                        return (
                            <button
                                key={value}
                                type="button"
                                disabled={disabled}
                                aria-pressed={defaultSize === value}
                                title={value}
                                aria-label={translateStudio("studioCopy.s9b8540591c2b", { p0: label, p1: value })}
                                onClick={() => onChange({ ...profile.size, default: value })}
                            >
                                {label}
                            </button>
                        );
                    })}
                </div>
            </div>
            {mappings}
        </div>
    );
}
