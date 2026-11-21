import { translate as translateStudio } from "@/i18n";
import { Button, Input } from "antd";
import { useEffect, useRef, useState } from "react";
import type { DramaModelChoice, DramaSegment } from "@/services/api/drama";
import { rewriteDramaVideoPrompt } from "@/services/drama-prompt-rewrite";
import { useEffectiveConfig } from "@/stores/use-config-store";

export function SegmentPromptRewrite({
    projectId,
    episodeId,
    segment,
    prompt,
    model,
    disabled,
    onApply,
}: {
    projectId: string;
    episodeId: string;
    segment: DramaSegment;
    prompt: string;
    model: DramaModelChoice;
    disabled: boolean;
    onApply: (prompt: string) => Promise<unknown>;
}) {
    const config = useEffectiveConfig();
    const [instruction, setInstruction] = useState("");
    const [candidate, setCandidate] = useState("");
    const [source, setSource] = useState("");
    const [busy, setBusy] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState("");
    const abortRef = useRef<AbortController | null>(null);
    const currentSource = JSON.stringify([prompt, segment.revision, segment.request]);
    const stale = Boolean(source && source !== currentSource);
    useEffect(() => () => abortRef.current?.abort(), []);

    const rewrite = async () => {
        const controller = new AbortController();
        abortRef.current = controller;
        setBusy(true);
        setError("");
        const baseline = currentSource;
        try {
            const next = await rewriteDramaVideoPrompt({ projectId, episodeId, segment, prompt: !stale && candidate ? candidate : prompt, instruction, model, config, signal: controller.signal });
            if (controller.signal.aborted) return;
            setCandidate(next);
            setSource(baseline);
        } catch (reason) {
            if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.sbc37de3f224a"));
        } finally {
            if (!controller.signal.aborted) setBusy(false);
        }
    };
    const apply = async () => {
        setApplying(true);
        setError("");
        try {
            await onApply(candidate);
            setCandidate("");
            setSource("");
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.sf42a1238b44a"));
        } finally {
            setApplying(false);
        }
    };
    return (
        <details className="mt-3 rounded-[var(--radius-md)] border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">{translateStudio("studioCopy.se424a17be8e5")}</summary>
            <div className="mt-3 flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">{translateStudio("studioCopy.sfecd51b1ffdb")}</p>
                <Input.TextArea
                    aria-label={translateStudio("studioCopy.scf6b34307b8d")}
                    value={instruction}
                    maxLength={2000}
                    rows={3}
                    disabled={busy || applying}
                    onChange={(event) => setInstruction(event.target.value)}
                    placeholder={translateStudio("studioCopy.s728a8be1adf7")}
                />
                {candidate ? <Input.TextArea aria-label={translateStudio("studioCopy.s7a15e824dfb4")} value={candidate} readOnly rows={8} /> : null}
                {stale ? (
                    <p role="status" className="text-sm text-muted-foreground">
                        {translateStudio("studioCopy.s5c0f7a49a92e")}
                    </p>
                ) : null}
                {error ? (
                    <p role="alert" className="text-sm text-destructive">
                        {error}
                    </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                    <Button loading={busy} disabled={disabled || applying || !prompt.trim() || !instruction.trim()} onClick={() => void rewrite()}>
                        {candidate && !stale ? translateStudio("studioCopy.se8f65c07aa4e") : translateStudio("studioCopy.s1ce35359bd27")}
                    </Button>
                    {candidate ? (
                        <>
                            <Button type="primary" loading={applying} disabled={disabled || busy || applying || stale} onClick={() => void apply()}>
                                {translateStudio("studioCopy.s3d014d756696")}
                            </Button>
                            <Button
                                disabled={busy || applying}
                                onClick={() => {
                                    setCandidate("");
                                    setSource("");
                                    setError("");
                                }}
                            >
                                {translateStudio("studioCopy.s287a54ae9d1a")}
                            </Button>
                        </>
                    ) : null}
                </div>
            </div>
        </details>
    );
}
