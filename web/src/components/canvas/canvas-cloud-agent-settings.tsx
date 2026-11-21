import { skillDisplayText } from "@/lib/studio-display-text";
import { translate as translateStudio } from "@/i18n";
import { useSkillLibraryAccess } from "@/lib/skill-access";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Button, Checkbox, Input } from "antd";
import { ArrowLeft, BookMarked, Check, ChevronRight, Cpu, Gauge, LockKeyhole, Search, ShieldCheck, Sparkles, Wrench, Blocks, CirclePlay, X } from "lucide-react";

import { ModelPicker } from "@/components/model-picker";
import { ThinkingLevelSlider } from "@/components/thinking-level-slider";
import { modelCapabilityConfigFor } from "@/lib/model-capabilities";
import { LEGACY_TEXT_THINKING_CONFIG, resolveThinkingLevel, thinkingLevelsFor } from "@/lib/text-thinking";
import { Switch } from "@/components/ui/base/switch";
import type { CanvasTheme } from "@/lib/canvas-theme";
import AgentMemoryPane from "@/pages/settings/agent-memory-pane";
import type { AgentPermissionMode, AgentProfileLayer, AgentProfileScope, AgentProfileView, AgentReasoningMode } from "@/services/api/agent";
import type { Skill, SkillAgentMode } from "@/services/api/skills";
import type { AiConfig } from "@/stores/use-config-store";

const MCPManager = lazy(() => import("@/components/mcp/mcp-manager"));

/** 对话固定的技能上限；与技能商店弹窗一致，后端另有含点名在内的 16 个硬上限。 */
export const AGENT_PINNED_SKILL_LIMIT = 8;

export type AgentContextKey = "canvas" | "resources" | "generation_history" | "skills" | "project";
export type SettingsSection = "home" | "profile" | "memories" | "skills" | "mcp" | "context" | "budget";
export type AgentMCPSettingsTab = "connections" | "market";

type AgentSettingsProps = {
    theme: CanvasTheme;
    config: AiConfig;
    selectedModel: string;
    permissionMode: AgentPermissionMode;
    reasoningMode: AgentReasoningMode;
    onReasoningModeChange: (value: AgentReasoningMode) => void;
    profileView: AgentProfileView | null;
    profileLoading: boolean;
    profileSaving: boolean;
    profileError?: string;
    projectId?: string;
    /** 空字符串表示当前未绑定画布。 */
    canvasId: string;
    onReloadProfile: () => Promise<void>;
    onSaveProfile: (input: { scope: AgentProfileScope; projectId?: string; canvasId?: string; content: string; revision: number }) => Promise<AgentProfileView>;
    contextScope: AgentContextKey[];
    nodeCount: number | null;
    installedSkills: Skill[];
    marketSkills: Skill[];
    selectedSkillIds: string[];
    skillSearch: string;
    skillsLoading: boolean;
    skillHasMore: boolean;
    maxCredits: string;
    maxGenerationTasks: string;
    maxVideoSeconds: string;
    onBack: () => void;
    /** 从 Agent 输入框的连接器入口直接打开指定设置页。 */
    initialSection?: SettingsSection;
    initialMcpTab?: AgentMCPSettingsTab;
    /** 设置页也能直接收起 Agent，不必先返回对话。 */
    onCollapse?: () => void;
    onModelChange: (model: string) => void;
    onPermissionChange: (mode: AgentPermissionMode) => void;
    onContextToggle: (value: AgentContextKey) => void;
    onSkillSearch: (value: string) => void;
    onSkillToggle: (skillId: string) => void;
    onSkillInstall: (skill: Skill) => Promise<void>;
    /** 切换已安装技能能否被 Agent 自动发现；失败时由调用方提示并保留原状态。 */
    onSkillAgentModeChange: (skill: Skill, mode: SkillAgentMode) => Promise<void>;
    onOpenSkillRecommendations: () => void;
    onLoadMoreSkills: () => Promise<void>;
    onMaxCreditsChange: (value: string) => void;
    onMaxGenerationTasksChange: (value: string) => void;
    onMaxVideoSecondsChange: (value: string) => void;
};

