import { translate as translateStudio } from "@/i18n";
import { App, Button, ColorPicker, Dropdown, Input, Popover } from "antd";
import type { TextAreaRef } from "antd/es/input/TextArea";
import { AppModal } from "@/components/ui/product/app-modal";
import { Tooltip } from "@/components/ui/base/tooltip";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Code2, Eraser, Highlighter, Italic, Link2, List, ListOrdered, Minus, MoreHorizontal, Quote, Redo2, Strikethrough, Underline, Undo2, X } from "lucide-react";

import { SegmentedControl } from "@/components/ui/base/segmented-control";
import { isMarkdownText } from "@/lib/canvas/canvas-text-format";
import { MarkdownTextPreview } from "./canvas-markdown-text-preview";
import { canvasThemes } from "@/lib/canvas-theme";
import { createCanvasRichTextExtensions, isSafeCanvasRichTextLink } from "@/lib/canvas/canvas-rich-text";
import { canvasRichTextChangeMap, mergeCanvasRichText, mergeCanvasText } from "@/lib/canvas/canvas-text-merge";
import { useActiveTheme } from "@/stores/canvas/use-canvas-theme-store";
import { type CanvasNodeData } from "@/types/canvas";
import { useCanvasTextLease } from "./use-canvas-text-lease";

type CanvasTextEditorModalProps = {
    node: CanvasNodeData | null;
    open: boolean;
    onClose: () => void;
    onFormatChange?: (nodeId: string, format: "plain" | "markdown") => void;
    onChange: (nodeId: string, title: string, content: string, richText: Record<string, unknown>) => Promise<void> | void;
};

