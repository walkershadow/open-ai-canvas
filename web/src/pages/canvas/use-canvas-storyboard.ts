import { translate as translateStudio } from "@/i18n";
import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { App } from "antd";
import { nanoid } from "nanoid";

import { NODE_DEFAULT_SIZE } from "@/constant/canvas";
import { backendProviderConfig, buildGenerationConfig, generationTaskMetadata, resetGenerationTaskMetadata, logicalModelIDForConfig } from "@/lib/canvas/canvas-project-generation";
import {
    cinematicStoryboardColumns,
    createCanvasNode,
    createStoryboardRow,
    expandStoryboardTextMentions,
    storyboardRowVideoPrompt,
    storyboardRowsFromTask,
    storyboardPromptTemplateMetadata,
    stripProjectStyleExecutionBlocks,
    syncStoryboardVideoNode,
    withStoryboardOutputContract,
} from "@/lib/canvas/canvas-project-domain";
import { buildNodeMentionReferences } from "@/lib/canvas/canvas-resource-references";
import { buildStoryboardAssetCatalog } from "@/lib/canvas/canvas-storyboard-assets";
import { resolveStoryboardGenerationContext } from "@/lib/canvas/canvas-storyboard-context";
import { reconcileStoryboardTargetConnections, storyboardComposerContent, storyboardRowReferenceNodeIds } from "@/lib/canvas/canvas-storyboard-materializer";
import { generationErrorMessage } from "@/lib/generation-error";
import { navigateToSettings } from "@/lib/settings-navigation";
import type { Skill } from "@/services/api/skills";
import { createGenerationTask, waitForGenerationTask } from "@/services/api/task-center";
import { skillRuntime } from "@/services/skill-runtime";
import { submitStoryboardTask } from "@/services/storyboard-submission";
import { getActiveUserScope } from "@/lib/user-scope";
import { modelDisplayName, resolveModelRequestConfig, useConfigStore, useEffectiveConfig } from "@/stores/use-config-store";
import { CanvasNodeType, type CanvasConnection, type CanvasGenerationBatchMode, type CanvasNodeData, type StoryboardRow } from "@/types/canvas";

type UseCanvasStoryboardOptions = {
    projectId: string;
    addedSkills: Skill[];
    nodesRef: { current: CanvasNodeData[] };
    connectionsRef: { current: CanvasConnection[] };
    setNodes: Dispatch<SetStateAction<CanvasNodeData[]>>;
    setConnections: Dispatch<SetStateAction<CanvasConnection[]>>;
    setSelectedNodeIds: Dispatch<SetStateAction<Set<string>>>;
    enqueueGenerationBatch: (sourceNodeId: string, mode: CanvasGenerationBatchMode, targets: Array<{ rowId: string; nodeId: string }>) => string | undefined;
};

const NODE_STATUS_IDLE = "idle" as const;
const NODE_STATUS_LOADING = "loading" as const;
const NODE_STATUS_SUCCESS = "success" as const;
const NODE_STATUS_ERROR = "error" as const;