// 颜色走状态语义 token，明暗主题和皮肤自动适配；short 是输入框权限胶囊上的两字名。
const permissionOptions: Array<{ value: AgentPermissionMode; label: string; short: string; description: string; icon: typeof ShieldCheck; color: string }> = [
    { value: "read_only", label: translateStudio("studioCopy.s3b5ec3533b0e"), short: translateStudio("studioCopy.s3b5ec3533b0e"), description: translateStudio("studioCopy.s7b5ec3627f75"), icon: LockKeyhole, color: "var(--status-loading)" },
    { value: "request_approval", label: translateStudio("studioCopy.sd682b9e1392c"), short: translateStudio("studioCopy.s64d021080a5f"), description: translateStudio("studioCopy.sb9e5a49ee9c1"), icon: ShieldCheck, color: "var(--status-warning)" },
    { value: "auto", label: translateStudio("studioCopy.s75b9ac9f8351"), short: translateStudio("studioCopy.s7eb336e42cb5"), description: translateStudio("studioCopy.sacf47bc66eef"), icon: CirclePlay, color: "var(--status-success)" },
];

const contextOptions: Array<{ value: AgentContextKey; label: string; description: string }> = [{ value: "canvas", label: translateStudio("studioCopy.s78fe67a8bd92"), description: translateStudio("studioCopy.s3b64a8e3cac5") }];

export function CanvasCloudAgentSettings(props: AgentSettingsProps) {
    const canUseSkills = useSkillLibraryAccess();
    const [selectedSection, setSection] = useState<SettingsSection>(props.initialSection || "home");
    const section = !canUseSkills && selectedSection === "skills" ? "home" : selectedSection;
    const [skillTab, setSkillTab] = useState<"installed" | "market">("installed");
    const [mcpTab, setMcpTab] = useState<AgentMCPSettingsTab>(props.initialMcpTab || "connections");
    const { theme } = props;
    const title = section === "home" ? translateStudio("studioCopy.s8532a0fa68db") : sectionTitle(section);
    const goHome = () => setSection("home");

    useEffect(() => {
        if (props.initialSection) setSection(props.initialSection);
        if (props.initialMcpTab) setMcpTab(props.initialMcpTab);
    }, [props.initialMcpTab, props.initialSection]);

    return (
        <div className="canvas-agent-settings flex min-h-0 min-w-0 flex-1 flex-col" style={{ background: theme.node.panel }}>
            <header data-agent-drag-handle className="agent-panel-header flex shrink-0 items-center gap-2">
                <Button
                    type="text"
                    shape="circle"
                    icon={<ArrowLeft className="size-4" />}
                    onClick={section === "home" ? props.onBack : goHome}
                    aria-label={section === "home" ? translateStudio("studioCopy.s39755d00a27c") : translateStudio("studioCopy.sd00bfe7c685c")}
                />
                <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{title}</div>
                    <div className="mt-0.5 text-[var(--fs-label)] opacity-40">{section === "home" ? translateStudio("studioCopy.sdca734f82c89") : sectionSubtitle(section)}</div>
                </div>
                {section !== "home" ? (
                    <span className="rounded-full px-2 py-1 text-[var(--fs-label)] opacity-50" style={{ background: theme.node.fill }}>
                        {section === "skills" ? translateStudio("studioCopy.s2a7c2a275f62", { p0: props.selectedSkillIds.length }) : translateStudio("studioCopy.sa697720cd79c")}
                    </span>
                ) : null}
                {props.onCollapse ? <Button type="text" shape="circle" icon={<X className="size-4" />} onClick={props.onCollapse} aria-label={translateStudio("studioCopy.sf2f99eae496f")} title={translateStudio("studioCopy.safd4b783536b")} /> : null}
            </header>

            {section === "home" ? <SettingsHome props={props} theme={theme} onOpen={setSection} /> : null}
            {section === "profile" ? <ProfileWorkspace props={props} theme={theme} /> : null}
            {section === "memories" ? <MemoriesWorkspace /> : null}
            {section === "skills" ? <SkillsWorkspace props={props} theme={theme} tab={skillTab} onTabChange={setSkillTab} /> : null}
            {section === "mcp" ? <McpWorkspace tab={mcpTab} onTabChange={setMcpTab} /> : null}
            {section === "context" ? <ContextWorkspace props={props} theme={theme} /> : null}
            {section === "budget" ? <BudgetWorkspace props={props} theme={theme} /> : null}
        </div>
    );
}

