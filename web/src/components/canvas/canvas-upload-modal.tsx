import { translate as translateStudio } from "@/i18n";
import { useEffect, useState } from "react";
import { App, Button, Upload, type UploadFile } from "antd";
import { AppModal } from "@/components/ui/product/app-modal";
import { FileImage, FileText, Film, Music2, UploadCloud, X } from "lucide-react";

import { isAudioFile } from "@/lib/canvas/canvas-project-generation";

import { CANVAS_UPLOAD_ACCEPT, isTextUploadFile, uploadNodeType } from "@/lib/canvas/canvas-file-upload";

type CanvasUploadModalProps = {
    open: boolean;
    onClose: () => void;
    onUpload: (files: File[]) => Promise<boolean>;
};

export function CanvasUploadModal({ open, onClose, onUpload }: CanvasUploadModalProps) {
    const { message } = App.useApp();
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [uploading, setUploading] = useState(false);

    useEffect(() => {
        if (!open) {
            setFileList([]);
            setUploading(false);
        }
    }, [open]);

    const submit = async () => {
        const files = fileList.flatMap((item) => (item.originFileObj ? [item.originFileObj] : []));
        if (!files.length) return;
        setUploading(true);
        try {
            const pendingUpload = onUpload(files);
            onClose();
            await pendingUpload;
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s1ef05a9824e1"));
        } finally {
            setUploading(false);
        }
    };

    return (
        <AppModal open={open} title={null} footer={null} width="min(720px, calc(100vw - 24px))" destroyOnHidden closable={!uploading} keyboard={!uploading} mask={{ closable: !uploading }} onCancel={onClose} flush>
            <div className="flex min-h-96 flex-col overflow-hidden">
                <header className="flex h-14 shrink-0 items-center justify-between border-b border-border py-0 pl-5 pr-12">
                    <div className="min-w-0">
                        <div role="heading" aria-level={2} className="text-sm font-semibold leading-5">
                            {translateStudio("studioCopy.sbb5caa9c5976")}
                        </div>
                        <div className="mt-0.5 text-[var(--fs-label)] leading-4 text-foreground/45">{translateStudio("studioCopy.s1f837fe596e1")}</div>
                    </div>
                    <span className="shrink-0 text-[var(--fs-label)] text-foreground/45">
                        {translateStudio("studioCopy.s7ecf1cde6486")}
                        {fileList.length}
                        {translateStudio("studioCopy.s49ccde43a154")}
                    </span>
                </header>

                <section className="min-h-0 flex-1 overflow-y-auto p-4">
                    <Upload.Dragger
                        accept={CANVAS_UPLOAD_ACCEPT}
                        multiple
                        disabled={uploading}
                        fileList={fileList}
                        beforeUpload={(file) => {
                            if (isCanvasUploadFile(file)) return false;
                            message.warning(translateStudio("studioCopy.s885d716c64c0", { p0: file.name }));
                            return Upload.LIST_IGNORE;
                        }}
                        onChange={({ fileList: nextFileList }) => setFileList(nextFileList)}
                        showUploadList={false}
                        styles={{
                            root: { display: "block", width: "100%" },
                            trigger: { borderColor: "var(--border)", borderRadius: "var(--r-lg)", background: "var(--workspace-surface)" },
                        }}
                    >
                        <div className="flex min-h-48 flex-col items-center justify-center px-6 py-8 text-center">
                            <span className="grid size-12 place-items-center rounded-lg bg-foreground/[.06] text-foreground/70">
                                <UploadCloud className="size-6" aria-hidden="true" />
                            </span>
                            <p className="mt-4 text-sm font-medium">{translateStudio("studioCopy.sfc99469f75d4")}</p>
                            <p className="mt-1 text-xs text-foreground/45">{translateStudio("studioCopy.sa7f063568d4f")}</p>
                            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[var(--fs-label)] text-foreground/45" aria-label={translateStudio("studioCopy.sa1a0950a5fb8")}>
                                <span className="inline-flex items-center gap-1">
                                    <FileImage className="size-3.5" aria-hidden="true" />
                                    {translateStudio("studioCopy.sd24c10d37db0")}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <Film className="size-3.5" aria-hidden="true" />
                                    {translateStudio("studioCopy.sc20f7618d330")}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <Music2 className="size-3.5" aria-hidden="true" />
                                    {translateStudio("studioCopy.s296c632ec857")}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <FileText className="size-3.5" aria-hidden="true" />
                                    TXT / Markdown
                                </span>
                            </div>
                        </div>
                    </Upload.Dragger>

                    {fileList.length ? (
                        <div className="thin-scrollbar mt-3 flex max-h-52 flex-wrap gap-3 overflow-y-auto" aria-label={translateStudio("studioCopy.s540bbd7e4785")}>
                            {fileList.map((file) => (
                                <article key={file.uid} className="group w-24 min-w-0 overflow-hidden rounded-lg bg-muted">
                                    <div className="relative aspect-square overflow-hidden bg-muted">
                                        <CanvasUploadFilePreview file={file} />
                                        <button
                                            type="button"
                                            title={translateStudio("studioCopy.sa02d3171f7fe", { p0: file.name })}
                                            aria-label={translateStudio("studioCopy.sa02d3171f7fe", { p0: file.name })}
                                            disabled={uploading}
                                            className="absolute right-1 top-1 grid size-6 place-items-center rounded-md bg-black/60 text-white transition-opacity hover:bg-black/75 disabled:cursor-not-allowed disabled:opacity-50"
                                            onClick={() => setFileList((current) => current.filter((item) => item.uid !== file.uid))}
                                        >
                                            <X className="size-3.5" aria-hidden="true" />
                                        </button>
                                    </div>
                                    <div className="truncate px-2 py-2 text-[var(--fs-micro)] text-foreground/70" title={file.name}>
                                        {file.name}
                                    </div>
                                </article>
                            ))}
                        </div>
                    ) : null}
                </section>

                <footer className="flex h-14 shrink-0 items-center justify-between border-t border-border px-4">
                    <span className="hidden text-[var(--fs-label)] text-foreground/45 sm:inline">{translateStudio("studioCopy.sde5b1d1a5742")}</span>
                    <div className="ml-auto flex gap-2">
                        <Button disabled={uploading} onClick={onClose}>
                            {translateStudio("studioCopy.s2cd0f3be8738")}
                        </Button>
                        <Button type="primary" icon={<UploadCloud className="size-4" />} disabled={!fileList.length} loading={uploading} onClick={() => void submit()}>
                            {translateStudio("studioCopy.s675d68135324")}
                            {fileList.length ? `（${fileList.length}）` : ""}
                        </Button>
                    </div>
                </footer>
            </div>
        </AppModal>
    );
}

