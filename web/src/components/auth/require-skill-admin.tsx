import { translate as translateStudio } from "@/i18n";
import type { ReactNode } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { WorkspaceForbiddenState } from "@/components/layout/workspace-state";
import { useSkillAdministrationAccess } from "@/lib/skill-access";

export function RequireSkillAdmin({ children }: { children: ReactNode }) {
    const allowed = useSkillAdministrationAccess();
    return <RequireAuth>{allowed ? children : <WorkspaceForbiddenState description={translateStudio("studioCopy.sb8176f0dbfc5")} />}</RequireAuth>;
}
