import { translate as translateStudio } from "@/i18n";
import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "antd";
import { Navigate, useNavigate, useParams } from "react-router";

import { WorkspaceErrorState, WorkspaceForbiddenState, WorkspaceLoadingState } from "@/components/layout/workspace-state";
import { getSkill } from "@/services/api/skills";
import { useUserStore } from "@/stores/use-user-store";

const AuthorWorkbench = lazy(() => import("./workbench"));

/** 权限确认前只加载技能元信息；普通详情浏览不下载文件 IDE。写权限仍由服务端校验。 */
export default function SkillWorkbenchRoute() {
    const { skillId = "" } = useParams();
    const navigate = useNavigate();
    const user = useUserStore((state) => state.user);
    const detail = useQuery({ queryKey: ["skill-author-access", user?.id, skillId], queryFn: () => getSkill(skillId), enabled: Boolean(user?.id && skillId), staleTime: 0 });
    if (detail.isPending) return <WorkspaceLoadingState label={translateStudio("studioCopy.s8a5489732128")} />;
    if (detail.isError) return <WorkspaceErrorState description={detail.error.message} onRetry={() => void detail.refetch()} />;
    if (user?.role === "admin" && !detail.data.skill.isOwner) return <Navigate to={`/admin/skills/${encodeURIComponent(skillId)}/edit`} replace />;
    if (!detail.data.skill.isOwner) return <WorkspaceForbiddenState description={translateStudio("studioCopy.see03ea2b871f")} action={<Button onClick={() => navigate("/skills")}>{translateStudio("studioCopy.s8bf997158c7a")}</Button>} />;
    return (
        <Suspense fallback={<WorkspaceLoadingState label={translateStudio("studioCopy.sa545b87928c1")} />}>
            <AuthorWorkbench />
        </Suspense>
    );
}
