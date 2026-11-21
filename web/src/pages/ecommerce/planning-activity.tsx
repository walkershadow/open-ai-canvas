import { translate as translateStudio } from "@/i18n";
import { Check, LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import type { GenerationTask } from "@/services/api/task-center";
import "./planning-activity.css";

export function PlanningActivity({ task, references, count, automaticScreens = false }: { task?: GenerationTask; references: number; count: number; automaticScreens?: boolean }) {
    const [openedAt] = useState(Date.now);
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    const started = Date.parse(task?.startedAt || task?.createdAt || "") || openedAt;
    const seconds = Math.max(0, Math.floor((now - started) / 1000));
    const status = !task
        ? translateStudio("studioCopy.s7de1e22a8f22")
        : task.status === "queued"
          ? translateStudio("studioCopy.s2f58c724c952")
          : task.status === "succeeded"
            ? translateStudio("studioCopy.scfca40970f96")
            : translateStudio("studioCopy.sb082c3926038");
    return (
        <section className="commerce-planning-activity" aria-label={translateStudio("studioCopy.sbf0af2f8154b")} aria-busy="true" role="status">
            <div className="commerce-planning-emblem" aria-hidden="true">
                <span />
                <Sparkles size={24} strokeWidth={1.5} />
            </div>
            <div className="commerce-planning-title">
                <strong>{status}</strong>
                <span>{seconds >= 60 ? translateStudio("studioCopy.s39539ee6f827", { p0: Math.floor(seconds / 60), p1: seconds % 60 }) : translateStudio("studioCopy.s6b820b047c58", { p0: seconds })}</span>
            </div>
            <p>{translateStudio("studioCopy.se063b9da603f")}</p>
            <ol>
                <li>
                    <Check size={14} />
                    <div>
                        <strong>{translateStudio("studioCopy.s1d987f20c7e2")}</strong>
                        <small>
                            {references} {translateStudio("studioCopy.s109abbb35c38")} {automaticScreens ? translateStudio("studioCopy.s01ae5ef9fdf4") : translateStudio("studioCopy.s1684e9d93c5d", { p0: count })}
                        </small>
                    </div>
                </li>
                <li>
                    <LoaderCircle className="commerce-planning-spin" size={14} />
                    <div>
                        <strong>{task?.status === "succeeded" ? translateStudio("studioCopy.sc5c01941fb9f") : translateStudio("studioCopy.s397a1ef934a4")}</strong>
                        <small>{task?.status === "queued" ? translateStudio("studioCopy.sa660de96e5ec") : task?.textDraft ? translateStudio("studioCopy.s1cbc13657c71", { p0: task.textDraft.length }) : translateStudio("studioCopy.s57162bc0455d")}</small>
                    </div>
                </li>
                <li className="is-pending">
                    <span className="commerce-planning-dot" />
                    <div>
                        <strong>{translateStudio("studioCopy.s9f83846dee07")}</strong>
                        <small>{translateStudio("studioCopy.sfea53f35a765")}</small>
                    </div>
                </li>
            </ol>
            <small className="commerce-planning-footnote">{translateStudio("studioCopy.saef794f61676")}</small>
        </section>
    );
}
