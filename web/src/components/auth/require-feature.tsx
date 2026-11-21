import { translate as translateStudio } from "@/i18n";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "antd";
import { useNavigate } from "react-router";

import { WorkspacePage } from "@/components/layout/workspace-page";
import { WorkspaceErrorState, WorkspaceLoadingState, WorkspaceState } from "@/components/layout/workspace-state";
import { refreshFeatureAvailability } from "@/lib/user-session";
import { useUserStore } from "@/stores/use-user-store";

type FeatureKey = "shortDramaEnabled" | "taskCenterEnabled" | "creditsEnabled" | "teamsEnabled" | "frontendModelsEnabled" | "pluginCenterEnabled" | "imageWorkbenchEnabled" | "videoWorkbenchEnabled";

const featureNames: Record<FeatureKey, string> = {
    shortDramaEnabled: translateStudio("studioCopy.s91addf293c52"),
    taskCenterEnabled: translateStudio("studioCopy.s00b514c36a6c"),
    creditsEnabled: translateStudio("studioCopy.s62a7cd028180"),
    teamsEnabled: translateStudio("studioCopy.s2714df648cbd"),
    frontendModelsEnabled: translateStudio("studioCopy.sc318ba80288d"),
    pluginCenterEnabled: translateStudio("studioCopy.sb1e1262a1205"),
    imageWorkbenchEnabled: translateStudio("studioCopy.s79f2577b0e0a"),
    videoWorkbenchEnabled: translateStudio("studioCopy.sc20f7618d330"),
};

export function RequireFeature({ feature, children }: { feature: FeatureKey; children: ReactNode }) {
    const navigate = useNavigate();
    const user = useUserStore((state) => state.user);
    const features = useUserStore((state) => state.features);
    const [checking, setChecking] = useState(() => !useUserStore.getState().features[feature]);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        setError("");
        refreshFeatureAvailability()
            .catch((reason) => {
                if (!cancelled) setError(reason instanceof Error ? reason.message : translateStudio("studioCopy.scfec137da762"));
            })
            .finally(() => {
                if (!cancelled) setChecking(false);
            });
        return () => {
            cancelled = true;
        };
    }, [feature, user?.id]);

    if (checking)
        return (
            <WorkspacePage>
                <WorkspaceLoadingState label={translateStudio("studioCopy.s54c0e0e71394")} detail={featureNames[feature]} rows={3} />
            </WorkspacePage>
        );
    if (error)
        return (
            <WorkspacePage>
                <WorkspaceErrorState title={translateStudio("studioCopy.s66fe1bd56744")} description={error} actionLabel={translateStudio("studioCopy.s11a2bc4882b0")} onRetry={() => navigate("/", { replace: true })} />
            </WorkspacePage>
        );
    if (!features[feature]) {
        // 管理员页面返回到管理后台首页，用户页面返回到创作台
        const isAdminFeature = feature === "frontendModelsEnabled";
        const backPath = isAdminFeature ? "/admin" : "/";
        const backLabel = isAdminFeature ? translateStudio("studioCopy.scc11b6991e28") : translateStudio("studioCopy.s11a2bc4882b0");

        return (
            <WorkspacePage>
                <WorkspaceState
                    kind="forbidden"
                    icon="settings"
                    title={translateStudio("studioCopy.scaf563261091", { p0: featureNames[feature] })}
                    description={translateStudio("studioCopy.sb24a4b5ea281")}
                    action={
                        <Button type="primary" onClick={() => navigate(backPath, { replace: true })}>
                            {backLabel}
                        </Button>
                    }
                />
            </WorkspacePage>
        );
    }
    return children;
}
