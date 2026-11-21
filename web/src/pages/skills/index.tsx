import { skillDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { CollectionToolbar } from "@/components/layout/collection-toolbar";
import { AppModal } from "@/components/ui/product/app-modal";
import { App, Button, Dropdown, Input } from "antd";
import { ListSearchInput } from "@/components/ui/base/list-search-input";
import { Tooltip } from "@/components/ui/base/tooltip";

import {
    Boxes,
    Check,
    ChevronDown,
    ChevronRight,
    Clapperboard,
    FolderInput,
    FolderPlus,
    Globe2,
    Heart,
    Library,
    LoaderCircle,
    Lock,
    Megaphone,
    MoreHorizontal,
    Palette,
    Pencil,
    Plus,
    Puzzle,
    ShoppingBag,
    Sparkles,
    Trash2,
    UserRound,
    Users,
    Info,
    LayoutGrid,
    Store,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { PageHeader, PaginationBar, WorkspacePage } from "@/components/layout/workspace-page";
import { WorkspaceErrorState, WorkspaceState } from "@/components/layout/workspace-state";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import { fallbackSkillCategories, formatSkillCount, skillAccent, skillCategoryLabel, skillGlyph } from "@/pages/skills/skill-catalog";
import { SkillDetailModal } from "@/pages/skills/skill-detail-drawer";
import { SkillEditorDrawer } from "@/pages/skills/skill-editor-drawer";
import { SkillInstallModal } from "@/pages/skills/skill-install-modal";
import {
    addSkill,
    createSkillLibraryCategory,
    deleteSkill,
    deleteSkillLibraryCategory,
    getSkill,
    likeSkill,
    listSkillLibraryCategories,
    listSkills,
    removeSkill,
    setSkillLibraryCategory,
    syncSkill,
    unlikeSkill,
    type Skill,
    type SkillCategory,
    type SkillLibraryCategory,
    type SkillLibraryCategoryList,
    type SkillScope,
    type SkillSort,
} from "@/services/api/skills";
import { useSkillAdministrationAccess } from "@/lib/skill-access";
import { Select } from "@/components/ui/base/select";
import { useSkillCuration, curationQuery, curationIcon, effectiveCurationRoot } from "@/components/skills/skill-curation-browser";
import { SkillRecommendationsModal } from "@/components/skills/skill-recommendations-modal";

const scopeOptions: { label: string; value: SkillScope; icon: LucideIcon }[] = [
    { label: translateStudio("studioCopy.sc599990d6fb9"), value: "public", icon: Store },
    { label: translateStudio("studioCopy.sccf030268728"), value: "mine", icon: Library },
    { label: translateStudio("library.ark.scope.owned"), value: "created", icon: UserRound },
    { label: translateStudio("studioCopy.s9385bfefca58"), value: "favorites", icon: Heart },
];

/* 分类图标映射：左侧导航里的分类图标，未知分类回退 Boxes。 */
const categoryIcons: Record<string, LucideIcon> = {
    drama: Clapperboard,
    ecommerce: ShoppingBag,
    creative: Palette,
    social: Megaphone,
    others: Puzzle,
};
const categoryIconOf = (value: string) => categoryIcons[value] ?? Boxes;

const sortOptions: { label: string; value: SkillSort }[] = [
    { label: translateStudio("studioCopy.s1fb24a8293c7"), value: "popular" },
    { label: translateStudio("studioCopy.sb33f2e6617ec"), value: "new" },
    { label: translateStudio("studioCopy.sb067526e73e5"), value: "updated" },
];

/**
 * 技能库：左侧一条导航（范围 → 当前范围下的分类），右侧是结果标题、搜索排序和卡片网格。
 * 范围切换会清空分类筛选，避免切到「我的技能」后仍带着广场分类这类看不见的过滤条件。
 */
export default function SkillsPage() {
    const { curation, error: curationError, retry: retryCuration } = useSkillCuration();
    const [platformCategory, setPlatformCategory] = useState("");
    const { message, modal } = App.useApp();
    const navigate = useNavigate();
    const [scope, setScope] = useState<SkillScope>("public");
    const [sort, setSort] = useState<SkillSort>("popular");
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebouncedValue(search, 250);
    const [tag, setTag] = useState("all");
    useEffect(() => {
        if (curation?.enabled) setTag("all");
    }, [curation?.enabled]);
    const [libraryCategoryId, setLibraryCategoryId] = useState("all");
    const [libraryCategoryList, setLibraryCategoryList] = useState<SkillLibraryCategoryList | null>(null);
    const [libraryCategoryError, setLibraryCategoryError] = useState("");
    const [categoryEditorOpen, setCategoryEditorOpen] = useState(false);
    const [categoryName, setCategoryName] = useState("");
    const [categoryScope, setCategoryScope] = useState<"personal" | "platform">("personal");
    const [categorySaving, setCategorySaving] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [skills, setSkills] = useState<Skill[]>([]);
    const [categories, setCategories] = useState<SkillCategory[]>(fallbackSkillCategories);
    const [total, setTotal] = useState(0);
    const [scopeCounts, setScopeCounts] = useState<Partial<Record<SkillScope, number>>>({});
    const [countsKey, setCountsKey] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const [activeSkill, setActiveSkill] = useState<Skill | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [mutatingID, setMutatingID] = useState("");
    const [editorOpen, setEditorOpen] = useState(false);
    const [installOpen, setInstallOpen] = useState(false);
    const [recommendationsOpen, setRecommendationsOpen] = useState(false);
    const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
    const isAdmin = useSkillAdministrationAccess();
    const isLibraryScope = scope === "mine" || scope === "created";
    const libraryCategoryScope = scope === "created" ? "created" : "mine";

    const reload = useCallback(() => setReloadKey((value) => value + 1), []);
    const refreshCounts = useCallback(() => setCountsKey((value) => value + 1), []);
    const selectScope = (next: SkillScope) => {
        setScope(next);
        setTag("all");
        setPlatformCategory("");
        setLibraryCategoryId("all");
        setPage(1);
    };
    const selectMarketplaceCategory = (categoryId: string, nextPlatformCategory = "") => {
        setTag(categoryId);
        setPlatformCategory(nextPlatformCategory);
        setPage(1);
    };
    const selectLibraryCategory = (categoryId: string) => {
        setLibraryCategoryId(categoryId);
        setPage(1);
    };

    /* 平台策展分类失效（被停用或策展关闭）时回到「全部」，原先由下拉选择器承担的校验移到这里。 */
    useEffect(() => {
        if (!platformCategory) return;
        const valid = platformCategory === "__uncategorized__" || (platformCategory.startsWith("root:") ? curation?.roots?.some((root) => root.id === platformCategory.slice(5)) : curation?.categories.some((item) => item.id === platformCategory));
        if (!curation?.enabled || !valid) {
            setPlatformCategory("");
            setPage(1);
        }
    }, [curation, platformCategory]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setLoadError("");
        const libraryFilter = isLibraryScope ? (libraryCategoryId === "__uncategorized__" ? { libraryUncategorized: true } : libraryCategoryId !== "all" ? { libraryCategoryId } : {}) : {};
        listSkills({ page, pageSize, scope, sort, search: debouncedSearch || undefined, tag: !isLibraryScope && tag !== "all" ? tag : undefined, ...libraryFilter, ...(isLibraryScope ? {} : curationQuery(curation, platformCategory)) })
            .then((result) => {
                if (cancelled) return;
                setSkills(result.skills);
                setTotal(result.totalCount);
                if (result.categories.length) {
                    const builtinLabels: Record<string, string> = { drama: "短剧影视", ecommerce: "电商营销", creative: "创意设计", social: "社媒内容", others: "其他" };
                    setCategories(result.categories.map((category) => (category.label === builtinLabels[category.value] ? { ...category, label: skillCategoryLabel(category.value) } : category)));
                }
            })
            .catch((error) => {
                if (cancelled) return;
                setSkills([]);
                setTotal(0);
                setLoadError(error instanceof Error ? error.message : translateStudio("studioCopy.s99a81fb01d40"));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [debouncedSearch, isLibraryScope, libraryCategoryId, page, pageSize, reloadKey, scope, sort, tag, curation, platformCategory]);

    /* 范围计数：每个范围只取 1 条记录读 totalCount，与当前搜索/分类无关，写操作后刷新。 */
    useEffect(() => {
        let cancelled = false;
        void Promise.allSettled(scopeOptions.map((option) => listSkills({ scope: option.value, page: 1, pageSize: 1 }))).then((results) => {
            if (cancelled) return;
            const next: Partial<Record<SkillScope, number>> = {};
            results.forEach((result, index) => {
                if (result.status === "fulfilled") next[scopeOptions[index].value] = result.value.totalCount;
            });
            setScopeCounts(next);
        });
        return () => {
            cancelled = true;
        };
    }, [reloadKey, countsKey]);

    useEffect(() => {
        let cancelled = false;
        setLibraryCategoryError("");
        listSkillLibraryCategories(libraryCategoryScope)
            .then((result) => {
                if (!cancelled) setLibraryCategoryList(result);
            })
            .catch((error) => {
                if (!cancelled) {
                    setLibraryCategoryList(null);
                    setLibraryCategoryError(error instanceof Error ? error.message : translateStudio("studioCopy.sf3bd46f8e1cc"));
                }
            });
        return () => {
            cancelled = true;
        };
    }, [libraryCategoryScope, reloadKey]);

    const curationRoots = curation?.enabled ? (curation.roots || []).filter((root) => root.enabled !== false) : [];
    const browseCategories: (SkillCategory & { iconKey?: string })[] = curation?.enabled ? curationRoots.map((root) => ({ value: root.id, label: root.name, iconKey: root.iconKey })) : categories;
    const activeCurationCategory = curation?.enabled && platformCategory && !platformCategory.startsWith("root:") && platformCategory !== "__uncategorized__" ? curation.categories.find((item) => item.id === platformCategory) : undefined;
    const activeCurationRootId = platformCategory.startsWith("root:") ? platformCategory.slice(5) : activeCurationCategory?.rootTag || "";
    const libraryCategories = libraryCategoryList?.categories ?? [];
    const scopeLabel = scopeOptions.find((option) => option.value === scope)?.label || translateStudio("nav.sidebar.skills");
    const viewLabel = isLibraryScope
        ? libraryCategoryId === "all"
            ? scopeLabel
            : libraryCategoryId === "__uncategorized__"
              ? translateStudio("studioCopy.s54b89f901274")
              : libraryCategories.find((category) => category.id === libraryCategoryId)?.name || translateStudio("studioCopy.s515559957fd3")
        : curation?.enabled && platformCategory
          ? platformCategory === "__uncategorized__"
              ? translateStudio("library.skills.curation.uncategorized")
              : [curationRoots.find((root) => root.id === activeCurationRootId)?.name, activeCurationCategory?.name].filter(Boolean).join(" / ") || translateStudio("studioCopy.s515559957fd3")
          : tag !== "all"
            ? skillCategoryLabel(tag, categories)
            : scopeLabel;
    const categoryFiltered = isLibraryScope ? libraryCategoryId !== "all" : Boolean(platformCategory) || tag !== "all";
    const filtersActive = Boolean(search || categoryFiltered || sort !== "popular");
    const resetFilters = useCallback(() => {
        setSearch("");
        setTag("all");
        setPlatformCategory("");
        setLibraryCategoryId("all");
        setSort("popular");
        setPage(1);
    }, []);

    const openSkill = async (skill: Skill) => {
        setActiveSkill(skill);
        setDetailLoading(true);
        try {
            const result = await getSkill(skill.skillId);
            setActiveSkill(result.skill);
            patchSkill(result.skill);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sbc951ef0fe69"));
            setActiveSkill(null);
        } finally {
            setDetailLoading(false);
        }
    };

    const openEditor = async (skill?: Skill) => {
        if (!isAdmin) return;
        if (!skill) {
            setEditingSkill(null);
            setEditorOpen(true);
            return;
        }
        try {
            const result = skill.instruction ? { skill } : await getSkill(skill.skillId);
            setActiveSkill(null);
            setEditingSkill(result.skill);
            setEditorOpen(true);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s86abb018579b"));
        }
    };

    const openWorkbench = (skill: Skill) => {
        if (!isAdmin || !skill.isOwner) return;
        setActiveSkill(null);
        navigate(`/skills/${encodeURIComponent(skill.skillId)}/edit`);
    };

    const patchSkill = (next: Skill) => {
        setSkills((items) => items.map((item) => (item.skillId === next.skillId ? { ...item, ...next, instruction: next.instruction || item.instruction } : item)));
        setActiveSkill((current) => (current?.skillId === next.skillId ? { ...current, ...next, instruction: next.instruction || current.instruction } : current));
    };

    const toggleAdded = async (skill: Skill) => {
        if (skill.isOwner) return;
        setMutatingID(skill.skillId);
        try {
            const result = skill.isAdded ? await removeSkill(skill.skillId) : await addSkill(skill.skillId);
            patchSkill(result.skill);
            message.success(result.skill.isAdded ? translateStudio("studioCopy.s1dad65ca1d3c") : translateStudio("studioCopy.sb1630469ac3b"));
            if (scope === "mine") reload();
            else refreshCounts();
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sf0d7637d8af2"));
        } finally {
            setMutatingID("");
        }
    };

    const toggleLiked = async (skill: Skill) => {
        setMutatingID(skill.skillId);
        try {
            const result = skill.isLike ? await unlikeSkill(skill.skillId) : await likeSkill(skill.skillId);
            patchSkill(result.skill);
            message.success(result.skill.isLike ? translateStudio("studioCopy.s471dd4d7f869") : translateStudio("studioCopy.s7fa7b63b0ee1"));
            if (scope === "favorites" && !result.skill.isLike) reload();
            else refreshCounts();
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s28d8eba510b2"));
        } finally {
            setMutatingID("");
        }
    };

    const synchronizeSkill = async (skill: Skill) => {
        if (!isAdmin) return;
        setMutatingID(skill.skillId);
        try {
            const result = await syncSkill(skill.skillId);
            patchSkill(result.skill);
            message.success(result.skill.versionId === skill.versionId ? translateStudio("studioCopy.sbc310480b4ce") : translateStudio("studioCopy.sc5fdc8836c50"));
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s1528893ea919"));
        } finally {
            setMutatingID("");
        }
    };

    const confirmDelete = (skill: Skill) => {
        if (!isAdmin) return;
        modal.confirm({
            title: translateStudio("studioCopy.sc06f17a9467c", { p0: skillDisplayText(skill) }),
            content: translateStudio("studioCopy.s4fd43a06365e"),
            okText: translateStudio("studioCopy.s615d1b33ea06"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            onOk: async () => {
                try {
                    await deleteSkill(skill.skillId);
                    setActiveSkill(null);
                    message.success(translateStudio("studioCopy.sf54ab26e3042"));
                    reload();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s8bc1e089e0dc"));
                    throw error;
                }
            },
        });
    };

    const saveLibraryCategory = async () => {
        const name = categoryName.trim();
        if (!name) {
            message.error(translateStudio("studioCopy.sd54cfa66cede"));
            return;
        }
        setCategorySaving(true);
        try {
            await createSkillLibraryCategory({ name, scope: isAdmin ? categoryScope : "personal" });
            message.success(translateStudio("studioCopy.s52fefc5611d3"));
            setCategoryEditorOpen(false);
            setCategoryName("");
            setLibraryCategoryId("all");
            setPage(1);
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s992179d78391"));
        } finally {
            setCategorySaving(false);
        }
    };

    const confirmDeleteLibraryCategory = (category: SkillLibraryCategory) => {
        modal.confirm({
            title: translateStudio("studioCopy.sc9afb00502b1", { p0: category.name }),
            content: translateStudio("studioCopy.s3e8fe38f8c25"),
            okText: translateStudio("studioCopy.se6bd4829e152"),
            okButtonProps: { danger: true },
            cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
            onOk: async () => {
                try {
                    await deleteSkillLibraryCategory(category.id);
                    if (libraryCategoryId === category.id) setLibraryCategoryId("all");
                    message.success(translateStudio("studioCopy.s4d8fecf73019"));
                    reload();
                } catch (error) {
                    message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s6ebe51dc3c96"));
                    throw error;
                }
            },
        });
    };

    const assignLibraryCategory = async (skill: Skill, categoryId: string) => {
        setMutatingID(skill.skillId);
        try {
            const result = await setSkillLibraryCategory(skill.skillId, categoryId);
            patchSkill(result.skill);
            message.success(categoryId ? translateStudio("studioCopy.se21752f6bbfc") : translateStudio("studioCopy.s5a44ab004d91"));
            reload();
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s263dd00c6cf9"));
        } finally {
            setMutatingID("");
        }
    };

    const openCategoryEditor = () => {
        setCategoryName("");
        setCategoryScope("personal");
        setCategoryEditorOpen(true);
    };

    const renderSkillCard = (skill: Skill) => {
        const rootId = curation?.enabled ? effectiveCurationRoot(skill, curation) : "";
        const rootLabel = rootId ? curationRoots.find((root) => root.id === rootId)?.name : undefined;
        return (
            <SkillCard
                key={skill.skillId}
                skill={skill}
                accentKey={rootId && rootId !== "__unassigned__" ? rootId : skill.tag}
                categoryLabel={!isLibraryScope && !categoryFiltered ? rootLabel || skillCategoryLabel(skill.tag, categories) : undefined}
                libraryCategories={libraryCategories}
                canCategorize={isLibraryScope}
                canManage={isAdmin && skill.isOwner}
                loading={mutatingID === skill.skillId}
                onOpen={() => void openSkill(skill)}
                onAdd={() => void toggleAdded(skill)}
                onLike={() => void toggleLiked(skill)}
                onEdit={() => void openEditor(skill)}
                onOpenWorkbench={() => openWorkbench(skill)}
                onDelete={() => confirmDelete(skill)}
                onSetLibraryCategory={(categoryId) => void assignLibraryCategory(skill, categoryId)}
            />
        );
    };

    const skillContent =
        loading && !skills.length ? (
            <SkillSkeleton />
        ) : loadError ? (
            <WorkspaceErrorState compact description={loadError} onRetry={reload} />
        ) : skills.length ? (
            <div className={cn("skill-tile-grid", loading && "is-refreshing")} aria-busy={loading}>
                {skills.map(renderSkillCard)}
            </div>
        ) : (
            <WorkspaceState
                compact
                className="min-h-[188px]"
                icon="skills"
                title={
                    filtersActive
                        ? search.trim()
                            ? translateStudio("studioCopy.s2ed970c73ff2", { p0: search.trim() })
                            : translateStudio("studioCopy.s60c4e5e46c53")
                        : scope === "created"
                          ? translateStudio("studioCopy.s643f0857aeb2")
                          : scope === "public"
                            ? translateStudio("studioCopy.s6832d8b6d716")
                            : translateStudio("studioCopy.s46e7128404a7")
                }
                description={
                    filtersActive
                        ? translateStudio("studioCopy.s117885c488e5")
                        : scope === "favorites"
                          ? translateStudio("studioCopy.s8a4925239bb2")
                          : scope === "mine"
                            ? translateStudio("studioCopy.sf34bf08fdf28")
                            : isAdmin
                              ? translateStudio("studioCopy.s03414c35062b")
                              : translateStudio("studioCopy.s40e088261804")
                }
                action={
                    filtersActive ? (
                        <Button onClick={resetFilters}>{translateStudio("studioCopy.s657d9cbf45ec")}</Button>
                    ) : scope === "mine" ? (
                        <Button onClick={() => selectScope("public")}>{translateStudio("studioCopy.s518a79a7a4e1")}</Button>
                    ) : isAdmin && (scope === "created" || scope === "public") ? (
                        <Button type="primary" icon={<Plus className="size-4" />} onClick={() => setInstallOpen(true)}>
                            {translateStudio("studioCopy.scb4e8a773d0e")}
                        </Button>
                    ) : undefined
                }
            />
        );

    const railItem = ({ key, label, icon: Icon, count, active, nested = false, onClick }: { key: string; label: string; icon?: LucideIcon; count?: number; active: boolean; nested?: boolean; onClick: () => void }) => (
        <button key={key} type="button" className={cn("skills-rail-item", nested && "is-nested")} aria-pressed={active} onClick={onClick}>
            {Icon ? <Icon aria-hidden="true" /> : null}
            <span className="skills-rail-item-label">{label}</span>
            {count !== undefined ? <span className="skills-rail-count">{formatSkillCount(count)}</span> : null}
        </button>
    );

    const marketplaceAllActive = tag === "all" && !platformCategory;

    return (
        <>
            <WorkspacePage className="library-page skills-library-page" grid>
                <PageHeader title={translateStudio("nav.tools.skills")} description={translateStudio("studioCopy.s793170ed6be3")} />

                <div className="skills-browser">
                    <aside className="skills-rail" aria-label={translateStudio("studioCopy.s52ce5d5a4c4c")}>
                        <nav className="skills-rail-group" aria-label={translateStudio("studioCopy.s4e44a42b7896")}>
                            {scopeOptions.map((option) => railItem({ key: option.value, label: option.label, icon: option.icon, count: scopeCounts[option.value], active: scope === option.value, onClick: () => selectScope(option.value) }))}
                        </nav>

                        {!isLibraryScope ? (
                            <section className="skills-rail-section" aria-labelledby="skills-rail-categories">
                                <div className="skills-rail-heading">
                                    <span id="skills-rail-categories" className="collection-filter-label">
                                        {translateStudio("studioCopy.s515559957fd3")}
                                    </span>
                                </div>
                                {curationError ? (
                                    <div className="skills-rail-error" role="alert">
                                        {curationError}
                                        <Button type="link" size="small" onClick={retryCuration}>
                                            {translateStudio("studioCopy.sb8784c8dd563")}
                                        </Button>
                                    </div>
                                ) : null}
                                <div className="skills-rail-group">
                                    {railItem({ key: "all", label: translateStudio("studioCopy.s5c55a67935af"), icon: LayoutGrid, active: marketplaceAllActive, onClick: () => selectMarketplaceCategory("all") })}
                                    {browseCategories.map((category) => {
                                        const Icon = curation?.enabled ? curationIcon(category.iconKey) : categoryIconOf(category.value);
                                        if (!curation?.enabled) return railItem({ key: category.value, label: category.label, icon: Icon, count: category.count, active: tag === category.value, onClick: () => selectMarketplaceCategory(category.value) });
                                        const children = activeCurationRootId === category.value ? curation.categories.filter((item) => item.rootTag === category.value && item.enabled !== false) : [];
                                        return [
                                            railItem({ key: category.value, label: category.label, icon: Icon, active: platformCategory === `root:${category.value}`, onClick: () => selectMarketplaceCategory("all", `root:${category.value}`) }),
                                            ...children.map((child) => railItem({ key: child.id, label: child.name, nested: true, active: platformCategory === child.id, onClick: () => selectMarketplaceCategory("all", child.id) })),
                                        ];
                                    })}
                                    {curation?.enabled
                                        ? railItem({
                                              key: "__uncategorized__",
                                              label: translateStudio("library.skills.curation.uncategorized"),
                                              icon: FolderInput,
                                              active: platformCategory === "__uncategorized__",
                                              onClick: () => selectMarketplaceCategory("all", "__uncategorized__"),
                                          })
                                        : null}
                                </div>
                            </section>
                        ) : (
                            <section className="skills-rail-section" aria-labelledby="skills-rail-library">
                                <div className="skills-rail-heading">
                                    <span id="skills-rail-library" className="collection-filter-label">
                                        {translateStudio("library.assets.page.myFolders")}
                                    </span>
                                    <Tooltip title={translateStudio("library.assets.folder.create")}>
                                        <button type="button" className="product-icon-button skills-rail-add" aria-label={translateStudio("studioCopy.s5e4baeace4ae")} onClick={openCategoryEditor}>
                                            <FolderPlus />
                                        </button>
                                    </Tooltip>
                                </div>
                                {libraryCategoryError ? (
                                    <div className="skills-rail-error" role="alert">
                                        {libraryCategoryError}
                                        <Button type="link" size="small" onClick={reload}>
                                            {translateStudio("studioCopy.sb8784c8dd563")}
                                        </Button>
                                    </div>
                                ) : null}
                                <div className="skills-rail-group">
                                    {railItem({ key: "all", label: translateStudio("studioCopy.s5c55a67935af"), icon: Library, count: libraryCategoryList?.totalCount, active: libraryCategoryId === "all", onClick: () => selectLibraryCategory("all") })}
                                    {railItem({
                                        key: "__uncategorized__",
                                        label: translateStudio("studioCopy.s54b89f901274"),
                                        icon: FolderInput,
                                        count: libraryCategoryList?.uncategorizedCount,
                                        active: libraryCategoryId === "__uncategorized__",
                                        onClick: () => selectLibraryCategory("__uncategorized__"),
                                    })}
                                    {libraryCategories.map((category) => (
                                        <div key={category.id} className="skills-rail-row">
                                            {railItem({
                                                key: category.id,
                                                label: category.name,
                                                icon: category.scope === "platform" ? Globe2 : FolderInput,
                                                count: category.count,
                                                active: libraryCategoryId === category.id,
                                                onClick: () => selectLibraryCategory(category.id),
                                            })}
                                            {category.scope === "personal" || isAdmin ? (
                                                <button
                                                    type="button"
                                                    className="product-icon-button skills-rail-delete"
                                                    aria-label={translateStudio("studioCopy.s358403fccc21", { p0: category.name })}
                                                    title={translateStudio("studioCopy.se6bd4829e152")}
                                                    onClick={() => confirmDeleteLibraryCategory(category)}
                                                >
                                                    <Trash2 aria-hidden="true" />
                                                </button>
                                            ) : null}
                                        </div>
                                    ))}
                                    {!libraryCategories.length && libraryCategoryList ? (
                                        <button type="button" className="skills-rail-item is-hint" onClick={openCategoryEditor}>
                                            <Plus aria-hidden="true" />
                                            <span className="skills-rail-item-label">{translateStudio("studioCopy.sb224ce5f073a")}</span>
                                        </button>
                                    ) : null}
                                </div>
                            </section>
                        )}
                    </aside>

                    <section className="skills-results" aria-labelledby="skills-results-title">
                        <div className="skills-results-header">
                            <div className="skills-results-title">
                                {viewLabel !== scopeLabel ? (
                                    <>
                                        <button type="button" className="skills-results-scope" onClick={() => selectScope(scope)}>
                                            {scopeLabel}
                                        </button>
                                        <ChevronRight className="skills-results-separator" aria-hidden="true" />
                                    </>
                                ) : null}
                                <h2 id="skills-results-title">{viewLabel}</h2>
                                <span className="app-projects-header-meta">{loading && !skills.length ? "—" : translateStudio("studioCopy.s337122621469", { p0: total })}</span>
                            </div>
                            <CollectionToolbar
                                label={translateStudio("studioCopy.s7f548809e20d")}
                                active={filtersActive}
                                onReset={resetFilters}
                                trailing={
                                    <>
                                        <Button icon={<Sparkles className="size-4" />} onClick={() => setRecommendationsOpen(true)}>
                                            {translateStudio("studioCopy.sfc8efee8a5c6")}
                                        </Button>
                                        {isAdmin ? (
                                            <Button type="primary" icon={<Plus className="size-4" />} onClick={() => setInstallOpen(true)}>
                                                {translateStudio("studioCopy.scb4e8a773d0e")}
                                            </Button>
                                        ) : null}
                                    </>
                                }
                            >
                                <ListSearchInput
                                    className="min-w-0 sm:!w-56"
                                    value={search}
                                    placeholder={translateStudio("studioCopy.s0845ca3907d9")}
                                    aria-label={translateStudio("studioCopy.s0845ca3907d9")}
                                    onValueChange={(value) => {
                                        setSearch(value);
                                        setPage(1);
                                    }}
                                />
                                <Select
                                    aria-label={translateStudio("studioCopy.s50396420c8c5")}
                                    className="w-28"
                                    value={sort}
                                    options={sortOptions}
                                    onChange={(value) => {
                                        setSort(value);
                                        setPage(1);
                                    }}
                                />
                            </CollectionToolbar>
                        </div>
                        {skillContent}
                        <PaginationBar
                            current={page}
                            pageSize={pageSize}
                            total={total}
                            itemLabel={translateStudio("studioCopy.s3a116815bc9d")}
                            pageSizeOptions={[20, 40, 80]}
                            onChange={(nextPage, nextPageSize) => {
                                setPage(nextPageSize !== pageSize ? 1 : nextPage);
                                setPageSize(nextPageSize);
                            }}
                        />
                    </section>
                </div>
            </WorkspacePage>

            <AppModal
                open={categoryEditorOpen}
                title={
                    <div className="skills-library-category-title">
                        <span className="skills-library-category-title-icon">
                            <FolderPlus className="size-4" aria-hidden="true" />
                        </span>
                        <span>
                            <small>{translateStudio("studioCopy.s0a9571480701")}</small>
                            <strong>{translateStudio("library.assets.folder.create")}</strong>
                        </span>
                    </div>
                }
                className="library-modal skills-library-category-modal"
                width="min(480px, calc(100vw - 32px))"
                centered
                okText={translateStudio("studioCopy.s30095c7333ee")}
                cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                okButtonProps={{ disabled: !categoryName.trim() }}
                confirmLoading={categorySaving}
                onOk={() => void saveLibraryCategory()}
                onCancel={() => setCategoryEditorOpen(false)}
                destroyOnHidden
            >
                <div className="skills-library-category-editor">
                    <div className="skills-library-category-field">
                        <label htmlFor="skills-library-category-name">{translateStudio("studioCopy.s9f304633b3f3")}</label>
                        <Input
                            id="skills-library-category-name"
                            autoFocus
                            maxLength={64}
                            showCount
                            value={categoryName}
                            onChange={(event) => setCategoryName(event.target.value)}
                            onPressEnter={() => void saveLibraryCategory()}
                            placeholder={translateStudio("studioCopy.sb9813ea0f69b")}
                        />
                        <span className="skills-library-category-field-hint">{translateStudio("studioCopy.s4c99ead87934")}</span>
                    </div>
                    {isAdmin ? (
                        <div className="skills-library-category-scope">
                            <span className="skills-library-category-field-label">{translateStudio("studioCopy.s9cb794a20fb8")}</span>
                            <div className="skills-library-category-scope-options" role="group" aria-label={translateStudio("studioCopy.s9cb794a20fb8")}>
                                <button type="button" className={`skills-library-category-scope-option${categoryScope === "personal" ? " is-active" : ""}`} aria-pressed={categoryScope === "personal"} onClick={() => setCategoryScope("personal")}>
                                    <span className="skills-library-category-scope-icon">
                                        <UserRound className="size-4" aria-hidden="true" />
                                    </span>
                                    <span className="skills-library-category-scope-copy">
                                        <strong>{translateStudio("studioCopy.sfcb98d5bba43")}</strong>
                                        <small>{translateStudio("studioCopy.sc26d72bac8d4")}</small>
                                    </span>
                                    {categoryScope === "personal" ? <Check className="skills-library-category-scope-check size-4" aria-hidden="true" /> : null}
                                </button>
                                <button type="button" className={`skills-library-category-scope-option${categoryScope === "platform" ? " is-active" : ""}`} aria-pressed={categoryScope === "platform"} onClick={() => setCategoryScope("platform")}>
                                    <span className="skills-library-category-scope-icon">
                                        <Globe2 className="size-4" aria-hidden="true" />
                                    </span>
                                    <span className="skills-library-category-scope-copy">
                                        <strong>{translateStudio("library.skills.curation.label")}</strong>
                                        <small>{translateStudio("studioCopy.s47c3bb1cbef2")}</small>
                                    </span>
                                    {categoryScope === "platform" ? <Check className="skills-library-category-scope-check size-4" aria-hidden="true" /> : null}
                                </button>
                            </div>
                        </div>
                    ) : null}
                    <div className={`skills-library-category-note${categoryScope === "platform" && isAdmin ? " is-platform" : ""}`}>
                        <Info className="size-4" aria-hidden="true" />
                        <p>{categoryScope === "platform" && isAdmin ? translateStudio("studioCopy.s9133c772310e") : translateStudio("studioCopy.se3df985db150")}</p>
                    </div>
                </div>
            </AppModal>
            <SkillDetailModal
                skill={activeSkill}
                loading={detailLoading}
                mutating={Boolean(activeSkill && mutatingID === activeSkill.skillId)}
                categories={categories}
                onClose={() => setActiveSkill(null)}
                onAdd={(skill) => void toggleAdded(skill)}
                onLike={(skill) => void toggleLiked(skill)}
                onEdit={(skill) => void openEditor(skill)}
                onOpenWorkbench={openWorkbench}
                onSync={(skill) => void synchronizeSkill(skill)}
            />
            {isAdmin ? (
                <SkillInstallModal
                    open={installOpen}
                    onClose={() => setInstallOpen(false)}
                    onInstalled={(skill) => {
                        setInstallOpen(false);
                        setActiveSkill(skill);
                        reload();
                    }}
                    onManualCreate={() => {
                        setInstallOpen(false);
                        void openEditor();
                    }}
                />
            ) : null}
            <SkillRecommendationsModal
                open={recommendationsOpen}
                onClose={() => setRecommendationsOpen(false)}
                onInstalled={(installed) => {
                    if (installed.length) {
                        reload();
                        refreshCounts();
                    }
                }}
            />
            {isAdmin ? (
                <SkillEditorDrawer
                    open={editorOpen}
                    skill={editingSkill}
                    onClose={() => setEditorOpen(false)}
                    onSaved={(skill) => {
                        setEditorOpen(false);
                        setEditingSkill(null);
                        setActiveSkill(skill);
                        reload();
                    }}
                />
            ) : null}
        </>
    );
}

/**
 * 技能卡：分类色字形 tile + 名称（最多两行）+ 作者行，两行简介，底部是带标签的统计
 * （likeCount = 收藏数，addedCount = 加入技能库的人数）。
 * 整卡由名称按钮的伸展点击区打开详情；右上角常显紧凑的加入开关，编辑/更多在底部 hover 出现。
 */
function SkillCard({
    skill,
    accentKey,
    categoryLabel,
    libraryCategories,
    canCategorize,
    canManage,
    loading,
    onOpen,
    onAdd,
    onLike,
    onEdit,
    onOpenWorkbench,
    onDelete,
    onSetLibraryCategory,
}: {
    skill: Skill;
    accentKey: string;
    categoryLabel?: string;
    libraryCategories: SkillLibraryCategory[];
    canCategorize: boolean;
    canManage: boolean;
    loading: boolean;
    onOpen: () => void;
    onAdd: () => void;
    onLike: () => void;
    onEdit: () => void;
    onOpenWorkbench: () => void;
    onDelete: () => void;
    onSetLibraryCategory: (categoryId: string) => void;
}) {
    const currentLibraryCategory = libraryCategories.find((category) => category.id === skill.libraryCategoryId);
    const libraryCategoryLabel = currentLibraryCategory?.name || (skill.libraryCategoryId ? translateStudio("studioCopy.sc7bbe4e7ccc6") : translateStudio("studioCopy.s54b89f901274"));
    const author = skill.effectiveUser.name || translateStudio("studioCopy.s1ac13841ba2e");
    const workbenchLabel = skill.sourceType === "github" ? translateStudio("studioCopy.se0a52d32cf9f") : translateStudio("studioCopy.s2914eddc9478");
    const likeLabel = translateStudio("studioCopy.safe55b49739a", { p0: skill.isLike ? translateStudio("studioCopy.sdca60869e7d2") : translateStudio("studioCopy.s60a53514eb92"), p1: skill.likeCount });
    const menuItems = [
        { key: "detail", label: translateStudio("library.tasks.row.viewDetail") },
        ...(canManage
            ? [{ key: "workbench", label: workbenchLabel }, { key: "edit", label: translateStudio("studioCopy.sd7821b038923") }, { type: "divider" as const }, { key: "delete", label: translateStudio("studioCopy.s615d1b33ea06"), danger: true }]
            : skill.isOwner
              ? []
              : [{ key: "toggle-added", label: skill.isAdded ? translateStudio("studioCopy.s7c4d1c13b462") : translateStudio("studioCopy.s81b6fe07a221"), disabled: loading }]),
    ];
    return (
        <article className={cn("product-collection-card skill-tile", skill.isAdded && "is-added")} data-accent={skillAccent(accentKey)}>
            <div className="skill-tile-head">
                <span className="skill-tile-glyph" aria-hidden="true">
                    {skillGlyph(skillDisplayText(skill))}
                </span>
                <div className="skill-tile-heading">
                    <h3 className="skill-tile-name">
                        <button type="button" className="skill-tile-open" title={skillDisplayText(skill)} onClick={onOpen}>
                            <span className="skill-tile-name-text">{skillDisplayText(skill)}</span>
                        </button>
                    </h3>
                    <div className="skill-tile-byline">
                        <span className="skill-tile-author" title={translateStudio("studioCopy.s9d5fb679ae4e", { p0: author })}>
                            {author}
                        </span>
                        {canCategorize ? (
                            <Dropdown
                                trigger={["click"]}
                                menu={{
                                    selectable: true,
                                    selectedKeys: [skill.libraryCategoryId || "__uncategorized__"],
                                    items: [{ key: "__uncategorized__", label: translateStudio("studioCopy.s54b89f901274") }, ...libraryCategories.map((category) => ({ key: category.id, label: category.name }))],
                                    onClick: ({ key }) => onSetLibraryCategory(key === "__uncategorized__" ? "" : key),
                                }}
                            >
                                <button type="button" className="skill-tile-chip is-picker" aria-label={translateStudio("studioCopy.s73ea012b9cb0", { p0: libraryCategoryLabel })} title={translateStudio("studioCopy.s847e930a5eec")} disabled={loading}>
                                    <FolderInput aria-hidden="true" />
                                    <span>{libraryCategoryLabel}</span>
                                    <ChevronDown aria-hidden="true" />
                                </button>
                            </Dropdown>
                        ) : categoryLabel ? (
                            <span className="skill-tile-chip">{categoryLabel}</span>
                        ) : null}
                        {skill.isPrivate ? (
                            <Tooltip title={translateStudio("studioCopy.s33c7823a56bd")}>
                                <span className="skill-tile-private" role="img" aria-label={translateStudio("studioCopy.s33c7823a56bd")}>
                                    <Lock aria-hidden="true" />
                                </span>
                            </Tooltip>
                        ) : null}
                    </div>
                </div>
            </div>

            <p className="skill-tile-description">{skillDisplayText(skill, "description") || translateStudio("studioCopy.sd7d3dfb7355d")}</p>

            <div className="skill-tile-footer">
                <Tooltip title={likeLabel}>
                    <button type="button" disabled={loading} className="skill-tile-stat is-like" aria-pressed={skill.isLike} aria-label={likeLabel} onClick={onLike}>
                        <Heart aria-hidden="true" />
                        <span>{formatSkillCount(skill.likeCount)}</span>
                    </button>
                </Tooltip>
                <span className="skill-tile-stat" title={translateStudio("studioCopy.sfd60d15e68e1", { p0: skill.addedCount })}>
                    <Users aria-hidden="true" />
                    <span>
                        {formatSkillCount(skill.addedCount)}
                        {translateStudio("studioCopy.sa6417d8f42ff")}
                    </span>
                </span>
                {/* 次要操作：hover / focus-within 显示，触屏常显；菜单展开时保持可见。 */}
                <div className="skill-tile-actions">
                    {canManage ? (
                        <Tooltip title={workbenchLabel}>
                            <button type="button" className="product-icon-button skill-tile-edit" aria-label={`${workbenchLabel}：${skillDisplayText(skill)}`} onClick={onOpenWorkbench}>
                                <Pencil />
                            </button>
                        </Tooltip>
                    ) : null}
                    <Dropdown
                        trigger={["click"]}
                        placement="bottomRight"
                        menu={{
                            items: menuItems,
                            onClick: ({ key }) => (key === "detail" ? onOpen() : key === "workbench" ? onOpenWorkbench() : key === "edit" ? onEdit() : key === "delete" ? onDelete() : onAdd()),
                        }}
                    >
                        <button type="button" className="product-icon-button skill-tile-more" aria-label={translateStudio("studioCopy.s2a5effb86dbc", { p0: skillDisplayText(skill) })} title={translateStudio("studioCopy.s9f07d2ce4115")}>
                            <MoreHorizontal />
                        </button>
                    </Dropdown>
                </div>
            </div>

            {/* 加入状态是持久业务状态，常显：未加入为细线 +，已加入为安静的对勾。
                作者本人的技能不需要「加入」，但也不能什么都不显示——那会让用户把「没有按钮」误判成缺少操作。 */}
            {skill.isOwner ? (
                <div className="skill-tile-corner">
                    <span className="skill-tile-own" title={translateStudio("studioCopy.s7eea9a731374")}>
                        {translateStudio("studioCopy.s7f1d9dd04cd1")}
                    </span>
                </div>
            ) : (
                <div className="skill-tile-corner">
                    <Tooltip title={skill.isAdded ? translateStudio("studioCopy.s47ce5d2985ad") : translateStudio("studioCopy.s81b6fe07a221")}>
                        <button
                            type="button"
                            className="skill-tile-add"
                            aria-pressed={skill.isAdded}
                            aria-label={skill.isAdded ? translateStudio("studioCopy.sbb09600eb6d1", { p0: skillDisplayText(skill) }) : translateStudio("studioCopy.s8b0af7e8ef67", { p0: skillDisplayText(skill) })}
                            disabled={loading}
                            onClick={onAdd}
                        >
                            {loading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : skill.isAdded ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
                            <span>{skill.isAdded ? translateStudio("studioCopy.s4ac953404a4e") : translateStudio("canvasA.skillLibrary.add")}</span>
                        </button>
                    </Tooltip>
                </div>
            )}
        </article>
    );
}

function SkillSkeleton() {
    return (
        <div className="skill-tile-grid" aria-busy="true" aria-label={translateStudio("studioCopy.s4f005758736d")}>
            {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="skill-tile-skeleton" />
            ))}
        </div>
    );
}