export function CanvasTextEditorModal({ node, open, onClose, onChange, onFormatChange }: CanvasTextEditorModalProps) {
    const theme = canvasThemes[useActiveTheme()];
    const [title, setTitle] = useState("");
    const [markdownContent, setMarkdownContent] = useState("");
    const markdownEditorRef = useRef<TextAreaRef | null>(null);
    const isMarkdown = isMarkdownText(node);
    const [markdownPreview, setMarkdownPreview] = useState(false);
    const textLease = useCanvasTextLease(node?.id || "");
    const compositionRef = useRef<{ nodeId: string; content: string; richText: Record<string, unknown> } | null>(null);
    const draftRef = useRef({ node, title, markdownContent, onChange, textLease });
    draftRef.current = { node, title, markdownContent, onChange, textLease };
    const publish = (content: string, richText: Record<string, unknown>, nextTitle = draftRef.current.title) => {
        const current = draftRef.current;
        if (!current.node || current.node.metadata?.locked || !current.textLease.input()) return;
        void Promise.resolve()
            .then(() => current.onChange(current.node!.id, nextTitle, content, richText))
            .catch((error) => {
                console.warn(translateStudio("studioCopy.sfc92d8b7d1bd"), error);
            });
    };
    const publishRef = useRef(publish);
    publishRef.current = publish;
    const editor = useEditor({
        immediatelyRender: false,
        extensions: createCanvasRichTextExtensions(translateStudio("studioCopy.s2d13e1539e38")),
        content: emptyTextDocument(),
        editorProps: {
            attributes: {
                class: "min-h-full px-8 py-7 text-[var(--fs-body-lg)] leading-7 outline-none sm:px-12 lg:px-16",
                "aria-label": translateStudio("studioCopy.sccec947c5468"),
            },
            handleDOMEvents: {
                compositionstart: (view) => {
                    const current = draftRef.current.node;
                    if (current) compositionRef.current = { nodeId: current.id, content: view.state.doc.textContent, richText: view.state.doc.toJSON() };
                    return false;
                },
                compositionend: () => {
                    requestAnimationFrame(() => {
                        const base = compositionRef.current;
                        compositionRef.current = null;
                        const current = draftRef.current.node,
                            active = editorRef.current;
                        if (!base || !active || active.isDestroyed || current?.id !== base.nodeId) return;
                        const remote = current.metadata?.richText?.type === "doc" ? current.metadata.richText : plainTextDocument(current.metadata?.content || "");
                        const merged = mergeCanvasRichText(base.richText, remote, active.getJSON());
                        applyEditorContent(active, merged.richText);
                        publishRef.current(merged.content, merged.richText);
                    });
                    return false;
                },
            },
        },
        onUpdate: ({ editor: updated }) => {
            if (!compositionRef.current) publishRef.current(updated.getText({ blockSeparator: "\n" }).trimEnd(), updated.getJSON() as Record<string, unknown>);
        },
    });
    const editorRef = useRef(editor);
    editorRef.current = editor;

    const readOnly = Boolean(node?.metadata?.locked);
    useEffect(() => {
        editor?.setEditable(!readOnly, false);
    }, [editor, readOnly]);

    useEffect(() => {
        if (!open || !node) return;
        setTitle(node.title || translateStudio("studioCopy.sdd81861811e5"));
        setMarkdownContent(node.metadata?.content || "");
        if (isMarkdown) {
            window.setTimeout(() => markdownEditorRef.current?.focus(), 0);
            return;
        }
        if (!editor) return;
        editor.commands.setContent((node.metadata?.richText as JSONContent | undefined) || plainTextDocument(node.metadata?.content || ""), { emitUpdate: false });
        window.setTimeout(() => editor.commands.focus("start"), 0);
    }, [editor, node?.id, isMarkdown, open]);

    useEffect(() => {
        if (!open || !node || editor?.view.composing || compositionRef.current) return;
        setTitle(node.title || "");
        setMarkdownContent(node.metadata?.content || "");
        if (editor && !isMarkdown) {
            const content = (node.metadata?.richText as JSONContent | undefined) || plainTextDocument(node.metadata?.content || "");
            if (JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) applyEditorContent(editor, content);
        }
    }, [editor, node, open, textLease.pending, isMarkdown]);

    const characterCount = isMarkdown ? markdownContent.length : editor?.storage.characterCount?.characters?.() || 0;
    const wordCount = useMemo(() => countWords(isMarkdown ? markdownContent : editor?.getText() || ""), [characterCount, editor, isMarkdown, markdownContent]);

    const close = () => onClose();

    return (
        <AppModal
            className="canvas-text-editor-modal"
            open={open && Boolean(node)}
            title={null}
            footer={null}
            closable={false}
            centered
            destroyOnHidden
            width="min(1180px, calc(100vw - 24px))"
            onCancel={close}
            flush
            styles={{ container: { borderRadius: 8 } }}
        >
            <section className="flex h-[min(88dvh,840px)] flex-col overflow-hidden" style={{ background: theme.node.panel, color: theme.node.text }}>
                <header className="flex h-13 shrink-0 items-center gap-3 border-b px-3" style={{ borderColor: theme.node.stroke }}>
                    <Input
                        variant="borderless"
                        value={title}
                        readOnly={readOnly}
                        onChange={(event) => {
                            if (readOnly) return;
                            const value = event.target.value;
                            setTitle(value);
                            draftRef.current.title = value;
                            publish(
                                isMarkdown ? markdownContent : editor?.getText({ blockSeparator: "\n" }).trimEnd() || "",
                                isMarkdown ? (node?.metadata?.richText as Record<string, unknown>) || {} : (editor?.getJSON() as Record<string, unknown>) || {},
                                value,
                            );
                        }}
                        className="!h-9 min-w-0 max-w-[360px] flex-1 !px-1 text-sm font-semibold"
                        placeholder={translateStudio("studioCopy.s89005c738233")}
                        aria-label={translateStudio("studioCopy.s89005c738233")}
                    />
                    <span className="hidden shrink-0 text-[var(--fs-label)] sm:inline" style={{ color: theme.node.muted }}>
                        {translateStudio("studio.textCounts", { characters: characterCount, words: wordCount })}
                    </span>
                    {onFormatChange && node ? (
                        <SegmentedControl<"plain" | "markdown">
                            size="sm"
                            value={isMarkdown ? "markdown" : "plain"}
                            disabled={readOnly}
                            options={[
                                { value: "plain", label: translateStudio("studioCopy.sdd81861811e5") },
                                { value: "markdown", label: "Markdown" },
                            ]}
                            onChange={(format) => {
                                if (textLease.input()) onFormatChange(node.id, format);
                            }}
                        />
                    ) : null}
                    <span className="ml-auto hidden text-[var(--fs-label)] sm:inline" style={{ color: theme.node.muted }}>
                        {translateStudio("studioCopy.sef9c8902c71f")}
                    </span>
                    <Tooltip title={translateStudio("studioCopy.s3fd47edce45b")}>
                        <Button size="small" type="text" icon={<X className="size-4" />} aria-label={translateStudio("studioCopy.s4b464a292f3c")} onClick={close} />
                    </Tooltip>
                </header>

                {isMarkdown ? (
                    <div className="flex h-10 shrink-0 items-center border-b px-4 text-xs font-medium" style={{ borderColor: theme.node.stroke, color: theme.node.muted }}>
                        <SegmentedControl<"edit" | "preview">
                            size="sm"
                            value={markdownPreview ? "preview" : "edit"}
                            options={[
                                { value: "edit", label: translateStudio("studioCopy.s051836569928") },
                                { value: "preview", label: translateStudio("studioCopy.s13d61fea9f17") },
                            ]}
                            onChange={(value) => setMarkdownPreview(value === "preview")}
                        />
                    </div>
                ) : (
                    <div inert={readOnly || undefined} className={readOnly ? "shrink-0 opacity-50" : "shrink-0"}>
                        <TextEditorToolbar editor={readOnly ? null : editor} />
                    </div>
                )}

                <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto" style={{ background: theme.canvas.background }}>
                    <div className="mx-auto min-h-full w-full max-w-[920px] [&_.ProseMirror]:min-h-[calc(min(88dvh,840px)-126px)] [&_.ProseMirror_a]:text-blue-600 [&_.ProseMirror_a]:underline [&_.ProseMirror_blockquote]:my-4 [&_.ProseMirror_blockquote]:rounded-md [&_.ProseMirror_blockquote]:bg-foreground/5 [&_.ProseMirror_blockquote]:px-4 [&_.ProseMirror_blockquote]:py-2 [&_.ProseMirror_blockquote]:opacity-70 [&_.ProseMirror_code]:rounded [&_.ProseMirror_code]:bg-black/6 [&_.ProseMirror_code]:px-1 [&_.ProseMirror_code]:py-0.5 dark:[&_.ProseMirror_code]:bg-white/8 [&_.ProseMirror_h1]:mb-4 [&_.ProseMirror_h1]:mt-6 [&_.ProseMirror_h1]:text-3xl [&_.ProseMirror_h1]:font-semibold [&_.ProseMirror_h2]:mb-3 [&_.ProseMirror_h2]:mt-5 [&_.ProseMirror_h2]:text-2xl [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h3]:mb-2 [&_.ProseMirror_h3]:mt-4 [&_.ProseMirror_h3]:text-xl [&_.ProseMirror_h3]:font-semibold [&_.ProseMirror_hr]:my-6 [&_.ProseMirror_li]:my-1 [&_.ProseMirror_ol]:my-3 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6 [&_.ProseMirror_p]:my-2 [&_.ProseMirror_pre]:my-4 [&_.ProseMirror_pre]:overflow-x-auto [&_.ProseMirror_pre]:rounded-md [&_.ProseMirror_pre]:bg-black/90 [&_.ProseMirror_pre]:p-4 [&_.ProseMirror_pre]:text-white [&_.ProseMirror_ul]:my-3 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-foreground/35 [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]">
                        {isMarkdown && markdownPreview && node ? (
                            <MarkdownTextPreview node={{ ...node, metadata: { ...node.metadata, content: markdownContent } }} theme={theme} />
                        ) : isMarkdown ? (
                            <Input.TextArea
                                ref={markdownEditorRef}
                                value={markdownContent}
                                readOnly={readOnly}
                                onChange={(event) => {
                                    if (readOnly) return;
                                    setMarkdownContent(event.target.value);
                                    draftRef.current.markdownContent = event.target.value;
                                    if (compositionRef.current) return;
                                    publish(event.target.value, {});
                                }}
                                onCompositionStart={(event) => {
                                    if (node) compositionRef.current = { nodeId: node.id, content: event.currentTarget.value, richText: {} };
                                }}
                                onCompositionEnd={(event) => {
                                    const base = compositionRef.current;
                                    compositionRef.current = null;
                                    if (!base) return;
                                    const merged = mergeCanvasText(base.content, draftRef.current.node?.metadata?.content || "", event.currentTarget.value);
                                    event.currentTarget.value = merged;
                                    setMarkdownContent(merged);
                                    draftRef.current.markdownContent = merged;
                                    publish(merged, {});
                                }}
                                placeholder={translateStudio("studioCopy.sb252c0cdcb3c")}
                                autoSize={false}
                                className="!min-h-[calc(min(88dvh,840px)-126px)] !h-full !resize-none !border-0 !bg-transparent !px-8 !py-7 !text-sm !leading-7 !shadow-none focus:!border-0 focus:!shadow-none sm:!px-12 lg:!px-16"
                                aria-label={translateStudio("studioCopy.s39dfcbf3e407")}
                            />
                        ) : (
                            <EditorContent editor={editor} />
                        )}
                    </div>
                </div>

                <footer className="flex h-8 shrink-0 items-center gap-3 border-t px-3 text-[var(--fs-tiny)]" style={{ borderColor: theme.node.stroke, color: theme.node.muted }}></footer>
            </section>
        </AppModal>
    );
}

