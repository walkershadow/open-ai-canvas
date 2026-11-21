import { currentLocale, translate as translateStudio } from "@/i18n";
import { studioDisplayText } from "@/lib/studio-display-text";
import { CollectionToolbar } from "@/components/layout/collection-toolbar";
import { App, Button, Input, Modal, Typography } from "antd";
import { Switch } from "@/components/ui/base/switch";
import { AudioLines, CalendarDays, CheckCircle2, Clock3, CreditCard, ExternalLink, Film, FolderOpen, Image as ImageIcon, MessageSquareText, PlugZap, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { EmptyState } from "@/components/ui/product/empty-state";
import { PageHeader } from "@/components/layout/workspace-page";
import { listRegisteredPlugins } from "@/lib/plugins/plugin-registry";
import { pluginMatchesSearch } from "@/lib/plugins/plugin-search";
import "@/lib/plugins/builtin";
import { EAGLE_PLUGIN_ID } from "@/lib/plugins/builtin/eagle";
import { PROMPT_OPTIMIZER_PLUGIN_ID } from "@/lib/plugins/builtin/prompt-optimizer";
import { RUNNINGHUB_PLUGIN_ID } from "@/lib/plugins/builtin/workflows";
import { isOfficialApplicationPluginId } from "@/lib/plugins/official-applications";
import type { PluginManifest, RegisteredPlugin } from "@/lib/plugins/plugin-types";
import { getEagleLibrary, type EagleFolder } from "@/services/api/eagle";
import { fetchPlugins, setUserPluginEnabled, type BackendPlugin, type PluginState } from "@/services/api/plugins";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { usePluginStore } from "@/stores/use-plugin-store";
import { useUserStore } from "@/stores/use-user-store";

import { PluginDetailsModal } from "./plugin-documentation-modals";
import "./plugins.css";
import { Select } from "@/components/ui/base/select";

const categoryLabels: Record<string, string> = {
    provider: translateStudio("studioCopy.s8d77406d95bc"),
    "payment-provider": translateStudio("studioCopy.s2ca956168fb3"),
    "canvas-node": translateStudio("canvasB.mention.canvasNodes"),
    workflow: translateStudio("library.tasks.model.workflow"),
    transform: translateStudio("studioCopy.s2b657bf166f0"),
    "asset-source": translateStudio("create.page.sourcesSummary"),
    "ai-capability": translateStudio("studioCopy.s809d89459633"),
    "usage-observer": translateStudio("studioCopy.s016805b38b57"),
    agent: translateStudio("studioCopy.s2df7697dbb61"),
    "import-export": translateStudio("studioCopy.s31a048a499dd"),
};

const surfaceLabels: Record<string, string> = {
    node: translateStudio("canvasB.mention.canvasNodes"),
    fullscreen: translateStudio("studioCopy.sed0a9740bc38"),
    hybrid: translateStudio("studioCopy.s49d59091dd9f"),
    "asset-source": translateStudio("library.assets.page.title"),
};

const permissionLabels: Record<string, string> = {
    "canvas.read": translateStudio("studioCopy.s43677fcc9314"),
    "canvas.write": translateStudio("studioCopy.s90a3fa29afbe"),
    "asset.read": translateStudio("studioCopy.s82af3e722543"),
    "asset.search": translateStudio("library.picker.search"),
    "asset.import": translateStudio("studioCopy.s31e6150da2b3"),
    "asset.upload": translateStudio("studioCopy.s493ee58f81f5"),
    "generation.run": translateStudio("studioCopy.s55fcc332aed6"),
    "ai.text": translateStudio("studioCopy.sfb57673f5829"),
    "media.read": translateStudio("studioCopy.s129b7df70fe5"),
    "external.open": translateStudio("studioCopy.sf5740423f2e9"),
};

const protocolSectionMeta = [
    { key: "text", label: translateStudio("studioCopy.sb1c479571410"), description: translateStudio("studioCopy.s0c21a44a63c5"), icon: MessageSquareText },
    { key: "image", label: translateStudio("studioCopy.sfcd7a825d317"), description: translateStudio("studioCopy.s8e4977471635"), icon: ImageIcon },
    { key: "video", label: translateStudio("studioCopy.s3e1ed3d60591"), description: translateStudio("studioCopy.s6b48fb784257"), icon: Film },
    { key: "audio", label: translateStudio("studioCopy.sfd5ed6b0125d"), description: translateStudio("studioCopy.s95dfede77e8e"), icon: AudioLines },
    { key: "payment", label: translateStudio("studioCopy.s2ca956168fb3"), description: translateStudio("studioCopy.sc464b94b992e"), icon: CreditCard },
] as const;

export default function PluginsPage() {
    const { message } = App.useApp();
    const navigate = useNavigate();
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const user = useUserStore((state) => state.user);
    const features = useUserStore((state) => state.features);
    const installations = usePluginStore((state) => state.installations);
    const ensurePlugin = usePluginStore((state) => state.ensurePlugin);
    const setEnabled = usePluginStore((state) => state.setEnabled);
    const setRuntimeStatuses = usePluginStore((state) => state.setRuntimeStatuses);
    const setPluginStates = usePluginStore((state) => state.setPluginStates);
    const pluginStates = usePluginStore((state) => state.pluginStates);
    const updateConfig = usePluginStore((state) => state.updateConfig);
    const builtinPlugins = useMemo(() => listRegisteredPlugins(), []);
    const [backendPlugins, setBackendPlugins] = useState<BackendPlugin[]>([]);
    const [backendPluginsLoading, setBackendPluginsLoading] = useState(false);
    const [settingsPluginId, setSettingsPluginId] = useState<string | null>(null);
    const [detailsPluginId, setDetailsPluginId] = useState<string | null>(null);
    const [detailsRestoreFocus, setDetailsRestoreFocus] = useState(false);
    const [search, setSearch] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "disabled">("all");
    const [trustFilter, setTrustFilter] = useState<"all" | "trusted">("all");
    const [eagleBaseUrl, setEagleBaseUrl] = useState("http://localhost:41595");
    const [eagleAutoUploadGenerated, setEagleAutoUploadGenerated] = useState(false);
    const [eagleGeneratedFolderId, setEagleGeneratedFolderId] = useState("");
    const [eagleFolders, setEagleFolders] = useState<EagleFolder[]>([]);
    const [eagleFoldersLoading, setEagleFoldersLoading] = useState(false);
    const [eagleFoldersError, setEagleFoldersError] = useState("");

    useEffect(() => {
        for (const plugin of builtinPlugins) ensurePlugin(plugin.manifest);
    }, [builtinPlugins, ensurePlugin]);

    const reloadBackendPlugins = async () => {
        setBackendPluginsLoading(true);
        try {
            const result = await fetchPlugins();
            setBackendPlugins(Array.isArray(result.plugins) ? result.plugins : []);
            setPluginStates(result.states || {});
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s853593506473"));
            setBackendPlugins([]);
        } finally {
            setBackendPluginsLoading(false);
        }
    };

    useEffect(() => {
        void reloadBackendPlugins();
    }, [user?.id]);

    const remotePlugins = useMemo(() => backendPlugins.map(toRegisteredPlugin), [backendPlugins]);
    const registeredPlugins = useMemo(() => {
        const byId = new Map(builtinPlugins.map((plugin) => [plugin.manifest.id, plugin]));
        for (const plugin of remotePlugins) byId.set(plugin.manifest.id, plugin);
        return [...byId.values()];
    }, [builtinPlugins, remotePlugins]);
    const backendPluginById = useMemo(() => new Map(backendPlugins.map((plugin) => [plugin.manifest.id, plugin])), [backendPlugins]);

    const eagle = installations.find((item) => item.manifest.id === EAGLE_PLUGIN_ID);

    useEffect(() => {
        const configured = eagle?.config.baseUrl;
        if (typeof configured === "string" && configured.trim()) setEagleBaseUrl(configured);
        const autoUpload = eagle?.config.autoUploadGenerated;
        setEagleAutoUploadGenerated(autoUpload === true || autoUpload === "true");
        const folderId = eagle?.config.generatedFolderId;
        setEagleGeneratedFolderId(typeof folderId === "string" ? folderId : "");
    }, [eagle?.config.baseUrl, eagle?.config.autoUploadGenerated, eagle?.config.generatedFolderId]);

    const filteredPlugins = useMemo(() => {
        return registeredPlugins.filter((plugin) => {
            const state = pluginStates[plugin.manifest.id];
            const isApplicationPlugin = backendPluginById.get(plugin.manifest.id)?.management?.kind === "application" || isOfficialApplicationPluginId(plugin.manifest.id);
            if (user?.role !== "admin" && !features.systemPluginsVisibleToUsers && !isApplicationPlugin) return false;
            const installation = installations.find((item) => item.manifest.id === plugin.manifest.id);
            const enabled = state?.effectiveEnabled ?? Boolean(installation?.enabled);
            const manifest = plugin.manifest;
            if (!pluginMatchesSearch(manifest, search) && ![studioDisplayText(manifest.name), studioDisplayText(manifest.description)].some((text) => text.toLowerCase().includes(search.trim().toLowerCase()))) return false;
            if (categoryFilter !== "all" && !pluginMatchesCategory(manifest, categoryFilter)) return false;
            if (trustFilter === "trusted" && !manifest.trusted) return false;
            if (statusFilter === "enabled" && !enabled) return false;
            if (statusFilter === "disabled" && enabled) return false;
            return true;
        });
    }, [backendPluginById, categoryFilter, features.systemPluginsVisibleToUsers, installations, pluginStates, registeredPlugins, search, statusFilter, trustFilter, user?.role]);

    const pluginSections = useMemo(
        () =>
            [
                ...protocolSectionMeta.map((section) => ({ ...section, plugins: filteredPlugins.filter((plugin) => pluginMatchesCategory(plugin.manifest, section.key)) })),
                { key: "other", label: translateStudio("studioCopy.sad04ac90bfb9"), description: translateStudio("studioCopy.s5c74b1b3dc92"), icon: PlugZap, plugins: filteredPlugins.filter((plugin) => pluginMatchesCategory(plugin.manifest, "other")) },
            ].filter((section) => categoryFilter === "all" || section.key === categoryFilter),
        [categoryFilter, filteredPlugins],
    );

    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const selectCategory = (key: string) => {
        setCategoryFilter(key);
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = 0;
        }
    };

    const categoryCounts = useMemo(() => {
        const visiblePlugins = registeredPlugins.filter((plugin) => user?.role === "admin" || features.systemPluginsVisibleToUsers || isOfficialApplicationPluginId(plugin.manifest.id));
        const counts: Record<string, number> = { all: visiblePlugins.length, text: 0, image: 0, video: 0, audio: 0, payment: 0, other: 0 };
        for (const plugin of visiblePlugins) {
            for (const section of protocolSectionMeta) {
                if (pluginMatchesCategory(plugin.manifest, section.key)) counts[section.key] += 1;
            }
            if (pluginMatchesCategory(plugin.manifest, "other")) counts.other += 1;
        }
        return counts;
    }, [features.systemPluginsVisibleToUsers, registeredPlugins, user?.role]);

    const settingsPlugin = settingsPluginId ? registeredPlugins.find((plugin) => plugin.manifest.id === settingsPluginId) : undefined;
    const settingsInstallation = settingsPlugin ? installations.find((item) => item.manifest.id === settingsPlugin.manifest.id) : undefined;
    const settingsEnabled = settingsPlugin ? (pluginStates[settingsPlugin.manifest.id]?.effectiveEnabled ?? Boolean(settingsInstallation?.enabled)) : false;
    const detailsPlugin = detailsPluginId ? registeredPlugins.find((plugin) => plugin.manifest.id === detailsPluginId) : undefined;

    const hasPluginConfiguration = (plugin: RegisteredPlugin) => Boolean(plugin.manifest.configuration?.fields?.length);
    const canConfigurePlugin = (plugin: RegisteredPlugin) => Boolean(pluginStates[plugin.manifest.id]?.canConfigure) && (hasPluginConfiguration(plugin) || plugin.manifest.id === RUNNINGHUB_PLUGIN_ID);

    const isPluginEnabled = (plugin: RegisteredPlugin, installation = installations.find((item) => item.manifest.id === plugin.manifest.id)) => pluginStates[plugin.manifest.id]?.effectiveEnabled ?? Boolean(installation?.enabled);

    const togglePlugin = async (plugin: RegisteredPlugin, enabled: boolean) => {
        try {
            const next = await setUserPluginEnabled(plugin.manifest.id, enabled);
            setEnabled(plugin.manifest.id, enabled);
            setPluginStates({ ...usePluginStore.getState().pluginStates, [next.pluginId]: next });
            if (next.pluginId === RUNNINGHUB_PLUGIN_ID) {
                setRuntimeStatuses({ ...usePluginStore.getState().runtimeStatuses, [next.pluginId]: next.effectiveEnabled ? "enabled" : "disabled" });
            }
            message.success(`${plugin.manifest.name}${enabled ? translateStudio("account.layout.oss.enabled") : translateStudio("studioCopy.sa8c3698b5b8c")}`);
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s1681c5570d7b"));
        }
    };

    const loadEagleFolders = async (url = eagleBaseUrl) => {
        setEagleFoldersLoading(true);
        setEagleFoldersError("");
        try {
            const result = await getEagleLibrary(url.trim().replace(/\/$/, ""));
            setEagleFolders(result.library.folders || []);
        } catch (reason) {
            setEagleFoldersError(reason instanceof Error ? reason.message : translateStudio("studioCopy.s1d76f2b5b4cb"));
            setEagleFolders([]);
        } finally {
            setEagleFoldersLoading(false);
        }
    };

    const saveEagleConfig = () => {
        const baseUrl = eagleBaseUrl.trim().replace(/\/$/, "");
        if (!/^https?:\/\//i.test(baseUrl)) {
            message.error(translateStudio("studioCopy.sfbf0795e34cc"));
            return;
        }
        updateConfig(EAGLE_PLUGIN_ID, { baseUrl, autoUploadGenerated: eagleAutoUploadGenerated, generatedFolderId: eagleGeneratedFolderId });
        message.success(translateStudio("studioCopy.sec7e0bed9028"));
    };

    return (
        <main className="app-workspace-page plugins-page flex h-full min-h-0 flex-col text-foreground">
            <div ref={scrollContainerRef} className="app-workspace-scroll min-h-0 flex-1 overflow-y-auto">
                <div className="plugins-page-layout">
                    <aside className="plugins-sidebar" aria-label={translateStudio("studioCopy.s0e280a6bf437")}>
                        <div className="plugins-sidebar-heading">
                            <PageHeader title={translateStudio("nav.tools.plugins")} description={translateStudio("studioCopy.sac50947809bf")} />
                        </div>
                        <nav className="plugins-sidebar-nav">
                            <button type="button" className={`plugins-sidebar-item${categoryFilter === "all" ? " is-active" : ""}`} aria-current={categoryFilter === "all" ? "page" : undefined} onClick={() => selectCategory("all")}>
                                <span className="plugins-sidebar-item-label">
                                    <PlugZap className="size-4" />
                                    {translateStudio("studioCopy.s9f342a217c21")}
                                </span>
                                <span>{categoryCounts.all}</span>
                            </button>
                            {protocolSectionMeta.map((section) => {
                                const SectionIcon = section.icon;
                                return (
                                    <button
                                        key={section.key}
                                        type="button"
                                        className={`plugins-sidebar-item${categoryFilter === section.key ? " is-active" : ""}`}
                                        aria-current={categoryFilter === section.key ? "page" : undefined}
                                        onClick={() => selectCategory(section.key)}
                                    >
                                        <span className="plugins-sidebar-item-label">
                                            <SectionIcon className="size-4" />
                                            {section.label}
                                        </span>
                                        <span>{categoryCounts[section.key] || 0}</span>
                                    </button>
                                );
                            })}
                            <button type="button" className={`plugins-sidebar-item${categoryFilter === "other" ? " is-active" : ""}`} aria-current={categoryFilter === "other" ? "page" : undefined} onClick={() => selectCategory("other")}>
                                <span className="plugins-sidebar-item-label">
                                    <PlugZap className="size-4" />
                                    {translateStudio("studioCopy.sad04ac90bfb9")}
                                </span>
                                <span>{categoryCounts.other}</span>
                            </button>
                        </nav>
                    </aside>
                    <div className="plugins-page-content">
                        <CollectionToolbar
                            label={translateStudio("studioCopy.sac2f20eeab93")}
                            trailing={
                                <div className="plugins-toolbar-actions">
                                    <Button icon={<RefreshCw className="size-4" />} loading={backendPluginsLoading} onClick={() => void reloadBackendPlugins()}>
                                        {translateStudio("studioCopy.s5ae1766d5e0f")}
                                    </Button>
                                    {user?.role === "admin" ? (
                                        <Button type="primary" onClick={() => navigate("/admin/plugins")}>
                                            {translateStudio("studioCopy.s927d4fee3087")}
                                        </Button>
                                    ) : null}
                                </div>
                            }
                        >
                            <Input
                                className="plugins-search"
                                prefix={<Search className="size-4 text-foreground/38" aria-hidden="true" />}
                                value={search}
                                allowClear
                                placeholder={translateStudio("studioCopy.s21d5e64e4463")}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                            <Select
                                className="plugins-filter"
                                value={statusFilter}
                                options={[
                                    { value: "all", label: translateStudio("library.ark.expiry.all") },
                                    { value: "enabled", label: translateStudio("account.layout.oss.enabled") },
                                    { value: "disabled", label: translateStudio("studioCopy.sa8c3698b5b8c") },
                                ]}
                                onChange={(value) => setStatusFilter(value as "all" | "enabled" | "disabled")}
                                aria-label={translateStudio("studioCopy.sdf92cab4c6f3")}
                            />
                            <Select
                                className="plugins-filter"
                                value={trustFilter}
                                options={[
                                    { value: "all", label: translateStudio("studioCopy.s9f357adb6100") },
                                    { value: "trusted", label: translateStudio("studioCopy.sec9edbb2d975") },
                                ]}
                                onChange={(value) => setTrustFilter(value as "all" | "trusted")}
                                aria-label={translateStudio("studioCopy.sbe09e1c4fe98")}
                            />
                        </CollectionToolbar>

                        {filteredPlugins.length ? (
                            <div className="plugins-sections">
                                {pluginSections.map((section) => {
                                    const SectionIcon = section.icon;
                                    return (
                                        <section
                                            key={section.key}
                                            id={`plugin-section-${section.key}`}
                                            className="plugin-section"
                                            data-category={section.key === "image" ? "creative" : section.key === "video" ? "drama" : section.key === "audio" ? "social" : section.key === "payment" ? "ecommerce" : undefined}
                                        >
                                            <header className="plugin-section-heading">
                                                <span className="plugin-section-icon">
                                                    <SectionIcon className="size-4" />
                                                </span>
                                                <div>
                                                    <h2>{section.label}</h2>
                                                    <p>{section.description}</p>
                                                </div>
                                                <span className="plugin-section-count">{section.plugins.length}</span>
                                            </header>
                                            {section.plugins.length ? (
                                                <div className="plugins-grid">
                                                    {section.plugins.map((plugin) => {
                                                        const installation = installations.find((item) => item.manifest.id === plugin.manifest.id);
                                                        const remote = backendPluginById.get(plugin.manifest.id);
                                                        const enabled = isPluginEnabled(plugin, installation);
                                                        const trusted = Boolean(plugin.manifest.trusted);
                                                        const state = pluginStates[plugin.manifest.id];
                                                        const sourceLabel = pluginSourceLabel(plugin, state);
                                                        const canConfigure = canConfigurePlugin(plugin);
                                                        return (
                                                            <section key={plugin.manifest.id} className={`product-collection-card plugin-card library-card-surface${trusted ? " is-trusted" : ""}`}>
                                                                <button
                                                                    type="button"
                                                                    className="plugin-card-main"
                                                                    aria-label={translateStudio("studioCopy.sa37e0ce5393f", { p0: studioDisplayText(plugin.manifest.name) })}
                                                                    onClick={(event) => {
                                                                        const openedByKeyboard = event.detail === 0;
                                                                        setDetailsRestoreFocus(openedByKeyboard);
                                                                        setDetailsPluginId(plugin.manifest.id);
                                                                        if (!openedByKeyboard) event.currentTarget.blur();
                                                                    }}
                                                                >
                                                                    <div className="plugin-card-heading">
                                                                        <span className={`plugin-icon-tile${trusted ? " is-trusted" : ""}`} aria-hidden="true">
                                                                            <SectionIcon className="size-5" />
                                                                        </span>
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="plugin-card-title-row">
                                                                                <h3>{studioDisplayText(plugin.manifest.name)}</h3>
                                                                                <span className="plugin-version">v{plugin.manifest.version}</span>
                                                                            </div>
                                                                            <div className="plugin-card-labels">
                                                                                <span className={`plugin-source-label${plugin.source !== "uploaded" && !(state?.canToggle || isOfficialApplicationPluginId(plugin.manifest.id)) ? " is-system" : ""}`}>
                                                                                    {sourceLabel}
                                                                                </span>
                                                                                {trusted ? (
                                                                                    <span className="plugin-trust-label">
                                                                                        <ShieldCheck className="size-3.5" />
                                                                                        {translateStudio("studioCopy.sec9edbb2d975")}
                                                                                    </span>
                                                                                ) : null}
                                                                                <span className="plugin-category-label">
                                                                                    {contributionKindsFor(plugin.manifest)
                                                                                        .map((kind) => categoryLabels[kind] ?? kind)
                                                                                        .join(" · ")}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                    </div>

                                                                    <p className="plugin-card-description">{studioDisplayText(plugin.manifest.description)}</p>

                                                                    <div className="plugin-card-meta">
                                                                        <span>
                                                                            <CalendarDays className="size-3.5" />
                                                                            {translateStudio("studioCopy.sb61f333b91b2")} {formatPluginDate(plugin.manifest.publishedAt)}
                                                                        </span>
                                                                        <span>
                                                                            <Clock3 className="size-3.5" />
                                                                            {translateStudio("canvasA.assetView.updated")} {formatPluginDate(plugin.manifest.updatedAt)}
                                                                        </span>
                                                                    </div>

                                                                    <div className="plugin-card-tags">
                                                                        {(plugin.manifest.surfaces || []).map((surface) => (
                                                                            <span key={surface}>{surfaceLabels[surface] ?? surface}</span>
                                                                        ))}
                                                                        {(plugin.manifest.contributes?.providers || []).flatMap((provider) =>
                                                                            (provider.capabilities || []).map((capability) => (
                                                                                <span key={`${provider.id}-${capability}`} title={`Provider: ${studioDisplayText(provider.label)} (${provider.id})`}>
                                                                                    {provider.kind === "processing" ? translateStudio("studioCopy.s3aa1b1df8380") : translateStudio("studioCopy.s9a8f12925c5c")} ·{" "}
                                                                                    {provider.kind === "processing"
                                                                                        ? translateStudio("studioCopy.sf23971028a2f", { p0: capabilityLabel(capability) })
                                                                                        : translateStudio("studioCopy.sc77b2580de6c", { p0: capabilityLabel(capability) })}
                                                                                </span>
                                                                            )),
                                                                        )}
                                                                        {plugin.manifest.contributes?.providers?.some((provider) => provider.poll) ? <span>{translateStudio("studioCopy.s5c073e7c7383")}</span> : null}
                                                                        <span>
                                                                            {(plugin.manifest.permissions || []).length}
                                                                            {translateStudio("studioCopy.s1f6b99ff6cb9")}
                                                                        </span>
                                                                    </div>
                                                                </button>

                                                                <div className="plugin-card-actions">
                                                                    <span role="status" className={`settings-channel-status ${enabled ? "is-ready" : ""}`}>
                                                                        <i aria-hidden="true" />
                                                                        {!state?.platformAvailable && state?.blockedReason ? state.blockedReason : enabled ? translateStudio("account.layout.oss.enabled") : translateStudio("studioCopy.sa8c3698b5b8c")}
                                                                    </span>
                                                                    <Switch
                                                                        className="plugin-state-switch"
                                                                        disabled={!state?.canToggle}
                                                                        checked={enabled}
                                                                        aria-label={translateStudio("studioCopy.s87fb7d8ca105", {
                                                                            p0: studioDisplayText(plugin.manifest.name),
                                                                            p1: enabled ? translateStudio("studioCopy.sc9725274b12c") : translateStudio("studioCopy.sf432db2d1eba"),
                                                                        })}
                                                                        title={state?.blockedReason}
                                                                        onChange={(checked) => void togglePlugin(plugin, checked)}
                                                                    />
                                                                    {canConfigure ? (
                                                                        <Button
                                                                            className="plugin-settings-button"
                                                                            icon={<Settings2 className="size-4" />}
                                                                            aria-expanded={settingsPluginId === plugin.manifest.id}
                                                                            aria-haspopup="dialog"
                                                                            onClick={() => setSettingsPluginId(plugin.manifest.id)}
                                                                        >
                                                                            {translateStudio("nav.tools.settings")}
                                                                        </Button>
                                                                    ) : null}
                                                                </div>

                                                                {installation?.lastError || remote?.error ? (
                                                                    <Typography.Text type="danger" className="plugin-error" role="alert">
                                                                        {installation?.lastError || remote?.error}
                                                                    </Typography.Text>
                                                                ) : null}
                                                            </section>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <div className="plugin-section-empty-hint">
                                                    <span>{translateStudio("studioCopy.s9eaf92ab2849")}</span>
                                                </div>
                                            )}
                                        </section>
                                    );
                                })}
                            </div>
                        ) : (
                            <EmptyState
                                className="min-h-[260px] rounded-[var(--plugins-card-radius)] bg-foreground/[0.03]"
                                icon={SlidersHorizontal}
                                title={translateStudio("studioCopy.s4daf11f43690")}
                                description={translateStudio("studioCopy.saa110045e72d")}
                                action={
                                    <Button
                                        onClick={() => {
                                            setSearch("");
                                            setCategoryFilter("all");
                                            setStatusFilter("all");
                                            setTrustFilter("all");
                                        }}
                                    >
                                        {translateStudio("studioCopy.s657d9cbf45ec")}
                                    </Button>
                                }
                            />
                        )}

                        <Modal
                            className="workspace-modal workspace-modal-wide plugin-settings-modal"
                            title={settingsPlugin ? translateStudio("studioCopy.s2d0711a8ac6e", { p0: studioDisplayText(settingsPlugin.manifest.name) }) : null}
                            open={Boolean(settingsPlugin)}
                            centered
                            footer={null}
                            destroyOnHidden
                            onCancel={() => setSettingsPluginId(null)}
                            styles={{ body: { maxHeight: "min(72vh, 760px)", overflowY: "auto", overscrollBehavior: "contain" } }}
                        >
                            {settingsPlugin ? (
                                <div className="plugin-settings-panel plugin-settings-modal-panel">
                                    <div className="plugin-settings-heading">
                                        <div>
                                            <p>{translateStudio("studioCopy.sdb14d9db6e2f")}</p>
                                        </div>
                                        {settingsPlugin.manifest.trusted ? (
                                            <span className="plugin-trust-label">
                                                <ShieldCheck className="size-3.5" />
                                                {translateStudio("studioCopy.sec9edbb2d975")}
                                            </span>
                                        ) : (
                                            <span className="plugin-category-label">{translateStudio("studioCopy.se8c2f716daae")}</span>
                                        )}
                                    </div>

                                    {settingsPlugin.manifest.id === EAGLE_PLUGIN_ID ? (
                                        <>
                                            <div className="plugin-settings-fields">
                                                <div className="min-w-0">
                                                    <label htmlFor="eagle-base-url">{translateStudio("studioCopy.s730dd966be42")}</label>
                                                    <Input id="eagle-base-url" aria-label={translateStudio("studioCopy.s730dd966be42")} value={eagleBaseUrl} onChange={(event) => setEagleBaseUrl(event.target.value)} placeholder="http://localhost:41595" />
                                                    <p>
                                                        {translateStudio("studioCopy.sf339e48b9064")}
                                                        {brandName}
                                                        {translateStudio("studioCopy.s34007f103ed1")}
                                                    </p>
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="plugin-setting-label-row">
                                                        <label htmlFor="eagle-auto-upload-generated">{translateStudio("studioCopy.sb57283bee6f5")}</label>
                                                        <Switch id="eagle-auto-upload-generated" checked={eagleAutoUploadGenerated} onChange={setEagleAutoUploadGenerated} aria-label={translateStudio("studioCopy.s856ddf2ad48f")} />
                                                    </div>
                                                    <p>
                                                        {translateStudio("studioCopy.sc58cec87658c")}
                                                        {brandName}
                                                        {translateStudio("studioCopy.sc0c30c2a2adf")}
                                                    </p>
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="plugin-setting-label-row">
                                                        <label htmlFor="eagle-generated-folder">{translateStudio("studioCopy.s2ff884f9b852")}</label>
                                                        <Button type="link" size="small" loading={eagleFoldersLoading} onClick={() => void loadEagleFolders()}>
                                                            {translateStudio("studioCopy.s496ecb90cc7e")}
                                                        </Button>
                                                    </div>
                                                    <Select
                                                        id="eagle-generated-folder"
                                                        aria-label={translateStudio("studioCopy.s2ff884f9b852")}
                                                        showSearch
                                                        allowClear
                                                        value={eagleGeneratedFolderId || undefined}
                                                        placeholder={translateStudio("studioCopy.sdf150f904860")}
                                                        optionFilterProp="label"
                                                        options={[{ value: "__root__", label: translateStudio("studioCopy.sdf150f904860") }, ...eagleFolderOptions(eagleFolders)]}
                                                        onChange={(value) => setEagleGeneratedFolderId(value === "__root__" || !value ? "" : value)}
                                                    />
                                                    <p>{eagleFoldersError || translateStudio("studioCopy.s1708be7156c8")}</p>
                                                </div>
                                            </div>
                                            <div className="plugin-settings-actions">
                                                <Button type="primary" icon={<CheckCircle2 className="size-4" />} onClick={saveEagleConfig}>
                                                    {translateStudio("studioCopy.s6e584e3d5ce6")}
                                                </Button>
                                                <Button icon={<FolderOpen className="size-4" />} disabled={!settingsEnabled} onClick={() => navigate("/plugins/eagle")}>
                                                    {translateStudio("studioCopy.s7138fd5f8720")}
                                                </Button>
                                                <Button icon={<ExternalLink className="size-4" />} href="https://api.eagle.cool/" target="_blank">
                                                    {translateStudio("studioCopy.sf57318eb586a")}
                                                </Button>
                                            </div>
                                        </>
                                    ) : settingsPlugin.manifest.id === PROMPT_OPTIMIZER_PLUGIN_ID ? (
                                        <div className="rounded-[var(--r-md)] border border-border/60 bg-muted/25 px-3 py-3 text-[var(--fs-body)] leading-6 text-foreground/70">
                                            <p>{translateStudio("studioCopy.s3210c0aeecda")}</p>
                                            <p className="mt-2 text-[var(--fs-micro)] text-foreground/50">{translateStudio("studioCopy.sae32b12afaf7")}</p>
                                        </div>
                                    ) : settingsPlugin.manifest.id === RUNNINGHUB_PLUGIN_ID ? (
                                        <div className="plugin-settings-empty">
                                            <p>{translateStudio("studioCopy.s30167557e6f5")}</p>
                                            <Button
                                                type="primary"
                                                icon={<ExternalLink className="size-4" />}
                                                onClick={() => {
                                                    setSettingsPluginId(null);
                                                    navigate("/settings?section=runninghub");
                                                }}
                                            >
                                                {translateStudio("studioCopy.s8a5ad701e7a2")}
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="plugin-settings-empty">
                                            {translateStudio("studioCopy.sc7c56e5bb0d1", {
                                                p0:
                                                    contributionKindsFor(settingsPlugin.manifest)
                                                        .map((kind) => categoryLabels[kind] || kind)
                                                        .join("、") || translateStudio("studioCopy.s524a0bd8be90"),
                                            })}
                                        </div>
                                    )}

                                    <div className="plugin-permissions">
                                        <div>
                                            <span>{translateStudio("studioCopy.s83958ac96362")}</span>
                                            {(settingsPlugin.manifest.surfaces || []).map((surface) => surfaceLabels[surface] ?? surface).join("、") || translateStudio("studioCopy.s522d41097d0e")}
                                        </div>
                                        <div>
                                            <span>{translateStudio("studioCopy.s581db087b455")}</span>
                                            {(settingsPlugin.manifest.permissions || []).map((permission) => permissionLabels[permission] ?? permission).join("、")}
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                        </Modal>
                        <PluginDetailsModal plugin={detailsPlugin} restoreFocus={detailsRestoreFocus} onClose={() => setDetailsPluginId(null)} />
                    </div>
                </div>
            </div>
        </main>
    );
}

function formatPluginDate(value?: string) {
    if (!value) return translateStudio("studioCopy.s7450cc5b16e2");
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? new Intl.DateTimeFormat(currentLocale(), { year: "numeric", month: "short", day: "numeric" }).format(timestamp) : translateStudio("studioCopy.s7450cc5b16e2");
}

function toRegisteredPlugin(plugin: BackendPlugin): RegisteredPlugin {
    return {
        manifest: {
            ...plugin.manifest,
            permissions: Array.isArray(plugin.manifest?.permissions) ? plugin.manifest.permissions : [],
            contributes: plugin.manifest?.contributes || {},
        },
        source: plugin.source,
    };
}

function pluginSourceLabel(plugin: RegisteredPlugin, state?: PluginState) {
    if (plugin.source === "uploaded") return translateStudio("studioCopy.s441b1c3e757b");
    if (plugin.source === "system") return translateStudio("studioCopy.sd0e313828295");
    if (state?.canToggle || isOfficialApplicationPluginId(plugin.manifest.id)) return translateStudio("studioCopy.s59e5c012024c");
    return translateStudio("studioCopy.sd0e313828295");
}

function contributionKindsFor(manifest: PluginManifest): string[] {
    const contributions = manifest.contributes || {};
    const kinds: string[] = [];
    if (contributions.providers?.length) kinds.push("provider");
    if (contributions.paymentProviders?.length) kinds.push("payment-provider");
    if (contributions.workflows?.length) kinds.push("workflow");
    if (contributions.canvasNodes?.length) kinds.push("canvas-node");
    if (contributions.transforms?.length) kinds.push("transform");
    if (contributions.assetSources?.length) kinds.push("asset-source");
    if (contributions.aiCapabilities?.length) kinds.push("ai-capability");
    if (contributions.usageObservers?.length) kinds.push("usage-observer");
    if (contributions.agents?.length) kinds.push("agent");
    if (contributions.importExport?.length) kinds.push("import-export");
    return kinds;
}

function providerCapabilitiesFor(manifest: PluginManifest) {
    return [...new Set((manifest.contributes?.providers || []).flatMap((provider) => provider.capabilities || []))];
}

function pluginMatchesCategory(manifest: PluginManifest, category: string) {
    const providerCapabilities = providerCapabilitiesFor(manifest);
    const isPaymentProtocol = Boolean(manifest.contributes?.paymentProviders?.length);
    if (category === "payment") return isPaymentProtocol;
    if (category === "other") return !isPaymentProtocol && providerCapabilities.length === 0;
    return providerCapabilities.includes(category as "text" | "image" | "video" | "audio");
}

function capabilityLabel(value: string) {
    return (
        ({ text: translateStudio("studioCopy.sdd81861811e5"), image: translateStudio("studioCopy.sd24c10d37db0"), video: translateStudio("studioCopy.sc20f7618d330"), audio: translateStudio("studioCopy.s296c632ec857") } as Record<string, string>)[value] ||
        value
    );
}

function eagleFolderOptions(folders: EagleFolder[]) {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const pathFor = (folder: EagleFolder) => {
        const path: string[] = [];
        const seen = new Set<string>();
        let current: EagleFolder | undefined = folder;
        while (current && !seen.has(current.id)) {
            seen.add(current.id);
            path.unshift(current.name);
            current = current.parentId ? byId.get(current.parentId) : undefined;
        }
        return path.join(" / ");
    };
    return folders.map((folder) => ({ value: folder.id, label: pathFor(folder) })).sort((left, right) => left.label.localeCompare(right.label, "zh-CN"));
}
