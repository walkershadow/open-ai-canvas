import { translate as translateStudio } from "@/i18n";
import { App, Button, Modal, Select, Switch } from "antd";
import { Check, Images, Search, Trash2, ZoomIn } from "lucide-react";
import { useState } from "react";
import { resourceStorageKey } from "@/services/api/resources";
import { CachedResourceImage } from "@/components/cached-resource-image";
import type { EcommerceReference } from "@/services/api/ecommerce";
import { commerceModelCatalog, commerceModelById, type CommerceModelProfile } from "./model-catalog";
import "./model-picker.css";

type Props = {
    enabled: boolean;
    references: EcommerceReference[];
    primaryId?: string;
    uploading: boolean;
    onEnabledChange: (enabled: boolean) => void;
    onUpload: (files: FileList | null) => void;
    onAddCatalog: (profile: CommerceModelProfile) => Promise<void>;
    onRemove: (resourceId: string) => void;
    onPrimary: (resourceId: string) => void;
};

export function EcommerceModelPicker({ enabled, references, primaryId, uploading, onEnabledChange, onUpload, onAddCatalog, onRemove, onPrimary }: Props) {
    const { message } = App.useApp();
    const [open, setOpen] = useState(false);
    const [preview, setPreview] = useState<CommerceModelProfile | null>(null);
    const [kind, setKind] = useState("all");
    const [gender, setGender] = useState("all");
    const [age, setAge] = useState("all");
    const [country, setCountry] = useState("all");
    const [adding, setAdding] = useState("");
    const visible = commerceModelCatalog.filter((item) => (kind === "all" || item.kind === kind) && (gender === "all" || item.gender === gender) && (age === "all" || item.age === age) && (country === "all" || item.country === country));
    const add = async (profile: CommerceModelProfile) => {
        if (references.some((ref) => ref.catalogId === profile.id)) return;
        setAdding(profile.id);
        try {
            await onAddCatalog(profile);
            message.success(translateStudio("studioCopy.sefc647b60d2c", { p0: profile.name }));
        } catch (cause) {
            message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.sc71d226055cf"));
        } finally {
            setAdding("");
        }
    };
    return (
        <section className="ecommerce-model-picker" aria-label={translateStudio("studioCopy.sd1f951b44b05")}>
            <div className="ecommerce-model-heading">
                <strong>{translateStudio("studioCopy.sd1f951b44b05")}</strong>
                <div>
                    <span>{translateStudio("studioCopy.s5e9986b3000e")}</span>
                    <Switch aria-label={translateStudio("studioCopy.s5e9986b3000e")} checked={enabled} onChange={onEnabledChange} />
                    <Button size="small" icon={<Images size={14} />} onClick={() => setOpen(true)}>
                        {translateStudio("studioCopy.s7fec76336a34")}
                    </Button>
                </div>
            </div>
            {enabled ? (
                <>
                    <p className="ecommerce-model-hint">{translateStudio("studioCopy.s756d92495edc")}</p>
                    <div className="ecommerce-model-refs">
                        {references.map((ref) => (
                            <div className="ecommerce-model-ref" key={ref.resourceId}>
                                <CachedResourceImage
                                    storageKey={resourceStorageKey(ref.resourceId)}
                                    alt={ref.name || translateStudio("studioCopy.sd1f951b44b05")}
                                    loading="lazy"
                                    decoding="async"
                                    fallback={<span className="ecommerce-model-ref-image-fallback" aria-label={translateStudio("studioCopy.s62cab5ebabfe")} />}
                                    loadingFallback={<span className="ecommerce-model-ref-image-fallback" aria-label={translateStudio("studioCopy.sdf1d3ca46a04")} />}
                                />
                                <div>
                                    <strong>{ref.name || commerceModelById(ref.catalogId)?.name || translateStudio("studioCopy.s29a998dc64e0")}</strong>
                                    <Button
                                        type="text"
                                        size="small"
                                        aria-label={translateStudio("studioCopy.sa02d3171f7fe", { p0: ref.name || translateStudio("studioCopy.s1df627e90827") })}
                                        icon={<Trash2 size={13} />}
                                        onClick={() => onRemove(ref.resourceId)}
                                    />
                                </div>
                                <Select
                                    size="small"
                                    aria-label={translateStudio("studioCopy.s59446593a365", { p0: ref.name || translateStudio("studioCopy.s1df627e90827") })}
                                    value={primaryId === ref.resourceId ? "primary" : "support"}
                                    options={[
                                        { value: "primary", label: translateStudio("studioCopy.s95f691fa8c8e") },
                                        { value: "support", label: translateStudio("studioCopy.s66591061c7b6") },
                                    ]}
                                    onChange={(value) => {
                                        if (value === "primary") onPrimary(ref.resourceId);
                                        else if (primaryId === ref.resourceId) onPrimary(references.find((item) => item.resourceId !== ref.resourceId)?.resourceId || ref.resourceId);
                                    }}
                                />
                            </div>
                        ))}
                    </div>
                    <label className="ecommerce-model-upload">
                        {uploading ? translateStudio("studioCopy.sce1c9d61565f") : translateStudio("studioCopy.s4a6acdd65ba5")}
                        <input
                            type="file"
                            aria-label={translateStudio("studioCopy.s50ef78f781e5")}
                            accept="image/png,image/jpeg,image/webp"
                            multiple
                            disabled={uploading}
                            onChange={(event) => {
                                onUpload(event.target.files);
                                event.target.value = "";
                            }}
                        />
                    </label>
                </>
            ) : (
                <p className="ecommerce-model-hint">{translateStudio("studioCopy.s2b3c064647a7")}</p>
            )}
            <Modal title={translateStudio("studioCopy.sec594a29ea4b")} open={open} onCancel={() => setOpen(false)} footer={<Button onClick={() => setOpen(false)}>{translateStudio("studioCopy.sc0b3fbff51cc")}</Button>} width={1000} destroyOnHidden>
                <p className="ecommerce-model-hint">{translateStudio("studioCopy.se9e2191b507a")}</p>
                <div className="ecommerce-model-filters">
                    <Select
                        aria-label={translateStudio("studioCopy.s342175d9c517")}
                        value={kind}
                        onChange={setKind}
                        options={[
                            { value: "all", label: translateStudio("studioCopy.s7c04e54973ee") },
                            { value: "person", label: translateStudio("studioCopy.s43ada86b814e") },
                            { value: "mannequin", label: translateStudio("studioCopy.s0e6b81486976") },
                        ]}
                    />
                    <Select
                        aria-label={translateStudio("studioCopy.sa752a7d8c127")}
                        value={gender}
                        onChange={setGender}
                        options={[
                            { value: "all", label: translateStudio("studioCopy.s3c6815419154") },
                            { value: "female", label: translateStudio("studioCopy.s0ab4610b9257") },
                            { value: "male", label: translateStudio("studioCopy.s4e79758a9900") },
                        ]}
                    />
                    <Select
                        aria-label={translateStudio("studioCopy.s9ee831fcb82d")}
                        value={age}
                        onChange={setAge}
                        options={[
                            { value: "all", label: translateStudio("studioCopy.s8a01e5db80c5") },
                            { value: "child", label: translateStudio("studioCopy.s5246f67f9da5") },
                            { value: "adult", label: translateStudio("studioCopy.sdd8479a6f3f7") },
                            { value: "mature", label: translateStudio("studioCopy.sebe43b6fd588") },
                        ]}
                    />
                    <Select
                        aria-label={translateStudio("studioCopy.sac003e624991")}
                        value={country}
                        onChange={setCountry}
                        options={[{ value: "all", label: translateStudio("studioCopy.s321ca3e38c23") }, ...[...new Set(commerceModelCatalog.map((item) => item.country))].map((value) => ({ value, label: value }))]}
                    />
                </div>
                <div className="ecommerce-model-grid">
                    {visible.map((item) => {
                        const selected = references.some((ref) => ref.catalogId === item.id);
                        return (
                            <article className="ecommerce-model-card" key={item.id}>
                                <div className="ecommerce-model-card-image">
                                    <button type="button" className="ecommerce-model-image-open" aria-label={translateStudio("studioCopy.s2c2b5f5cf28f", { p0: item.name })} onClick={() => setPreview(item)}>
                                        <img src={item.image} alt={translateStudio("studioCopy.s39ee9910a223", { p0: item.name })} loading="lazy" />
                                    </button>
                                    <div className="ecommerce-model-card-actions">
                                        <Button icon={<ZoomIn size={14} />} onClick={() => setPreview(item)}>
                                            {translateStudio("studioCopy.s80f8fbcfa011")}
                                        </Button>
                                        <Button type={selected ? "default" : "primary"} icon={selected ? <Check size={14} /> : <Search size={14} />} loading={adding === item.id} disabled={selected || Boolean(adding)} onClick={() => void add(item)}>
                                            {selected ? translateStudio("studioCopy.s8f5e05481bea") : translateStudio("studioCopy.sea18760322eb")}
                                        </Button>
                                    </div>
                                </div>
                                <strong>{item.name}</strong>
                                <small>{item.description}</small>
                            </article>
                        );
                    })}
                </div>
            </Modal>
            <Modal
                title={preview?.name || translateStudio("studioCopy.s3e6247e7b8f8")}
                open={Boolean(preview)}
                onCancel={() => setPreview(null)}
                footer={
                    preview ? (
                        <Button type="primary" disabled={references.some((ref) => ref.catalogId === preview.id)} loading={adding === preview.id} onClick={() => void add(preview)}>
                            {references.some((ref) => ref.catalogId === preview.id) ? translateStudio("studioCopy.s8f5e05481bea") : translateStudio("studioCopy.s0fe812d4e3b0")}
                        </Button>
                    ) : null
                }
                width={1120}
            >
                {preview ? <img className="ecommerce-model-preview" src={preview.image} alt={translateStudio("studioCopy.s4d877d79194e", { p0: preview.name })} /> : null}
            </Modal>
        </section>
    );
}
