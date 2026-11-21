import { translate as translateStudio } from "@/i18n";
import { Plus, X } from "lucide-react";
import { Popover, Select } from "antd";
import { useRef, useState } from "react";
import { resourceFileUrl, resourceStorageKey } from "@/services/api/resources";
import { CachedResourceImage } from "@/components/cached-resource-image";
import type { EcommerceReference, EcommerceReferenceRole } from "@/services/api/ecommerce";
import { CommerceHint } from "./commerce-hint";
import { COMMERCE_IMAGE_ACCEPT, mightContainCommerceImage, readCommerceImageTransfer, writeCommerceImageTransfer, type CommerceImageTransfer } from "./image-transfer";
import "./reference-uploader.css";

export const referenceRoleOptions = [
    { value: "primary", label: translateStudio("studioCopy.sf9a6f733f727") },
    { value: "detail", label: translateStudio("studioCopy.s0bc888815328") },
    { value: "sku", label: translateStudio("studioCopy.s986c3eb802e0") },
    { value: "logo", label: translateStudio("studioCopy.sa7fa9b0a33ed") },
    { value: "package", label: translateStudio("studioCopy.s3728323513fe") },
];

export function ReferenceUploader({
    references,
    uploading,
    uploadProgress,
    maxReferences = 24,
    compact = false,
    onUpload,
    onTransfer,
    onChange,
}: {
    references: EcommerceReference[];
    uploading: boolean;
    uploadProgress?: string;
    maxReferences?: number;
    compact?: boolean;
    onUpload: (files: File[]) => void | Promise<void>;
    onTransfer: (source: CommerceImageTransfer) => void | Promise<void>;
    onChange: (references: EcommerceReference[]) => void;
}) {
    const [dragging, setDragging] = useState(false);
    const [pending, setPending] = useState(false);
    const [previews, setPreviews] = useState<Array<{ name: string; url: string }>>([]);
    const [error, setError] = useState("");
    const lock = useRef(false);
    const depth = useRef(0);
    const busy = uploading || pending;
    const full = references.length >= maxReferences;
    const run = async (action: () => void | Promise<void>, files: File[] = []) => {
        if (uploading || lock.current) {
            setError(translateStudio("studioCopy.s585b353aacad"));
            return;
        }
        if (full) {
            setError(translateStudio("studioCopy.s27a987e5b361"));
            return;
        }
        lock.current = true;
        setPending(true);
        setError("");
        const nextPreviews = files.filter((file) => file.type.startsWith("image/")).map((file) => ({ name: file.name, url: URL.createObjectURL(file) }));
        setPreviews(nextPreviews);
        try {
            await action();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s3e54faa0442c"));
        } finally {
            lock.current = false;
            setPending(false);
            setPreviews([]);
            nextPreviews.forEach((item) => URL.revokeObjectURL(item.url));
        }
    };
    const tiles = references.map((ref, index) => {
        const thumbnail = (
            <CachedResourceImage
                storageKey={resourceStorageKey(ref.resourceId)}
                alt={ref.name || translateStudio("studioCopy.scf7b6e13d4ec")}
                loading="lazy"
                decoding="async"
                draggable
                onDragStart={(event) => writeCommerceImageTransfer(event.dataTransfer, { resourceId: ref.resourceId, name: ref.name || translateStudio("studioCopy.scf7b6e13d4ec"), url: resourceFileUrl(ref.resourceId) })}
                fallback={<span className="commerce-reference-item-image-fallback" aria-label={translateStudio("studioCopy.s62cab5ebabfe")} />}
                loadingFallback={<span className="commerce-reference-item-image-fallback" aria-label={translateStudio("studioCopy.sdf1d3ca46a04")} />}
            />
        );
        return (
            <div className="commerce-reference-item" key={`${ref.resourceId}-${index}`} title={compact ? undefined : ref.name || translateStudio("studioCopy.s9437a4d66eeb", { p0: index + 1 })}>
                {/* 紧凑模式缩略图很小，悬停时放大预览，便于确认上传的是哪张商品图。 */}
                {compact ? (
                    <Popover
                        placement="top"
                        arrow={false}
                        mouseEnterDelay={0.35}
                        classNames={{ root: "commerce-reference-preview-popover" }}
                        content={
                            <figure className="commerce-reference-preview">
                                <CachedResourceImage storageKey={resourceStorageKey(ref.resourceId)} alt={ref.name || translateStudio("studioCopy.s929d5f299fc6")} decoding="async" />
                                <figcaption>{ref.name || translateStudio("studioCopy.s9437a4d66eeb", { p0: index + 1 })}</figcaption>
                            </figure>
                        }
                    >
                        <span className="commerce-reference-thumb">{thumbnail}</span>
                    </Popover>
                ) : (
                    thumbnail
                )}
                <div className="commerce-reference-item-actions">
                    {!compact ? (
                        <Select
                            aria-label={translateStudio("studioCopy.sb3faa3f7ab59", { p0: index + 1 })}
                            size="small"
                            value={ref.role}
                            options={referenceRoleOptions}
                            disabled={busy}
                            popupMatchSelectWidth={180}
                            onChange={(role: EcommerceReferenceRole) => onChange(references.map((item, i) => (i === index ? { ...item, role } : item)))}
                        />
                    ) : null}
                    <CommerceHint text={translateStudio("studioCopy.sc5e70c1fb406")}>
                        <button className="commerce-reference-remove" type="button" aria-label={translateStudio("studioCopy.s4925923f8c15", { p0: index + 1 })} disabled={busy} onClick={() => onChange(references.filter((_, i) => i !== index))}>
                            <X size={13} />
                        </button>
                    </CommerceHint>
                </div>
            </div>
        );
    });
    const addTile = (
        <CommerceHint text={translateStudio("studioCopy.se3188cf705ce")}>
            <label className={`commerce-reference-add ${busy ? "is-uploading" : ""}`}>
                {busy ? <span className="commerce-reference-spinner" aria-hidden="true" /> : <Plus size={25} strokeWidth={1.5} aria-hidden="true" />}
                <span>
                    {busy
                        ? translateStudio("studioCopy.sce1c9d61565f")
                        : full
                          ? translateStudio("studioCopy.s127831b7aeeb")
                          : dragging
                            ? translateStudio("studioCopy.s76b28755012d")
                            : references.length
                              ? translateStudio("studioCopy.s1f1167a9f7b5")
                              : compact
                                ? translateStudio("studioCopy.s2b05cc6bb787")
                                : translateStudio("studioCopy.s4bac9633636c")}
                </span>
                <input
                    type="file"
                    aria-label={translateStudio("studioCopy.s6c85890723f1")}
                    accept={COMMERCE_IMAGE_ACCEPT}
                    multiple
                    disabled={busy || full}
                    onChange={(event) => {
                        const files = Array.from(event.target.files || []);
                        event.target.value = "";
                        if (files.length) void run(() => onUpload(files), files);
                    }}
                />
            </label>
        </CommerceHint>
    );
    return (
        <section
            className={`commerce-reference-dropzone${dragging ? " is-dragging" : ""}${compact ? " is-compact" : ""}`}
            aria-label={translateStudio("studioCopy.scaaa9f6cf6de")}
            tabIndex={0}
            aria-busy={busy}
            aria-describedby="commerce-reference-help"
            onDragEnter={(event) => {
                if (!mightContainCommerceImage(event.dataTransfer)) return;
                event.preventDefault();
                depth.current += 1;
                setDragging(true);
            }}
            onDragOver={(event) => {
                if (!mightContainCommerceImage(event.dataTransfer)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = busy || full ? "none" : "copy";
            }}
            onDragLeave={() => {
                depth.current = Math.max(0, depth.current - 1);
                if (!depth.current) setDragging(false);
            }}
            onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                depth.current = 0;
                setDragging(false);
                const source = readCommerceImageTransfer(event.dataTransfer);
                void run(() => onTransfer(source), source.files);
            }}
            onPaste={(event) => {
                const target = event.target as HTMLElement;
                if (target.closest('textarea,input:not([type="file"]),[contenteditable="true"],[role="combobox"]')) return;
                const source = readCommerceImageTransfer(event.clipboardData);
                if (!source.files.length && !source.resourceId && !source.url) return;
                event.preventDefault();
                event.stopPropagation();
                void run(() => onTransfer(source), source.files);
            }}
        >
            {/* 紧凑模式由外层区块提供标题与说明，这里不再重复。 */}
            {compact ? null : (
                <>
                    <strong>{translateStudio("studioCopy.s2be75d9968af")}</strong>
                    <p className="commerce-reference-help">{translateStudio("studioCopy.s5147a1f77f9e")}</p>
                </>
            )}
            <div className="commerce-reference-list" aria-label={translateStudio("studioCopy.sbdfe0a56a070")}>
                {compact ? addTile : null}
                {tiles}
                {previews.map((item, index) => (
                    <div className="commerce-reference-item is-pending" key={`${item.url}-${index}`}>
                        <img src={item.url} alt={translateStudio("studioCopy.s45e10a49a59f", { p0: item.name })} />
                        <span className="commerce-reference-pending-pulse" aria-hidden="true" />
                    </div>
                ))}
                {!compact ? addTile : null}
            </div>
            <p id="commerce-reference-help" className={compact ? "sr-only" : "commerce-reference-help"}>
                {translateStudio("studioCopy.s62fd1ef953a1")}
            </p>
            {busy ? (
                <p className="commerce-reference-status" role="status">
                    {uploadProgress || translateStudio("studioCopy.sebbeec0c9eff")}
                </p>
            ) : null}
            {error ? (
                <p className="commerce-reference-error" role="alert">
                    {error}
                </p>
            ) : null}
        </section>
    );
}
