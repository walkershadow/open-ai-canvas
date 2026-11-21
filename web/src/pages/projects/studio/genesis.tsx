import { translate as translateStudio } from "@/i18n";
import { CheckCircle2, Circle, Loader2, PauseCircle } from "lucide-react";

import type { DramaSummary } from "@/services/api/drama";

import { formatCount } from "../drama-shared";

/** 全剧第一集出现前的状态：让用户知道流水线在做什么，而不是面对空白页。 */
export function StudioGenesis({ summary }: { summary: DramaSummary }) {
    const { production } = summary;
    const bibleDone = production.stage !== "bible";
    const paused = production.status !== "running";
    const steps = [
        { label: translateStudio("studioCopy.sf61a9c0edea3", { p0: formatCount(production.chapterCount), p1: formatCount(production.wordCount) }), done: true },
        { label: translateStudio("studioCopy.sf2e355c66b96"), done: bibleDone, active: !bibleDone },
        { label: translateStudio("studioCopy.s45085ff21662"), done: summary.episodes.length > 0, active: bibleDone && !summary.episodes.length },
        { label: translateStudio("studioCopy.s60b94a951fc6"), done: false, active: false },
    ];
    return (
        <div className="drama-genesis">
            <div className="drama-genesis-card">
                {paused ? <PauseCircle className="mx-auto mb-5 size-16 text-[var(--status-warning)]" /> : <div className="drama-genesis-orb" aria-hidden />}
                <h2>{paused ? (production.status === "draft" ? translateStudio("studioCopy.sccd9d080dbf4") : translateStudio("studioCopy.s2719c5ce5ad4")) : translateStudio("studioCopy.s1aeebd9dc5f0")}</h2>
                <p>
                    {paused
                        ? translateStudio("studioCopy.sb3b58e7e0e87", {
                              p0: production.pauseReason || translateStudio("studioCopy.s94ff7c670f53"),
                              p1: production.status === "draft" ? translateStudio("studioCopy.sf83f64d120f7") : translateStudio("studioCopy.s435090558c77"),
                          })
                        : translateStudio("studioCopy.s249e03a18c07")}
                </p>
                <div className="drama-genesis-steps">
                    {steps.map((step) => (
                        <div key={step.label} className={`drama-genesis-step ${step.done ? "is-done" : step.active && !paused ? "is-active" : ""}`}>
                            {step.done ? <CheckCircle2 className="size-4 text-[var(--status-success)]" /> : step.active && !paused ? <Loader2 className="size-4 animate-spin text-[var(--workspace-accent)]" /> : <Circle className="size-4 opacity-35" />}
                            {step.label}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