export function useCanvasStoryboard({ projectId, addedSkills, nodesRef, connectionsRef, setNodes, setConnections, setSelectedNodeIds, enqueueGenerationBatch }: UseCanvasStoryboardOptions) {
    const { message, modal } = App.useApp();
    const effectiveConfig = useEffectiveConfig();
    const isAiConfigReady = useConfigStore((state) => state.isAiConfigReady);
    const storyboardRequests = useRef(new Set<string>());
    const storyboardLifetime = useRef(new AbortController());
    useEffect(() => {
        const controller = new AbortController();
        storyboardLifetime.current = controller;
        return () => controller.abort();
    }, [projectId]);

    const confirmGenerationSubmission = useCallback(
        (count: number, model: string, taskLabel: string) =>
            new Promise<boolean>((resolve) => {
                if (!count) return resolve(false);
                modal.confirm({
                    title: translateStudio("studioCopy.sa86e8fe4597f", { p0: count, p1: taskLabel }),
                    content: translateStudio("studioCopy.s927111bbbca1", { p0: count, p1: modelDisplayName(effectiveConfig, model), p2: count }),
                    okText: translateStudio("studioCopy.sa83a7f718ea7"),
                    cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                    centered: true,
                    onOk: () => resolve(true),
                    onCancel: () => resolve(false),
                });
            }),
        [effectiveConfig, modal],
    );

    const updateScriptRows = useCallback(
        (nodeId: string, updater: (rows: StoryboardRow[]) => StoryboardRow[]) => {
            setNodes((current) =>
                current.map((node) =>
                    node.id === nodeId
                        ? {
                              ...node,
                              metadata: {
                                  ...node.metadata,
                                  storyboard: {
                                      rows: updater(node.metadata?.storyboard?.rows || []),
                                      visibleColumns: node.metadata?.storyboard?.visibleColumns || ["shotNumber", "durationSeconds", "videoMotionPrompt", "dialogue", "assets"],
                                      referenceNodeIds: node.metadata?.storyboard?.referenceNodeIds || [],
                                  },
                              },
                          }
                        : node,
                ),
            );
        },
        [setNodes],
    );

    const replaceScriptRows = useCallback(
        (nodeId: string, rows: StoryboardRow[]) => {
            const rowIds = new Set(rows.map((row) => `row:${row.id}`));
            const storyboardRowIds = new Set(rows.map((row) => row.id));
            const previousRows = new Map((nodesRef.current.find((node) => node.id === nodeId)?.metadata?.storyboard?.rows || []).map((row) => [row.id, row]));
            const nextRows = rows.map((row) => invalidateEditedPromptVariables(previousRows.get(row.id), row));
            setConnections((current) =>
                current
                    .filter((connection) => (connection.fromNodeId !== nodeId && connection.toNodeId !== nodeId) || !connection.storyboardRowId || storyboardRowIds.has(connection.storyboardRowId))
                    .filter((connection) => connection.fromNodeId !== nodeId || !connection.fromHandleId?.startsWith("row:") || rowIds.has(connection.fromHandleId))
                    .filter((connection) => connection.toNodeId !== nodeId || !connection.toHandleId?.startsWith("row:") || rowIds.has(connection.toHandleId)),
            );
            updateScriptRows(nodeId, () => nextRows);
        },
        [nodesRef, setConnections, updateScriptRows],
    );

    const addScriptRow = useCallback(
        (nodeId: string) => {
            updateScriptRows(nodeId, (rows) => [...rows, createStoryboardRow(rows.length + 1)]);
        },
        [updateScriptRows],
    );

    const updateScriptRow = useCallback(
        (nodeId: string, rowId: string, patch: Partial<StoryboardRow>) => {
            updateScriptRows(nodeId, (rows) => rows.map((row) => (row.id === rowId ? invalidateEditedPromptVariables(row, { ...row, ...patch }) : row)));
        },
        [updateScriptRows],
    );

    const removeScriptRow = useCallback(
        (nodeId: string, rowId: string) => {
            const node = nodesRef.current.find((item) => item.id === nodeId);
            const rows = (node?.metadata?.storyboard?.rows || []).filter((row) => row.id !== rowId).map((row, index) => ({ ...row, shotNumber: index + 1 }));
            replaceScriptRows(nodeId, rows);
        },
        [nodesRef, replaceScriptRows],
    );

    const generateScriptRows = useCallback(
        async (nodeId: string, prompt: string, callerSignal?: AbortSignal) => {
            const scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const cleanedPrompt = stripProjectStyleExecutionBlocks(prompt);
            if (!scriptNode || !cleanedPrompt) {
                if (scriptNode && !cleanedPrompt) message.warning(translateStudio("studioCopy.s98a387f7b9a8"));
                return;
            }
            if (storyboardRequests.current.has(nodeId) || scriptNode.metadata?.status === NODE_STATUS_LOADING) {
                message.warning(translateStudio("studioCopy.s50ecaf5c9ed8"));
                return false;
            }
            const lifetimeSignal = storyboardLifetime.current.signal;
            const signal = callerSignal ? AbortSignal.any([lifetimeSignal, callerSignal]) : lifetimeSignal;
            const scope = getActiveUserScope();
            const originalRows = JSON.stringify(scriptNode.metadata?.storyboard?.rows || []);
            const assertCurrent = () => {
                signal.throwIfAborted();
                const current = nodesRef.current.find((node) => node.id === nodeId);
                if (getActiveUserScope() !== scope || !current || JSON.stringify(current.metadata?.storyboard?.rows || []) !== originalRows) throw new Error(translateStudio("studioCopy.s0eb3a92f8281"));
            };
            let storyboardContext: ReturnType<typeof resolveStoryboardGenerationContext>;
            try {
                storyboardContext = resolveStoryboardGenerationContext(nodesRef.current);
            } catch (error) {
                message.warning(error instanceof Error ? error.message : translateStudio("studioCopy.s8fa9157e7e23"));
                return;
            }
            const shotDuration = scriptNode.metadata?.storyboardShotDuration || "auto";
            const shotDurationSeconds = shotDuration === "auto" ? 0 : Number(shotDuration);
            const shotCount = scriptNode.metadata?.storyboardShotCount || "auto";
            const requestedShotCount = shotCount === "auto" ? 0 : Number(shotCount);
            const expandedPrompt = expandStoryboardTextMentions(cleanedPrompt, buildNodeMentionReferences(scriptNode, nodesRef.current, connectionsRef.current));
            const generationConfig = buildGenerationConfig(effectiveConfig, scriptNode, "text");
            if (!isAiConfigReady(generationConfig, generationConfig.model)) {
                navigateToSettings({ continueCreation: true });
                return;
            }
            storyboardRequests.current.add(nodeId);
            try {
                const skillExecution = await skillRuntime.prepare({
                    profile: "shortDrama",
                    prompt: expandedPrompt,
                    skills: addedSkills,
                });
                assertCurrent();
                setNodes((current) =>
                    current.map((node) =>
                        node.id === nodeId
                            ? {
                                  ...node,
                                  metadata: { ...node.metadata, composerContent: cleanedPrompt, status: NODE_STATUS_LOADING, taskStage: translateStudio("studioCopy.sed5b9b720c31"), taskProgress: 0, errorDetails: undefined, ...skillExecution.metadata },
                              }
                            : node,
                    ),
                );
                assertCurrent();
                // 输入框内容只是剧情，拆镜要求与镜头数、每镜时长都必须随契约一起发出去。
                const storyboardPrompt = withStoryboardOutputContract(skillExecution.prompt, { shotCount: requestedShotCount, shotDurationSeconds });
                const request = {
                    projectId,
                    type: "canvas_text",
                    operation: "storyboard",
                    prompt: storyboardPrompt,
                    model: generationConfig.model,
                    ...(logicalModelIDForConfig(generationConfig) ? { logicalModelId: logicalModelIDForConfig(generationConfig) } : {}),
                    input: {
                        mode: "text",
                        prompt: storyboardPrompt,
                        canvasAssets: buildStoryboardAssetCatalog(nodesRef.current),
                        requirements: translateStudio("studioCopy.s51434daab03a"),
                        characters: storyboardContext.characters,
                        shotDurationSeconds,
                        shotCount: requestedShotCount,
                        config: backendProviderConfig(generationConfig, "text"),
                        metadata: { nodeId, ...skillExecution.metadata },
                    },
                };
                const managed = Boolean(logicalModelIDForConfig(generationConfig) || resolveModelRequestConfig(generationConfig, generationConfig.model).channelId);
                const task = managed
                    ? await submitStoryboardTask(request, {
                          signal,
                          assertCurrent,
                          confirm: (submission) =>
                              new Promise<boolean>((resolve) => {
                                  const quote = submission.quote;
                                  const dialog = modal.confirm({
                                      title: translateStudio("studioCopy.s297f36c0b701"),
                                      content: translateStudio("studioCopy.sa6373367778e", {
                                          p0: modelDisplayName(effectiveConfig, quote.model),
                                          p1: quote.estimated ? "预计" : "",
                                          p2: quote.amountMicrocredits / 1_000_000,
                                          p3: (scriptNode.metadata?.storyboard?.rows || []).length ? "本次将替换现有分镜行，原图片视频保留，镜头关联需要重新核对。" : "确认后生成可编辑的分镜表。",
                                      }),
                                      okText: translateStudio("studioCopy.sa83a7f718ea7"),
                                      cancelText: translateStudio("studioCopy.s2cd0f3be8738"),
                                      centered: true,
                                      onOk: () => resolve(true),
                                      onCancel: () => resolve(false),
                                      afterClose: () => signal.removeEventListener("abort", cancel),
                                  });
                                  const cancel = () => {
                                      dialog.destroy();
                                      resolve(false);
                                  };
                                  signal.addEventListener("abort", cancel, { once: true });
                                  if (signal.aborted) cancel();
                              }),
                      })
                    : await (async () => {
                          const confirmed = await confirmGenerationSubmission(1, generationConfig.model, translateStudio("studioCopy.s88b4a73244a8", { p0: (scriptNode.metadata?.storyboard?.rows || []).length ? "（替换现有镜头，保留原媒体）" : "" }));
                          if (!confirmed) return undefined;
                          assertCurrent();
                          return createGenerationTask(request);
                      })();
                if (!task) {
                    if (!signal.aborted && scope === getActiveUserScope())
                        setNodes((current) => current.map((node) => (node.id === nodeId ? { ...node, metadata: { ...node.metadata, status: scriptNode.metadata?.status || NODE_STATUS_IDLE, taskStage: undefined } } : node)));
                    return false;
                }
                assertCurrent();
                setNodes((current) => current.map((node) => (node.id === nodeId ? { ...node, metadata: { ...node.metadata, ...generationTaskMetadata(task), status: NODE_STATUS_LOADING } } : node)));
                const completed = await waitForGenerationTask(task.id, {
                    initialTask: task,
                    signal,
                    useTextEvents: true,
                    onTaskUpdate: (next) => {
                        if (!signal.aborted && scope === getActiveUserScope())
                            setNodes((current) => current.map((node) => (node.id === nodeId ? { ...node, metadata: { ...node.metadata, ...generationTaskMetadata(next), status: NODE_STATUS_LOADING } } : node)));
                    },
                });
                const result = storyboardRowsFromTask(completed);
                assertCurrent();
                replaceScriptRows(nodeId, result.rows);
                setNodes((current) =>
                    current.map((node) =>
                        node.id === nodeId
                            ? {
                                  ...node,
                                  title: result.title || node.title,
                                  metadata: {
                                      ...node.metadata,
                                      status: NODE_STATUS_SUCCESS,
                                      errorDetails: undefined,
                                      ...generationTaskMetadata(completed),
                                      storyboard: {
                                          rows: result.rows,
                                          visibleColumns: cinematicStoryboardColumns(node.metadata?.storyboard?.visibleColumns),
                                          referenceNodeIds: node.metadata?.storyboard?.referenceNodeIds || [],
                                      },
                                  },
                              }
                            : node,
                    ),
                );
                message.success(translateStudio("studioCopy.sbd5163e478d0", { p0: result.rows.length }));
                return true;
            } catch (error) {
                if (signal.aborted || scope !== getActiveUserScope()) return false;
                const details = generationErrorMessage(error);
                setNodes((current) => current.map((node) => (node.id === nodeId ? { ...node, metadata: { ...node.metadata, status: NODE_STATUS_ERROR, errorDetails: details } } : node)));
                message.error(details);
                return false;
            } finally {
                if (signal.aborted && !lifetimeSignal.aborted && scope === getActiveUserScope())
                    setNodes((current) =>
                        current.map((node) => {
                            if (node.id !== nodeId) return node;
                            const active = node.metadata?.taskStatus === "queued" || node.metadata?.taskStatus === "running";
                            return { ...node, metadata: { ...node.metadata, status: active ? NODE_STATUS_LOADING : NODE_STATUS_IDLE, taskStage: active ? translateStudio("studioCopy.se73469a9f9d6") : undefined } };
                        }),
                    );
                storyboardRequests.current.delete(nodeId);
            }
        },
        [addedSkills, confirmGenerationSubmission, connectionsRef, effectiveConfig, isAiConfigReady, message, modal, nodesRef, projectId, replaceScriptRows, setNodes],
    );

    const ensureScriptImageNodes = useCallback(
        (nodeId: string, rowIds: string[]) => {
            const scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const rows = (scriptNode?.metadata?.storyboard?.rows || []).filter((row) => rowIds.includes(row.id));
            if (!scriptNode || !rows.length) return [];
            const imageSpec = NODE_DEFAULT_SIZE[CanvasNodeType.Image];
            const startX = scriptNode.position.x + scriptNode.width + 120;
            const nextNodes = [...nodesRef.current];
            let nextConnections = [...connectionsRef.current];
            const targets: Array<{ row: StoryboardRow; node: CanvasNodeData; prompt: string }> = [];
            rows.forEach((row, index) => {
                const prompt = (row.imageGenerationPrompt || row.plotDescription).trim();
                const existing = row.imageNodeId ? nextNodes.find((node) => node.id === row.imageNodeId && node.type === CanvasNodeType.Image) : undefined;
                const existingMetadata = existing?.metadata?.content ? existing.metadata : resetGenerationTaskMetadata(existing?.metadata);
                const referenceIds = storyboardRowReferenceNodeIds(scriptNode, row, nextNodes, nextConnections, false, existing?.id);
                const composerContent = storyboardComposerContent(prompt, referenceIds, nextNodes);
                const imageNode = existing
                    ? {
                          ...existing,
                          metadata: {
                              ...existingMetadata,
                              prompt,
                              composerContent,
                              ...storyboardPromptTemplateMetadata(row, "image"),
                              workflowKind: "shot" as const,
                              workflowTitle: translateStudio("studioCopy.sde231c136788", { p0: row.shotNumber }),
                              shotIndex: row.shotNumber,
                          },
                      }
                    : createCanvasNode(
                          CanvasNodeType.Image,
                          { x: startX + imageSpec.width / 2, y: scriptNode.position.y + index * (imageSpec.height + 36) + imageSpec.height / 2 },
                          {
                              prompt,
                              composerContent,
                              ...storyboardPromptTemplateMetadata(row, "image"),
                              workflowKind: "shot",
                              workflowTitle: translateStudio("studioCopy.sde231c136788", { p0: row.shotNumber }),
                              shotIndex: row.shotNumber,
                              status: NODE_STATUS_IDLE,
                          },
                      );
                if (!existing) {
                    imageNode.title = translateStudio("studioCopy.s6ff2a2f1ae0b", { p0: row.shotNumber });
                    nextNodes.push(imageNode);
                } else {
                    const existingIndex = nextNodes.findIndex((node) => node.id === existing.id);
                    nextNodes[existingIndex] = imageNode;
                }
                nextConnections = reconcileStoryboardTargetConnections(nextConnections, scriptNode, row, imageNode.id, referenceIds);
                targets.push({ row, node: imageNode, prompt });
            });
            const imageNodeByRowId = new Map(targets.map((target) => [target.row.id, target.node.id]));
            const scriptIndex = nextNodes.findIndex((node) => node.id === scriptNode.id);
            nextNodes[scriptIndex] = {
                ...scriptNode,
                metadata: {
                    ...scriptNode.metadata,
                    storyboard: {
                        rows: (scriptNode.metadata?.storyboard?.rows || []).map((row) => ({ ...row, imageNodeId: imageNodeByRowId.get(row.id) || row.imageNodeId })),
                        visibleColumns: scriptNode.metadata?.storyboard?.visibleColumns || ["shotNumber", "durationSeconds", "videoMotionPrompt", "dialogue", "assets"],
                        referenceNodeIds: scriptNode.metadata?.storyboard?.referenceNodeIds || [],
                    },
                },
            };
            nodesRef.current = nextNodes;
            connectionsRef.current = nextConnections;
            setNodes(nextNodes);
            setConnections(nextConnections);
            return targets;
        },
        [connectionsRef, nodesRef, setConnections, setNodes],
    );

    const createScriptImageNodes = useCallback(
        (nodeId: string, rowIds?: string[]) => {
            const scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const rows = scriptNode?.metadata?.storyboard?.rows || [];
            const selectedRows = rowIds?.length ? rows.filter((row) => rowIds.includes(row.id)) : rows;
            if (!scriptNode || !selectedRows.length) return;
            const missing = selectedRows.filter((row) => !(row.imageGenerationPrompt || row.plotDescription).trim());
            if (missing.length) return message.warning(translateStudio("studioCopy.s81a9f6b7977d", { p0: missing.length }));
            const createdCount = selectedRows.filter((row) => !row.imageNodeId || !nodesRef.current.some((node) => node.id === row.imageNodeId && node.type === CanvasNodeType.Image)).length;
            ensureScriptImageNodes(
                nodeId,
                selectedRows.map((row) => row.id),
            );
            message.success(createdCount ? translateStudio("studioCopy.sfb10c7ff92e3", { p0: createdCount }) : translateStudio("studioCopy.s58c1a4c40da4"));
        },
        [ensureScriptImageNodes, message, nodesRef],
    );

    const generateScriptImages = useCallback(
        async (nodeId: string, rowIds: string[]) => {
            const scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const rows = (scriptNode?.metadata?.storyboard?.rows || []).filter((row) => rowIds.includes(row.id));
            if (!scriptNode || !rows.length) return;
            const missing = rows.filter((row) => !(row.imageGenerationPrompt || row.plotDescription).trim());
            if (missing.length) return message.warning(translateStudio("studioCopy.s81a9f6b7977d", { p0: missing.length }));
            const imageModel = effectiveConfig.imageModel || effectiveConfig.model;
            if (!isAiConfigReady(effectiveConfig, imageModel)) {
                navigateToSettings({ continueCreation: true });
                return;
            }
            const activeNodeIds = activeGenerationBatchNodeIds(scriptNode, "storyboard_image");
            const targetRows = rows.filter((row) => {
                const imageNode = row.imageNodeId ? nodesRef.current.find((node) => node.id === row.imageNodeId && node.type === CanvasNodeType.Image) : undefined;
                return !imageNode?.metadata?.content && (!imageNode || !activeNodeIds.has(imageNode.id));
            });
            if (!targetRows.length) return message.info(translateStudio("studioCopy.s472b2b8c8754"));
            if (!(await confirmGenerationSubmission(targetRows.length, imageModel, translateStudio("studioCopy.sc62a58459251")))) return;
            const targets = ensureScriptImageNodes(
                nodeId,
                targetRows.map((row) => row.id),
            );
            if (
                enqueueGenerationBatch(
                    nodeId,
                    "storyboard_image",
                    targets.map((target) => ({ rowId: target.row.id, nodeId: target.node.id })),
                )
            )
                message.success(translateStudio("studioCopy.seaa41fa7e7e8"));
        },
        [effectiveConfig, enqueueGenerationBatch, ensureScriptImageNodes, confirmGenerationSubmission, isAiConfigReady, message, nodesRef],
    );

    const createScriptVideoNodes = useCallback(
        (nodeId: string, silent = false, rowIds?: string[]) => {
            const scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const allRows = scriptNode?.metadata?.storyboard?.rows || [];
            const rows = rowIds?.length ? allRows.filter((row) => rowIds.includes(row.id)) : allRows;
            if (!scriptNode || !rows.length) return;
            const videoSpec = NODE_DEFAULT_SIZE[CanvasNodeType.Video];
            const startLeft = scriptNode.position.x + scriptNode.width + 120;
            const videoModel = buildGenerationConfig(effectiveConfig, undefined, "video").model;
            const nextNodes = [...nodesRef.current];
            let nextConnections = [...connectionsRef.current];
            const videoNodeByRowId = new Map<string, string>();
            let createdCount = 0;
            rows.forEach((row, index) => {
                const prompt = storyboardRowVideoPrompt(row);
                const existingIndex = row.videoNodeId ? nextNodes.findIndex((node) => node.id === row.videoNodeId && node.type === CanvasNodeType.Video) : -1;
                const existing = existingIndex >= 0 ? nextNodes[existingIndex] : undefined;
                const referenceIds = storyboardRowReferenceNodeIds(scriptNode, row, nextNodes, nextConnections, false, existing?.id);
                const composerContent = storyboardComposerContent(prompt, referenceIds, nextNodes);
                if (existingIndex >= 0) {
                    const existing = nextNodes[existingIndex];
                    const existingMetadata = existing.metadata?.content ? existing.metadata : resetGenerationTaskMetadata(existing.metadata);
                    nextNodes[existingIndex] = syncStoryboardVideoNode(existing, {
                        ...existingMetadata,
                        prompt,
                        composerContent,
                        model: videoModel,
                        ...storyboardPromptTemplateMetadata(row, "video"),
                        seconds: String(row.durationSeconds),
                        shotIndex: row.shotNumber,
                        workflowKind: "shot",
                        workflowTitle: translateStudio("studioCopy.s83c9b55d9d52", { p0: row.shotNumber }),
                        generationMode: "video",
                        videoEditOperation: existing.metadata?.videoEditOperation || "text_to_video",
                    });
                    nextConnections = reconcileStoryboardTargetConnections(nextConnections, scriptNode, row, existing.id, referenceIds);
                    videoNodeByRowId.set(row.id, existing.id);
                    return;
                }
                const videoNode = createCanvasNode(
                    CanvasNodeType.Video,
                    { x: startLeft + videoSpec.width / 2, y: scriptNode.position.y + index * (videoSpec.height + 36) + videoSpec.height / 2 },
                    {
                        prompt,
                        composerContent,
                        model: videoModel,
                        ...storyboardPromptTemplateMetadata(row, "video"),
                        workflowKind: "shot",
                        workflowTitle: translateStudio("studioCopy.s83c9b55d9d52", { p0: row.shotNumber }),
                        shotIndex: row.shotNumber,
                        generationMode: "video",
                        videoEditOperation: "text_to_video",
                        status: NODE_STATUS_IDLE,
                        seconds: String(row.durationSeconds),
                    },
                );
                videoNode.title = translateStudio("studioCopy.s66a11b77bd42", { p0: row.shotNumber });
                nextNodes.push(videoNode);
                nextConnections = reconcileStoryboardTargetConnections(nextConnections, scriptNode, row, videoNode.id, referenceIds);
                videoNodeByRowId.set(row.id, videoNode.id);
                createdCount += 1;
            });
            const scriptIndex = nextNodes.findIndex((node) => node.id === scriptNode.id);
            nextNodes[scriptIndex] = {
                ...scriptNode,
                metadata: {
                    ...scriptNode.metadata,
                    storyboard: {
                        rows: allRows.map((row) => ({ ...row, videoNodeId: videoNodeByRowId.get(row.id) || row.videoNodeId })),
                        visibleColumns: scriptNode.metadata?.storyboard?.visibleColumns || ["shotNumber", "durationSeconds", "videoMotionPrompt", "dialogue", "assets"],
                        referenceNodeIds: scriptNode.metadata?.storyboard?.referenceNodeIds || [],
                    },
                },
            };
            nodesRef.current = nextNodes;
            connectionsRef.current = nextConnections;
            setNodes(nextNodes);
            setConnections(nextConnections);
            if (!silent) message.success(createdCount ? translateStudio("studioCopy.saafcdb255080", { p0: createdCount }) : translateStudio("studioCopy.s5a5af5f49811"));
        },
        [connectionsRef, effectiveConfig, message, nodesRef, setConnections, setNodes],
    );

    const createAndGenerateScriptVideos = useCallback(
        async (nodeId: string, rowIds?: string[]) => {
            const videoModel = effectiveConfig.videoModel || effectiveConfig.model;
            if (!isAiConfigReady(effectiveConfig, videoModel)) {
                navigateToSettings({ continueCreation: true });
                return;
            }
            let scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const allRows = scriptNode?.metadata?.storyboard?.rows || [];
            const rows = rowIds?.length ? allRows.filter((row) => rowIds.includes(row.id)) : allRows;
            const describedRows = rows.filter((row) => Boolean(storyboardRowVideoPrompt(row)));
            const activeNodeIds = scriptNode ? activeGenerationBatchNodeIds(scriptNode, "storyboard_video") : new Set<string>();
            const targetRows = describedRows.filter((row) => {
                const videoNode = row.videoNodeId ? nodesRef.current.find((node) => node.id === row.videoNodeId && node.type === CanvasNodeType.Video) : undefined;
                return !videoNode?.metadata?.content && (!videoNode || !activeNodeIds.has(videoNode.id));
            });
            if (!targetRows.length) {
                if (describedRows.some((row) => row.videoNodeId && nodesRef.current.some((node) => node.id === row.videoNodeId && Boolean(node.metadata?.content)))) message.info(translateStudio("studioCopy.s056031b1e152"));
                else message.warning(translateStudio("studioCopy.s699cb0733cd0"));
                return;
            }
            if (!(await confirmGenerationSubmission(targetRows.length, videoModel, translateStudio("studioCopy.s89174fe72eee")))) return;
            createScriptVideoNodes(
                nodeId,
                true,
                targetRows.map((row) => row.id),
            );
            scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const targetRowIds = new Set(targetRows.map((row) => row.id));
            const targets = rows.flatMap((row) => {
                if (!targetRowIds.has(row.id)) return [];
                const currentRow = scriptNode?.metadata?.storyboard?.rows.find((item) => item.id === row.id) || row;
                const videoNode = currentRow.videoNodeId ? nodesRef.current.find((node) => node.id === currentRow.videoNodeId && node.type === CanvasNodeType.Video) : undefined;
                if (!videoNode || videoNode.metadata?.content) return [];
                const prompt = storyboardRowVideoPrompt(currentRow);
                if (!prompt) return [];
                return [{ row: currentRow, videoNode, prompt }];
            });
            const targetById = new Map(targets.map((target) => [target.videoNode.id, target]));
            const nextNodes = nodesRef.current.map((node) => {
                const target = targetById.get(node.id);
                return target
                    ? syncStoryboardVideoNode(node, {
                          ...node.metadata,
                          prompt: target.prompt,
                          composerContent: target.videoNode.metadata?.composerContent || target.prompt,
                          model: videoModel,
                          ...storyboardPromptTemplateMetadata(target.row, "video"),
                          generationMode: "video" as const,
                          videoEditOperation: "text_to_video" as const,
                          videoStartFrameNodeId: undefined,
                      })
                    : node;
            });
            const nextConnections = connectionsRef.current;
            nodesRef.current = nextNodes;
            connectionsRef.current = nextConnections;
            setNodes(nextNodes);
            setConnections(nextConnections);
            setSelectedNodeIds(new Set(targets.map((target) => target.videoNode.id)));
            if (
                enqueueGenerationBatch(
                    nodeId,
                    "storyboard_video",
                    targets.map((target) => ({ rowId: target.row.id, nodeId: target.videoNode.id })),
                )
            )
                message.success(translateStudio("studioCopy.s31102b25b669"));
        },
        [connectionsRef, confirmGenerationSubmission, createScriptVideoNodes, effectiveConfig, enqueueGenerationBatch, isAiConfigReady, message, nodesRef, setConnections, setNodes, setSelectedNodeIds],
    );

    const createScriptActionBoards = useCallback(
        async (nodeId: string) => {
            const scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const rows = scriptNode?.metadata?.storyboard?.rows || [];
            if (!scriptNode || !rows.length) return;
            const imageModel = effectiveConfig.imageModel || effectiveConfig.model;
            if (!isAiConfigReady(effectiveConfig, imageModel)) {
                navigateToSettings({ continueCreation: true });
                return;
            }
            const actionBoardRows = rows.filter(
                (row) => !nodesRef.current.some((node) => node.type === CanvasNodeType.Image && node.metadata?.workflowKind === "action_board" && node.metadata.shotIndex === row.shotNumber && Boolean(node.metadata.content)),
            );
            if (!actionBoardRows.length) {
                message.info(translateStudio("studioCopy.s678a9978a7e5"));
                return;
            }
            if (!(await confirmGenerationSubmission(actionBoardRows.length, imageModel, translateStudio("studioCopy.s8ba48cada69e")))) return;
            const imageSpec = NODE_DEFAULT_SIZE[CanvasNodeType.Image];
            const startX = scriptNode.position.x + scriptNode.width + 120;
            const nextNodes = [...nodesRef.current];
            const nextConnections = [...connectionsRef.current];
            const targets: Array<{ row: StoryboardRow; node: CanvasNodeData; prompt: string }> = [];
            actionBoardRows.forEach((row, index) => {
                const prompt = [
                    translateStudio("studioCopy.sb9d6280e84f6"),
                    translateStudio("studioCopy.s62d19a3bd7cf", { p0: row.shotNumber, p1: row.plotDescription || row.videoMotionPrompt || "根据镜头剧情补全动作" }),
                    row.characters.length ? translateStudio("studioCopy.s378217f9b46e", { p0: row.characters.map((item) => item.characterName).join("、") }) : "",
                    translateStudio("studioCopy.sa4006a42997f"),
                ]
                    .filter(Boolean)
                    .join("\n");
                const existingIndex = nextNodes.findIndex((node) => node.type === CanvasNodeType.Image && node.metadata?.workflowKind === "action_board" && node.metadata.shotIndex === row.shotNumber);
                if (existingIndex >= 0 && nextNodes[existingIndex].metadata?.content) return;
                const imageNode =
                    existingIndex >= 0
                        ? { ...nextNodes[existingIndex], metadata: { ...resetGenerationTaskMetadata(nextNodes[existingIndex].metadata), prompt } }
                        : createCanvasNode(
                              CanvasNodeType.Image,
                              { x: startX + imageSpec.width / 2, y: scriptNode.position.y + index * (imageSpec.height + 36) + imageSpec.height / 2 },
                              { prompt, workflowKind: "action_board", workflowTitle: translateStudio("studioCopy.sff970ede5cee", { p0: row.shotNumber }), shotIndex: row.shotNumber, actionBoardRows: 4, actionBoardColumns: 3, status: NODE_STATUS_IDLE },
                          );
                imageNode.title = translateStudio("studioCopy.s5d1f1b7b7027", { p0: row.shotNumber });
                if (existingIndex >= 0) nextNodes[existingIndex] = imageNode;
                else {
                    nextNodes.push(imageNode);
                    nextConnections.push({ id: nanoid(), fromNodeId: scriptNode.id, toNodeId: imageNode.id, fromHandleId: `row:${row.id}` });
                }
                targets.push({ row, node: imageNode, prompt });
            });
            nodesRef.current = nextNodes;
            connectionsRef.current = nextConnections;
            setNodes(nextNodes);
            setConnections(nextConnections);
            if (
                enqueueGenerationBatch(
                    nodeId,
                    "action_board",
                    targets.map((target) => ({ rowId: target.row.id, nodeId: target.node.id })),
                )
            )
                message.success(translateStudio("studioCopy.sab2b3034282d"));
        },
        [connectionsRef, confirmGenerationSubmission, effectiveConfig, enqueueGenerationBatch, isAiConfigReady, message, nodesRef, setConnections, setNodes],
    );

    const generateScriptVideos = useCallback(
        async (nodeId: string, rowIds: string[]) => {
            let scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            const rows = (scriptNode?.metadata?.storyboard?.rows || []).filter((row) => rowIds.includes(row.id));
            if (!scriptNode || !rows.length) return;
            const readyRows = rows.filter((row) => row.imageNodeId && nodesRef.current.some((node) => node.id === row.imageNodeId && node.type === CanvasNodeType.Image && node.metadata?.content));
            if (!readyRows.length) return message.warning(translateStudio("studioCopy.s02d485f3d9d1"));
            if (readyRows.length !== rows.length) return message.warning(translateStudio("studioCopy.s3c0c42ae4121", { p0: rows.length - readyRows.length }));
            const videoModel = effectiveConfig.videoModel || effectiveConfig.model;
            if (!isAiConfigReady(effectiveConfig, videoModel)) {
                navigateToSettings({ continueCreation: true });
                return;
            }
            const activeNodeIds = activeGenerationBatchNodeIds(scriptNode, "storyboard_video");
            const targetRows = readyRows.filter((row) => {
                const videoNode = row.videoNodeId ? nodesRef.current.find((node) => node.id === row.videoNodeId && node.type === CanvasNodeType.Video) : undefined;
                return !videoNode?.metadata?.content && (!videoNode || !activeNodeIds.has(videoNode.id));
            });
            if (!targetRows.length) return message.info(translateStudio("studioCopy.s88fd739429f6"));
            if (!(await confirmGenerationSubmission(targetRows.length, videoModel, translateStudio("studioCopy.s89174fe72eee")))) return;
            createScriptVideoNodes(
                nodeId,
                true,
                targetRows.map((row) => row.id),
            );
            scriptNode = nodesRef.current.find((node) => node.id === nodeId && node.type === CanvasNodeType.Script);
            if (!scriptNode) return;
            const currentScriptNode = scriptNode;
            const videoSpec = NODE_DEFAULT_SIZE[CanvasNodeType.Video];
            const currentRows = targetRows.map((row) => currentScriptNode.metadata?.storyboard?.rows.find((item) => item.id === row.id) || row);
            const startX = Math.max(...currentRows.map((row) => nodesRef.current.find((node) => node.id === row.imageNodeId)?.position.x || currentScriptNode.position.x + currentScriptNode.width)) + videoSpec.width + 120;
            const nextNodes = [...nodesRef.current];
            let nextConnections = [...connectionsRef.current];
            const targets: Array<{ row: StoryboardRow; node: CanvasNodeData; prompt: string }> = [];
            currentRows.forEach((row, index) => {
                const prompt = storyboardRowVideoPrompt(row);
                const existing = row.videoNodeId ? nextNodes.find((node) => node.id === row.videoNodeId && node.type === CanvasNodeType.Video) : undefined;
                const referenceIds = storyboardRowReferenceNodeIds(currentScriptNode, row, nextNodes, nextConnections, true, existing?.id);
                const composerContent = storyboardComposerContent(prompt, referenceIds, nextNodes);
                const existingMetadata = existing?.metadata?.content ? existing.metadata : resetGenerationTaskMetadata(existing?.metadata);
                const videoNode = existing
                    ? syncStoryboardVideoNode(existing, {
                          ...existingMetadata,
                          prompt,
                          composerContent,
                          model: videoModel,
                          ...storyboardPromptTemplateMetadata(row, "video"),
                          workflowKind: "shot" as const,
                          workflowTitle: translateStudio("studioCopy.s83c9b55d9d52", { p0: row.shotNumber }),
                          shotIndex: row.shotNumber,
                          generationMode: "video" as const,
                          videoEditOperation: "image_to_video" as const,
                          videoStartFrameNodeId: row.imageNodeId,
                          seconds: String(row.durationSeconds),
                      })
                    : createCanvasNode(
                          CanvasNodeType.Video,
                          { x: startX, y: currentScriptNode.position.y + index * (videoSpec.height + 36) + videoSpec.height / 2 },
                          {
                              prompt,
                              composerContent,
                              model: videoModel,
                              ...storyboardPromptTemplateMetadata(row, "video"),
                              workflowKind: "shot",
                              workflowTitle: translateStudio("studioCopy.s83c9b55d9d52", { p0: row.shotNumber }),
                              shotIndex: row.shotNumber,
                              generationMode: "video",
                              videoEditOperation: "image_to_video",
                              videoStartFrameNodeId: row.imageNodeId,
                              status: NODE_STATUS_IDLE,
                              seconds: String(row.durationSeconds),
                          },
                      );
                if (!existing) {
                    videoNode.title = translateStudio("studioCopy.s66a11b77bd42", { p0: row.shotNumber });
                    nextNodes.push(videoNode);
                } else {
                    const existingIndex = nextNodes.findIndex((node) => node.id === existing.id);
                    nextNodes[existingIndex] = videoNode;
                }
                nextConnections = reconcileStoryboardTargetConnections(nextConnections, currentScriptNode, row, videoNode.id, referenceIds);
                targets.push({ row, node: videoNode, prompt });
            });
            nodesRef.current = nextNodes;
            connectionsRef.current = nextConnections;
            setNodes(nextNodes);
            setConnections(nextConnections);
            if (
                enqueueGenerationBatch(
                    nodeId,
                    "storyboard_video",
                    targets.map((target) => ({ rowId: target.row.id, nodeId: target.node.id })),
                )
            )
                message.success(translateStudio("studioCopy.s31102b25b669"));
        },
        [connectionsRef, confirmGenerationSubmission, createScriptVideoNodes, effectiveConfig, enqueueGenerationBatch, isAiConfigReady, message, nodesRef, setConnections, setNodes],
    );

    return {
        addScriptRow,
        createAndGenerateScriptVideos,
        createScriptActionBoards,
        createScriptImageNodes,
        createScriptVideoNodes,
        generateScriptImages,
        generateScriptRows,
        generateScriptVideos,
        removeScriptRow,
        replaceScriptRows,
        updateScriptRow,
        updateScriptRows,
    };
}

function invalidateEditedPromptVariables(previous: StoryboardRow | undefined, next: StoryboardRow) {
    if (!previous) return next;
    return {
        ...next,
        imagePromptTemplateVariables: next.imageGenerationPrompt === previous.imageGenerationPrompt ? next.imagePromptTemplateVariables : undefined,
        videoPromptTemplateVariables: next.videoMotionPrompt === previous.videoMotionPrompt && next.dialogue === previous.dialogue && next.audioEffects === previous.audioEffects ? next.videoPromptTemplateVariables : undefined,
    };
}

function activeGenerationBatchNodeIds(node: CanvasNodeData, mode: CanvasGenerationBatchMode) {
    return new Set(
        (node.metadata?.generationBatches || [])
            .filter((batch) => batch.mode === mode)
            .flatMap((batch) => batch.items.filter((item) => item.status === "waiting" || item.status === "submitting" || item.status === "queued" || item.status === "running").map((item) => item.nodeId)),
    );
}
