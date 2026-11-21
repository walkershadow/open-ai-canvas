import { skillDisplayText, studioDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { useUserStore } from "@/stores/use-user-store";
import { useSkillLibraryAccess } from "@/lib/skill-access";
import { App, Button } from "antd";
import { Check, Film, Landmark, LoaderCircle, Megaphone, Palette, Plus, Shapes, ShoppingBag, Users, Wrench, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { WorkspaceErrorState } from "@/components/layout/workspace-state";
import { AppModal } from "@/components/ui/product/app-modal";
import { cn } from "@/lib/utils";
import { installSkillRecommendations, listSkillRecommendations, type SkillRecommendationIndustry, type SkillRecommendationList } from "@/services/api/skills";

const INDUSTRY_ICONS: Record<string, LucideIcon> = { shapes: Shapes, film: Film, "shopping-bag": ShoppingBag, megaphone: Megaphone, landmark: Landmark, palette: Palette, users: Users, wrench: Wrench };

type SkillRecommendationsModalProps = {
    open: boolean;
    onClose: () => void;
    /** 本次实际新装的技能 ID；调用方据此刷新自己的技能列表。 */
    onInstalled?: (skillIds: string[]) => void;
};

/** 把新装结果合进推荐列表，避免每次安装后整表重读。 */
function markInstalled(list: SkillRecommendationList, installed: string[]): SkillRecommendationList {
    if (!installed.length) return list;
    const ids = new Set(installed);
    return {
        installedTotal: list.installedTotal + installed.length,
        industries: list.industries.map((industry) => {
            const skills = industry.skills.map((skill) => (ids.has(skill.skillId) ? { ...skill, isAdded: true } : skill));
            return { ...industry, skills, installedCount: skills.filter((skill) => skill.isAdded).length };
        }),
    };
}

/**
 * 按行业推荐内置技能。只在用户点击时安装；装好的技能默认允许 Agent 按任务自动选用，
 * 用户可在技能设置里改成只在点名或固定时使用。
 */
export function SkillRecommendationsModal(props: SkillRecommendationsModalProps) {
    const allowed = useSkillLibraryAccess();
    const userId = useUserStore((state) => state.user?.id);
    return allowed ? <AdminSkillRecommendationsModal key={userId} {...props} /> : null;
}

function AdminSkillRecommendationsModal({ open, onClose, onInstalled }: SkillRecommendationsModalProps) {
    const { message } = App.useApp();
    const [data, setData] = useState<SkillRecommendationList | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const [industryId, setIndustryId] = useState("");
    // 正在安装的目标：单个技能为 skillId，整组为 all:<industryId>；同一时间只允许一个安装请求。
    const [installing, setInstalling] = useState("");

    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        setLoading(true);
        setError("");
        listSkillRecommendations(controller.signal)
            .then((result) => {
                if (controller.signal.aborted) return;
                setData(result);
                setIndustryId((current) => (result.industries.some((industry) => industry.industryId === current) ? current : result.industries[0]?.industryId || ""));
            })
            .catch((cause) => {
                if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : translateStudio("studioCopy.s66a892067d69"));
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [open, reloadKey]);

    const industry = data?.industries.find((item) => item.industryId === industryId) || data?.industries[0];

    const install = async (target: SkillRecommendationIndustry, skillIds: string[]) => {
        if (installing) return;
        setInstalling(skillIds.length === 1 ? skillIds[0] : `all:${target.industryId}`);
        try {
            const result = await installSkillRecommendations(target.industryId, skillIds);
            setData((current) => (current ? markInstalled(current, result.installed) : current));
            if (result.installed.length) message.success(translateStudio("studioCopy.sb3ab70ad8076", { p0: result.installed.length }));
            else message.info(translateStudio("studioCopy.s2d3834feacb8"));
            onInstalled?.(result.installed);
        } catch (cause) {
            message.error(cause instanceof Error ? cause.message : translateStudio("studioCopy.s6a820ff160ee"));
        } finally {
            setInstalling("");
        }
    };

    const pendingIds = industry ? industry.skills.filter((skill) => !skill.isAdded).map((skill) => skill.skillId) : [];

    return (
        <AppModal open={open} width={760} title={translateStudio("studioCopy.scbad44a6203e")} className="library-modal skill-recommendations-modal" footer={null} onCancel={onClose} mask={{ closable: !installing }}>
            <p className="mb-4 text-sm leading-6 text-foreground/55">{translateStudio("studioCopy.s7a1ff2f6940a")}</p>
            {loading && !data ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status">
                    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    {translateStudio("studioCopy.sfc9193ebe12f")}
                </div>
            ) : null}
            {error && !data ? <WorkspaceErrorState compact title={translateStudio("studioCopy.s66a892067d69")} description={error} onRetry={() => setReloadKey((value) => value + 1)} /> : null}
            {data && !data.industries.length ? <p className="py-12 text-center text-sm text-muted-foreground">{translateStudio("studioCopy.sdca3c34a394d")}</p> : null}
            {data && industry ? (
                <div className="flex min-w-0 flex-col gap-4">
                    <div className="flex flex-wrap gap-2" role="group" aria-label={translateStudio("studioCopy.s7d9d7d90fb88")}>
                        {data.industries.map((item) => {
                            const Icon = INDUSTRY_ICONS[item.icon] || Shapes;
                            const active = item.industryId === industry.industryId;
                            return (
                                <button
                                    key={item.industryId}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setIndustryId(item.industryId)}
                                    className={cn(
                                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        active ? "border-foreground/40 bg-surface-hover text-foreground" : "border-border text-foreground/65 hover:bg-surface-hover",
                                    )}
                                >
                                    <Icon className="size-4" aria-hidden="true" />
                                    {studioDisplayText(item.name)}
                                    <span className="text-xs text-muted-foreground">
                                        {item.installedCount}/{item.skills.length}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <p className="min-w-0 flex-1 text-sm leading-6 text-foreground/65">{studioDisplayText(industry.description)}</p>
                        <Button type="primary" icon={<Plus className="size-4" />} disabled={!pendingIds.length || Boolean(installing)} loading={installing === `all:${industry.industryId}`} onClick={() => void install(industry, [])}>
                            {pendingIds.length ? translateStudio("studioCopy.sf80a45557267", { p0: pendingIds.length }) : translateStudio("studioCopy.s928b18df84a1")}
                        </Button>
                    </div>
                    <ul className="thin-scrollbar max-h-[52vh] space-y-2 overflow-y-auto pr-1" aria-label={translateStudio("studioCopy.s3d313a850255", { p0: studioDisplayText(industry.name) })}>
                        {industry.skills.map((skill) => (
                            <li key={skill.skillId} className="flex min-w-0 items-start gap-3 rounded-xl border border-border px-4 py-3">
                                <div className="min-w-0 flex-1">
                                    <div className="text-sm font-medium [overflow-wrap:anywhere]">{skillDisplayText(skill)}</div>
                                    <p className="mt-1 text-xs leading-5 text-foreground/65">{studioDisplayText(skill.reason)}</p>
                                    {skillDisplayText(skill, "description") ? (
                                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]" title={skillDisplayText(skill, "description")}>
                                            {skillDisplayText(skill, "description")}
                                        </p>
                                    ) : null}
                                </div>
                                {skill.isAdded ? (
                                    <span className="inline-flex shrink-0 items-center gap-1 py-1 text-xs text-muted-foreground">
                                        <Check className="size-3.5" aria-hidden="true" />
                                        {translateStudio("studioCopy.sa8b6c39dcabf")}
                                    </span>
                                ) : (
                                    <Button
                                        size="small"
                                        icon={<Plus className="size-3.5" />}
                                        disabled={Boolean(installing)}
                                        loading={installing === skill.skillId}
                                        onClick={() => void install(industry, [skill.skillId])}
                                        aria-label={translateStudio("studioCopy.s728fdc16be77", { p0: skillDisplayText(skill) })}
                                    >
                                        {translateStudio("studioCopy.se8f88f51ccb0")}
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                    <p className="text-xs leading-5 text-muted-foreground">{translateStudio("studioCopy.s9974f2883e46")}</p>
                </div>
            ) : null}
        </AppModal>
    );
}
