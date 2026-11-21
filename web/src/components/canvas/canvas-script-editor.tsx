import { translate as translateStudio } from "@/i18n";
import { Button, Dropdown, Input, InputNumber, Popconfirm, Popover, Segmented, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Clapperboard, Columns3, Copy, Expand, Film, Image as ImageIcon, LockKeyhole, MessageSquare, Minimize2, MoreHorizontal, Pencil, Plus, Search, Square, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Checkbox, CheckboxGroup } from "@/components/ui/base/checkbox";
import { Select } from "@/components/ui/base/select";
import { AppModal } from "@/components/ui/product/app-modal";
import { createStoryboardRow } from "@/lib/canvas/canvas-project-domain";
import { useGlobalAgentStore } from "@/stores/use-global-agent-store";
import type { CanvasConnection, CanvasGenerationBatch, CanvasNodeData, StoryboardColumn, StoryboardRow, StoryboardVideoInputMode } from "@/types/canvas";
import { AssetThumbnail, STORYBOARD_ASSET_ROLE_LABELS } from "./storyboard-assets-cell";
import { generationBatchSummary } from "./canvas-script-node-parts";
import { STORYBOARD_COLUMN_OPTIONS, STORYBOARD_READING_COLUMNS, storyboardGenerationTargets, storyboardReadingColumns } from "./canvas-script-editor-model";
import { StoryboardShotProduction } from "./canvas-script-editor-production";
import "./canvas-script-editor.css";

const EMPTY_ROWS: StoryboardRow[] = [];
const EMPTY_CONNECTIONS: CanvasConnection[] = [];
type DetailTab = "story" | "prompts" | "production";
type TextField = Exclude<StoryboardColumn, "shotNumber" | "durationSeconds" | "assets" | "shotSize">;
const ADVANCED_FIELDS: TextField[] = ["narrativeIntent", "viewerPOV", "performanceBlocking", "emotion", "lightingAndAtmosphere", "timeBeats", "continuityOut"];

