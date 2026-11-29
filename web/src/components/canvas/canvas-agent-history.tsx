import { currentLocale, translate as translateStudio } from "@/i18n";
import { useMemo, useRef, useState } from "react";
import { Button, Input, Popconfirm, type InputRef } from "antd";
import { ArrowLeft, CircleAlert, Cloud, HardDrive, History, LoaderCircle, MessageSquarePlus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { EmptyState } from "@/components/ui/product/empty-state";
import { markdownPlainText } from "@/lib/markdown-plain-text";
import { cloudAgentConversationServerId, type CloudAgentConversation } from "@/services/cloud-agent-conversations";
import { parseCloudAgentFormAnswer } from "./canvas-cloud-agent-chat-ui";

const clock = new Intl.DateTimeFormat(currentLocale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const monthDay = new Intl.DateTimeFormat(currentLocale(), { month: "long", day: "numeric" });
const yearMonthDay = new Intl.DateTimeFormat(currentLocale(), { year: "numeric", month: "long", day: "numeric" });

function historyPreview(conversation: CloudAgentConversation) {
    const draft = conversation.draft?.trim();
    if (draft) return translateStudio("studioCopy.sc67d8b037a98", { p0: markdownPlainText(draft) });
    for (let index = conversation.messages.length - 1; index >= 0; index--) {
        const message = conversation.messages[index];
        if (message.reasoning || (message.role !== "assistant" && message.role !== "user")) continue;
        if (message.role === "user" && message.text.trimStart().startsWith("{") && parseCloudAgentFormAnswer(message.text)) return translateStudio("studioCopy.sbafc6bb31e77");
        const text = markdownPlainText(message.text);
        if (text) return text;
        if (message.attachments?.length) return message.attachments.map((attachment) => attachment.name).join("、");
    }
    return conversation.messages.length ? translateStudio("studioCopy.s891112cb39ff") : translateStudio("studioCopy.s98b9751bbf85");
}

function highlightMatch(text: string, keyword: string) {
    const index = keyword ? text.toLowerCase().indexOf(keyword) : -1;
    if (index < 0) return text;
    const end = index + keyword.length;
    return (
        <>
            {text.slice(0, index)}
            <mark>{text.slice(index, end)}</mark>
            {text.slice(end)}
        </>
    );
}

export function AgentHistory({
    conversations,
    activeConversationId,
    onBack,
    onNew,
    onOpen,
    onDelete,
    loading,
    error,
    openingId,
    deletingId,
    disabledReason,
    onRefresh,
    onCollapse,
}: {
    conversations: CloudAgentConversation[];
    activeConversationId: string;
    onBack: () => void;
    onNew: () => void;
    onOpen: (conversation: CloudAgentConversation) => void;
    onDelete: (id: string) => void | Promise<void>;
    loading?: boolean;
    error?: string;
    openingId?: string;
    deletingId?: string;
    disabledReason?: string;
    onRefresh?: () => void;
    onCollapse?: () => void;
}) {
    const [query, setQuery] = useState("");
    const inputRef = useRef<InputRef>(null);
    const keyword = query.trim().toLowerCase();
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const rows = useMemo(
        () =>
            conversations
                .filter((item) => item.id !== activeConversationId || item.run || item.messages.length || item.draft?.trim() || cloudAgentConversationServerId(item))
                .map((item) => ({ item, preview: historyPreview(item).slice(0, 160), date: new Date(item.updatedAt) }))
                .sort((left, right) => (right.date.getTime() || 0) - (left.date.getTime() || 0)),
        [conversations, activeConversationId],
    );
    const visible = keyword ? rows.filter(({ item, preview }) => item.title.toLowerCase().includes(keyword) || preview.toLowerCase().includes(keyword)) : rows;
    const groups = Map.groupBy(visible, ({ date }) => {
        if (!Number.isFinite(date.getTime())) return translateStudio("studioCopy.s0a680746ce36");
        if (date.toDateString() === today.toDateString()) return translateStudio("studioCopy.sd5f5a7a01073");
        if (date.toDateString() === yesterday.toDateString()) return translateStudio("studioCopy.s0c184871f658");
        return (date.getFullYear() === today.getFullYear() ? monthDay : yearMonthDay).format(date);
    });
    const disabled = Boolean(disabledReason || openingId);
    return (
        <div className="canvas-agent-history-root flex min-h-0 min-w-0 flex-1 flex-col">
            <header data-agent-drag-handle className="agent-panel-header flex shrink-0 items-center gap-2">
                <Button type="text" shape="circle" icon={<ArrowLeft className="size-4" />} onClick={onBack} aria-label={translateStudio("studioCopy.s39755d00a27c")} />
                <h2 className="canvas-agent-history-heading">{translateStudio("studioCopy.s60636ba247a0")}</h2>
                <span className="canvas-agent-history-count" role="status" aria-label={translateStudio("studioCopy.s37617a8a8c46", { p0: visible.length })}>
                    {keyword ? `${visible.length} / ${rows.length}` : rows.length}
                </span>
                <div className="ml-auto flex items-center">
                    {onRefresh ? (
                        <Button type="text" shape="circle" loading={loading} icon={<RefreshCw className="size-4" />} onClick={onRefresh} aria-label={translateStudio("studioCopy.s0d8885f36a1e")} title={translateStudio("studioCopy.s0d8885f36a1e")} />
                    ) : null}
                    <Button
                        type="text"
                        shape="circle"
                        icon={<MessageSquarePlus className="size-4" />}
                        disabled={disabled}
                        onClick={onNew}
                        aria-label={translateStudio("studioCopy.s6897a8ef070b")}
                        title={disabledReason || translateStudio("studioCopy.s6897a8ef070b")}
                    />
                    {onCollapse ? <Button type="text" shape="circle" icon={<X className="size-4" />} onClick={onCollapse} aria-label={translateStudio("studioCopy.sf2f99eae496f")} title={translateStudio("studioCopy.safd4b783536b")} /> : null}
                </div>
            </header>
            <div className="canvas-agent-history-toolbar">
                <Input
                    ref={inputRef}
                    className="canvas-agent-history-search"
                    prefix={<Search className="size-4" aria-hidden="true" />}
                    allowClear
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={translateStudio("studioCopy.sb7f79308bcae")}
                    placeholder={translateStudio("studioCopy.sb7f79308bcae")}
                />
            </div>
            <div className="canvas-agent-history-scroll thin-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto">
                {error ? (
                    <p role="status" className="canvas-agent-history-notice">
                        <CircleAlert className="size-4 shrink-0" />
                        {error}
                    </p>
                ) : null}
                {disabledReason ? (
                    <p role="status" className="canvas-agent-history-notice">
                        {disabledReason}
                    </p>
                ) : null}
                {Array.from(groups, ([label, entries]) => (
                    <section key={label} className="canvas-agent-history-group" aria-label={label}>
                        <h3>{label}</h3>
                        <ul>
                            {entries.map(({ item, preview, date }) => {
                                const current = item.id === activeConversationId;
                                const cloud = Boolean(cloudAgentConversationServerId(item));
                                return (
                                    <li key={item.id} className="canvas-agent-history-item" data-current={current || undefined}>
                                        <button type="button" className="canvas-agent-history-open" disabled={disabled} onClick={() => onOpen(item)} aria-current={current ? "page" : undefined} title={disabledReason || item.title}>
                                            <span className="canvas-agent-history-headline">
                                                <span className="canvas-agent-history-title">{highlightMatch(item.title, keyword)}</span>
                                                {current ? <span className="canvas-agent-history-current">{translateStudio("studioCopy.scb62ebd689ee")}</span> : null}
                                                {Number.isFinite(date.getTime()) ? <time dateTime={item.updatedAt}>{clock.format(date)}</time> : null}
                                            </span>
                                            <span className="canvas-agent-history-subline">
                                                <span className="canvas-agent-history-source" title={cloud ? translateStudio("studioCopy.sb7fe10d69ee6") : translateStudio("studioCopy.s20565768c489")}>
                                                    {openingId === item.id ? <LoaderCircle className="motion-safe:animate-spin" /> : cloud ? <Cloud /> : <HardDrive />}
                                                    <span className="sr-only">{cloud ? translateStudio("studioCopy.s45a38d424be7") : translateStudio("studioCopy.s8a94c4a1cdbd")}</span>
                                                </span>
                                                <span className="canvas-agent-history-preview" title={preview}>
                                                    {highlightMatch(preview, keyword)}
                                                </span>
                                            </span>
                                        </button>
                                        <Popconfirm
                                            title={cloud ? translateStudio("studio.deleteCloudConversationConfirm") : translateStudio("studioCopy.sd16e439c1c02")}
                                            description={cloud ? translateStudio("studio.deleteCloudConversationHelp") : translateStudio("studioCopy.sd3265f773393")}
                                            okText={translateStudio("studioCopy.s2f9daa828907")}
                                            cancelText={translateStudio("studioCopy.s2cd0f3be8738")}
                                            okButtonProps={{ danger: true }}
                                            onConfirm={() => onDelete(item.id)}
                                            getPopupContainer={(trigger) => trigger.closest<HTMLElement>(".canvas-agent-panel") || trigger.parentElement!}
                                        >
                                            <Button
                                                type="text"
                                                size="small"
                                                shape="circle"
                                                disabled={disabled || Boolean(deletingId && deletingId !== item.id)}
                                                className="canvas-agent-history-delete"
                                                icon={deletingId === item.id ? <LoaderCircle className="size-3.5 motion-safe:animate-spin" /> : <Trash2 className="size-3.5" />}
                                                aria-label={translateStudio("studioCopy.sb9af98595295", { p0: item.title })}
                                                title={disabledReason || (cloud ? translateStudio("studio.deleteCloudConversation") : translateStudio("studioCopy.s7cf1952ccdb2"))}
                                            />
                                        </Popconfirm>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
                {!visible.length && (keyword || (!loading && !error)) ? (
                    <EmptyState
                        icon={keyword ? Search : History}
                        title={keyword ? translateStudio("studioCopy.s90966ce2e02a") : translateStudio("studioCopy.s98a3482e9223")}
                        description={keyword ? translateStudio("studioCopy.s86c9d17bfd41") : translateStudio("studioCopy.s3d5c139ec4f8")}
                        action={
                            keyword ? (
                                <Button
                                    size="small"
                                    onClick={() => {
                                        setQuery("");
                                        inputRef.current?.focus();
                                    }}
                                >
                                    {translateStudio("studioCopy.see32f25f7050")}
                                </Button>
                            ) : (
                                <Button size="small" onClick={onBack}>
                                    {translateStudio("studioCopy.s39755d00a27c")}
                                </Button>
                            )
                        }
                    />
                ) : null}
                {!rows.length && loading && !keyword ? (
                    <p className="canvas-agent-history-notice" role="status">
                        <LoaderCircle className="size-4 motion-safe:animate-spin" />
                        {translateStudio("studioCopy.s8cb83e6faa1c")}
                    </p>
                ) : null}
            </div>
        </div>
    );
}