function SettingsHome({ props, theme, onOpen }: { props: AgentSettingsProps; theme: CanvasTheme; onOpen: (section: SettingsSection) => void }) {
    const canUseSkills = useSkillLibraryAccess();
    const thinking = modelCapabilityConfigFor(props.config, props.selectedModel).text?.thinking || LEGACY_TEXT_THINKING_CONFIG;
    return (
        <div className="canvas-agent-settings-scroll thin-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
            <section>
                <ThinkingLevelSlider levels={thinkingLevelsFor(thinking)} value={props.reasoningMode} resolvedLevel={resolveThinkingLevel(thinking, props.reasoningMode)} onChange={props.onReasoningModeChange} />
            </section>
            <section>
                <SettingLabel label={translateStudio("studioCopy.seb399b119559")} hint={translateStudio("studioCopy.sc2983386a777")} />
                <div className="min-w-0 rounded-xl px-2 py-2" style={{ background: theme.node.fill }}>
                    <ModelPicker
                        config={props.config}
                        value={props.selectedModel}
                        capability="text"
                        onChange={props.onModelChange}
                        variant="creation"
                        fullWidth
                        showSelectedPrice
                        showOptionPrices
                        placeholder={translateStudio("studioCopy.sd9e9e57a98a6")}
                        className="!border-0 !bg-transparent !shadow-none"
                        popoverClassName="agent-model-picker-popover"
                    />
                </div>
            </section>
            <section>
                <SettingLabel label={translateStudio("studioCopy.sa504543d35af")} hint={translateStudio("studioCopy.sc2983386a777")} />
                <div className="canvas-agent-permissions">
                    {permissionOptions.map((option) => {
                        const Icon = option.icon;
                        const active = option.value === props.permissionMode;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                className="flex min-w-0 flex-col gap-2 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current/30"
                                style={{ background: theme.node.fill, color: theme.node.text, boxShadow: active ? `inset 0 0 0 1px ${theme.node.muted}` : "none" }}
                                onClick={() => props.onPermissionChange(option.value)}
                                aria-pressed={active}
                            >
                                <span className="flex w-full items-center gap-2 text-xs font-medium">
                                    <Icon className="size-3.5 shrink-0" style={{ color: option.color }} />
                                    <span>{option.label}</span>
                                    {active ? <Check className="ml-auto size-3 shrink-0" /> : null}
                                </span>
                                <span className="text-[var(--fs-label)] leading-4" style={{ color: theme.node.muted }}>
                                    {option.description}
                                </span>
                            </button>
                        );
                    })}
                </div>
                <p className="mt-2 text-xs leading-5" style={{ color: theme.node.muted }}>
                    {translateStudio("studioCopy.sb65748d82e4a")}
                </p>
            </section>
            <section>
                <SettingLabel label={translateStudio("studioCopy.sca5de540fd85")} />
                <div className="space-y-1">
                    <SettingRow
                        theme={theme}
                        icon={<Cpu className="size-4" />}
                        title={translateStudio("studioCopy.s6fc38ef3602f")}
                        summary={props.nodeCount === null ? translateStudio("studioCopy.s42774a7c1656") : translateStudio("studioCopy.s77f3d1430e52", { p0: props.nodeCount, p1: props.contextScope.length })}
                        onClick={() => onOpen("context")}
                    />
                    <SettingRow theme={theme} icon={<BookMarked className="size-4" />} title={translateStudio("studioCopy.sfda7f41aad5c")} summary={profileSummary(props.profileView)} onClick={() => onOpen("profile")} />
                    <SettingRow theme={theme} icon={<BookMarked className="size-4" />} title={translateStudio("studioCopy.sb4f35b276ab5")} summary={translateStudio("studioCopy.s307000e88cc5")} onClick={() => onOpen("memories")} />
                    {canUseSkills && (
                        <SettingRow theme={theme} icon={<Blocks className="size-4" />} title={translateStudio("studioCopy.sb23c41af6d77")} summary={skillsSummary(props.installedSkills, props.selectedSkillIds)} onClick={() => onOpen("skills")} />
                    )}
                    <SettingRow theme={theme} icon={<Wrench className="size-4" />} title={translateStudio("studioCopy.s18ae4966a1c3")} summary={translateStudio("studioCopy.se2094d41265c")} onClick={() => onOpen("mcp")} />
                    <SettingRow
                        theme={theme}
                        icon={<Gauge className="size-4" />}
                        title={translateStudio("studioCopy.sbd8dbd572473")}
                        summary={translateStudio("studioCopy.sfb1256a1d8ee", { p0: props.maxCredits || translateStudio("studioCopy.s2f5f1d6fbfb0") })}
                        onClick={() => onOpen("budget")}
                    />
                </div>
            </section>
        </div>
    );
}

function MemoriesWorkspace() {
    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
            <AgentMemoryPane compact />
        </div>
    );
}

