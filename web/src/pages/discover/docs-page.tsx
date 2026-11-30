import { useState } from "react";
import { Link, useParams } from "react-router";
import ReactMarkdown from "react-markdown";
import { useLocaleStore } from "@/stores/use-locale-store";
import { docSections, docTitles, docContent, mcpConfig, agentSetup, type DocSection } from "./docs-content";
import "./discover.css";

export default function DocsPage() {
    const { section: selected } = useParams();
    const zh = useLocaleStore((s) => s.locale === "zh-CN");
    const setLocale = useLocaleStore((s) => s.setLocale);
    const [copyStatus, setCopyStatus] = useState("");
    const section = docSections.includes(selected as DocSection) ? (selected as DocSection) : "start";
    const titles = docTitles[zh ? "zh" : "en"];
    const origin = window.location.origin;
    const copy = async (value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopyStatus(zh ? "已复制" : "Copied");
        } catch {
            setCopyStatus(zh ? "复制失败，请手动选择文本" : "Copy failed. Please select the text manually.");
        }
    };
    return (
        <main className="discover-page">
            <header>
                <h1>{zh ? "开发者文档" : "Developer documentation"}</h1>
                <p>
                    {zh ? "本站接入地址（自动使用当前域名，无需另行配置）" : "API origin (automatically uses this website; no extra configuration needed)"}: <code>{origin}</code>
                </p>
                <p>
                    {zh ? "OpenAI 客户端 Base URL" : "OpenAI client Base URL"}: <code>{origin}/v1</code> · MCP: <code>{origin}/mcp</code>
                </p>
                <div className="discover-filters">
                    <button type="button" aria-pressed={zh} onClick={() => setLocale("zh-CN")}>
                        中文
                    </button>
                    <button type="button" aria-pressed={!zh} onClick={() => setLocale("en-US")}>
                        English
                    </button>
                    <Link to="/models">{zh ? "模型广场" : "Model marketplace"}</Link>
                    <Link to="/settings?section=api-keys">{zh ? "API Key 设置" : "API key settings"}</Link>
                </div>
            </header>
            <div className="discover-docs">
                <nav aria-label={zh ? "文档目录" : "Documentation sections"}>
                    {docSections.map((key) => (
                        <Link key={key} to={`/docs/${key}`} aria-current={section === key ? "page" : undefined}>
                            {titles[key]}
                        </Link>
                    ))}
                </nav>
                <article>
                    <h2>{titles[section]}</h2>
                    <ReactMarkdown>{docContent(section, zh, origin)}</ReactMarkdown>
                    {section === "mcp" && (
                        <>
                            <h3>{zh ? "Agent 快速配置" : "Agent quick setup"}</h3>
                            <p>
                                {zh
                                    ? "先在 API Key 创建成功窗口下载 frameisle_api_key.txt，再将下方指令中的 ${frameisle_api_key.txt} 替换为该文件在 Agent 所在电脑上的完整绝对路径。找不到文件时，Agent 会先请你提供正确路径；不要把密钥内容粘贴到聊天中。"
                                    : "Download frameisle_api_key.txt when creating your API key, then replace ${frameisle_api_key.txt} below with its full absolute path on the Agent's computer. If the file is unavailable, the Agent must ask for the correct path first. Do not paste the key into chat."}
                            </p>
                            <button type="button" onClick={() => void copy(agentSetup(origin, zh))}>
                                {zh ? "复制 Agent 安装指令" : "Copy Agent setup instructions"}
                            </button>
                            <pre className="whitespace-pre-wrap break-words">{agentSetup(origin, zh)}</pre>
                            <button type="button" onClick={() => void copy(mcpConfig(origin))}>
                                {zh ? "复制连接配置" : "Copy connection configuration"}
                            </button>
                            <pre>
                                <code>{mcpConfig(origin)}</code>
                            </pre>
                            <p role="status">{copyStatus}</p>
                        </>
                    )}
                </article>
            </div>
        </main>
    );
}