function CanvasUploadFilePreview({ file }: { file: UploadFile }) {
    const source = file.originFileObj;
    const [previewUrl, setPreviewUrl] = useState("");

    useEffect(() => {
        if (!source || (!source.type.startsWith("image/") && !source.type.startsWith("video/"))) return;
        const objectUrl = URL.createObjectURL(source);
        setPreviewUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [source]);

    if (source?.type.startsWith("image/") && previewUrl) {
        return <img src={previewUrl} alt={translateStudio("studioCopy.s3a7232be062f", { p0: file.name })} className="size-full object-cover" />;
    }
    if (source?.type.startsWith("video/") && previewUrl) {
        return <video src={previewUrl} aria-label={translateStudio("studioCopy.s3a7232be062f", { p0: file.name })} muted playsInline preload="metadata" className="size-full object-cover" />;
    }
    return (
        <div className="grid size-full place-items-center text-foreground/45">
            {source && isTextUploadFile(source) ? (
                <FileText className="size-7" aria-hidden="true" />
            ) : source && (source.type.startsWith("audio/") || isAudioFile(source)) ? (
                <Music2 className="size-7" aria-hidden="true" />
            ) : (
                <FileImage className="size-7" aria-hidden="true" />
            )}
        </div>
    );
}

function isCanvasUploadFile(file: File) {
    return Boolean(uploadNodeType(file));
}