function SkillsWorkspace({ props, theme, tab, onTabChange }: { props: AgentSettingsProps; theme: CanvasTheme; tab: "installed" | "market"; onTabChange: (tab: "installed" | "market") => void }) {
    const [modeSavingId, setModeSavingId] = useState("");
    const query = props.skillSearch.trim().toLocaleLowerCase();
    const source = tab === "installed" ? props.installedSkills.filter((skill) => `${skillDisplayText(skill)} ${skillDisplayText(skill, "description") || ""}`.toLocaleLowerCase().includes(query)) : props.marketSkills;
    const pinLimitReached = props.selectedSkillIds.length >= AGENT_PINNED_SKILL_LIMIT;
    const changeMode = async (skill: Skill, auto: boolean) => {
        if (modeSavingId) return;
        setModeSavingId(skill.skillId);
        try {
            await props.onSkillAgentModeChange(skill, auto ? "auto" : "manual");
        } finally {
            setModeSavingId("");
        }
    };
    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="shrink-0 px-4 pt-4">
                <div className="flex gap-1 rounded-xl p-1" style={{ background: theme.node.fill }}>
                    <TabButton theme={theme} active={tab === "installed"} label={translateStudio("studioCopy.sae45b7c76b86", { p0: props.installedSkills.length })} onClick={() => onTabChange("installed")} />
                    <TabButton theme={theme} active={tab === "market"} label={translateStudio("studioCopy.s56fd88c87ea7")} onClick={() => onTabChange("market")} />
                </div>
                <button
                    type="button"
                    className="canvas-agent-setting-row mt-3 flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2"
                    style={{ background: theme.node.fill }}
                    onClick={props.onOpenSkillRecommendations}
                >
                    <Sparkles className="size-4 shrink-0" style={{ color: theme.accent.primary }} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium">{translateStudio("studioCopy.sec74d04aa272")}</span>
                        <span className="mt-0.5 block text-[var(--fs-label)] leading-4" style={{ color: theme.node.muted }}>
                            {translateStudio("studioCopy.s4f339494c91b")}
                        </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0" style={{ color: theme.node.muted }} aria-hidden="true" />
                </button>
                <Input
                    prefix={<Search className="size-4" style={{ color: theme.node.muted }} />}
                    value={props.skillSearch}
                    onChange={(event) => props.onSkillSearch(event.target.value)}
                    placeholder={tab === "market" ? translateStudio("studioCopy.sc194ad3871f9") : translateStudio("studioCopy.s421b4a2add85")}
                    aria-label={translateStudio("studioCopy.s4ce2f89fe6fb")}
                    className="mt-3 !h-10 !rounded-xl"
                />
                <p className="mt-3 text-xs leading-5" style={{ color: theme.node.muted }}>
                    {tab === "market" ? translateStudio("studioCopy.s130808cc4e2f") : translateStudio("studioCopy.se5cc17e6b3ad", { p0: AGENT_PINNED_SKILL_LIMIT })}
                </p>
            </div>
            <div className="canvas-agent-settings-scroll thin-scrollbar min-h-0 min-w-0 flex-1 space-y-1 overflow-y-auto p-4 pt-2">
                {props.skillsLoading && !source.length ? (
                    <div className="py-8 text-center text-xs" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.s82909837bb65")}
                    </div>
                ) : null}
                {source.map((skill) => {
                    const pinned = props.selectedSkillIds.includes(skill.skillId);
                    return (
                        <SkillRow
                            key={skill.skillId}
                            skill={skill}
                            theme={theme}
                            pinned={pinned}
                            pinDisabled={!pinned && pinLimitReached}
                            installed={skill.isAdded}
                            installedView={tab === "installed"}
                            modeSaving={modeSavingId === skill.skillId}
                            modeDisabled={Boolean(modeSavingId) && modeSavingId !== skill.skillId}
                            onTogglePin={() => props.onSkillToggle(skill.skillId)}
                            onModeChange={(auto) => void changeMode(skill, auto)}
                            onInstall={() => void props.onSkillInstall(skill)}
                        />
                    );
                })}
                {!props.skillsLoading && !source.length ? (
                    <div className="py-10 text-center text-xs" style={{ color: theme.node.muted }}>
                        {tab === "installed" && !query ? translateStudio("studioCopy.s0029b9ed61e3") : translateStudio("studioCopy.se9413a0e27a2")}
                    </div>
                ) : null}
                {tab === "market" && props.skillHasMore ? (
                    <button type="button" className="my-3 w-full rounded-xl py-2 text-xs" style={{ background: theme.node.fill, color: theme.node.text }} onClick={() => void props.onLoadMoreSkills()} disabled={props.skillsLoading}>
                        {props.skillsLoading ? translateStudio("studioCopy.s4927a53bcc88") : translateStudio("studioCopy.saf90a08fec8e")}
                    </button>
                ) : null}
            </div>
        </div>
    );
}

