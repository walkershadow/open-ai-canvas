import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getModelCatalog } from "@/services/api/logical-models";
import { useUserStore } from "@/stores/use-user-store";
import { useLocaleStore } from "@/stores/use-locale-store";
import { catalogGroups, isRecommended } from "./catalog";
import "./discover.css";

export default function ModelsPage() {
    const zh = useLocaleStore((s) => s.locale === "zh-CN");
    const userId = useUserStore((s) => s.user?.id);
    const [capability, setCapability] = useState("all");
    const [search, setSearch] = useState("");
    const [expanded, setExpanded] = useState(false);
    const catalog = useQuery({ queryKey: ["model-marketplace", userId || "guest"], queryFn: getModelCatalog });
    const groups = catalogGroups(catalog.data?.channels || [], capability, search);
    const labels: Record<string, string> = zh ? { all: "全部", video: "视频", image: "图片", text: "文本", audio: "音频" } : { all: "All", video: "Video", image: "Images", text: "Text", audio: "Audio" };
    return (
        <main className="discover-page">
            <header>
                <h1>{zh ? "模型广场" : "Model marketplace"}</h1>
                <p>{zh ? "在线模型与当前账号价格。推荐分类及分类内的具体推荐模型优先。" : "Live models and account pricing. Recommended families and individual models appear first."}</p>
                <Link to="/docs">{zh ? "API 与 MCP 文档" : "API & MCP documentation"}</Link>
            </header>
            <nav className="discover-filters" aria-label={zh ? "模型类型" : "Model types"}>
                {Object.entries(labels).map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={key === capability} onClick={() => setCapability(key)}>
                        {label}
                    </button>
                ))}
            </nav>
            <div className="discover-search">
                <input aria-label={zh ? "搜索模型" : "Search models"} placeholder={zh ? "搜索分类、具体模型名称或 API ID" : "Search family, model name or API ID"} value={search} onChange={(e) => setSearch(e.target.value)} />
                <button type="button" onClick={() => setExpanded(!expanded)}>
                    {expanded ? (zh ? "全部折叠" : "Collapse all") : zh ? "全部展开" : "Expand all"}
                </button>
            </div>
            <p>
                {groups.length} {zh ? "分类" : "families"} · {groups.reduce((n, g) => n + g.models.length, 0)} {zh ? "模型" : "models"}
            </p>
            {catalog.isPending && <p role="status">{zh ? "加载中…" : "Loading…"}</p>}
            {catalog.isError && (
                <p role="alert">
                    {zh ? "目录读取失败" : "Could not load catalog"}{" "}
                    <button type="button" onClick={() => void catalog.refetch()}>
                        {zh ? "重试" : "Retry"}
                    </button>
                </p>
            )}
            {!catalog.isPending && !catalog.isError && groups.length === 0 && <p>{zh ? "暂无匹配的在线模型" : "No matching online models"}</p>}
            <div className="discover-model-grid">
                {groups.map((group) => (
                    <details key={`${group.capability}:${group.name}:${expanded}`} open={expanded} className="discover-model-group">
                        <summary>
                            <strong>{group.name}</strong>
                            <span>
                                {labels[group.capability]} · {group.models.length}
                                {group.models.some(isRecommended) ? (zh ? " · 含推荐模型" : " · Recommended") : ""}
                            </span>
                            <code>{group.models[0].modelKey}</code>
                        </summary>
                        {group.models.map((model) => (
                            <article key={model.id}>
                                <h2>{model.modelKey}</h2>
                                {isRecommended(model) && <span className="discover-recommended">{zh ? "推荐" : "Recommended"}</span>}
                                <p>
                                    API ID: <code>{model.id}</code>
                                </p>
                                {model.description && <p>{model.description}</p>}
                                <p>
                                    {zh ? "协议" : "Protocol"}: {model.protocol}
                                </p>
                                <ul>
                                    {model.priceTiers.map((tier) => (
                                        <li key={tier.id}>
                                            {Object.entries(tier.selector || {})
                                                .map(([k, v]) => `${k}: ${v}`)
                                                .join(" · ") || tier.resolution}{" "}
                                            {tier.billingMode === "token" ? `${zh ? "输入/输出" : "Input/output"}: ${tier.inputTokenPriceMicrocredits / 1e6} / ${tier.outputTokenPriceMicrocredits / 1e6}` : tier.unitPriceMicrocredits / 1e6}{" "}
                                            {zh ? "积分" : "credits"} / {tier.billingMode === "token" ? "1M tokens" : tier.billingMode === "per_second" ? (zh ? "秒" : "second") : zh ? "次" : "request"}
                                        </li>
                                    ))}
                                </ul>
                                <small>{zh ? "最终扣费以提交时的规格与报价为准。" : "Final billing depends on selected parameters and the submission quote."}</small>
                            </article>
                        ))}
                    </details>
                ))}
            </div>
        </main>
    );
}