function applyEditorContent(editor: Editor, content: JSONContent) {
    const next = editor.schema.nodeFromJSON(content);
    const mapping = canvasRichTextChangeMap(editor.state.doc, next);
    const from = mapping.map(editor.state.selection.from, 1),
        to = mapping.map(editor.state.selection.to, 1);
    editor.chain().setMeta("addToHistory", false).setContent(content, { emitUpdate: false }).setTextSelection({ from, to }).run();
}

function TextEditorToolbar({ editor }: { editor: Editor | null }) {
    const { message } = App.useApp();
    const theme = canvasThemes[useActiveTheme()];
    const [, setToolbarVersion] = useState(0);
    const [linkOpen, setLinkOpen] = useState(false);
    const [linkValue, setLinkValue] = useState("");

    useEffect(() => {
        if (!editor) return;
        const update = () => setToolbarVersion((value) => value + 1);
        editor.on("selectionUpdate", update);
        editor.on("transaction", update);
        return () => {
            editor.off("selectionUpdate", update);
            editor.off("transaction", update);
        };
    }, [editor]);

    const blockKey = editor?.isActive("heading", { level: 1 }) ? "1" : editor?.isActive("heading", { level: 2 }) ? "2" : editor?.isActive("heading", { level: 3 }) ? "3" : "paragraph";
    const blockOptions = [
        { key: "paragraph", label: translateStudio("studio.paragraph") },
        { key: "1", label: translateStudio("studioCopy.s01688534704e") },
        { key: "2", label: translateStudio("studioCopy.se4b20eb0491d") },
        { key: "3", label: translateStudio("studioCopy.s58d87d61e367") },
    ];
    const blockLabel = blockOptions.find((option) => option.key === blockKey)!.label;
    const alignment = editor?.isActive({ textAlign: "center" }) ? "center" : editor?.isActive({ textAlign: "right" }) ? "right" : editor?.isActive({ textAlign: "justify" }) ? "justify" : "left";
    const alignmentIcon = alignment === "center" ? <AlignCenter /> : alignment === "right" ? <AlignRight /> : alignment === "justify" ? <AlignJustify /> : <AlignLeft />;
    const applyLink = () => {
        const href = linkValue.trim();
        if (!editor) return;
        if (href && !isSafeCanvasRichTextLink(href)) {
            message.error(translateStudio("studioCopy.s346a2a43346f"));
            return;
        }
        if (href) editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
        else editor.chain().focus().unsetLink().run();
        setLinkOpen(false);
    };

    return (
        <div className="hide-scrollbar flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b px-2" style={{ borderColor: theme.node.stroke, background: theme.node.panel }}>
            <EditorToolButton label={translateStudio("studioCopy.s926a50b98ece")} onClick={() => editor?.chain().focus().undo().run()}>
                <Undo2 />
            </EditorToolButton>
            <EditorToolButton label={translateStudio("studioCopy.s03717b6f1070")} onClick={() => editor?.chain().focus().redo().run()}>
                <Redo2 />
            </EditorToolButton>
            <ToolbarDivider />
            <Dropdown
                trigger={["click"]}
                menu={{
                    selectedKeys: [blockKey],
                    items: blockOptions,
                    onClick: ({ key }) =>
                        key === "paragraph"
                            ? editor?.chain().focus().setParagraph().run()
                            : editor
                                  ?.chain()
                                  .focus()
                                  .toggleHeading({ level: Number(key) as 1 | 2 | 3 })
                                  .run(),
                }}
            >
                <button
                    type="button"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium outline-none hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/8"
                    aria-label={translateStudio("studioCopy.s7db6cd85414a")}
                >
                    <span>{blockLabel}</span>
                    <ChevronDown className="size-3" />
                </button>
            </Dropdown>
            <EditorToolButton label={translateStudio("studioCopy.sf6da93ed21e7")} active={Boolean(editor?.isActive("bold"))} onClick={() => editor?.chain().focus().toggleBold().run()}>
                <Bold />
            </EditorToolButton>
            <EditorToolButton label={translateStudio("studioCopy.s217901c51a44")} active={Boolean(editor?.isActive("italic"))} onClick={() => editor?.chain().focus().toggleItalic().run()}>
                <Italic />
            </EditorToolButton>
            <EditorToolButton label={translateStudio("studioCopy.sd3b4a22b4725")} active={Boolean(editor?.isActive("underline"))} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
                <Underline />
            </EditorToolButton>
            <EditorToolButton label={translateStudio("studioCopy.s5b050892a8d5")} active={Boolean(editor?.isActive("strike"))} onClick={() => editor?.chain().focus().toggleStrike().run()}>
                <Strikethrough />
            </EditorToolButton>
            <ToolbarDivider />
            <Dropdown
                trigger={["click"]}
                menu={{
                    selectedKeys: [alignment],
                    items: [
                        { key: "left", icon: <AlignLeft className="size-3.5" />, label: translateStudio("studioCopy.s2bd74486069f") },
                        { key: "center", icon: <AlignCenter className="size-3.5" />, label: translateStudio("studioCopy.s4cc3885c182e") },
                        { key: "right", icon: <AlignRight className="size-3.5" />, label: translateStudio("studioCopy.s331c711e0660") },
                        { key: "justify", icon: <AlignJustify className="size-3.5" />, label: translateStudio("studioCopy.sc5cd15befd20") },
                    ],
                    onClick: ({ key }) => editor?.chain().focus().setTextAlign(key).run(),
                }}
            >
                <button type="button" className="inline-flex size-8 shrink-0 items-center justify-center gap-0.5 rounded-md outline-none hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/8" aria-label={translateStudio("studioCopy.s033e9bfd45bc")}>
                    <span className="[&_svg]:size-3.5">{alignmentIcon}</span>
                    <ChevronDown className="size-2.5" />
                </button>
            </Dropdown>
            <EditorToolButton label={translateStudio("studioCopy.s9ee5773e25a9")} active={Boolean(editor?.isActive("bulletList"))} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
                <List />
            </EditorToolButton>
            <EditorToolButton label={translateStudio("studioCopy.s5d0bb2712dc8")} active={Boolean(editor?.isActive("orderedList"))} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
                <ListOrdered />
            </EditorToolButton>
            <EditorToolButton label={translateStudio("studioCopy.se0ec651f0dae")} active={Boolean(editor?.isActive("blockquote"))} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
                <Quote />
            </EditorToolButton>
            <Popover
                open={linkOpen}
                onOpenChange={(next) => {
                    setLinkOpen(next);
                    if (next) setLinkValue(String(editor?.getAttributes("link").href || ""));
                }}
                trigger="click"
                placement="bottom"
                content={
                    <div className="flex w-72 gap-2">
                        <Input size="small" value={linkValue} placeholder="https://example.com" onChange={(event) => setLinkValue(event.target.value)} onPressEnter={applyLink} />
                        <Button size="small" type="primary" onClick={applyLink}>
                            {translateStudio("studioCopy.s63c73c4730f4")}
                        </Button>
                    </div>
                }
            >
                <span>
                    <EditorToolButton label={translateStudio("studioCopy.s1ad3caebdf47")} active={Boolean(editor?.isActive("link"))} onClick={() => setLinkOpen(true)}>
                        <Link2 />
                    </EditorToolButton>
                </span>
            </Popover>
            <ToolbarDivider />
            <Tooltip title={translateStudio("studioCopy.sf21ef4aba5ab")}>
                <ColorPicker value={String(editor?.getAttributes("textStyle").color || theme.node.text)} onChangeComplete={(color) => editor?.chain().focus().setColor(color.toHexString()).run()}>
                    <button
                        type="button"
                        className="grid size-8 shrink-0 place-items-center rounded-md text-xs font-semibold outline-none hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/8"
                        aria-label={translateStudio("studioCopy.sf21ef4aba5ab")}
                    >
                        <span className="border-b-2 px-0.5" style={{ borderColor: String(editor?.getAttributes("textStyle").color || theme.node.text) }}>
                            A
                        </span>
                    </button>
                </ColorPicker>
            </Tooltip>
            <Tooltip title={translateStudio("studioCopy.sd1bbaa6f91c1")}>
                <ColorPicker value={String(editor?.getAttributes("highlight").color || "#fde68a")} onChangeComplete={(color) => editor?.chain().focus().toggleHighlight({ color: color.toHexString() }).run()}>
                    <button type="button" className="grid size-8 shrink-0 place-items-center rounded-md outline-none hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/8" aria-label={translateStudio("studioCopy.sd1bbaa6f91c1")}>
                        <Highlighter className="size-3.5" />
                    </button>
                </ColorPicker>
            </Tooltip>
            <Dropdown
                trigger={["click"]}
                placement="bottomRight"
                menu={{
                    items: [
                        { key: "code", icon: <Code2 className="size-3.5" />, label: translateStudio("studioCopy.s6711d91085b9") },
                        { key: "codeBlock", icon: <span className="text-[var(--fs-tiny)] font-semibold">{"<>"}</span>, label: translateStudio("studioCopy.sddb4a628815d") },
                        { key: "rule", icon: <Minus className="size-3.5" />, label: translateStudio("studioCopy.saa00ff616f02") },
                        { type: "divider" },
                        { key: "clear", icon: <Eraser className="size-3.5" />, label: translateStudio("studioCopy.s0e40ec4be29c") },
                    ],
                    onClick: ({ key }) => {
                        if (key === "code") editor?.chain().focus().toggleCode().run();
                        else if (key === "codeBlock") editor?.chain().focus().toggleCodeBlock().run();
                        else if (key === "rule") editor?.chain().focus().setHorizontalRule().run();
                        else if (key === "clear") editor?.chain().focus().clearNodes().unsetAllMarks().run();
                    },
                }}
            >
                <button type="button" className="grid size-8 shrink-0 place-items-center rounded-md outline-none hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/8" aria-label={translateStudio("studioCopy.s2584975be912")}>
                    <MoreHorizontal className="size-4" />
                </button>
            </Dropdown>
        </div>
    );
}