function skillsSummary(installed: Skill[], pinnedIds: string[]) {
    if (!installed.length) return translateStudio("studioCopy.s017b6c938dc0");
    const auto = installed.filter((skill) => skill.agentMode !== "manual").length;
    return translateStudio("studioCopy.sda87173e5248", { p0: installed.length, p1: auto, p2: pinnedIds.length ? translateStudio("studioCopy.sed80a3b3134c", { p0: pinnedIds.length }) : "" });
}

type ProfileDraft = Pick<AgentProfileLayer, "content" | "revision" | "hash"> & { dirty: boolean };

function ProfileWorkspace({ props, theme }: { props: AgentSettingsProps; theme: CanvasTheme }) {
    const [scope, setScope] = useState<AgentProfileScope>("user");
    const [drafts, setDrafts] = useState<Record<string, ProfileDraft>>({});
    const [error, setError] = useState("");
    const layer = profileLayer(props.profileView, scope, props.projectId, props.canvasId);
    const draftKey = profileDraftKey(scope, props.projectId, props.canvasId);
    const serverDraft: ProfileDraft = { content: layer.content, revision: layer.revision, hash: layer.hash, dirty: false };
    const draft = drafts[draftKey] || serverDraft;
    const profileUnavailable = props.profileLoading || !props.profileView || Boolean(props.profileError);

    useEffect(() => {
        setDrafts((current) => {
            const existing = current[draftKey];
            if (existing?.dirty) return current;
            if (existing && existing.revision === layer.revision && existing.hash === layer.hash && existing.content === layer.content) return current;
            return { ...current, [draftKey]: { content: layer.content, revision: layer.revision, hash: layer.hash, dirty: false } };
        });
        setError("");
    }, [draftKey, layer.content, layer.hash, layer.revision]);

    const updateDraft = (content: string) => {
        setDrafts((current) => {
            const base = current[draftKey] || serverDraft;
            return { ...current, [draftKey]: { ...base, content, dirty: true } };
        });
    };

    const save = async () => {
        setError("");
        try {
            const result = await props.onSaveProfile({
                scope,
                projectId: scope === "project" ? props.projectId : undefined,
                canvasId: scope === "canvas" ? props.canvasId : undefined,
                content: draft.content,
                revision: draft.revision,
            });
            const savedLayer = profileLayer(result, scope, props.projectId, props.canvasId);
            setDrafts((current) => ({
                ...current,
                [draftKey]: { content: savedLayer.content, revision: savedLayer.revision, hash: savedLayer.hash, dirty: false },
            }));
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    };

    const disabled = profileUnavailable || props.profileSaving || (scope === "project" && !props.projectId) || (scope === "canvas" && !props.canvasId);
    return (
        <div className="canvas-agent-settings-scroll thin-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
            <div className="rounded-xl p-4" style={{ background: theme.node.fill }}>
                <div className="text-sm font-semibold">{translateStudio("studioCopy.s64b4b61ec45a")}</div>
                <p className="mt-2 text-xs leading-5" style={{ color: theme.node.muted }}>
                    {translateStudio("studioCopy.sc137f534cba2")}
                </p>
            </div>
            <div className="mt-4 flex gap-1 rounded-xl p-1" style={{ background: theme.node.fill }}>
                <TabButton theme={theme} active={scope === "user"} label={translateStudio("studioCopy.s0d0e1a86b3aa")} onClick={() => setScope("user")} />
                <TabButton theme={theme} active={scope === "project"} label={translateStudio("studioCopy.s79f326be4409")} onClick={() => setScope("project")} />
                {props.canvasId ? <TabButton theme={theme} active={scope === "canvas"} label={translateStudio("studioCopy.s3906276fd1bd")} onClick={() => setScope("canvas")} /> : null}
            </div>
            {scope === "project" && !props.projectId ? (
                <p className="mt-3 text-xs leading-5" style={{ color: theme.node.muted }}>
                    {translateStudio("studioCopy.s142d41c498b6")}
                </p>
            ) : null}
            {props.profileLoading ? (
                <p className="mt-4 text-xs" style={{ color: theme.node.muted }}>
                    {translateStudio("studioCopy.s264df1d3133a")}
                </p>
            ) : null}
            {props.profileError ? <ProfileError message={props.profileError} onRetry={props.onReloadProfile} theme={theme} /> : null}
            <label className="mt-4 block">
                <span className="flex items-center justify-between text-xs font-semibold">
                    <span>{scopeLabel(scope)}</span>
                    <span className="text-[var(--fs-label)] font-normal opacity-40">
                        {translateStudio("studioCopy.s3c2e8a4c055a")}
                        {draft.revision}
                        {draft.dirty ? translateStudio("studioCopy.s8ee1e8090bf1") : ""}
                    </span>
                </span>
                <Input.TextArea
                    value={draft.content}
                    onChange={(event) => updateDraft(event.target.value)}
                    disabled={disabled}
                    maxLength={12000}
                    showCount
                    autoSize={{ minRows: 10, maxRows: 20 }}
                    placeholder={translateStudio("studioCopy.s241a8c1e63cd")}
                    className="mt-2 !rounded-xl"
                    style={{ background: theme.node.fill }}
                />
            </label>
            <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-[var(--fs-label)] leading-4 opacity-45">{translateStudio("studioCopy.s38062a0e2036")}</span>
                <Button type="primary" onClick={() => void save()} loading={props.profileSaving} disabled={disabled || !draft.dirty}>
                    {translateStudio("studioCopy.sa3030bf8f16d")}
                </Button>
            </div>
            {error ? (
                <div className="mt-3 rounded-lg px-3 py-2 text-xs" style={{ background: "#d66b6b1f", color: "#d66b6b" }}>
                    {error}
                </div>
            ) : null}
        </div>
    );
}

function profileDraftKey(scope: AgentProfileScope, projectId: string | undefined, canvasId: string) {
    if (scope === "project") return `project:${projectId || "unbound"}`;
    if (scope === "canvas") return `canvas:${canvasId}`;
    return "user";
}

function profileLayer(view: AgentProfileView | null, scope: AgentProfileScope, projectId: string | undefined, canvasId: string): AgentProfileLayer {
    return view?.layers.find((item) => item.scope === scope) || { scope, projectId: scope === "project" ? projectId : undefined, canvasId: scope === "canvas" ? canvasId : undefined, content: "", revision: 0, hash: "" };
}

function profileSummary(view: AgentProfileView | null) {
    const count = view?.layers.filter((layer) => layer.content.trim()).length || 0;
    return count ? translateStudio("studioCopy.s4ca6aac1d1e1", { p0: count }) : translateStudio("studioCopy.scb4ef167f1fc");
}

function scopeLabel(scope: AgentProfileScope) {
    return scope === "user" ? translateStudio("studioCopy.s439fc45bc2d3") : scope === "project" ? translateStudio("studioCopy.s8d10746bd833") : translateStudio("studioCopy.s450d57ec2a5f");
}

function ProfileError({ message, onRetry, theme }: { message: string; onRetry: () => Promise<void>; theme: CanvasTheme }) {
    return (
        <div className="mt-3 rounded-lg px-3 py-2 text-xs" style={{ background: "#d6a24a1f", color: theme.node.text }}>
            <div>{message}</div>
            <button type="button" className="mt-2 underline" onClick={() => void onRetry()}>
                {translateStudio("studioCopy.sdf7392cc96be")}
            </button>
        </div>
    );
}

type SkillRowProps = {
    skill: Skill;
    theme: CanvasTheme;
    pinned: boolean;
    pinDisabled: boolean;
    installed: boolean;
    /** 已安装页显示「固定」和「自动」；市场页只显示安装按钮。 */
    installedView: boolean;
    modeSaving: boolean;
    modeDisabled: boolean;
    onTogglePin: () => void;
    onModeChange: (auto: boolean) => void;
    onInstall: () => void;
};

function SkillRow({ skill, theme, pinned, pinDisabled, installed, installedView, modeSaving, modeDisabled, onTogglePin, onModeChange, onInstall }: SkillRowProps) {
    const auto = skill.agentMode !== "manual";
    return (
        <div className="canvas-agent-skill-row flex min-w-0 items-start gap-3 rounded-xl p-3 transition-colors">
            {installedView ? null : (
                <span className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: theme.node.fill, color: theme.node.muted }}>
                    <Blocks className="size-4" />
                </span>
            )}
            <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-baseline gap-2">
                    <span className="min-w-0 flex-1 break-words text-[var(--fs-ui)] font-medium [overflow-wrap:anywhere]">{skillDisplayText(skill)}</span>
                    {skill.version ? (
                        <span className="shrink-0 text-[var(--fs-label)]" style={{ color: theme.node.muted }}>
                            v{skill.version}
                        </span>
                    ) : null}
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-5 [overflow-wrap:anywhere]" style={{ color: theme.node.muted }} title={skillDisplayText(skill, "description") || undefined}>
                    {skillDisplayText(skill, "description") || translateStudio("studioCopy.sa6275c35670c")}
                </p>
                {installedView ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs" style={{ color: theme.node.muted }}>
                        <span className="inline-flex items-center gap-2">
                            <Switch size="sm" checked={auto} loading={modeSaving} disabled={modeDisabled} onChange={onModeChange} aria-label={translateStudio("studioCopy.s77725eb4077f", { p0: skillDisplayText(skill) })} />
                            <span aria-hidden="true">{auto ? translateStudio("studioCopy.s7eb336e42cb5") : translateStudio("studioCopy.s46e152919d00")}</span>
                        </span>
                        <Checkbox checked={pinned} disabled={pinDisabled} onChange={onTogglePin} aria-label={translateStudio("studioCopy.s54896ddaafc0", { p0: skillDisplayText(skill) })}>
                            <span className="text-xs" style={{ color: theme.node.muted }} title={pinDisabled ? translateStudio("studioCopy.s2005a84432a6", { p0: AGENT_PINNED_SKILL_LIMIT }) : undefined}>
                                {translateStudio("studioCopy.sd4b3f49cd2e4")}
                            </span>
                        </Checkbox>
                    </div>
                ) : null}
            </div>
            {!installedView ? (
                <Button size="small" type="text" className="!shrink-0 !px-2" disabled={installed} onClick={onInstall}>
                    {installed ? translateStudio("studioCopy.sa8b6c39dcabf") : translateStudio("studioCopy.s7a8a11ead507")}
                </Button>
            ) : null}
        </div>
    );
}

