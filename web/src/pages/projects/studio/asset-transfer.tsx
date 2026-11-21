import { translate as translateStudio } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { App, Button, Checkbox, Input, Progress } from "antd";
import { AlertTriangle, FileArchive, X } from "lucide-react";

import { AppModal } from "@/components/ui/product/app-modal";
import { dramaKeys } from "@/lib/drama/drama-query-keys";
import type { DramaEpisodeRow } from "@/services/api/drama";
import { previewDramaJianyingDraft, type JianyingDraftPreview } from "@/services/api/drama-export";
import { formatBytes } from "@/lib/image-utils";
import { applyDramaAssetImport, openDramaAssetPackage, planDramaAssetImport, type DramaAssetImportOptions, type DramaAssetImportPlan, type DramaAssetImportResult, type DramaAssetPackage } from "@/services/drama-asset-import";
import { defaultJianyingDraftRoot, exportDramaAssetPackage, exportDramaJianyingDraft, jianyingDraftRootProblem, savedJianyingDraftRoot, saveJianyingDraftRoot } from "@/services/drama-export";

/** 一键打包资产：全剧设定总会打包；剧集只能选已拆出分镜的。导出不消耗积分。 */
export function AssetPackageModal({ open, projectId, episodes, onClose }: { open: boolean; projectId: string; episodes: DramaEpisodeRow[]; onClose: () => void }) {
    const { message } = App.useApp();
    const selectable = useMemo(() => episodes.filter((episode) => episode.shotCount > 0), [episodes]);
    const [picked, setPicked] = useState<Set<string> | null>(null);
    const selected = picked ?? new Set(selectable.map((episode) => episode.id));
    const [media, setMedia] = useState(true);
    const [prompts, setPrompts] = useState(true);
    const chosen = selectable.filter((episode) => selected.has(episode.id));
    const segments = chosen.reduce((sum, episode) => sum + (episode.stats.segments || 0), 0);
    const toggle = (id: string) => {
        const next = new Set(selected);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setPicked(next);
    };
    const submit = () => {
        exportDramaAssetPackage(projectId, { episodeIds: chosen.map((episode) => episode.id), media, prompts }, (text) => message.error(text));
        message.info(media ? translateStudio("studioCopy.s9ffaa8354a7f") : translateStudio("studioCopy.s6d3ce1b92f85"));
        onClose();
    };
    return (
        <AppModal open={open} onCancel={onClose} footer={null} title={null} closable={false} flush centered width="min(640px, calc(100vw - 32px))" rootClassName="drama-root" aria-label={translateStudio("studioCopy.s3907aa22d2db")}>
            <div className="drama-composer drama-transfer">
                <header className="drama-composer-head">
                    <div className="min-w-0">
                        <strong>{translateStudio("studioCopy.s3907aa22d2db")}</strong>
                        <span>{translateStudio("studioCopy.s1dfbd5eaddfd")}</span>
                    </div>
                    <Button type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s3fd47edce45b")} onClick={onClose} />
                </header>
                <div className="drama-transfer-body thin-scrollbar">
                    <div className="drama-transfer-row">
                        <span className="drama-composer-label">{translateStudio("studioCopy.scb9a20776230")}</span>
                        <Button size="small" disabled={!selectable.length} onClick={() => setPicked(chosen.length === selectable.length ? new Set() : new Set(selectable.map((episode) => episode.id)))}>
                            {chosen.length === selectable.length && selectable.length ? translateStudio("studioCopy.sf4d4bae588c4") : translateStudio("studioCopy.s3a5040b68abf")}
                        </Button>
                    </div>
                    {episodes.length ? (
                        <div className="drama-transfer-episodes" role="group" aria-label={translateStudio("studioCopy.s8a23988fee7f")}>
                            {episodes.map((episode) => {
                                const disabled = episode.shotCount <= 0;
                                return (
                                    <button
                                        key={episode.id}
                                        type="button"
                                        className="drama-transfer-episode"
                                        aria-pressed={selected.has(episode.id) && !disabled}
                                        disabled={disabled}
                                        title={disabled ? translateStudio("studioCopy.sea5ce3e69623") : episode.title}
                                        onClick={() => toggle(episode.id)}
                                    >
                                        {translateStudio("studioCopy.saf50a0fe2a50")}
                                        {String(episode.number).padStart(2, "0")}
                                        {translateStudio("studioCopy.s5bbadd8f8c4f")}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <p className="drama-transfer-note">{translateStudio("studioCopy.s1f78f5a5c52f")}</p>
                    )}
                    <div className="drama-transfer-options">
                        <Checkbox checked={media} onChange={(event) => setMedia(event.target.checked)}>
                            {translateStudio("studioCopy.sebecbae11f9a")}
                        </Checkbox>
                        <Checkbox checked={prompts} onChange={(event) => setPrompts(event.target.checked)}>
                            {translateStudio("studioCopy.sf6426f9ee15f")}
                        </Checkbox>
                    </div>
                    <p className="drama-transfer-note">{translateStudio("studioCopy.sd0f71e12bd7a")}</p>
                </div>
                <footer className="drama-composer-foot">
                    <span className="drama-composer-count">
                        {translateStudio("studioCopy.s7ecf1cde6486")}
                        {chosen.length}
                        {translateStudio("studioCopy.s5bbadd8f8c4f")}
                        {media && segments ? translateStudio("studioCopy.sdfdc2979607d", { p0: segments }) : ""}
                    </span>
                    <span className="flex-1" />
                    <Button onClick={onClose}>{translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                    <Button type="primary" disabled={!media && !prompts} onClick={submit}>
                        {translateStudio("studioCopy.sba53ab74b75a")}
                    </Button>
                </footer>
            </div>
        </AppModal>
    );
}

const IMPORT_DEFAULTS: DramaAssetImportOptions = { castImages: true, castText: false, segmentPrompts: true, shotPrompts: false };

/** 导入资产包：按设定类型与名称、集号与段号匹配当前作品，先预览再写入。 */
export function AssetImportModal({ open, projectId, onClose }: { open: boolean; projectId: string; onClose: () => void }) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const inputRef = useRef<HTMLInputElement>(null);
    const [pkg, setPkg] = useState<DramaAssetPackage>();
    const [fileName, setFileName] = useState("");
    const [opening, setOpening] = useState(false);
    const [options, setOptions] = useState(IMPORT_DEFAULTS);
    const [plan, setPlan] = useState<{ source: DramaAssetPackage; options: DramaAssetImportOptions; value?: DramaAssetImportPlan; error?: string }>();
    const [progress, setProgress] = useState<{ done: number; total: number }>();
    const [result, setResult] = useState<DramaAssetImportResult>();
    const importing = Boolean(progress) && !result;
    const prompts = pkg?.manifest.includes?.prompts === true;

    useEffect(() => {
        if (!pkg || result) return;
        let active = true;
        planDramaAssetImport(projectId, pkg, options)
            .then((value) => active && setPlan({ source: pkg, options, value }))
            .catch((error) => active && setPlan({ source: pkg, options, error: error instanceof Error ? error.message : translateStudio("studioCopy.se44c3cb1befe") }));
        return () => {
            active = false;
        };
    }, [options, pkg, projectId, result]);
    const currentPlan = plan?.source === pkg && plan?.options === options ? plan : undefined;

    const reset = () => {
        setPkg(undefined);
        setFileName("");
        setPlan(undefined);
        setProgress(undefined);
        setResult(undefined);
        setOptions(IMPORT_DEFAULTS);
    };
    const close = () => {
        if (importing) return;
        reset();
        onClose();
    };
    const choose = async (file: File | undefined) => {
        if (!file) return;
        setOpening(true);
        try {
            const opened = await openDramaAssetPackage(file);
            setPkg(opened);
            setFileName(file.name);
            setPlan(undefined);
            setResult(undefined);
            setProgress(undefined);
            const hasPrompts = opened.manifest.includes?.prompts === true;
            setOptions({ ...IMPORT_DEFAULTS, segmentPrompts: hasPrompts, shotPrompts: false });
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s1e4f32e04997"));
        } finally {
            setOpening(false);
        }
    };
    const run = async () => {
        if (!pkg || !currentPlan?.value?.operations.length) return;
        setProgress({ done: 0, total: currentPlan.value.operations.length });
        const outcome = await applyDramaAssetImport(projectId, pkg, currentPlan.value, (done, total) => setProgress({ done, total }));
        setResult(outcome);
        await Promise.all([queryClient.invalidateQueries({ queryKey: dramaKeys.summary(projectId) }), queryClient.invalidateQueries({ queryKey: dramaKeys.cast(projectId) }), queryClient.invalidateQueries({ queryKey: dramaKeys.episodes(projectId) })]);
        if (outcome.failed.length) message.warning(translateStudio("studioCopy.s0eac3fcfd53d", { p0: outcome.succeeded, p1: outcome.failed.length }));
        else message.success(translateStudio("studioCopy.s6288b515ae8a", { p0: outcome.succeeded }));
    };
    const counts = useMemo(() => {
        const operations = currentPlan?.value?.operations || [];
        return {
            images: operations.filter((item) => item.kind === "cast-image").length,
            texts: operations.filter((item) => item.kind === "cast-text").length,
            segments: operations.filter((item) => item.kind === "segment-prompt").length,
            shots: operations.filter((item) => item.kind === "shot-prompt").length,
        };
    }, [currentPlan]);
    const option = (key: keyof DramaAssetImportOptions) => ({ checked: options[key], disabled: importing || Boolean(result), onChange: (event: { target: { checked: boolean } }) => setOptions({ ...options, [key]: event.target.checked }) });

    return (
        <AppModal open={open} onCancel={close} footer={null} title={null} closable={false} flush centered width="min(680px, calc(100vw - 32px))" rootClassName="drama-root" aria-label={translateStudio("studioCopy.s9e6aa30769fa")}>
            <div className="drama-composer drama-transfer">
                <header className="drama-composer-head">
                    <div className="min-w-0">
                        <strong>{translateStudio("studioCopy.s9e6aa30769fa")}</strong>
                        <span>{translateStudio("studioCopy.s860e0263da32")}</span>
                    </div>
                    <Button type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s3fd47edce45b")} disabled={importing} onClick={close} />
                </header>
                <div className="drama-transfer-body thin-scrollbar">
                    <input
                        ref={inputRef}
                        type="file"
                        accept=".zip,application/zip"
                        className="hidden"
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            void choose(file);
                        }}
                    />
                    <div className="drama-transfer-file">
                        <FileArchive className="size-5 shrink-0" aria-hidden />
                        <div className="min-w-0 flex-1">
                            {pkg ? (
                                <>
                                    <strong title={fileName}>{fileName}</strong>
                                    <span>
                                        {translateStudio("studioCopy.s13b186b0ffa7")}
                                        {pkg.manifest.drama.name}」 · {pkg.manifest.cast.length}
                                        {translateStudio("studioCopy.s2a54271f6424")}
                                        {pkg.manifest.episodes.length}
                                        {translateStudio("studioCopy.s5bbadd8f8c4f")}
                                        {prompts ? translateStudio("studioCopy.s882305da839d") : translateStudio("studioCopy.se24e2a814239")}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <strong>{translateStudio("studioCopy.s3b45ddea375c")}</strong>
                                    <span>{translateStudio("studioCopy.sbf5829d17bc1")}</span>
                                </>
                            )}
                        </div>
                        <Button loading={opening} disabled={importing} onClick={() => inputRef.current?.click()}>
                            {pkg ? translateStudio("account.settings.profile.reselect") : translateStudio("studioCopy.s822fb37dba29")}
                        </Button>
                    </div>
                    {pkg ? (
                        <>
                            <div className="drama-transfer-options">
                                <Checkbox {...option("castImages")}>{translateStudio("studioCopy.sb0ab030580a4")}</Checkbox>
                                <Checkbox {...option("castText")}>{translateStudio("studioCopy.scbb6ddabd175")}</Checkbox>
                                <Checkbox {...option("segmentPrompts")} disabled={!prompts || importing || Boolean(result)}>
                                    {translateStudio("studioCopy.s26ff60a4cb28")}
                                </Checkbox>
                                <Checkbox {...option("shotPrompts")} disabled={!prompts || importing || Boolean(result)}>
                                    {translateStudio("studioCopy.s99359203b645")}
                                </Checkbox>
                            </div>
                            <p className="drama-transfer-note">{translateStudio("studioCopy.sacc84feaf8a0")}</p>
                            <div className="drama-transfer-plan" role="status">
                                {currentPlan?.error ? (
                                    <span className="drama-transfer-problem">
                                        <AlertTriangle className="size-4 shrink-0" />
                                        {currentPlan.error}
                                    </span>
                                ) : !currentPlan ? (
                                    <span>{translateStudio("studioCopy.sa4121110978b")}</span>
                                ) : (
                                    <span>
                                        {translateStudio("studioCopy.se7ffc34d2720")}
                                        {currentPlan.value!.operations.length}
                                        {translateStudio("studioCopy.s28055a75703d")}
                                        {counts.images}
                                        {translateStudio("studioCopy.sa2121be5e112")}
                                        {counts.texts}
                                        {translateStudio("studioCopy.s8d1e3ffdc77b")}
                                        {counts.segments}
                                        {translateStudio("studioCopy.s061f9309471b")}
                                        {counts.shots}
                                    </span>
                                )}
                                {progress ? <Progress percent={Math.round((progress.done / Math.max(progress.total, 1)) * 100)} size="small" /> : null}
                                {currentPlan?.value?.skipped.length ? (
                                    <details>
                                        <summary>
                                            {translateStudio("studioCopy.sfc50a99caae0")}
                                            {currentPlan.value.skipped.length}
                                            {translateStudio("library.picker.itemUnit")}
                                        </summary>
                                        <ul>
                                            {currentPlan.value.skipped.map((item) => (
                                                <li key={item}>{item}</li>
                                            ))}
                                        </ul>
                                    </details>
                                ) : null}
                                {result?.failed.length ? (
                                    <details open>
                                        <summary>
                                            {translateStudio("library.assets.batch.failed")}
                                            {result.failed.length}
                                            {translateStudio("library.picker.itemUnit")}
                                        </summary>
                                        <ul>
                                            {result.failed.map((item) => (
                                                <li key={item.label}>
                                                    {item.label}：{item.message}
                                                </li>
                                            ))}
                                        </ul>
                                    </details>
                                ) : null}
                            </div>
                        </>
                    ) : null}
                </div>
                <footer className="drama-composer-foot">
                    <span className="drama-composer-count">
                        {result
                            ? translateStudio("studioCopy.s011e33335080", { p0: result.succeeded, p1: result.failed.length ? translateStudio("studioCopy.s222a7bb37859", { p0: result.failed.length }) : "" })
                            : progress
                              ? translateStudio("studioCopy.s2f28bd329cd8", { p0: progress.done, p1: progress.total })
                              : ""}
                    </span>
                    <span className="flex-1" />
                    {result ? (
                        <Button type="primary" onClick={close}>
                            {translateStudio("studioCopy.sc0b3fbff51cc")}
                        </Button>
                    ) : (
                        <>
                            <Button disabled={importing} onClick={close}>
                                {translateStudio("studioCopy.s2cd0f3be8738")}
                            </Button>
                            <Button type="primary" loading={importing} disabled={!currentPlan?.value?.operations.length} onClick={() => void run()}>
                                {translateStudio("studioCopy.sbb8aa0ddaaf3")}
                            </Button>
                        </>
                    )}
                </footer>
            </div>
        </AppModal>
    );
}

/** 先检查媒体与导入目录，再交给浏览器流式下载；页面无法观察附件下载完成。 */
export function JianyingDraftModal({ open, projectId, episodeId, episodeLabel, onClose }: { open: boolean; projectId: string; episodeId: string; episodeLabel: string; onClose: () => void }) {
    const [root, setRoot] = useState(() => savedJianyingDraftRoot() || defaultJianyingDraftRoot());
    const [captions, setCaptions] = useState(true);
    const [preview, setPreview] = useState<JianyingDraftPreview | null>(null);
    const [checking, setChecking] = useState(false);
    const [requested, setRequested] = useState(false);
    const [error, setError] = useState("");
    const [allowIncomplete, setAllowIncomplete] = useState(false);
    const [allowStale, setAllowStale] = useState(false);
    const lock = useRef(false);
    const submitted = useRef(false);
    const request = useRef<AbortController | null>(null);
    const download = useRef<ReturnType<typeof exportDramaJianyingDraft> | null>(null);
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        setPreview(null);
        setRequested(false);
        setChecking(false);
        setError("");
        lock.current = false;
        submitted.current = false;
        return () => {
            alive.current = false;
            request.current?.abort();
            download.current?.stopObserving();
        };
    }, [projectId, episodeId, open]);
    const problem = jianyingDraftRootProblem(root);
    const invalidate = () => {
        submitted.current = false;
        setPreview(null);
        setRequested(false);
        setError("");
        setAllowIncomplete(false);
        setAllowStale(false);
    };
    const inspect = async () => {
        if (problem || lock.current) return;
        lock.current = true;
        setChecking(true);
        invalidate();
        download.current?.stopObserving();
        const controller = new AbortController();
        request.current?.abort();
        request.current = controller;
        try {
            const result = await previewDramaJianyingDraft(projectId, episodeId, { draftRoot: root.trim(), captions }, controller.signal);
            if (controller.signal.aborted || !alive.current) return;
            setRoot(result.draftRoot);
            setPreview(result);
        } catch (cause) {
            if (!controller.signal.aborted && alive.current) setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s5cf1ec5afcf9"));
        } finally {
            if (request.current === controller) {
                lock.current = false;
                if (alive.current) setChecking(false);
            }
        }
    };
    const canDownload = Boolean(preview?.availableSegments && (!preview.missingSegments || allowIncomplete) && (!preview.staleSegments || allowStale));
    const submit = () => {
        if (problem || !preview || !canDownload || submitted.current || lock.current) return;
        lock.current = true;
        submitted.current = true;
        setRequested(true);
        setError("");
        saveJianyingDraftRoot(root);
        const fail = (text: string) => {
            if (!alive.current) return;
            setError(text);
            setRequested(false);
            setPreview(null);
            lock.current = false;
            submitted.current = false;
        };
        try {
            download.current = exportDramaJianyingDraft(projectId, episodeId, { draftRoot: preview.draftRoot, captions, revision: preview.revision, allowIncomplete, allowStale }, fail);
        } catch (cause) {
            fail(cause instanceof Error ? cause.message : translateStudio("studioCopy.s8b04fc55ebc7"));
        } finally {
            lock.current = false;
        }
    };
    return (
        <AppModal open={open} onCancel={onClose} footer={null} title={null} closable={false} flush centered width="min(720px, calc(100vw - 32px))" rootClassName="drama-root" aria-label={translateStudio("studioCopy.s5f1161330523")}>
            <div className="drama-composer drama-transfer">
                <header className="drama-composer-head">
                    <div className="min-w-0">
                        <strong>
                            {translateStudio("studioCopy.sa0fc3582020f")}
                            {episodeLabel}
                        </strong>
                        <span>{translateStudio("studioCopy.sb8dda6849cc2")}</span>
                    </div>
                    <Button type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s3fd47edce45b")} onClick={onClose} />
                </header>
                <div className="drama-transfer-body thin-scrollbar">
                    <label className="drama-composer-field">
                        <span className="drama-composer-label">{translateStudio("studioCopy.sf519ac1292e9")}</span>
                        <Input
                            aria-label={translateStudio("studioCopy.sf519ac1292e9")}
                            value={root}
                            disabled={checking || requested}
                            onChange={(event) => {
                                setRoot(event.target.value);
                                invalidate();
                            }}
                            status={problem ? "warning" : undefined}
                            spellCheck={false}
                        />
                        <span className={problem ? "drama-transfer-problem" : "drama-transfer-note"}>{problem || translateStudio("studioCopy.s81e83a29bb6c")}</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            size="small"
                            disabled={checking || requested}
                            onClick={() => {
                                setRoot(defaultJianyingDraftRoot("windows"));
                                invalidate();
                            }}
                        >
                            {translateStudio("studioCopy.s7585ce2e25e9")}
                        </Button>
                        <Button
                            size="small"
                            disabled={checking || requested}
                            onClick={() => {
                                setRoot(defaultJianyingDraftRoot("macos"));
                                invalidate();
                            }}
                        >
                            {translateStudio("studioCopy.se0a83cd92dc3")}
                        </Button>
                    </div>
                    <div className="drama-transfer-options">
                        <Checkbox
                            checked={captions}
                            disabled={checking || requested}
                            onChange={(event) => {
                                setCaptions(event.target.checked);
                                invalidate();
                            }}
                        >
                            {translateStudio("studioCopy.sf2e59c81d738")}
                        </Checkbox>
                    </div>
                    {error ? (
                        <p className="drama-transfer-problem" role="alert">
                            {error}
                        </p>
                    ) : null}
                    {preview ? (
                        <div className="drama-transfer-plan" role="status">
                            <strong>
                                {translateStudio("studioCopy.s8eed02156c0e")}
                                {preview.availableSegments} / {preview.totalSegments}
                                {translateStudio("studioCopy.s5061056bb842")}
                                {(preview.durationMs / 1000).toFixed(1)}
                                {translateStudio("studioCopy.s9eb6d9e63f86")}
                                {formatBytes(preview.mediaBytes)}
                            </strong>
                            {!preview.availableSegments ? <p className="drama-transfer-problem">{translateStudio("studioCopy.s684390216aaa")}</p> : null}
                            {preview.warnings.length ? (
                                <ul>
                                    {preview.warnings.map((warning) => (
                                        <li key={warning}>{warning}</li>
                                    ))}
                                </ul>
                            ) : (
                                <p>{translateStudio("studioCopy.sc09354586d97")}</p>
                            )}
                            <details open={preview.missingSegments > 0 || preview.staleSegments > 0}>
                                <summary>{translateStudio("studioCopy.sf3bc976404bd")}</summary>
                                <ul>
                                    {preview.segments.map((segment) => (
                                        <li key={segment.index}>
                                            {translateStudio("studioCopy.saf50a0fe2a50")}
                                            {segment.index + 1}
                                            {translateStudio("studioCopy.s5061056bb842")}
                                            {segment.title}：
                                            {segment.included
                                                ? translateStudio("studioCopy.s2a1677dd8e45", {
                                                      p0: (segment.durationMs / 1000).toFixed(1),
                                                      p1: segment.stale ? translateStudio("studioCopy.sb9d286085117") : "",
                                                      p2: segment.durationEstimated ? translateStudio("studioCopy.s3f0ecf083045") : "",
                                                  })
                                                : segment.reason}
                                        </li>
                                    ))}
                                </ul>
                            </details>
                            <div className="drama-transfer-options">
                                {preview.missingSegments > 0 ? (
                                    <Checkbox checked={allowIncomplete} disabled={requested} onChange={(event) => setAllowIncomplete(event.target.checked)}>
                                        {translateStudio("studioCopy.sc925686d895a")}
                                        {preview.missingSegments}
                                        {translateStudio("studioCopy.s63e183608c26")}
                                    </Checkbox>
                                ) : null}
                                {preview.staleSegments > 0 ? (
                                    <Checkbox checked={allowStale} disabled={requested} onChange={(event) => setAllowStale(event.target.checked)}>
                                        {translateStudio("studioCopy.s5acb7d61688e")}
                                        {preview.staleSegments}
                                        {translateStudio("studioCopy.sa602a90f4bdb")}
                                    </Checkbox>
                                ) : null}
                            </div>
                        </div>
                    ) : null}
                    {requested ? (
                        <p className="drama-transfer-note" role="status">
                            {translateStudio("studioCopy.sb5ef0388b709")}
                        </p>
                    ) : null}
                    <ol className="drama-transfer-steps">
                        <li>{translateStudio("studioCopy.s32898cb2a94c")}</li>
                        <li>{translateStudio("studioCopy.s58b7c4d1ff35")}</li>
                        <li>{translateStudio("studioCopy.s433acc2aaba8")}</li>
                    </ol>
                </div>
                <footer className="drama-composer-foot">
                    <span className="flex-1" />
                    <Button onClick={onClose}>{requested ? translateStudio("studioCopy.s3fd47edce45b") : translateStudio("studioCopy.s2cd0f3be8738")}</Button>
                    {requested ? (
                        <Button onClick={() => void inspect()}>{translateStudio("studioCopy.s598ab189cf62")}</Button>
                    ) : preview ? (
                        <>
                            <Button onClick={() => void inspect()}>{translateStudio("studioCopy.sc25fb86b1e96")}</Button>
                            <Button type="primary" disabled={!canDownload} onClick={submit}>
                                {translateStudio("studioCopy.sc4834ca3b314")}
                            </Button>
                        </>
                    ) : (
                        <Button type="primary" loading={checking} disabled={Boolean(problem)} onClick={() => void inspect()}>
                            {translateStudio("studioCopy.s0dc0fd753511")}
                        </Button>
                    )}
                </footer>
            </div>
        </AppModal>
    );
}