function EditorToolButton({ label, active = false, children, onClick }: { label: string; active?: boolean; children: ReactNode; onClick: () => void }) {
    const theme = canvasThemes[useActiveTheme()];
    return (
        <Tooltip title={label}>
            <button
                type="button"
                aria-label={label}
                aria-pressed={active}
                className="grid size-8 shrink-0 place-items-center rounded-md outline-none transition hover:bg-black/5 focus-visible:ring-2 dark:hover:bg-white/8 [&_svg]:size-3.5"
                style={{ background: active ? theme.toolbar.activeBg : undefined, color: active ? theme.accent.primary : undefined }}
                onClick={onClick}
            >
                {children}
            </button>
        </Tooltip>
    );
}

function ToolbarDivider() {
    return <span className="mx-1 h-5 w-px shrink-0 bg-black/10 dark:bg-white/10" />;
}

function emptyTextDocument(): JSONContent {
    return { type: "doc", content: [{ type: "paragraph" }] };
}

function plainTextDocument(content: string): JSONContent {
    if (!content) return emptyTextDocument();
    return {
        type: "doc",
        content: content.split("\n").map((line) => ({ type: "paragraph", content: line ? [{ type: "text", text: line }] : undefined })),
    };
}

function countWords(content: string) {
    const latinWords = content.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length || 0;
    const cjkCharacters = content.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length || 0;
    return latinWords + cjkCharacters;
}