function McpWorkspace({ tab, onTabChange }: { tab: AgentMCPSettingsTab; onTabChange: (tab: AgentMCPSettingsTab) => void }) {
    return (
        <div className="canvas-agent-settings-scroll flex min-h-0 flex-1 flex-col overflow-hidden p-4">
            <Suspense
                fallback={
                    <p className="text-caption text-muted-foreground" role="status">
                        {translateStudio("studioCopy.s826108550ba0")}
                    </p>
                }
            >
                <MCPManager initialTab={tab} onTabChange={onTabChange} />
            </Suspense>
        </div>
    );
}

function ContextWorkspace({ props, theme }: { props: AgentSettingsProps; theme: CanvasTheme }) {
    return (
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-5">
            <div className="rounded-xl p-4" style={{ background: theme.node.fill }}>
                <div className="text-sm font-semibold">{translateStudio("studioCopy.sa2796fa662f1")}</div>
                <div className="mt-1 text-[var(--fs-label)] opacity-45">{translateStudio("studioCopy.s185663c8bc4a")}</div>
            </div>
            <div className="mt-4 space-y-1">
                {contextOptions.map((option) => {
                    const active = props.contextScope.includes(option.value);
                    return (
                        <button
                            key={option.value}
                            type="button"
                            className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left"
                            style={{ background: active ? theme.accent.primarySoft : theme.node.fill }}
                            onClick={() => props.onContextToggle(option.value)}
                            aria-pressed={active}
                        >
                            <span className="grid size-5 shrink-0 place-items-center rounded" style={{ background: active ? theme.accent.primary : theme.node.panel, color: active ? theme.accent.onPrimary : theme.node.muted }}>
                                {active ? <Check className="size-3" /> : null}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-xs font-medium">{option.label}</span>
                                <span className="mt-0.5 block text-[var(--fs-label)] opacity-45">{option.description}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function BudgetWorkspace({ props, theme }: { props: AgentSettingsProps; theme: CanvasTheme }) {
    return (
        <div className="thin-scrollbar min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <div className="rounded-xl p-4" style={{ background: theme.node.fill }}>
                <div className="text-sm font-semibold">{translateStudio("studioCopy.s6a2280e0ce21")}</div>
                <p className="mt-2 text-xs opacity-60">{translateStudio("studioCopy.s09a700ed6206")}</p>
            </div>
            <BudgetInput label={translateStudio("studioCopy.seb7d4676a11a")} hint={translateStudio("studioCopy.sa2742389fae9")} value={props.maxCredits} onChange={props.onMaxCreditsChange} theme={theme} />
            <BudgetInput label={translateStudio("studioCopy.s81dee2fb1158")} hint={translateStudio("studioCopy.s44e7e8da6914")} value={props.maxGenerationTasks} onChange={props.onMaxGenerationTasksChange} theme={theme} />
            <BudgetInput label={translateStudio("studioCopy.s30a15c8ac0df")} hint={translateStudio("studioCopy.s9f3c5a19f24e")} value={props.maxVideoSeconds} onChange={props.onMaxVideoSecondsChange} theme={theme} />
        </div>
    );
}

function SettingRow({ theme, icon, title, summary, onClick }: { theme: CanvasTheme; icon: ReactNode; title: string; summary: string; onClick: () => void }) {
    return (
        <button type="button" className="canvas-agent-setting-row flex w-full min-w-0 items-center gap-3 rounded-xl p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2" onClick={onClick}>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: theme.node.fill, color: theme.node.muted }}>
                {icon}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[var(--fs-ui)] font-medium">{title}</span>
                <span className="mt-1 block text-xs leading-5" style={{ color: theme.node.muted }}>
                    {summary}
                </span>
            </span>
            <ChevronRight className="size-4 shrink-0" style={{ color: theme.node.muted }} />
        </button>
    );
}
function TabButton({ active, label, onClick, theme }: { active: boolean; label: string; onClick: () => void; theme: CanvasTheme }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            className="min-w-0 flex-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2"
            style={{ background: active ? theme.toolbar.itemHover : "transparent", color: active ? theme.node.text : theme.node.muted }}
            onClick={onClick}
        >
            {label}
        </button>
    );
}
function SettingLabel({ label, hint }: { label: string; hint?: string }) {
    return (
        <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span>{label}</span>
            {hint ? <span className="text-[var(--fs-label)] font-normal opacity-40">{hint}</span> : null}
        </div>
    );
}
function BudgetInput({ label, hint, value, onChange, theme }: { label: string; hint: string; value: string; onChange: (value: string) => void; theme: CanvasTheme }) {
    return (
        <label className="block">
            <span className="flex items-center justify-between text-xs font-medium">
                <span>{label}</span>
                <span className="text-[var(--fs-label)] opacity-40">{hint}</span>
            </span>
            <Input size="large" value={value} onChange={(event) => onChange(event.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className="mt-2 !rounded-lg" style={{ background: theme.node.fill }} />
        </label>
    );
}
function sectionTitle(section: SettingsSection) {
    return section === "profile"
        ? translateStudio("studioCopy.sfda7f41aad5c")
        : section === "memories"
          ? translateStudio("studioCopy.sb4f35b276ab5")
          : section === "skills"
            ? "Skills"
            : section === "mcp"
              ? translateStudio("studioCopy.seae26ec79b5c")
              : section === "context"
                ? translateStudio("studioCopy.s6fc38ef3602f")
                : translateStudio("studioCopy.sbd8dbd572473");
}
function sectionSubtitle(section: SettingsSection) {
    return section === "profile"
        ? translateStudio("studioCopy.s43a6e339bc0f")
        : section === "memories"
          ? translateStudio("studioCopy.s6490fbe3fd28")
          : section === "skills"
            ? translateStudio("studioCopy.s65a5fb2a45ae")
            : section === "mcp"
              ? translateStudio("studioCopy.s474add014309")
              : section === "context"
                ? translateStudio("studioCopy.s0f4d715b5956")
                : translateStudio("studioCopy.s445cd0478885");
}

export function agentPermissionLabel(mode: AgentPermissionMode) {
    return permissionOptions.find((option) => option.value === mode)?.label || translateStudio("studioCopy.sd682b9e1392c");
}
export function agentPermissionShortLabel(mode: AgentPermissionMode) {
    return permissionOptions.find((option) => option.value === mode)?.short || translateStudio("studioCopy.s64d021080a5f");
}
export function agentPermissionVisual(mode: AgentPermissionMode) {
    const option = permissionOptions.find((item) => item.value === mode) || permissionOptions[0];
    return { color: option.color, soft: `color-mix(in srgb, ${option.color} 12%, transparent)`, icon: option.icon };
}
export function agentPermissionMenuItems(mode: AgentPermissionMode, onChange: (mode: AgentPermissionMode) => void) {
    return permissionOptions.map((option) => ({
        key: option.value,
        label: <span>{option.label}</span>,
        icon: mode === option.value ? <Check className="size-3.5" style={{ color: option.color }} /> : <option.icon className="size-3.5" style={{ color: option.color }} />,
        onClick: () => onChange(option.value),
    }));
}