/** 连续读稿与单镜编辑工作区；消费工作台表面、文字及选中态 token。 */
export function CanvasScriptEditor({
    node,
    nodes,
    connections = EMPTY_CONNECTIONS,
    batch,
    open,
    onClose,
    onUpdateRows,
    onEditAssets,
    onVisibleColumnsChange,
    onGenerateImages,
    onGenerateVideos,
    onVideoInputModeChange,
    onFocusOutput,
    onRetryBatchItem,
    onStopBatch,
}: {
    node: CanvasNodeData | null;
    nodes: CanvasNodeData[];
    connections?: CanvasConnection[];
    batch?: CanvasGenerationBatch;
    open: boolean;
    onClose: () => void;
    onUpdateRows: (rows: StoryboardRow[]) => void;
    onEditAssets: (rowId: string) => void;
    onVisibleColumnsChange: (columns: StoryboardColumn[]) => void;
    onGenerateImages: (rowIds: string[]) => void;
    onGenerateVideos: (rowIds: string[]) => void;
    onVideoInputModeChange: (mode: StoryboardVideoInputMode) => void;
    onFocusOutput: (nodeId: string) => void;
    onRetryBatchItem?: (batchId: string, itemId: string) => void;
    onStopBatch?: (batchId: string) => void;
}) {
    const [query, setQuery] = useState("");
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [onlySelected, setOnlySelected] = useState(false);
    const [fullscreen, setFullscreen] = useState(true);
    const [activeId, setActiveId] = useState<string>();
    const [detailTab, setDetailTab] = useState<DetailTab>("story");
    const [mobileDetail, setMobileDetail] = useState(false);
    const [focusField, setFocusField] = useState<StoryboardColumn>();
    const [columnsOpen, setColumnsOpen] = useState(false);
    const [rowMenuOpen, setRowMenuOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [tableHeight, setTableHeight] = useState(400);
    const [areaWidth, setAreaWidth] = useState(900);
    const [tableArea, setTableArea] = useState<HTMLDivElement | null>(null);
    const detailRef = useRef<HTMLElement>(null);
    const previousScriptId = useRef<string>(undefined);
    const rows = node?.metadata?.storyboard?.rows || EMPTY_ROWS;
    const readOnly = Boolean(node?.metadata?.locked);
    const busy = node?.metadata?.status === "loading";
    const writeDisabled = readOnly || busy;
    const activeRow = rows.find((row) => row.id === activeId) || rows[0];
    const activeIndex = activeRow ? rows.indexOf(activeRow) : -1;
    const visibleColumns = storyboardReadingColumns(node?.metadata?.storyboard?.visibleColumns);
    const videoInputMode = node?.metadata?.storyboardVideoInputMode || "direct";
    const nodeById = useMemo(() => new Map(nodes.map((item) => [item.id, item])), [nodes]);
    const keywordRows = useMemo(() => {
        const keyword = query.trim().toLowerCase();
        if (!keyword) return rows;
        return rows.filter((row) =>
            [
                String(row.shotNumber),
                ...STORYBOARD_COLUMN_OPTIONS.filter((option) => option.value !== "assets").map((option) => String(row[option.value as Exclude<StoryboardColumn, "assets">] || "")),
                ...row.characters.map((character) => character.characterName),
                ...(row.assetBindings || []).map((binding) => nodeById.get(binding.nodeId)?.title || ""),
            ].some((value) => value.toLowerCase().includes(keyword)),
        );
    }, [nodeById, query, rows]);
    const filteredRows = onlySelected ? keywordRows.filter((row) => selectedIds.includes(row.id)) : keywordRows;
    const selectedRows = rows.filter((row) => selectedIds.includes(row.id));
    const hiddenSelected = selectedRows.filter((row) => !keywordRows.includes(row)).length;
    const targets = node ? storyboardGenerationTargets(node, selectedRows, nodes) : { imageIds: [], videoIds: [], uncertainImageIds: [], uncertainVideoIds: [], missingKeyframeCount: 0 };
    const compact = areaWidth < 680;
    const completedVideos = rows.filter((row) => row.videoNodeId && (nodeById.get(row.videoNodeId)?.metadata?.content || nodeById.get(row.videoNodeId)?.metadata?.storageKey)).length;
    const canStop = batch?.items.some((item) => item.status === "waiting" || item.status === "submitting");

    useEffect(() => {
        if (!open || !node) return;
        if (previousScriptId.current !== node.id) {
            previousScriptId.current = node.id;
            setQuery("");
            setSelectedIds([]);
            setOnlySelected(false);
            setActiveId(undefined);
            setDetailTab("story");
            setMobileDetail(false);
        }
        setFullscreen(true);
        setColumnsOpen(false);
        setRowMenuOpen(false);
        setDeleteOpen(false);
    }, [open, node?.id]);
    useEffect(() => {
        if (!open || !node) return;
        setSelectedIds((current) => current.filter((id) => rows.some((row) => row.id === id)));
    }, [open, rows, node?.id]);
    useEffect(() => {
        if (selectedIds.length === 0) setOnlySelected(false);
    }, [selectedIds.length]);
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || !(event.target instanceof Element)) return;
            if (!event.target.closest(".canvas-script-editor-root, .canvas-script-editor-columns-popover, .canvas-script-editor-row-menu, .canvas-script-editor-delete-popover")) return;
            if (event.target.closest('[role="combobox"][aria-expanded="true"]')) return;
            // 资产预览、菜单与确认浮层先处理自己的 Esc。
            if (!columnsOpen && !rowMenuOpen && !deleteOpen && !fullscreen) return;
            event.preventDefault();
            event.stopPropagation();
            if (deleteOpen) setDeleteOpen(false);
            else if (rowMenuOpen) setRowMenuOpen(false);
            else if (columnsOpen) setColumnsOpen(false);
            else setFullscreen(false);
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [columnsOpen, rowMenuOpen, deleteOpen, fullscreen, open]);
    useLayoutEffect(() => {
        if (!open || !tableArea) return;
        const measure = () => {
            if (tableArea.clientHeight) setTableHeight(Math.max(120, tableArea.clientHeight - 44));
            if (tableArea.clientWidth) setAreaWidth(tableArea.clientWidth);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(tableArea);
        return () => observer.disconnect();
    }, [open, tableArea]);
    useLayoutEffect(() => {
        if (!focusField || !open) return;
        const field = detailRef.current?.querySelector<HTMLElement>(`[data-editor-field="${focusField}"]`);
        const disclosure = field?.closest("details");
        if (disclosure) disclosure.open = true;
        field?.querySelector<HTMLElement>("textarea, input, button")?.focus();
    }, [focusField, activeRow?.id, detailTab, open]);
    useEffect(() => {
        if (!open || !activeRow) return;
        const rowElement = [...(tableArea?.querySelectorAll<HTMLElement>("[data-storyboard-row-id]") || [])].find((element) => element.dataset.storyboardRowId === activeRow.id);
        rowElement?.scrollIntoView?.({ block: "nearest" });
    }, [activeRow?.id, open, tableArea]);

    const selectRow = (row: StoryboardRow, field?: StoryboardColumn) => {
        setActiveId(row.id);
        setMobileDetail(true);
        setFocusField(field);
        setRowMenuOpen(false);
        setDeleteOpen(false);
        if (field) setDetailTab(field === "assets" ? "production" : field.endsWith("Prompt") ? "prompts" : "story");
    };
    const updateRow = (patch: Partial<StoryboardRow>) => {
        if (!activeRow || writeDisabled) return;
        onUpdateRows(rows.map((row) => (row.id === activeRow.id ? { ...row, ...patch } : row)));
    };
    const insertRow = (copy?: StoryboardRow) => {
        if (writeDisabled) return;
        const index = copy ? rows.indexOf(copy) + 1 : activeRow ? activeIndex + 1 : rows.length;
        const next = [...rows];
        const newRow = createStoryboardRow(index + 1);
        // 复制内容时保留资产配置，但产物、预演和任务身份属于原镜头。
        if (copy) Object.assign(newRow, copy, { id: newRow.id, imageNodeId: undefined, videoNodeId: undefined, previsSceneId: undefined, previsSnapshotUrl: undefined, status: "idle", errorDetails: undefined });
        next.splice(index, 0, newRow);
        onUpdateRows(next.map((row, index) => ({ ...row, shotNumber: index + 1 })));
        selectRow(newRow, "plotDescription");
        setQuery("");
        setOnlySelected(false);
    };
    const moveRow = (direction: -1 | 1) => {
        if (writeDisabled || activeIndex < 0 || !rows[activeIndex + direction]) return;
        const next = [...rows];
        [next[activeIndex], next[activeIndex + direction]] = [next[activeIndex + direction], next[activeIndex]];
        onUpdateRows(next.map((row, index) => ({ ...row, shotNumber: index + 1 })));
    };
    const removeRow = () => {
        if (!activeRow || writeDisabled) return;
        const next = rows.filter((row) => row.id !== activeRow.id);
        setActiveId(next[Math.min(activeIndex, next.length - 1)]?.id);
        onUpdateRows(next.map((row, index) => ({ ...row, shotNumber: index + 1 })));
    };
    const discussRow = () => {
        if (!node || !activeRow || writeDisabled) return;
        setActiveId(activeRow.id);
        onClose();
        useGlobalAgentStore.getState().requestPrefill({
            text: translateStudio("studioCopy.se60567c6a75d", { p0: node.id, p1: activeRow.id }),
            displayText: translateStudio("studioCopy.sca04e0431c36", { p0: activeRow.shotNumber }),
        });
    };
    const toggleSelected = (rowId: string) => setSelectedIds((current) => (current.includes(rowId) ? current.filter((id) => id !== rowId) : [...current, rowId]));
    const textField = (field: TextField, minRows = 2) => (
        <label className="canvas-script-editor-field" data-editor-field={field} key={field}>
            <span>{STORYBOARD_COLUMN_OPTIONS.find((option) => option.value === field)?.label}</span>
            <Input.TextArea
                aria-label={translateStudio("studioCopy.s221f5fb2317c", { p0: activeRow?.shotNumber, p1: STORYBOARD_COLUMN_OPTIONS.find((option) => option.value === field)?.label })}
                value={activeRow?.[field] || ""}
                autoSize={{ minRows, maxRows: 14 }}
                disabled={writeDisabled}
                onChange={(event) => updateRow({ [field]: event.target.value })}
            />
        </label>
    );
    const assetSummary = (row: StoryboardRow) => (
        <span className="canvas-script-editor-asset-summary">
            {(row.assetBindings || []).slice(0, 3).map((binding) => (
                <span key={binding.nodeId} title={STORYBOARD_ASSET_ROLE_LABELS[binding.role]} data-role={binding.role}>
                    {nodeById.get(binding.nodeId)?.title || translateStudio("studioCopy.s6fedffbb6f7f")}
                </span>
            ))}
            {row.assetBindings?.length > 3 ? <small>+{row.assetBindings.length - 3}</small> : null}
            {!row.assetBindings?.length ? <small>{translateStudio("studioCopy.s1c0ecd9c779c")}</small> : null}
        </span>
    );
    const columnKeys = compact ? ["shotNumber", "plotDescription"] : ["shotNumber", ...visibleColumns.filter((key) => key !== "shotNumber")];
    const columns: ColumnsType<StoryboardRow> = columnKeys.map((key) => {
        const label = STORYBOARD_COLUMN_OPTIONS.find((option) => option.value === key)?.label || "";
        return {
            key,
            title: key === "plotDescription" && compact ? translateStudio("studioCopy.s79141f7ec033") : label,
            dataIndex: key,
            width: key === "shotNumber" ? 88 : key === "durationSeconds" ? 72 : key === "assets" ? 156 : undefined,
            fixed: key === "shotNumber" ? "left" : undefined,
            render: (_: unknown, row: StoryboardRow) => {
                const field = key === "plotDescription" && !row.plotDescription && row.videoMotionPrompt ? "videoMotionPrompt" : key;
                const value = field === "assets" ? "" : String(row[field as Exclude<StoryboardColumn, "assets">] || "");
                return key === "shotNumber" ? (
                    <button className="canvas-script-editor-shot" aria-label={translateStudio("studioCopy.sb439fd76157a", { p0: row.shotNumber })} onClick={() => selectRow(row, "plotDescription")}>
                        <span>
                            <strong>{String(row.shotNumber).padStart(2, "0")}</strong>
                            <Pencil size={12} />
                        </span>
                        <small>
                            {row.durationSeconds}s{row.shotSize ? ` · ${row.shotSize}` : ""}
                        </small>
                        <small>
                            {row.videoNodeId && nodeById.get(row.videoNodeId)?.metadata?.status === "loading"
                                ? translateStudio("studioCopy.s1b9e939c3695")
                                : row.videoNodeId && nodeById.get(row.videoNodeId)?.metadata?.status === "error"
                                  ? translateStudio("studioCopy.scc1367ab77b9")
                                  : row.videoNodeId && nodeById.get(row.videoNodeId)?.metadata?.content
                                    ? translateStudio("studioCopy.s35155c6dd91e")
                                    : row.imageNodeId && nodeById.get(row.imageNodeId)?.metadata?.content
                                      ? translateStudio("studioCopy.s94b8ec2ff99f")
                                      : translateStudio("studioCopy.s9d6101133a4c")}
                        </small>
                    </button>
                ) : key === "assets" ? (
                    <button className="canvas-script-editor-cell-button" aria-label={translateStudio("studioCopy.s836649ed5a9f", { p0: row.shotNumber })} onClick={() => selectRow(row, "assets")}>
                        {row.imageNodeId && nodeById.has(row.imageNodeId) ? (
                            <span className="canvas-script-editor-frame">
                                <AssetThumbnail node={nodeById.get(row.imageNodeId)!} />
                            </span>
                        ) : null}
                        {assetSummary(row)}
                    </button>
                ) : (
                    <button className="canvas-script-editor-cell-button" aria-label={translateStudio("studioCopy.sf0c6c1cf2ce0", { p0: row.shotNumber, p1: label })} onClick={() => selectRow(row, field as StoryboardColumn)}>
                        <span className={`canvas-script-editor-cell-copy ${value ? "" : "is-empty"}`}>{value || (key === "plotDescription" ? translateStudio("studioCopy.s7db23441abbc") : "—")}</span>
                        {field !== key ? <small className="canvas-script-editor-cell-audio">{translateStudio("studioCopy.s4e08c75205be")}</small> : null}
                        {key === "plotDescription" && compact ? (
                            <>
                                <span className="canvas-script-editor-cell-dialogue">{row.dialogue || translateStudio("studioCopy.sf993fa0eaff5")}</span>
                                {assetSummary(row)}
                            </>
                        ) : null}
                        {key === "dialogue" && row.audioEffects ? (
                            <small className="canvas-script-editor-cell-audio">
                                {translateStudio("studioCopy.s9781ed76839c")}
                                {row.audioEffects}
                            </small>
                        ) : null}
                    </button>
                );
            },
        };
    });
    const readingLayout = columnKeys.length === STORYBOARD_READING_COLUMNS.length && STORYBOARD_READING_COLUMNS.every((column) => columnKeys.includes(column));
    const tableWidth = compact || readingLayout ? undefined : columns.reduce((total, column) => total + Number(column.width || 240), 40);

    return (
        <AppModal
            flush
            aria-labelledby="canvas-script-editor-heading"
            open={open}
            onCancel={onClose}
            footer={null}
            closable={false}
            keyboard={!fullscreen}
            width={fullscreen ? "100vw" : "min(1480px, calc(100vw - 32px))"}
            centered={!fullscreen}
            className={`canvas-script-editor-modal ${fullscreen ? "is-fullscreen" : ""}`}
            rootClassName="canvas-script-editor-root"
            styles={{ wrapper: { overflow: "hidden" } }}
        >
            <div className="canvas-script-editor" data-fullscreen={fullscreen} data-mobile-detail={mobileDetail} data-canvas-no-zoom data-canvas-wheel-scroll>
                <header className="canvas-script-editor-header">
                    <div className="canvas-script-editor-title">
                        <Clapperboard size={20} />
                        <div>
                            <h2 id="canvas-script-editor-heading">{node?.title || translateStudio("studioCopy.s4b81fe4792ec")}</h2>
                            <p>
                                {rows.length}
                                {translateStudio("studioCopy.s8a459068ffbb")}
                                {rows.reduce((total, row) => total + (row.durationSeconds || 0), 0)}
                                {translateStudio("studioCopy.s9dcdc2b289b9")}
                                {completedVideos ? translateStudio("studioCopy.s37ad9e1e7dc6", { p0: completedVideos, p1: rows.length }) : ""}
                            </p>
                        </div>
                    </div>
                    <div className="canvas-script-editor-window-actions">
                        {readOnly ? (
                            <span className="canvas-script-editor-readonly">
                                <LockKeyhole size={14} />
                                {translateStudio("studioCopy.s56cee9095850")}
                            </span>
                        ) : null}
                        <Button
                            type="text"
                            icon={fullscreen ? <Minimize2 size={16} /> : <Expand size={16} />}
                            aria-label={fullscreen ? translateStudio("studioCopy.s0f1505b6ad3f") : translateStudio("studioCopy.s11423aad226b")}
                            title={fullscreen ? translateStudio("studioCopy.s0f1505b6ad3f") : translateStudio("studioCopy.s11423aad226b")}
                            onClick={() => setFullscreen(!fullscreen)}
                        />
                        <Button type="text" icon={<X size={18} />} aria-label={translateStudio("studioCopy.sabb30768a993")} onClick={onClose} />
                    </div>
                </header>
                <div className="canvas-script-editor-workspace">
                    <section className="canvas-script-editor-overview" aria-label={translateStudio("studioCopy.sad30de4e1776")}>
                        <div className="canvas-script-editor-toolbar">
                            <Input
                                className="canvas-script-editor-search"
                                prefix={<Search size={15} />}
                                allowClear
                                placeholder={translateStudio("studioCopy.s78f91b4daf86")}
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                aria-label={translateStudio("studioCopy.s27c09ac532da")}
                            />
                            <Popover
                                trigger="click"
                                placement="bottomLeft"
                                classNames={{ root: "canvas-script-editor-columns-popover" }}
                                open={columnsOpen}
                                onOpenChange={setColumnsOpen}
                                content={
                                    <div className="canvas-script-editor-columns">
                                        <strong>{translateStudio("studioCopy.s3ce3b865af04")}</strong>
                                        <span>{translateStudio("studioCopy.sb0789ab54617")}</span>
                                        <CheckboxGroup
                                            className="script-column-picker"
                                            options={STORYBOARD_COLUMN_OPTIONS.filter((option) => option.value !== "shotNumber")}
                                            value={visibleColumns.filter((value) => value !== "shotNumber")}
                                            onChange={(values) => onVisibleColumnsChange(["shotNumber", ...values])}
                                        />
                                        <Button size="small" onClick={() => onVisibleColumnsChange(STORYBOARD_READING_COLUMNS)}>
                                            {translateStudio("studioCopy.sfc43473c65b5")}
                                        </Button>
                                    </div>
                                }
                            >
                                <Button className="canvas-script-editor-columns-trigger" type="text" icon={<Columns3 size={16} />} aria-expanded={columnsOpen}>
                                    {translateStudio("studioCopy.s3cb047f0e562")}
                                </Button>
                            </Popover>
                            <Button icon={<Plus size={16} />} onClick={() => insertRow()} disabled={writeDisabled}>
                                {translateStudio("studioCopy.sdbe367c3af8e")}
                            </Button>
                        </div>
                        <div className="canvas-script-editor-overview-meta">
                            <span>{query || onlySelected ? translateStudio("studioCopy.sad655e34dc70", { p0: filteredRows.length, p1: rows.length }) : translateStudio("studioCopy.se7d59a991217")}</span>
                            <span>{translateStudio("studioCopy.s20b6247b9f11")}</span>
                        </div>
                        <div className="canvas-script-editor-table-area" ref={setTableArea}>
                            <Table<StoryboardRow>
                                className="canvas-script-editor-table"
                                rowKey="id"
                                size="middle"
                                pagination={false}
                                tableLayout="fixed"
                                scroll={{ x: tableWidth, y: tableHeight }}
                                dataSource={filteredRows}
                                columns={columns}
                                locale={{
                                    emptyText: (
                                        <div className="canvas-script-editor-empty">
                                            <strong>{rows.length ? translateStudio("studioCopy.sf22eab14138d") : translateStudio("studioCopy.sf7f8937aeacc")}</strong>
                                            <span>{rows.length ? translateStudio("studioCopy.s0d9af5846ee4") : translateStudio("studioCopy.s11d6f18cad6d")}</span>
                                            <Button onClick={() => (rows.length ? (setQuery(""), setOnlySelected(false)) : insertRow())} disabled={!rows.length && writeDisabled}>
                                                {rows.length ? translateStudio("studioCopy.s657d9cbf45ec") : translateStudio("studioCopy.sdbe367c3af8e")}
                                            </Button>
                                        </div>
                                    ),
                                }}
                                rowClassName={(row) => `canvas-script-editor-row ${activeRow?.id === row.id ? "is-editing" : ""}`}
                                onRow={(row) => ({
                                    "data-storyboard-row-id": row.id,
                                    onClick: (event) => {
                                        if (!(event.target as HTMLElement).closest("button, input, label")) selectRow(row);
                                    },
                                })}
                                rowSelection={{
                                    columnWidth: 36,
                                    fixed: true,
                                    selectedRowKeys: selectedIds,
                                    columnTitle: (
                                        <Checkbox
                                            aria-label={translateStudio("studioCopy.s65593bfd6ec3")}
                                            disabled={writeDisabled || !filteredRows.length}
                                            checked={Boolean(filteredRows.length && filteredRows.every((row) => selectedIds.includes(row.id)))}
                                            indeterminate={filteredRows.some((row) => selectedIds.includes(row.id)) && !filteredRows.every((row) => selectedIds.includes(row.id))}
                                            onChange={(event) => setSelectedIds((current) => (event.target.checked ? [...new Set([...current, ...filteredRows.map((row) => row.id)])] : current.filter((id) => !filteredRows.some((row) => row.id === id))))}
                                        />
                                    ),
                                    renderCell: (_, row) => (
                                        <Checkbox aria-label={translateStudio("studioCopy.sf3330a5fd035", { p0: row.shotNumber })} checked={selectedIds.includes(row.id)} disabled={writeDisabled} onChange={() => toggleSelected(row.id)} />
                                    ),
                                }}
                            />
                        </div>
                        {selectedRows.length ? (
                            <div className="canvas-script-editor-bulk" aria-label={translateStudio("studioCopy.scca4b72c4a46")}>
                                <div className="canvas-script-editor-bulk-scope">
                                    <strong>
                                        {translateStudio("studioCopy.s7ecf1cde6486")}
                                        {selectedRows.length}
                                        {translateStudio("studioCopy.s601e41f3ade6")}
                                    </strong>
                                    {hiddenSelected ? (
                                        <span>
                                            {translateStudio("studioCopy.sd7a112821adb")} {hiddenSelected} {translateStudio("studioCopy.sc958333618da")}
                                        </span>
                                    ) : (
                                        <span title={selectedRows.map((row) => translateStudio("studioCopy.s7a396d01e3d9", { p0: row.shotNumber })).join("、")}>
                                            {translateStudio("studioCopy.sbec5dd6e9068")}{" "}
                                            {selectedRows
                                                .slice(0, 6)
                                                .map((row) => row.shotNumber)
                                                .join("、")}
                                            {selectedRows.length > 6 ? "…" : ""}
                                        </span>
                                    )}
                                    <Button
                                        size="small"
                                        type="text"
                                        aria-pressed={onlySelected}
                                        onClick={() => {
                                            setOnlySelected(!onlySelected);
                                            if (!onlySelected) setQuery("");
                                        }}
                                    >
                                        {translateStudio("studioCopy.sdfd7aa788da5")}
                                    </Button>
                                    <Button size="small" type="text" onClick={() => setSelectedIds([])}>
                                        {translateStudio("studioCopy.s74966e20df2e")}
                                    </Button>
                                </div>
                                <div className="canvas-script-editor-bulk-actions">
                                    <Select
                                        ariaLabel={translateStudio("studioCopy.s9b6a5d4c5b88")}
                                        value={videoInputMode}
                                        disabled={writeDisabled}
                                        options={[
                                            { value: "direct", label: translateStudio("studioCopy.se4595945f2a3") },
                                            { value: "keyframe", label: translateStudio("studioCopy.se3e33ea328ca") },
                                        ]}
                                        onChange={(mode) => {
                                            if (!writeDisabled) onVideoInputModeChange(mode);
                                        }}
                                    />
                                    <Button
                                        icon={<ImageIcon size={16} />}
                                        disabled={writeDisabled || !targets.imageIds.length}
                                        onClick={() => {
                                            if (!writeDisabled && targets.imageIds.length) onGenerateImages(targets.imageIds);
                                        }}
                                    >
                                        {translateStudio("studioCopy.s1ad1463fe16f")}
                                        {videoInputMode === "keyframe" ? translateStudio("studioCopy.s0eee51419641") : translateStudio("studioCopy.s97f8a573d07f")} {targets.imageIds.length}
                                    </Button>
                                    <Button
                                        type="primary"
                                        icon={<Film size={16} />}
                                        disabled={writeDisabled || !targets.videoIds.length || targets.missingKeyframeCount > 0}
                                        onClick={() => {
                                            if (!writeDisabled && targets.videoIds.length && !targets.missingKeyframeCount) onGenerateVideos(targets.videoIds);
                                        }}
                                    >
                                        {translateStudio("studioCopy.s56e56614fed0")}
                                        {targets.videoIds.length}
                                    </Button>
                                </div>
                                <p>
                                    {targets.missingKeyframeCount
                                        ? translateStudio("studioCopy.sa9b5c7f398bf", { p0: targets.missingKeyframeCount })
                                        : targets.uncertainImageIds.length || targets.uncertainVideoIds.length
                                          ? translateStudio("studioCopy.s32b6cb1d69b7")
                                          : translateStudio("studioCopy.sd681007f61fd")}
                                </p>
                            </div>
                        ) : null}
                    </section>
                    <aside ref={detailRef} className="canvas-script-editor-detail" aria-label={translateStudio("studioCopy.s15fce9c54add")}>
                        {activeRow && node ? (
                            <>
                                <div className="canvas-script-editor-detail-header">
                                    <Button className="canvas-script-editor-back" type="text" icon={<ArrowLeft size={16} />} onClick={() => setMobileDetail(false)}>
                                        {translateStudio("studioCopy.s206c8aaf38a4")}
                                    </Button>
                                    <div>
                                        <span>{translateStudio("studioCopy.sb116dc1661a3")}</span>
                                        <h3>
                                            {translateStudio("studioCopy.sbec5dd6e9068")}
                                            {String(activeRow.shotNumber).padStart(2, "0")}
                                            <small>
                                                {activeIndex + 1} / {rows.length}
                                            </small>
                                        </h3>
                                    </div>
                                    <nav aria-label={translateStudio("studioCopy.s6eb5058fea74")}>
                                        <Button
                                            type="text"
                                            aria-label={translateStudio("studioCopy.sa7c2f59dbd5a")}
                                            title={translateStudio("studioCopy.sa7c2f59dbd5a")}
                                            icon={<ChevronLeft size={18} />}
                                            disabled={activeIndex <= 0}
                                            onClick={() => selectRow(rows[activeIndex - 1])}
                                        />
                                        <Button
                                            type="text"
                                            aria-label={translateStudio("studioCopy.s0c67fa96e398")}
                                            title={translateStudio("studioCopy.s0c67fa96e398")}
                                            icon={<ChevronRight size={18} />}
                                            disabled={activeIndex >= rows.length - 1}
                                            onClick={() => selectRow(rows[activeIndex + 1])}
                                        />
                                    </nav>
                                </div>
                                <Segmented<DetailTab>
                                    className="canvas-script-editor-tabs"
                                    block
                                    value={detailTab}
                                    options={[
                                        { value: "story", label: translateStudio("studioCopy.sc56310bf654e") },
                                        { value: "prompts", label: translateStudio("studioCopy.s5c1513590c47") },
                                        { value: "production", label: translateStudio("studioCopy.s2c99f363e3c8") },
                                    ]}
                                    onChange={(value) => {
                                        setDetailTab(value);
                                        setFocusField(undefined);
                                    }}
                                />
                                <div className="canvas-script-editor-detail-scroll">
                                    {!filteredRows.some((row) => row.id === activeRow.id) ? (
                                        <div className="canvas-script-editor-filter-notice">
                                            {translateStudio("studioCopy.sec4cef0ca7fa")}
                                            <Button
                                                type="text"
                                                size="small"
                                                onClick={() => {
                                                    setQuery("");
                                                    setOnlySelected(false);
                                                }}
                                            >
                                                {translateStudio("studioCopy.s0931d9bc2922")}
                                            </Button>
                                        </div>
                                    ) : null}
                                    {detailTab === "story" ? (
                                        <>
                                            <div className="canvas-script-editor-shot-settings">
                                                <label className="canvas-script-editor-field" data-editor-field="durationSeconds">
                                                    <span>{translateStudio("studioCopy.s04a95e0654d3")}</span>
                                                    <InputNumber
                                                        min={1}
                                                        max={60}
                                                        suffix={translateStudio("studioCopy.s9dcdc2b289b9")}
                                                        value={activeRow.durationSeconds}
                                                        aria-label={translateStudio("studioCopy.sded76a7fbe91", { p0: activeRow.shotNumber })}
                                                        disabled={writeDisabled}
                                                        onChange={(value) => {
                                                            if (value !== null) updateRow({ durationSeconds: Math.max(1, Math.min(60, value)) });
                                                        }}
                                                    />
                                                </label>
                                                <label className="canvas-script-editor-field" data-editor-field="shotSize">
                                                    <span>{translateStudio("studioCopy.sa17a09842c33")}</span>
                                                    <Select
                                                        ariaLabel={translateStudio("studioCopy.sc44fd9188ead", { p0: activeRow.shotNumber })}
                                                        value={activeRow.shotSize || undefined}
                                                        placeholder={translateStudio("studioCopy.s90e8c557e1bc")}
                                                        disabled={writeDisabled}
                                                        options={[
                                                            translateStudio("studioCopy.s1ea74a0fc83a"),
                                                            translateStudio("studioCopy.s4c5520c4cf6f"),
                                                            translateStudio("studioCopy.s9f5579e35c8b"),
                                                            translateStudio("studioCopy.s3daa593fc128"),
                                                            translateStudio("studioCopy.s813c670d5c33"),
                                                        ].map((value) => ({ value, label: value }))}
                                                        onChange={(shotSize) => updateRow({ shotSize })}
                                                    />
                                                </label>
                                            </div>
                                            {textField("plotDescription", 4)}
                                            {textField("dialogue", 3)}
                                            <div className="canvas-script-editor-field-pair">
                                                {textField("camera")}
                                                {textField("motion")}
                                            </div>
                                            {textField("audioEffects")}
                                            <details className="canvas-script-editor-advanced">
                                                <summary>{translateStudio("studioCopy.sd96a1bec4887")}</summary>
                                                {ADVANCED_FIELDS.map((field) => textField(field))}
                                            </details>
                                        </>
                                    ) : detailTab === "prompts" ? (
                                        <>
                                            <p className="canvas-script-editor-detail-note">{translateStudio("studioCopy.sa4a7a9db4ffd")}</p>
                                            {textField("videoMotionPrompt", 8)}
                                            {textField("imageGenerationPrompt", 5)}
                                            {textField("negativePrompt", 2)}
                                        </>
                                    ) : (
                                        <>
                                            <label className="canvas-script-editor-field">
                                                <span>{translateStudio("studioCopy.s97dbcb1b6d5c")}</span>
                                                <Select
                                                    ariaLabel={translateStudio("studioCopy.sad99c921fe3c")}
                                                    value={videoInputMode}
                                                    disabled={writeDisabled}
                                                    options={[
                                                        { value: "direct", label: translateStudio("studioCopy.se4595945f2a3") },
                                                        { value: "keyframe", label: translateStudio("studioCopy.se3e33ea328ca") },
                                                    ]}
                                                    onChange={(mode) => {
                                                        if (!writeDisabled) onVideoInputModeChange(mode);
                                                    }}
                                                />
                                            </label>
                                            <StoryboardShotProduction
                                                script={node}
                                                row={activeRow}
                                                nodes={nodes}
                                                connections={connections}
                                                batch={batch}
                                                readOnly={writeDisabled}
                                                onEditAssets={() => {
                                                    if (!writeDisabled) onEditAssets(activeRow.id);
                                                }}
                                                onFocusOutput={onFocusOutput}
                                                onGenerateImages={() => {
                                                    if (!writeDisabled) onGenerateImages([activeRow.id]);
                                                }}
                                                onGenerateVideos={() => {
                                                    if (!writeDisabled) onGenerateVideos([activeRow.id]);
                                                }}
                                                onRetryBatchItem={onRetryBatchItem}
                                            />
                                        </>
                                    )}
                                </div>
                                <div className="canvas-script-editor-detail-footer">
                                    <Button type="text" icon={<MessageSquare size={16} />} disabled={writeDisabled} onClick={discussRow} aria-label={translateStudio("studioCopy.s8a9d3c091607", { p0: activeRow.shotNumber })}>
                                        {translateStudio("studioCopy.s22948061b91b")}
                                    </Button>
                                    <Dropdown
                                        trigger={["click"]}
                                        open={rowMenuOpen}
                                        onOpenChange={setRowMenuOpen}
                                        classNames={{ root: "canvas-script-editor-row-menu" }}
                                        menu={{
                                            onClick: () => setRowMenuOpen(false),
                                            items: [
                                                { key: "insert", label: translateStudio("studioCopy.s3d4a617e92b2"), icon: <Plus size={14} />, disabled: writeDisabled, onClick: () => insertRow() },
                                                { key: "copy", label: translateStudio("studioCopy.s6b9a7e4a4b6c"), icon: <Copy size={14} />, disabled: writeDisabled, onClick: () => insertRow(activeRow) },
                                                { key: "up", label: translateStudio("studioCopy.s23b39424a795"), icon: <ArrowLeft size={14} />, disabled: writeDisabled || activeIndex <= 0, onClick: () => moveRow(-1) },
                                                { key: "down", label: translateStudio("studioCopy.s9f3d235d58da"), icon: <ArrowRight size={14} />, disabled: writeDisabled || activeIndex >= rows.length - 1, onClick: () => moveRow(1) },
                                            ],
                                        }}
                                    >
                                        <Button type="text" icon={<MoreHorizontal size={16} />} aria-label={translateStudio("studioCopy.s3bc0d4760c44")} />
                                    </Dropdown>
                                    <Popconfirm
                                        open={deleteOpen}
                                        onOpenChange={setDeleteOpen}
                                        classNames={{ root: "canvas-script-editor-delete-popover" }}
                                        title={translateStudio("studioCopy.s6c51e6ed0e2b", { p0: activeRow.shotNumber })}
                                        description={translateStudio("studioCopy.s10ba0b162b36")}
                                        onConfirm={removeRow}
                                        okText={translateStudio("studioCopy.s382c8d6e426c")}
                                        cancelText={translateStudio("studioCopy.s670ec25af841")}
                                        disabled={writeDisabled}
                                    >
                                        <Button type="text" icon={<Trash2 size={15} />} aria-label={translateStudio("studioCopy.s1052d61a7c9c", { p0: activeRow.shotNumber })} disabled={writeDisabled} />
                                    </Popconfirm>
                                </div>
                            </>
                        ) : (
                            <div className="canvas-script-editor-empty">
                                <Clapperboard size={24} />
                                <span>{translateStudio("studioCopy.s4f75c117063c")}</span>
                            </div>
                        )}
                    </aside>
                </div>
                <footer className="canvas-script-editor-footer">
                    <span>{batch ? generationBatchSummary(batch) : readOnly ? translateStudio("studioCopy.s520ba38b2569") : busy ? translateStudio("studioCopy.se591298438d5") : translateStudio("studioCopy.sebbd2df40930")}</span>
                    {batch && canStop && onStopBatch ? (
                        <Button
                            size="small"
                            type="text"
                            icon={<Square size={12} />}
                            disabled={writeDisabled}
                            onClick={() => {
                                if (!writeDisabled) onStopBatch(batch.id);
                            }}
                        >
                            {translateStudio("studioCopy.sd79620f75dc1")}
                        </Button>
                    ) : null}
                    <span className="canvas-script-editor-escape-hint">Esc {fullscreen ? translateStudio("studioCopy.s0f1505b6ad3f") : translateStudio("studioCopy.s3fd47edce45b")}</span>
                </footer>
            </div>
        </AppModal>
    );
}
