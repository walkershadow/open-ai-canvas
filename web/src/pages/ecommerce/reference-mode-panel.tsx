import { translate as translateStudio } from "@/i18n";
import { Select } from "antd";
import { Images, LoaderCircle, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { EcommerceDraft, EcommerceReference, EcommerceReferenceMode, EcommerceReferenceScreen } from "@/services/api/ecommerce";
import { resourceStorageKey } from "@/services/api/resources";
import { CachedResourceImage } from "@/components/cached-resource-image";
import { COMMERCE_IMAGE_ACCEPT, mightContainCommerceImage, readCommerceImageTransfer, type CommerceImageTransfer } from "./image-transfer";

const modeOptions: Array<{ value: EcommerceReferenceMode; label: string; description: string }> = [
    { value: "product", label: translateStudio("studioCopy.s0663dc5bcc6d"), description: translateStudio("studioCopy.s6808192a7904") },
    { value: "style", label: translateStudio("studioCopy.s752f3839ccef"), description: translateStudio("studioCopy.s26a857756f94") },
    { value: "detail", label: translateStudio("studioCopy.sdb4c380c7275"), description: translateStudio("studioCopy.s2a4ffe68dac4") },
];
const uploadLabels: Record<EcommerceReferenceMode, string> = { product: translateStudio("studioCopy.s2b05cc6bb787"), style: translateStudio("studioCopy.sb1200992f63a"), detail: translateStudio("studioCopy.s6eed10d05070") };
const fallbackNames: Record<EcommerceReferenceMode, string> = { product: translateStudio("studioCopy.scf7b6e13d4ec"), style: translateStudio("studioCopy.s71dd1c4ebe9c"), detail: translateStudio("studioCopy.s328da860aa19") };

function referenceName(reference: EcommerceReference, mode: EcommerceReferenceMode, index?: number) {
    const name = reference.name?.trim() || "";
    const stem = name.replace(/\.[a-z0-9]{2,8}$/i, "");
    const opaque =
        !name || name === reference.resourceId || (reference.resourceId.length >= 16 && name.includes(reference.resourceId)) || /[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}/i.test(name) || /^(?:resource:)?[a-f\d]{24,64}$/i.test(stem);
    return opaque ? `${fallbackNames[mode]}${index == null ? "" : ` ${index + 1}`}` : name;
}

function ReferenceThumbnail({ reference, name }: { reference: EcommerceReference; name: string }) {
    return (
        <CachedResourceImage
            storageKey={resourceStorageKey(reference.resourceId)}
            variant="thumbnail"
            alt={name}
            loading="lazy"
            decoding="async"
            fallback={
                <span className="ecommerce-reference-thumbnail-empty" aria-label={translateStudio("studioCopy.s62cab5ebabfe")}>
                    <Images size={22} />
                </span>
            }
            loadingFallback={
                <span className="ecommerce-reference-thumbnail-empty" aria-label={translateStudio("studioCopy.sdf1d3ca46a04")}>
                    <LoaderCircle size={18} />
                </span>
            }
        />
    );
}

export function ReferenceModePanel({
    draft,
    onChange,
    onUpload,
    uploading = false,
    uploadProgress,
}: {
    draft: EcommerceDraft;
    onChange: (patch: Partial<EcommerceDraft>) => void;
    onUpload: (source: CommerceImageTransfer, mode: EcommerceReferenceMode) => Promise<void>;
    uploading?: boolean;
    uploadProgress?: string;
}) {
    const fileInput = useRef<HTMLInputElement>(null);
    const mounted = useRef(false);
    const lock = useRef(false);
    const depth = useRef(0);
    const lastUpload = useRef<{ source: CommerceImageTransfer; mode: EcommerceReferenceMode } | undefined>(undefined);
    const [pending, setPending] = useState(false);
    const [batchProgress, setBatchProgress] = useState("");
    const [dragging, setDragging] = useState(false);
    const [error, setError] = useState("");
    const helpId = useId();
    const busy = uploading || pending;
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    const mode = modeOptions.find((option) => option.value === draft.referenceMode) || modeOptions[0];
    const references = draft.layoutReferences || [];
    const label = uploadLabels[mode.value];

    const chooseMode = (value: EcommerceReferenceMode) => {
        if (busy || lock.current) return;
        setError("");
        lastUpload.current = undefined;
        onChange({ referenceMode: value, ...(value === "detail" ? { imageType: "detail" } : {}) });
    };
    const removeReference = (index: number) => {
        if (busy || lock.current) return;
        setError("");
        lastUpload.current = undefined;
        onChange({ layoutReferences: references.filter((_, position) => position !== index) });
    };
    const upload = async (source: CommerceImageTransfer, uploadMode = mode.value) => {
        if (!mounted.current || uploading || lock.current) return;
        if (!source.files.length && !source.resourceId && !source.url) {
            lastUpload.current = undefined;
            setError(translateStudio("studioCopy.s556abe0365cd"));
            return;
        }
        lock.current = true;
        setPending(true);
        setError("");
        lastUpload.current = undefined;
        const items: CommerceImageTransfer[] = source.files.length ? source.files.map((file) => ({ files: [file] })) : [source];
        const failed: CommerceImageTransfer[] = [];
        const messages: string[] = [];
        try {
            for (const [index, item] of items.entries()) {
                if (!mounted.current) return;
                const name = item.files[0]?.name || item.name || uploadLabels[uploadMode];
                setBatchProgress(translateStudio("studioCopy.s98ec77e534e5", { p0: index + 1, p1: items.length, p2: name }));
                try {
                    await onUpload(item, uploadMode);
                } catch (cause) {
                    if (!mounted.current) return;
                    failed.push(item);
                    messages.push(`${name}：${cause instanceof Error ? cause.message : translateStudio("studioCopy.s8a09ac140af2")}`);
                }
                if (!mounted.current) return;
            }
            if (failed.length) {
                lastUpload.current = { source: source.files.length ? { files: failed.flatMap((item) => item.files) } : source, mode: uploadMode };
                setError(translateStudio("studioCopy.s5402e31896e6", { p0: items.length - failed.length ? translateStudio("studioCopy.s59e98c38ac27", { p0: items.length - failed.length }) : "", p1: failed.length, p2: messages.join("；") }));
            }
        } finally {
            lock.current = false;
            if (mounted.current) {
                setPending(false);
                setBatchProgress("");
            }
        }
    };
    return (
        <section className="ecommerce-reference-mode" aria-label={translateStudio("studioCopy.sad089917b9c0")}>
            <Select<EcommerceReferenceMode> variant="filled" aria-label={translateStudio("studioCopy.sb8aa0ea123da")} value={mode.value} options={modeOptions.map(({ value, label }) => ({ value, label }))} onChange={chooseMode} disabled={busy} />
            {mode.value === "product" ? (
                <p className="ecommerce-reference-mode-description">{translateStudio("studioCopy.s34551ab493ec")}</p>
            ) : (
                <>
                    <p className="ecommerce-reference-mode-description">{mode.description}</p>
                    <div
                        className={`ecommerce-reference-upload${dragging ? " is-dragging" : ""}`}
                        role="group"
                        aria-label={translateStudio("studioCopy.s4ef74ff1d44c", { p0: label })}
                        aria-busy={busy}
                        aria-describedby={helpId}
                        tabIndex={0}
                        onDragEnter={(event) => {
                            if (!mightContainCommerceImage(event.dataTransfer)) return;
                            event.preventDefault();
                            depth.current += 1;
                            setDragging(true);
                        }}
                        onDragOver={(event) => {
                            if (!mightContainCommerceImage(event.dataTransfer)) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = busy ? "none" : "copy";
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
                            void upload(readCommerceImageTransfer(event.dataTransfer));
                        }}
                        onPaste={(event) => {
                            if ((event.target as HTMLElement).closest('textarea,input:not([type="file"]),[contenteditable="true"]')) return;
                            const source = readCommerceImageTransfer(event.clipboardData);
                            if (!source.files.length && !source.resourceId && !source.url) return;
                            event.preventDefault();
                            event.stopPropagation();
                            void upload(source);
                        }}
                    >
                        {references.length ? (
                            <ol className="ecommerce-reference-gallery" aria-label={translateStudio("studioCopy.sa5d8be8ac872")}>
                                {references.map((reference, index) => {
                                    const name = referenceName(reference, mode.value, index);
                                    return (
                                        <li key={`${reference.resourceId}:${index}`}>
                                            <ReferenceThumbnail reference={reference} name={name} />
                                            <span className="ecommerce-reference-gallery-name" title={name}>
                                                <small>{index + 1}</small>
                                                {name}
                                            </span>
                                            <button
                                                type="button"
                                                aria-label={translateStudio("studioCopy.s0d508490efdc", { p0: name })}
                                                title={translateStudio("studioCopy.s0d508490efdc", { p0: name })}
                                                disabled={busy}
                                                onClick={() => removeReference(index)}
                                            >
                                                <X size={13} aria-hidden="true" />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ol>
                        ) : null}
                        <button type="button" className="ecommerce-reference-upload-button" disabled={busy} aria-label={translateStudio("studioCopy.se8cade180dc9", { p0: label })} onClick={() => fileInput.current?.click()}>
                            <Upload size={25} strokeWidth={1.5} aria-hidden="true" />
                            <span>
                                <strong>{references.length ? translateStudio("studioCopy.s793bc00a92b6", { p0: label }) : translateStudio("studioCopy.sf02095f2c854", { p0: label })}</strong>
                                <small>{busy ? translateStudio("studioCopy.s6148b38691e3") : dragging ? translateStudio("studioCopy.s3f8982b5ff9b") : translateStudio("studioCopy.sd30966194d45")}</small>
                            </span>
                        </button>
                        <input
                            ref={fileInput}
                            type="file"
                            multiple
                            hidden
                            aria-label={translateStudio("studioCopy.sbcbbe225911f", { p0: label })}
                            accept={COMMERCE_IMAGE_ACCEPT}
                            disabled={busy}
                            onChange={(event) => {
                                const files = Array.from(event.target.files || []);
                                event.target.value = "";
                                if (files.length) void upload({ files });
                            }}
                        />
                    </div>
                    <p id={helpId} className="ecommerce-reference-upload-help">
                        {translateStudio("studioCopy.s681ca9c8ac74")}
                    </p>
                    {busy ? (
                        <p className="ecommerce-reference-upload-status" role="status">
                            <LoaderCircle size={13} className="commerce-planning-spin" />
                            {batchProgress || uploadProgress || translateStudio("studioCopy.sebbeec0c9eff")}
                        </p>
                    ) : null}
                    {error ? (
                        <div className="ecommerce-reference-upload-error" role="alert">
                            <span>{error}</span>
                            {lastUpload.current ? (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        if (lastUpload.current) void upload(lastUpload.current.source, lastUpload.current.mode);
                                    }}
                                >
                                    {translateStudio("studioCopy.s73299253274b")}
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                    {!references.length ? (
                        <p className="sr-only" role="status">
                            {translateStudio("studioCopy.s6c76f755e213")}
                        </p>
                    ) : null}
                </>
            )}
        </section>
    );
}

export function ReferenceScreenSummary({ screen }: { screen?: EcommerceReferenceScreen }) {
    if (!screen) return null;
    return (
        <div className="ecommerce-reference-screen-summary" aria-label={translateStudio("studioCopy.s1c07942d7dee", { p0: screen.screenIndex })}>
            <strong>
                {translateStudio("studioCopy.s0b7f6ba1019d")} {screen.screenIndex} {translateStudio("studioCopy.sa8dd39a0a6cf")}
            </strong>
            {screen.resourceId ? (
                <CachedResourceImage
                    className="ecommerce-reference-screen-preview"
                    storageKey={resourceStorageKey(screen.resourceId)}
                    variant="thumbnail"
                    alt={translateStudio("studioCopy.sc1bf35a536e6", { p0: screen.screenIndex })}
                    loading="lazy"
                    decoding="async"
                    fallback={
                        <span className="ecommerce-reference-thumbnail-empty" aria-label={translateStudio("studioCopy.s62cab5ebabfe")}>
                            <Images size={22} />
                        </span>
                    }
                    loadingFallback={
                        <span className="ecommerce-reference-thumbnail-empty" aria-label={translateStudio("studioCopy.sdf1d3ca46a04")}>
                            <LoaderCircle size={18} />
                        </span>
                    }
                />
            ) : null}
            <dl>
                <div>
                    <dt>{translateStudio("studioCopy.s7a688306423b")}</dt>
                    <dd>{screen.content}</dd>
                </div>
                <div>
                    <dt>{translateStudio("studioCopy.s29d5eedb72ef")}</dt>
                    <dd>{screen.layout}</dd>
                </div>
                <div>
                    <dt>{translateStudio("studioCopy.sd051df30a636")}</dt>
                    <dd>{screen.visual}</dd>
                </div>
            </dl>
            {screen.sourceCopy ? (
                <details>
                    <summary>{translateStudio("studioCopy.s3102cc3ed8fe")}</summary>
                    <p>{screen.sourceCopy}</p>
                </details>
            ) : null}
        </div>
    );
}
