import { translate as translateStudio } from "@/i18n";
import { cameraMoveOptions, poseEditBones, BoneRotationFields, shotSizeOptions, ObjectInspector, LightInspector, ShotInspector } from "./previs-inspectors";
import { snapPrevisTime, advancePrevisPlayhead, resolvePrevisKeyframeRecord, resolvePrevisObjectTransformEdit, resolvePrevisCameraAlignment } from "@/lib/canvas/previs/previs-animation-semantics";
import { evaluatePrevisCamera } from "@/lib/canvas/previs/previs-camera-moves";
import {
    interpolatePrevisKeyframeLift,
    interpolatePrevisTransform,
    touchPrevisScene,
    createPrevisObject,
    createPrevisActor,
    PREVIS_ACTOR_COLORS,
    resolvePrevisActorColor,
    createPrevisModel,
    createPrevisBillboard,
    createPrevisCamera,
    createPrevisLight,
    upsertPrevisBoneKeyframe,
    removePrevisSceneKeyframe,
    setPrevisSceneKeyframeEasing,
    previsPoseLabel,
    previsBoneLabel,
    previsActorProfileForArchetype,
    previsActorArchetypeLabel,
    uniquePrevisName,
} from "@/lib/canvas/previs/previs-scene";
import { dropPrevisObjectToGround, groundPrevisScene } from "@/lib/canvas/previs/previs-grounding";
import { type PrevisObject, type PrevisLight, type PrevisShot, type PrevisHumanoidBone, type PrevisQuat, type PrevisKeyframeDeleteTarget, type PrevisKeyframeEasing, type PrevisRig, type PrevisShotSize, type PrevisActorProfile } from "@/types/previs";
import { resolvePrevisPlacementAnchor, resolvePrevisPlacement, type PrevisGroundPoint } from "@/lib/canvas/previs/previs-placement";
import { uploadMediaFile } from "@/services/file-storage";
import { saveRemoteUserDataNow, localSavedRemotePendingMessage } from "@/services/user-data-sync";
import {
    Camera,
    Lightbulb,
    LampDesk,
    UserRound,
    Box,
    Circle,
    Cuboid,
    Square,
    FileUp,
    X,
    Undo2,
    Redo2,
    Video,
    Save,
    Plus,
    BoxSelect,
    Image as ImageIcon,
    Users,
    Route,
    Search,
    Aperture,
    Circle as RecordDot,
    Layers,
    MonitorUp,
    Keyboard,
    Globe2,
    Sun,
    CloudSun,
    Cloud,
    CloudRain,
    CloudFog,
    Snowflake,
} from "lucide-react";
import { PrevisCanvasDock } from "./previs-canvas-dock";
import { PrevisAddDialog, type PrevisAddKind, type PrevisAddResult } from "./previs-add-dialog";
import { ConfigProvider, Dropdown } from "antd";
import { getAntThemeConfig } from "@/lib/app-theme";
import { formatPrevisTimeOfDay } from "@/lib/canvas/previs/previs-world";
import { PrevisWorldToolbar } from "./previs-world-toolbar";
import type { PrevisPropCategoryId } from "@/lib/canvas/previs/previs-prop-catalog";

/** 场景面板顶部的四个添加入口，都打开同一个带预览的弹窗。 */
const PREVIS_ADD_BUTTONS: Array<{ kind: PrevisAddKind; label: string; icon: typeof UserRound }> = [
    { kind: "actor", label: translateStudio("studioCopy.sc47b54e84e79"), icon: UserRound },
    { kind: "prop", label: translateStudio("studioCopy.s7483f8ec95d8"), icon: Box },
    { kind: "light", label: translateStudio("studioCopy.s3b579010a041"), icon: Lightbulb },
    { kind: "camera", label: translateStudio("studioCopy.sf43578c9ee0f"), icon: Camera },
];
import { nanoid } from "nanoid";
import { type PrevisShortcutAction, resolvePrevisShortcut, blocksPrevisShortcut, releasePrevisFocusAfterPointer, PREVIS_SHORTCUT_GUIDE, PREVIS_TOOL_LABELS } from "@/lib/canvas/previs/previs-shortcuts";
import { saveAs } from "file-saver";
import { previsAspectOption, resolvePrevisDepthRange } from "@/lib/canvas/previs/previs-optics";
import { formatPrevisTimecode, openPrevisMonitorWindow, type PrevisMonitorHandle } from "./previs-monitor-window";
import { Euler, Vector3, type AnimationClip } from "three";
import { compilePrevisPrompt } from "@/lib/canvas/previs/previs-prompt-compiler";
import { Select } from "@/components/ui/base/select";
import { PrevisViewport } from "./previs-viewport";
import { CanvasPrevisOnboarding } from "@/components/canvas/previs/canvas-previs-onboarding";
import { PrevisSequencer } from "./previs-sequencer";
import { App, type MenuProps, Input, InputNumber, Button } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { type PrevisPathDragPoint, type PrevisPathMenuTarget, type PrevisViewportHandle } from "@/components/canvas/previs/previs-viewport";
import { PrevisPathMenu } from "./previs-path-menu";
import { transferPrevisPathToActor, type PrevisPathCameraMode, type PrevisPathSource } from "@/lib/canvas/previs/previs-path-transfer";
import { transcodeVideoToMp4 } from "@/lib/canvas/canvas-video-merge";
import { canvasThemes } from "@/lib/canvas-theme";
import { type PrevisTransaction, createPrevisTransaction, installPrevisTerminalListeners } from "@/lib/canvas/previs/previs-gesture-transaction";
import { movePrevisPathKeyframe } from "@/lib/canvas/previs/previs-path";
import { applyPrevisMotionPath, insertPrevisPathPoint, nextPrevisSketchPathLabel, previsPathPointsFromStroke, removePrevisPathPoint, updatePrevisPathPoint } from "@/lib/canvas/previs/previs-motion-path";
import { recordPrevisDiagnostic } from "@/lib/canvas/previs/previs-diagnostics-recorder";
import { shouldReinitializePrevisSession, isPrevisOutputSnapshotCurrent } from "@/lib/canvas/previs/previs-session";
import { isPrevisPreviewRequestForWorkbench, previsPreviewRequestKey, type PrevisPreviewRequest } from "@/lib/canvas/previs/previs-preview";
import { describePrevisSaveStatus, shouldBlockPrevisUnload, resolvePrevisCloseOutcome } from "@/lib/canvas/previs/previs-save-wiring";
import { usePrevisSaveCoordinator } from "@/components/canvas/previs/use-previs-save-coordinator";
import "./canvas-previs-workbench.css";
import "./previs-floating.css";
import { PrevisWorldPanel } from "./previs-world-panel";
import { resolvePrevisCatalogProp } from "@/lib/canvas/previs/previs-prop-catalog";
import { defaultPrevisPropColor } from "@/lib/canvas/previs/previs-prop-geometry";
import { createPrevisCatalogProp } from "@/lib/canvas/previs/previs-scene";
import { resolvePrevisLayoutInstanceWorld } from "./previs-prop-view";
import { nextPrevisMarkerLabel, PrevisPointMenu } from "./previs-point-menu";
import { applyPrevisActorTravel, resolvePrevisTravelStyle } from "@/lib/canvas/previs/previs-travel";
import { useAssetStore, type ModelAsset } from "@/stores/use-asset-store";
import { useAppearanceStore } from "@/stores/use-appearance-store";
import { usePrevisWorkbenchStore } from "@/stores/canvas/use-previs-workbench-store";
import { PREVIS_MODES, previsModeCapabilities, type PrevisMode } from "@/lib/canvas/previs/previs-modes";
import type { CanvasNodeData } from "@/types/canvas";
import type { PrevisCanvasExport, PrevisRenderMode, PrevisScene, PrevisSceneOutput, PrevisTransform, PrevisTravelStyle, PrevisVec3, PrevisWeather } from "@/types/previs";
export { cameraMoveOptions, poseOptions, shotSizeOptions } from "./previs-inspectors";

export function CanvasPrevisWorkbench({
    open,
    canvasId,
    scene,
    imageNodes,
    onboardingScope,
    initialMode,
    onClose,
    onChange,
    onApply,
    onAddToCanvas,
    onDeleteImageNode,
    onFlush,
}: {
    open: boolean;
    canvasId?: string;
    scene: PrevisScene | null;
    imageNodes: CanvasNodeData[];
    onboardingScope: string;
    initialMode?: PrevisMode;
    onClose: () => void;
    onChange: (scene: PrevisScene) => void;
    onApply: (output: PrevisSceneOutput) => Promise<void>;
    onAddToCanvas: (output: PrevisCanvasExport) => Promise<void>;
    onDeleteImageNode: (nodeId: string) => void;
    onFlush?: () => void | Promise<void>;
}) {
    const { message, modal } = App.useApp();
    // 世界引擎固定浅色：视口工具条等沿用画布组件的部件也用浅色画布主题，不跟随应用暗色模式。
    const theme = canvasThemes.light;
    const brandName = useAppearanceStore((state) => state.appearance.brandName);
    const effectiveCanvasId = useMemo(() => {
        const explicit = canvasId?.trim();
        if (explicit) return explicit;
        if (typeof window === "undefined") return undefined;
        const match = window.location.pathname.match(/^\/canvas\/([^/]+)/u);
        return match ? decodeURIComponent(match[1]) : undefined;
    }, [canvasId]);
    const viewportRef = useRef<PrevisViewportHandle>(null);
    const modelInputRef = useRef<HTMLInputElement>(null);
    const [draft, setDraft] = useState<PrevisScene | null>(null);
    const [history, setHistory] = useState<PrevisScene[]>([]);
    const [future, setFuture] = useState<PrevisScene[]>([]);
    const [saving, setSaving] = useState(false);
    const [screenshot, setScreenshot] = useState<{ output: Extract<PrevisCanvasExport, { kind: "screenshot" }>; url: string; added: boolean } | null>(null);
    const [capturing, setCapturing] = useState(false);
    const captureRequestRef = useRef<AbortController | null>(null);
    const [addingToCanvas, setAddingToCanvas] = useState(false);
    const addingToCanvasRef = useRef(false);
    useEffect(
        () => () => {
            if (screenshot) URL.revokeObjectURL(screenshot.url);
        },
        [screenshot?.url],
    );
    useEffect(() => {
        setScreenshot(null);
        return () => {
            captureRequestRef.current?.abort();
        };
    }, [effectiveCanvasId, scene?.id, open]);
    const [recording, setRecording] = useState(false);
    const [lastClayExport, setLastClayExport] = useState<{ shotId: string; at: number } | null>(null);
    const [depthExporting, setDepthExporting] = useState(false);
    /** 白膜 / 深度输出的当前阶段（录制、转码百分比、上传），显示在对应按钮上。 */
    const [outputStage, setOutputStage] = useState<string | null>(null);
    const outputLockRef = useRef(false);
    const [screenRecording, setScreenRecording] = useState<"shot" | "window" | null>(null);
    const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
    const [monitorOpen, setMonitorOpen] = useState(false);
    const monitorRef = useRef<PrevisMonitorHandle | null>(null);
    const windowRecorderRef = useRef<{ stop: () => void } | null>(null);
    const recordAbortRef = useRef<AbortController | null>(null);
    const [trajectoryDrawing, setTrajectoryDrawing] = useState(false);
    /** 画笔（按住拖动）或折线（逐次点击加途经点）。 */
    const [trajectoryTool, setTrajectoryTool] = useState<"brush" | "polyline">("brush");
    /** 绘制高度（米，地面为 0）。 */
    const [trajectoryHeight, setTrajectoryHeight] = useState(0);
    const [trajectoryDraft, setTrajectoryDraft] = useState<PrevisGroundPoint[]>([]);
    const trajectoryDraftRef = useRef(trajectoryDraft);
    trajectoryDraftRef.current = trajectoryDraft;
    const [inspectorOpen, setInspectorOpen] = useState(false);
    /** 未选中对象时右侧面板显示「世界」还是「镜头」。 */
    const [sceneTab, setSceneTab] = useState<"world" | "shot">("world");
    const [scenePanelOpen, setScenePanelOpen] = useState(false);
    // 桌面端侧栏常驻，可收起换取沉浸视口；窄屏下改为 scenePanelOpen/inspectorOpen 控制的浮层。
    // 世界视口全屏：对象列表默认收起，从左侧工具条「列表」打开。
    const [sceneDocked, setSceneDocked] = useState(false);
    const [inspectorDocked, setInspectorDocked] = useState(true);
    const [compactLayout, setCompactLayout] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 860px)").matches);
    useEffect(() => {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
        const media = window.matchMedia("(max-width: 860px)");
        const update = () => setCompactLayout(media.matches);
        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, []);
    const [onboardingRestartSignal, setOnboardingRestartSignal] = useState(0);
    const mode = usePrevisWorkbenchStore((state) => state.mode);
    const setMode = usePrevisWorkbenchStore((state) => state.setMode);
    const viewMode = usePrevisWorkbenchStore((state) => state.viewMode);
    const setViewMode = usePrevisWorkbenchStore((state) => state.setViewMode);
    const selectedObjectId = usePrevisWorkbenchStore((state) => state.selectedObjectId);
    const selectedLightId = usePrevisWorkbenchStore((state) => state.selectedLightId);
    const transformMode = usePrevisWorkbenchStore((state) => state.transformMode);
    const renderMode = usePrevisWorkbenchStore((state) => state.renderMode);
    const playhead = usePrevisWorkbenchStore((state) => state.playhead);
    const playing = usePrevisWorkbenchStore((state) => state.playing);
    const selectedBone = usePrevisWorkbenchStore((state) => state.selectedBone);
    const autoKey = usePrevisWorkbenchStore((state) => state.autoKey);
    const sequencerHeight = usePrevisWorkbenchStore((state) => state.sequencerHeight);
    const sequencerVisible = usePrevisWorkbenchStore((state) => state.sequencerVisible);
    const setSelectedObjectId = usePrevisWorkbenchStore((state) => state.setSelectedObjectId);
    const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
    const [sceneQuery, setSceneQuery] = useState("");
    const setSelectedLightId = usePrevisWorkbenchStore((state) => state.setSelectedLightId);
    const setTransformMode = usePrevisWorkbenchStore((state) => state.setTransformMode);
    const setRenderMode = usePrevisWorkbenchStore((state) => state.setRenderMode);
    const setPlayhead = usePrevisWorkbenchStore((state) => state.setPlayhead);
    const setPlaying = usePrevisWorkbenchStore((state) => state.setPlaying);
    const setSelectedBone = usePrevisWorkbenchStore((state) => state.setSelectedBone);
    const setAutoKey = usePrevisWorkbenchStore((state) => state.setAutoKey);
    const setSequencerHeight = usePrevisWorkbenchStore((state) => state.setSequencerHeight);
    const setSequencerVisible = usePrevisWorkbenchStore((state) => state.setSequencerVisible);
    const resetWorkbench = usePrevisWorkbenchStore((state) => state.reset);
    const stopPrevisEntityPointer = useCallback((event: MouseEvent | PointerEvent) => {
        event.stopPropagation();
    }, []);
    const selectSceneObject = useCallback(
        (id: string) => {
            setSelectedObjectId(id);
            setSelectedCameraId(null);
            setSelectedBone(null);
            setInspectorOpen(true);
            setInspectorDocked(true);
        },
        [setSelectedBone, setSelectedObjectId],
    );
    const selectSceneCamera = useCallback(
        (id: string) => {
            setSelectedObjectId(null);
            setSelectedLightId(null);
            setSelectedCameraId(id);
            setSelectedBone(null);
            // CAM hides camera gizmos; keep the editable scene view so the selected camera is visible.
            setViewMode("free");
            // 摄影机的焦段、运镜与删除都在「镜头」页；停在「世界」页等于选中了却看不到它的设置。
            setSceneTab("shot");
            setInspectorOpen(true);
            setInspectorDocked(true);
        },
        [setSelectedBone, setSelectedLightId, setSelectedObjectId, setViewMode],
    );
    const assets = useAssetStore((state) => state.assets);
    const addAsset = useAssetStore((state) => state.addAsset);
    const modelAssets = useMemo(() => assets.filter((asset): asset is ModelAsset => asset.kind === "model"), [assets]);

    const capabilities = previsModeCapabilities(mode);
    const renderModeOptions = PREVIS_RENDER_MODE_LABELS.filter((option) => capabilities.renderModes.includes(option.value));

    const draftRef = useRef<PrevisScene | null>(null);
    const stagedRef = useRef<PrevisTransaction | null>(null);
    const initializedSceneIdRef = useRef<string | null>(null);
    const onChangeRef = useRef(onChange);
    const onFlushRef = useRef(onFlush);
    useEffect(() => {
        onChangeRef.current = onChange;
        onFlushRef.current = onFlush;
    }, [onChange, onFlush]);

    const closingRef = useRef(false);
    const handledPreviewRequestsRef = useRef(new Set<string>());
    const saveController = usePrevisSaveCoordinator({
        sceneId: scene?.id ?? null,
        initialScene: scene,
        persistScene: (next) => onChangeRef.current(next),
        flushPersistence: () => onFlushRef.current?.(),
    });
    const saveControllerRef = useRef(saveController);
    saveControllerRef.current = saveController;
    const saveIndicator = describePrevisSaveStatus(saveController.progress);

    const writeDraft = useCallback((next: PrevisScene | null) => {
        draftRef.current = next;
        setDraft(next);
    }, []);

    /**
     * 仅镜像当前 draft 到项目 previsScenes，不产生 canonical 提交。
     * 用于取消预览、idle pagehide、卸载兜底 —— 这些都不是新的用户改动。
     */
    const mirrorDraft = useCallback(() => {
        const current = draftRef.current;
        if (!current || initializedSceneIdRef.current !== current.id) return;
        onChangeRef.current(current);
    }, []);

    /** 真实 canonical 提交：先交给 coordinator，再镜像到项目。 */
    const commitDraft = useCallback(() => {
        const current = draftRef.current;
        if (!current || initializedSceneIdRef.current !== current.id) return;
        saveControllerRef.current?.commitScene(current);
        onChangeRef.current(current);
    }, []);

    const writeAndPublish = useCallback(
        (next: PrevisScene) => {
            writeDraft(next);
            saveControllerRef.current?.commitScene(next);
            onChangeRef.current(next);
        },
        [writeDraft],
    );

    // 会话初始化只认 scene id：同 id 的父级镜像回流不得重建会话。
    useEffect(() => {
        if (!open || !scene) return;
        if (!shouldReinitializePrevisSession({ initializedSceneId: initializedSceneIdRef.current, nextSceneId: scene.id })) return;
        const next = structuredClone(scene);
        next.objects = next.objects.map((object) => (object.kind === "actor" || object.primitive === "character" ? { ...object, color: resolvePrevisActorColor(object.color), archetype: object.archetype || "adult" } : object));
        next.shots = next.shots.map((shot) => ({ ...shot, fps: shot.fps || 24 }));
        // 旧数据可能有掉到地下的对象（例如误拖 gizmo 的 Y 轴）：打开时一次性拉回地面并提示。
        const grounded = groundPrevisScene(next);
        if (grounded.fixed.length) message.info(translateStudio("studioCopy.s9dc5428c94e8", { p0: grounded.fixed.slice(0, 3).join("、"), p1: grounded.fixed.length > 3 ? translateStudio("studioCopy.s385a845b6094") : "" }));
        stagedRef.current?.end("cancel");
        initializedSceneIdRef.current = scene.id;
        writeDraft(grounded.scene);
        setHistory([]);
        setFuture([]);
        resetWorkbench();
        if (initialMode) setMode(initialMode);
    }, [initialMode, open, resetWorkbench, scene, setMode, writeDraft]);

    // 打开会话时检查合法本地恢复候选
    // 父级项目收到 Agent 的世界引擎语义补丁后，scene.id 不变但 updatedAt 会变化；
    // 不能只按 scene.id 忽略，否则打开着的工作台永远看不到 Agent 的修改。
    useEffect(() => {
        if (!open || !scene || initializedSceneIdRef.current !== scene.id) return;
        const current = draftRef.current;
        if (!current || scene.updatedAt === current.updatedAt) return;
        stagedRef.current?.end("cancel");
        const next = groundPrevisScene(structuredClone(scene)).scene;
        writeDraft(next);
        setHistory([]);
        setFuture([]);
        setSelectedObjectId(null);
        setSelectedLightId(null);
        setSelectedBone(null);
        setPlayhead(0);
        message.info(translateStudio("studioCopy.s2d016d7ab9ba"));
    }, [message, modal, open, scene, writeDraft]);

    const activeShot = draft?.shots?.find((item) => item.id === draft.activeShotId) || draft?.shots?.[0] || null;
    const activeCamera = draft?.cameras?.find((item) => item.id === activeShot?.cameraId) || draft?.cameras?.[0] || null;
    useEffect(() => {
        const cameras = draft?.cameras || [];
        if (!cameras.length) {
            setSelectedCameraId(null);
            return;
        }
        if (!selectedCameraId || !cameras.some((camera) => camera.id === selectedCameraId)) {
            setSelectedCameraId(null);
        }
    }, [activeCamera?.id, draft?.cameras, selectedCameraId]);
    useEffect(() => {
        if (activeShot?.id) setSelectedCameraId(activeShot.cameraId || null);
    }, [activeShot?.id]);
    const compiledPrompt = useMemo(() => (draft && activeShot ? compilePrevisPrompt(draft, activeShot) : ""), [activeShot, draft]);
    const selectedObject = draft?.objects?.find((item) => item.id === selectedObjectId) || null;
    const selectedLight = draft?.lights?.find((item) => item.id === selectedLightId) || null;
    const selectedCamera = draft?.cameras?.find((item) => item.id === selectedCameraId) || null;
    const inspectorCamera = selectedCamera || activeCamera;
    // 写入关键帧的目的时间用吸附值；取值/显示/手势起点一律用 raw playhead，
    // 否则处在两个帧格之间时 AutoKey OFF 的增量会从错误起点计算而产生漂移。
    const snappedPlayhead = snapPrevisTime(playhead, activeShot?.fps || 24);
    const selectedObjectRendered = selectedObject ? interpolatePrevisTransform(selectedObject.transform, selectedObject.keyframes, playhead) : null;

    useEffect(() => {
        if (!playing || !activeShot) return;
        let frame = 0;
        let last = performance.now();
        let pending = 0;
        const frameInterval = 1 / Math.max(1, Math.min(120, activeShot.fps || 24));
        const tick = (now: number) => {
            pending += Math.max(0, (now - last) / 1000);
            last = now;
            if (pending >= frameInterval) {
                const elapsed = Math.floor(pending / frameInterval) * frameInterval;
                pending -= elapsed;
                setPlayhead(advancePrevisPlayhead(usePrevisWorkbenchStore.getState().playhead, elapsed, activeShot.duration));
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [activeShot, playing, setPlayhead]);

    const commit = useCallback(
        (updater: (current: PrevisScene) => PrevisScene) => {
            // 普通提交前先终结暂存手势，避免新动作消费旧 base。
            stagedRef.current?.end("commit");
            const current = draftRef.current;
            if (!current) return;
            setHistory((items) => [...items.slice(-49), structuredClone(current)]);
            setFuture([]);
            // 所有提交（gizmo、检查器、快捷键、模板）都过一遍落地规则，演员不可能再沉到地下。
            writeAndPublish(touchPrevisScene(groundPrevisScene(updater(current)).scene));
        },
        [writeAndPublish],
    );

    /** 暂存型手势（数值滑杆）：实时预览写草稿但不产生历史，也不镜像到项目。 */
    const stagedTransaction = useMemo(
        () =>
            createPrevisTransaction<PrevisScene>({
                read: () => draftRef.current,
                // 取消：恢复快照且绝不发布被取消的值。
                restore: (snapshot) => writeDraft(snapshot),
                commit: (from) => {
                    setHistory((items) => [...items.slice(-49), from]);
                    setFuture([]);
                    // 手势成功终态是真实 canonical 提交。
                    commitDraft();
                },
                setActive: () => undefined,
            }),
        [commitDraft, writeDraft],
    );
    stagedRef.current = stagedTransaction;

    const stageGesture = useCallback(
        (updater: (current: PrevisScene) => PrevisScene) => {
            const current = draftRef.current;
            if (!current) return;
            stagedTransaction.begin();
            writeDraft(touchPrevisScene(updater(current)));
        },
        [stagedTransaction, writeDraft],
    );

    /** 无历史但持久的变化（标题、rig/motionClips 等）同样要镜像。 */
    const replaceWithoutHistory = useCallback(
        (updater: (current: PrevisScene) => PrevisScene) => {
            const current = draftRef.current;
            if (current) writeAndPublish(touchPrevisScene(updater(current)));
        },
        [writeAndPublish],
    );

    // 打开会话时检查合法本地恢复候选之后，挂载暂存手势生命周期。
    // 暂存手势的终止生命周期：常驻安装，非活跃时 end 为空操作。
    useEffect(
        () =>
            installPrevisTerminalListeners(stagedTransaction, {
                window,
                document,
                isHidden: () => document.visibilityState === "hidden",
            }),
        [stagedTransaction],
    );

    // 切换选择/骨骼、关闭或卸载前必须先终止旧手势，不能让新选择消费旧 base。
    useEffect(() => () => stagedTransaction.end("cancel"), [open, selectedBone, selectedObjectId, stagedTransaction]);

    // 离开页面：active 预览由 end("commit") 完成真实提交，idle 只镜像；落盘统一交给 controller。
    useEffect(() => {
        const onPageHide = () => {
            if (stagedTransaction.active()) stagedTransaction.end("commit");
            else mirrorDraft();
            // 只调用 handlePageHide：dirty 时它自己会 persist + flush，组件再叠一次就是重复落盘。
            void saveControllerRef.current?.handlePageHide();
        };
        // 异步 flush 不可能阻塞卸载：这里只同步声明「仍有未确认改动」，让浏览器自己弹保护。
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            const controller = saveControllerRef.current;
            if (!controller || !shouldBlockPrevisUnload(controller.progress)) return;
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("pagehide", onPageHide);
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => {
            window.removeEventListener("pagehide", onPageHide);
            window.removeEventListener("beforeunload", onBeforeUnload);
        };
    }, [mirrorDraft, stagedTransaction]);

    // 卸载兜底：只把最新 draft 镜像回项目，不制造新的 canonical revision。
    useEffect(
        () => () => {
            stagedRef.current?.end("cancel");
            mirrorDraft();
        },
        [mirrorDraft],
    );

    const undo = () => {
        const previous = history.at(-1);
        if (!previous || !draft) return;
        setHistory((items) => items.slice(0, -1));
        setFuture((items) => [structuredClone(draft), ...items].slice(0, 50));
        writeAndPublish(previous);
    };
    const redo = () => {
        const next = future[0];
        if (!next || !draft) return;
        setFuture((items) => items.slice(1));
        setHistory((items) => [...items, structuredClone(draft)].slice(-50));
        writeAndPublish(next);
    };

    /**
     * 关闭统一入口：取消未结束的预览、镜像当前 draft，再按 prepareClose 决策是否真的退出。
     * 这里只镜像不提交：取消预览不是新的 canonical 变化。
     */
    const closeWorkbench = () => {
        if (closingRef.current) return;
        closingRef.current = true;
        stagedTransaction.end("cancel");
        mirrorDraft();

        // 异步生成缩略图，不阻塞关闭流程
        if (viewportRef.current && draftRef.current && activeShot) {
            const currentScene = draftRef.current;
            const currentShot = activeShot;
            setTimeout(() => {
                void (async () => {
                    try {
                        const thumbnail = await viewportRef.current?.capture("clay");
                        if (thumbnail) {
                            await onApply({
                                scene: currentScene,
                                shot: currentShot,
                                prompt: compilePrevisPrompt(currentScene, currentShot),
                                beauty: thumbnail,
                                clayVideo: undefined,
                                clayVideoMimeType: "",
                            });
                        }
                    } catch (error) {
                        console.warn(translateStudio("studioCopy.s532dbc364c48"), error);
                    }
                })();
            }, 100);
        }

        void (async () => {
            let decision;
            try {
                decision = resolvePrevisCloseOutcome(await saveController.prepareClose());
            } catch {
                message.error(translateStudio("studioCopy.s11c3a5644e77"));
                closingRef.current = false;
                return;
            }

            if (decision.kind === "close") {
                onClose();
                return;
            }
            recordPrevisDiagnostic("PREVIS_CLOSE_BLOCKED", { sceneId: draftRef.current?.id, saveOutcome: "stay", revision: saveController.progress.revision });
            modal.confirm({
                title: translateStudio("studioCopy.s8f52fe1c3c78"),
                content: decision.message,
                okText: translateStudio("studioCopy.s0711cc459572"),
                cancelText: translateStudio("studioCopy.s2b3dc0dd16f4"),
                okButtonProps: { danger: true },
                onOk: onClose,
            });
            closingRef.current = false;
        })();
    };

    const updateObject = (id: string, patch: Partial<PrevisObject>) => commit((current) => ({ ...current, objects: current.objects.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
    const duplicateObject = (id: string) => {
        const source = draft?.objects.find((item) => item.id === id);
        if (!source) return;
        const copy = structuredClone(source);
        copy.id = nanoid();
        copy.name = translateStudio("studioCopy.s88a79568584d", { p0: source.name });
        copy.transform = { ...copy.transform, position: [source.transform.position[0] + 0.8, source.transform.position[1], source.transform.position[2] + 0.8] };
        copy.keyframes = copy.keyframes.map((keyframe) => ({ ...keyframe, id: nanoid() }));
        copy.boneTracks = copy.boneTracks?.map((track) => ({ ...track, keyframes: track.keyframes.map((keyframe) => ({ ...keyframe, id: nanoid() })) }));
        commit((current) => ({ ...current, objects: [...current.objects, copy] }));
        setSelectedObjectId(copy.id);
        setSelectedBone(null);
        message.success(translateStudio("studioCopy.s73a07ad0adbe"));
    };
    const updateLight = (id: string, patch: Partial<PrevisLight>) => commit((current) => ({ ...current, lights: current.lights.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
    const updateShot = (id: string, patch: Partial<PrevisShot>) => commit((current) => ({ ...current, shots: current.shots.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
    const removeObject = (id: string) => {
        commit((current) => ({ ...current, objects: current.objects.filter((item) => item.id !== id) }));
        if (selectedObjectId === id) {
            setSelectedObjectId(null);
            setSelectedBone(null);
        }
    };
    const removeLight = (id: string) => {
        commit((current) => ({ ...current, lights: current.lights.filter((item) => item.id !== id) }));
        if (selectedLightId === id) setSelectedLightId(null);
    };
    const removeCamera = (id: string) => {
        if (!draft || draft.cameras.length <= 1) {
            message.warning(translateStudio("studioCopy.sd026e1581960"));
            return;
        }
        const fallback = draft.cameras.find((item) => item.id !== id);
        if (!fallback) return;
        commit((current) => ({
            ...current,
            cameras: current.cameras.filter((item) => item.id !== id),
            shots: current.shots.map((shot) => (shot.cameraId === id ? { ...shot, cameraId: fallback.id } : shot)),
        }));
    };

    /**
     * 所有「新增到场景」的唯一入口。
     * 在 commit 内读取一次 placement intent：因此模型上传等异步路径拿到的是
     * 「点击添加完成那一刻」的意图，而不是发起上传时捕获的过时坐标。
     * 锚点只提供 XZ，Y 严格保留构造器给定值，再交给 resolvePrevisPlacement 做碰撞避让。
     */
    const addObject = (object: PrevisObject) => {
        commit((current) => {
            const anchored = resolvePrevisPlacementAnchor({
                intent: viewportRef.current?.readPlacementIntent() ?? null,
                fallback: object.transform.position,
            });
            const position = resolvePrevisPlacement({ object: { ...object, transform: { ...object.transform, position: anchored } }, existing: current.objects });
            return { ...current, objects: [...current.objects, { ...object, transform: { ...object.transform, position } }] };
        });
        setSelectedObjectId(object.id);
    };

    const addModelAsset = (asset: ModelAsset) => addObject(createPrevisModel({ name: asset.title, assetId: asset.id, storageKey: asset.data.storageKey, url: asset.data.url, mimeType: asset.data.mimeType }));

    const uploadModel = async (file?: File) => {
        if (!file || !/\.(glb|gltf)$/i.test(file.name)) return;
        const uploaded = await uploadMediaFile(file, "model");
        const assetId = addAsset({
            kind: "model",
            title: file.name.replace(/\.(glb|gltf)$/i, ""),
            coverUrl: "",
            tags: [translateStudio("studioCopy.s1650d7acf5f8")],
            source: translateStudio("studioCopy.s523cf6cd7724"),
            data: { url: uploaded.url, storageKey: uploaded.storageKey, bytes: uploaded.bytes, mimeType: uploaded.mimeType, fileName: file.name },
            metadata: { source: "previs" },
        });
        const asset = useAssetStore.getState().assets.find((item): item is ModelAsset => item.id === assetId && item.kind === "model");
        if (asset) addModelAsset(asset);
        try {
            await saveRemoteUserDataNow([]);
            message.success(translateStudio("studioCopy.s0edae3c2c681"));
        } catch (error) {
            message.warning(localSavedRemotePendingMessage(translateStudio("studioCopy.s94b3ed8742fb"), error));
        }
    };

    const addBillboard = async (node: CanvasNodeData) => {
        const url = node.metadata?.content || node.metadata?.storageKey;
        if (!url) {
            message.warning(translateStudio("studioCopy.s8ccc11325d1c"));
            return;
        }
        // 如果是 storageKey，需要解析成实际URL
        let actualUrl = url;
        if (node.metadata?.storageKey && !url.startsWith("http") && !url.startsWith("blob:") && !url.startsWith("data:")) {
            try {
                const { resolveImageUrl } = await import("@/services/image-storage");
                actualUrl = await resolveImageUrl(node.metadata.storageKey, url);
            } catch (error) {
                console.warn(translateStudio("studioCopy.s91c11f383f4a"), error);
            }
        }
        const billboard = createPrevisBillboard(node.title || translateStudio("studioCopy.s165ef1ff9181"), actualUrl, node.metadata?.storageKey, node.id);
        addObject(billboard);
        message.success(translateStudio("studioCopy.s4362a466279c", { p0: node.title || translateStudio("studioCopy.sd24c10d37db0") }));
    };
    const setPanoramaEnvironment = (node: CanvasNodeData) => {
        const url = node.metadata?.content;
        if (!url) return;
        commit((current) => ({ ...current, environment: { mode: "panorama", url, storageKey: node.metadata?.storageKey, sourceNodeId: node.id, rotationY: 0, opacity: 1, exposure: 0, useAsLighting: false, lightingIntensity: 0.2 } }));
        message.success(translateStudio("studioCopy.s028b52a8e0aa"));
    };
    const clearPanoramaEnvironment = () => commit((current) => ({ ...current, environment: { mode: "color" } }));

    const copyCompiledPrompt = async () => {
        if (!compiledPrompt) return;
        try {
            await navigator.clipboard.writeText(compiledPrompt);
            message.success(translateStudio("studioCopy.sd62593372dae"));
        } catch {
            message.warning(translateStudio("studioCopy.sad674c0a3cb2"));
        }
    };

    const addToCanvas = async (output: PrevisCanvasExport) => {
        if (addingToCanvasRef.current) return;
        addingToCanvasRef.current = true;
        setAddingToCanvas(true);
        try {
            await onAddToCanvas(output);
            if (output.kind === "screenshot") setScreenshot((current) => (current?.output === output ? { ...current, added: true } : current));
            message.success(
                output.kind === "prompt" ? translateStudio("studioCopy.s74a5262fe1b4") : output.renderMode === "beauty" || output.renderMode === "clay" ? translateStudio("studioCopy.sae416e3abc27") : translateStudio("studioCopy.s1614e324f4ea"),
            );
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s4f6e2de2f73b"));
        } finally {
            addingToCanvasRef.current = false;
            setAddingToCanvas(false);
        }
    };
    const addPromptToCanvas = () => {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        const shot = current?.shots.find((item) => item.id === current.activeShotId) || current?.shots[0];
        if (!current || !shot) return;
        void addToCanvas({ kind: "prompt", sceneId: current.id, shotId: shot.id, title: shot.name, prompt: compilePrevisPrompt(current, shot) });
    };

    /** 统一的「添加到场景」弹窗：选项 + 实时预览，确认后才写入场景。 */
    const [addDialog, setAddDialog] = useState<{ open: boolean; kind: PrevisAddKind; category?: PrevisPropCategoryId }>({ open: false, kind: "actor" });
    /** 打开右侧「世界」页：取消选择，展开属性面板。 */
    const openWorldSettings = () => {
        setSelectedObjectId(null);
        setSelectedLightId(null);
        setSceneTab("world");
        setInspectorOpen(true);
        setInspectorDocked(true);
    };
    const openShotSettings = () => {
        setSelectedObjectId(null);
        setSelectedLightId(null);
        setSceneTab("shot");
        setInspectorOpen(true);
        setInspectorDocked(true);
    };
    const openAddDialog = (kind: PrevisAddKind, category?: PrevisPropCategoryId) => setAddDialog({ open: true, kind, category });
    const closeAddDialog = () => setAddDialog((current) => ({ ...current, open: false }));
    const confirmAddDialog = (result: PrevisAddResult) => {
        closeAddDialog();
        if (result.kind === "layout") {
            // 布景铺满地面，固定在世界原点，不走碰撞避让；演员和道具之后可以直接放进街道。
            const [layout] = result.objects;
            if (!layout) return;
            commit((current) => ({ ...current, objects: [...current.objects, layout] }));
            setSelectedObjectId(layout.id);
            message.success(translateStudio("studioCopy.s2fe9fe116d13", { p0: layout.name }));
            return;
        }
        if (result.kind === "prop" && result.arranged) {
            // 批量排布：整组平移到放置锚点，保持排布的相对位置，不逐个避让打散。
            const anchor = resolvePrevisPlacementAnchor({ intent: viewportRef.current?.readPlacementIntent() ?? null, fallback: [0, 0, 0] });
            const placed = result.objects.map((object) => ({ ...object, transform: { ...object.transform, position: [object.transform.position[0] + anchor[0], object.transform.position[1], object.transform.position[2] + anchor[2]] as PrevisVec3 } }));
            commit((current) => ({ ...current, objects: [...current.objects, ...placed] }));
            setSelectedObjectId(placed[0]?.id ?? null);
            message.success(translateStudio("studioCopy.sdde2edc4f71d", { p0: placed.length, p1: result.objects[0]?.name.replace(/ \d+$/, "") }));
            return;
        }
        if (result.kind === "actor" || result.kind === "prop") {
            // 逐个经过 addObject：统一走放置锚点、碰撞避让与落地规则。
            result.objects.forEach((object) => addObject(object));
            message.success(result.objects.length > 1 ? translateStudio("studioCopy.s5beaff3dfcab", { p0: result.objects.length }) : translateStudio("studioCopy.sced0c828f3bb", { p0: result.objects[0]?.name }));
            return;
        }
        if (result.kind === "light") {
            commit((current) => ({ ...current, lights: [...current.lights, result.light] }));
            setSelectedLightId(result.light.id);
            message.success(translateStudio("studioCopy.sced0c828f3bb", { p0: result.light.name }));
            return;
        }
        commit((current) => ({ ...current, cameras: [...current.cameras, result.camera] }));
        if (activeShot) updateShot(activeShot.id, { cameraId: result.camera.id });
        selectSceneCamera(result.camera.id);
        message.success(translateStudio("studioCopy.sf6d7cdd3b955", { p0: result.camera.name }));
    };
    const addCounts = {
        actors: draft?.objects.filter((item) => item.kind === "actor" || item.primitive === "character").length || 0,
        props: draft?.objects.filter((item) => item.kind !== "actor" && item.primitive !== "character").length || 0,
        lights: draft?.lights.length || 0,
        cameras: draft?.cameras.length || 0,
    };

    const addShot = () => {
        if (!activeCamera) return;
        const shot: PrevisShot = { id: nanoid(), name: translateStudio("studioCopy.s7a396d01e3d9", { p0: (draft?.shots.length || 0) + 1 }), cameraId: activeCamera.id, duration: 5, fps: 24, shotSize: "medium", cameraMove: "static", prompt: "" };
        commit((current) => ({ ...current, shots: [...current.shots, shot], activeShotId: shot.id }));
        setPlayhead(0);
    };

    const addObjectKeyframe = () => {
        if (!selectedObject) return;
        // 取值用 raw playhead（视口真正渲染的时间），写入用 snapped 目的时间。
        const record = resolvePrevisKeyframeRecord({ base: selectedObject.transform, keyframes: selectedObject.keyframes, rawTime: playhead, snappedTime: snappedPlayhead });
        updateObject(selectedObject.id, { keyframes: record.keyframes });
    };

    const addCameraKeyframe = () => {
        if (!activeCamera) return;
        commit((current) => ({
            ...current,
            cameras: current.cameras.map((item) => (item.id === activeCamera.id ? { ...item, keyframes: resolvePrevisKeyframeRecord({ base: item.transform, keyframes: item.keyframes, rawTime: playhead, snappedTime: snappedPlayhead }).keyframes } : item)),
        }));
    };

    const recordSelectedKeyframe = () => {
        if (selectedObject && selectedBone) {
            const rotation = selectedObject.boneOverrides?.[selectedBone as PrevisHumanoidBone] || ([0, 0, 0, 1] as PrevisQuat);
            updateObject(selectedObject.id, { boneTracks: upsertPrevisBoneKeyframe(selectedObject.boneTracks || [], selectedBone as PrevisHumanoidBone, snappedPlayhead, rotation) });
            return;
        }
        if (selectedObject) addObjectKeyframe();
        else addCameraKeyframe();
    };

    /**
     * 时间轴删除关键帧的唯一入口。
     *
     * 未命中（对象/摄影机/关键帧已不存在）时 removePrevisSceneKeyframe 返回同一引用，
     * 此时不进 commit：不记历史、不产生修订、不触发保存。
     */
    const deleteKeyframe = useCallback(
        (target: PrevisKeyframeDeleteTarget) => {
            const current = draftRef.current;
            if (!current || removePrevisSceneKeyframe(current, target) === current) return;
            commit((scene) => removePrevisSceneKeyframe(scene, target));
        },
        [commit],
    );

    const setKeyframeEasing = useCallback(
        (target: PrevisKeyframeDeleteTarget, easing: PrevisKeyframeEasing) => {
            const current = draftRef.current;
            if (!current || setPrevisSceneKeyframeEasing(current, target, easing) === current) return;
            commit((scene) => setPrevisSceneKeyframeEasing(scene, target, easing));
        },
        [commit],
    );

    /** 时间轴删除一段运镜；与检查器列表的垃圾桶同一语义，删空时去掉 moves 字段。未命中不进历史。 */
    const deleteCameraMove = useCallback(
        (cameraId: string, moveId: string) => {
            const camera = draftRef.current?.cameras.find((item) => item.id === cameraId);
            if (!camera?.moves?.some((move) => move.id === moveId)) return;
            commit((scene) => ({
                ...scene,
                cameras: scene.cameras.map((item) => {
                    if (item.id !== cameraId) return item;
                    const moves = (item.moves ?? []).filter((move) => move.id !== moveId);
                    return { ...item, moves: moves.length ? moves : undefined };
                }),
            }));
        },
        [commit],
    );

    /**
     * 快捷键执行器。放在 ref 里：监听只在 open 变化时注册一次，
     * 但每次渲染都能拿到最新的选择、历史和 draft，避免闭包读到过期状态。
     *
     * 返回值表示「动作真的执行了」，只有执行了才 preventDefault：
     * 没有选中对象时的 Delete 仍然交还给浏览器。
     */
    const runShortcut = (action: PrevisShortcutAction): boolean => {
        switch (action.kind) {
            case "transform-mode":
                setTransformMode(action.mode);
                return true;
            case "delete-selected":
                if (selectedObject) {
                    removeObject(selectedObject.id);
                    return true;
                }
                if (selectedLight) {
                    removeLight(selectedLight.id);
                    return true;
                }
                return false;
            case "undo":
                if (!history.length) return false;
                undo();
                return true;
            case "redo":
                if (!future.length) return false;
                redo();
                return true;
            case "toggle-visibility":
                if (!selectedObject) return false;
                updateObject(selectedObject.id, { visible: !selectedObject.visible });
                return true;
            case "deselect":
                if (!selectedObjectId && !selectedLightId && !selectedBone) return false;
                setSelectedObjectId(null);
                setSelectedLightId(null);
                setSelectedBone(null);
                return true;
            case "toggle-play":
                setPlaying(!playing);
                return true;
            case "duplicate-selected":
                if (!selectedObject) return false;
                duplicateObject(selectedObject.id);
                return true;
            case "focus-selected":
                viewportRef.current?.focusSelected();
                return true;
            case "frame-scene":
                viewportRef.current?.frameScene();
                return true;
            case "toggle-camera-view":
                setViewMode(viewMode === "camera" ? "free" : "camera");
                return true;
            case "capture-screenshot":
                void downloadShotScreenshot();
                return true;
            case "toggle-help":
                setShortcutHelpOpen((value) => !value);
                return true;
        }
        return false;
    };
    const runShortcutRef = useRef(runShortcut);
    runShortcutRef.current = runShortcut;

    // 世界引擎是全屏浮层，快捷键挂在 window；焦点落在任何交互控件内时交还给该控件，
    // 关键帧按钮再额外拦截自己的 Enter/Space/Delete/Backspace。
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            const action = resolvePrevisShortcut({
                key: event.key,
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                shiftKey: event.shiftKey,
                altKey: event.altKey,
                isInteractiveTarget: blocksPrevisShortcut(event.target),
            });
            if (!action) return;
            if (runShortcutRef.current(action)) event.preventDefault();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open]);

    /** 对象 transform 编辑的唯一入口：gizmo 与检查器共用同一套静态/动画语义。 */
    const handleObjectTransform = useCallback(
        (id: string, from: PrevisTransform, to: PrevisTransform) => {
            commit((current) => ({
                ...current,
                objects: current.objects.map((item) => {
                    if (item.id !== id) return item;
                    const edit = resolvePrevisObjectTransformEdit({ base: item.transform, keyframes: item.keyframes, rendered: from, edited: to, autoKey, time: snappedPlayhead });
                    return { ...item, transform: edit.transform, keyframes: edit.keyframes };
                }),
            }));
        },
        [autoKey, commit, snappedPlayhead],
    );

    /** 摄影机 transform gizmo 写入：直接覆盖摄影机 transform（不走 object autoKey 逻辑）。 */
    const handleCameraTransform = useCallback(
        (id: string, from: PrevisTransform, to: PrevisTransform) => {
            commit((current) => ({
                ...current,
                cameras: current.cameras.map((item) => {
                    if (item.id !== id) return item;
                    // 机位取景由 target 决定：平移时保持盯住原焦点；旋转时按新朝向把焦点推到同样距离。
                    const rotated = to.rotation.some((value, index) => Math.abs(value - from.rotation[index]) > 1e-4);
                    if (!rotated) return { ...item, transform: { ...to, scale: [1, 1, 1] } };
                    const distance = Math.max(0.5, new Vector3(...item.target).distanceTo(new Vector3(...from.position)));
                    const forward = new Vector3(0, 0, -1).applyEuler(new Euler(...to.rotation)).multiplyScalar(distance);
                    const target: PrevisVec3 = [to.position[0] + forward.x, to.position[1] + forward.y, to.position[2] + forward.z];
                    return { ...item, transform: { ...to, scale: [1, 1, 1] }, target };
                }),
            }));
        },
        [commit],
    );

    /** 骨骼写入语义：静态覆盖 + autoKey 时在吸附播放头补关键帧。gizmo 与数值编辑器共用。 */
    const writeBoneRotation = useCallback(
        (id: string, bone: string, rotation: PrevisQuat, mode: "stage" | "commit") => {
            const write = mode === "stage" ? stageGesture : commit;
            write((current) => ({
                ...current,
                objects: current.objects.map((item) =>
                    item.id === id
                        ? {
                              ...item,
                              boneOverrides: { ...item.boneOverrides, [bone]: rotation },
                              boneTracks: autoKey ? upsertPrevisBoneKeyframe(item.boneTracks || [], bone as PrevisHumanoidBone, snappedPlayhead, rotation) : item.boneTracks,
                          }
                        : item,
                ),
            }));
        },
        [autoKey, commit, snappedPlayhead, stageGesture],
    );

    const handleBoneTransform = useCallback((id: string, bone: string, rotation: PrevisQuat) => writeBoneRotation(id, bone, rotation, "commit"), [writeBoneRotation]);

    const handleActorRigReady = useCallback(
        (id: string, rig: PrevisRig, animations: AnimationClip[]) => {
            replaceWithoutHistory((current) => ({
                ...current,
                objects: current.objects.map((item) => {
                    if (item.id !== id) return item;
                    const existing = item.motionClips || [];
                    const motionClips = existing.length
                        ? existing
                        : animations.map((clip) => ({ id: nanoid(), name: clip.name || translateStudio("studioCopy.sd159229a3afd"), sourceAnimation: clip.name, start: 0, duration: Math.max(0.1, clip.duration), playbackRate: 1, loop: true }));
                    return { ...item, rig, motionClips };
                }),
            }));
        },
        [replaceWithoutHistory],
    );

    const alignCameraToView = () => {
        if (!activeCamera) return;
        const transform = viewportRef.current?.readCameraTransform();
        if (!transform) return;
        commit((current) => ({ ...current, cameras: current.cameras.map((item) => (item.id === activeCamera.id ? resolvePrevisCameraAlignment(item, transform, snappedPlayhead) : item)) }));
        message.success(translateStudio("studioCopy.sa57227b7d93c"));
    };

    const applyToCanvas = async () => {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        if (!current || !activeShot || !viewportRef.current) return;
        const expected = { scene: current, shotId: activeShot.id };
        setSaving(true);
        try {
            const beauty = await viewportRef.current.capture("beauty");
            if (!isPrevisOutputSnapshotCurrent(draftRef.current, expected)) throw new Error(translateStudio("studioCopy.s6a77b2ff21b5"));
            const prompt = compilePrevisPrompt(current, activeShot);
            // 先镜像最新 scene，再做 canvas 输出；失败时 draft 保留可继续重试。
            const next = touchPrevisScene(current);
            writeAndPublish(next);
            await onApply({ scene: next, shot: activeShot, prompt, beauty });
            message.success(translateStudio("studioCopy.s74b2a75b767c"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sf3f0eb674f51"));
        } finally {
            setSaving(false);
        }
    };

    /**
     * 白膜、深度捕捉、镜头录屏共用一把输出锁：同一时间只跑一个实时录制与转码。
     * 用 ref 而不是 state 判断，Agent 的预览请求和连点按钮在同一帧里也不会并发启动。
     */
    const acquireOutputLock = () => {
        if (outputLockRef.current) return false;
        outputLockRef.current = true;
        return true;
    };
    const releaseOutputLock = () => {
        outputLockRef.current = false;
        setOutputStage(null);
    };

    /** 浏览器录到的 WebM 在浏览器里转成固定帧率、裁到镜头时长的 MP4；转码进度显示在按钮上。 */
    const recordingToMp4 = (recorded: Blob, shot: PrevisShot) =>
        recorded.type === "video/mp4"
            ? Promise.resolve(recorded)
            : transcodeVideoToMp4(recorded, {
                  fps: shot.fps,
                  duration: shot.duration,
                  onProgress: ({ phase, progress }) => setOutputStage(phase === "loading" ? translateStudio("studioCopy.s5553d71fd431") : translateStudio("studioCopy.s403aa58a7f74", { p0: progress })),
              });

    /**
     * 输出流程：先从同一快照截构图，再实时录制；录制期间场景必须不变（帧是按实时草稿渲染的）。
     * 转码可能要几十秒，这段时间允许继续编辑：视频与提示词都按录制时的快照生成，只要求场景和镜头还在。
     */
    const publishOutputScene = (snapshot: PrevisScene, shotId: string) => {
        const latest = draftRef.current;
        if (!latest || latest.id !== snapshot.id || !latest.shots.some((shot) => shot.id === shotId)) throw new Error(translateStudio("studioCopy.s25fa001d7e47"));
        // 场景没动过：先镜像一次再回写画布（原有行为）。转码期间编辑过：那些编辑已随各自的提交镜像，
        // 这里不再发布草稿，避免把正在拖动、尚未提交的滑杆值顺带写进项目。
        if (latest !== snapshot) return latest;
        const next = touchPrevisScene(snapshot);
        writeAndPublish(next);
        return next;
    };

    const exportClayVideo = async () => {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        if (!current || !activeShot || !viewportRef.current || !acquireOutputLock()) return;
        const shot = activeShot;
        const expected = { scene: current, shotId: shot.id };
        setRecording(true);
        try {
            const beauty = await viewportRef.current.capture("beauty");
            setOutputStage(translateStudio("studioCopy.s946088d86024", { p0: shot.duration }));
            // 录制按镜头时间独立求值，不再借用播放头：编辑状态与时间轴位置保持不变。
            const recordedVideo = await viewportRef.current.recordVideo(shot.duration, shot.fps, "clay");
            if (!isPrevisOutputSnapshotCurrent(draftRef.current, expected)) throw new Error(translateStudio("studioCopy.sa2054962f918"));
            const clayVideo = await recordingToMp4(recordedVideo, shot);
            setOutputStage(translateStudio("studioCopy.sce1c9d61565f"));
            const next = publishOutputScene(current, shot.id);
            await onApply({ scene: next, shot, prompt: compilePrevisPrompt(current, shot), beauty, clayVideo, clayVideoMimeType: clayVideo.type });
            setLastClayExport({ shotId: expected.shotId, at: Date.now() });
            message.success(translateStudio("studioCopy.s2875194b20f7"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s206deb4f50ce"));
        } finally {
            setRecording(false);
            releaseOutputLock();
        }
    };

    /** 当前镜头深度范围：整段镜头固定一次，深度视频不闪烁。运镜会在镜头中途改变机位，按五个时刻采样。 */
    const resolveShotDepthRange = () => {
        const current = draftRef.current;
        const camera = current?.cameras.find((item) => item.id === activeShot?.cameraId) || current?.cameras[0];
        if (!current || !camera || !activeShot) return { near: 0, far: 30 };
        const cameraPositions = [0, 0.25, 0.5, 0.75, 1].map((ratio) => evaluatePrevisCamera(current, camera, ratio * activeShot.duration).position);
        const objectPositions = current.objects.filter((item) => item.visible).flatMap((item) => [0, activeShot.duration].map((time) => interpolatePrevisTransform(item.transform, item.keyframes, time).position));
        return resolvePrevisDepthRange({ cameraPositions, objectPositions });
    };

    /**
     * 白模深度捕捉：同一镜头摄影机、同一画幅输出深度图（PNG）与深度视频，回写画布。
     * 近白远黑、固定米制范围；不自动连到镜头节点，避免不支持深度控制的视频模型把它当普通参考。
     */
    const exportDepthPass = async () => {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        if (!current || !activeShot || !viewportRef.current || !acquireOutputLock()) return;
        const shot = activeShot;
        const expected = { scene: current, shotId: shot.id };
        const range = resolveShotDepthRange();
        setDepthExporting(true);
        try {
            const beauty = await viewportRef.current.capture("beauty");
            const depth = await viewportRef.current.capture("depth", { depthNear: range.near, depthFar: range.far });
            setOutputStage(translateStudio("studioCopy.s946088d86024", { p0: shot.duration }));
            const recordedDepth = await viewportRef.current.recordVideo(shot.duration, shot.fps, "depth", { depthNear: range.near, depthFar: range.far });
            if (!isPrevisOutputSnapshotCurrent(draftRef.current, expected)) throw new Error(translateStudio("studioCopy.s46f01a30bf3c"));
            const depthVideo = await recordingToMp4(recordedDepth, shot);
            setOutputStage(translateStudio("studioCopy.sce1c9d61565f"));
            const next = publishOutputScene(current, shot.id);
            await onApply({ scene: next, shot, prompt: compilePrevisPrompt(current, shot), beauty, depth, depthVideo });
            message.success(translateStudio("studioCopy.sd2d0979539a2", { p0: range.near, p1: range.far }));
        } catch (error) {
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s2dc2f3da01bd"));
        } finally {
            setDepthExporting(false);
            releaseOutputLock();
        }
    };

    const renderModeFileLabel = () => PREVIS_RENDER_MODE_LABELS.find((item) => item.value === renderMode)?.label || translateStudio("studioCopy.s13d61fea9f17");
    const outputFileName = (suffix: string, extension: string) => `${(draftRef.current?.title || "世界引擎").replace(/[\\/:*?"<>|]/g, "_")}-${activeShot?.name || translateStudio("studioCopy.sbec5dd6e9068")}-${suffix}.${extension}`;

    /** 下载与侧栏共用同一帧；提示词、镜头和时间码在捕捉时冻结。 */
    async function downloadShotScreenshot() {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        if (!viewportRef.current || !current || !activeShot || captureRequestRef.current) return;
        const controller = new AbortController();
        captureRequestRef.current = controller;
        setCapturing(true);
        const timecode = formatPrevisTimecode(playhead, activeShot.fps);
        const prompt = compilePrevisPrompt(current, activeShot);
        const title = `${activeShot.name} · ${renderModeFileLabel()}`;
        const fileName = outputFileName(`${renderModeFileLabel()}-${timecode.replaceAll(":", "")}`, "png");
        try {
            const range = renderMode === "depth" ? resolveShotDepthRange() : null;
            const blob = await viewportRef.current.capture(renderMode, { depthNear: range?.near, depthFar: range?.far, signal: controller.signal });
            controller.signal.throwIfAborted();
            setScreenshot({ output: { kind: "screenshot", sceneId: current.id, shotId: activeShot.id, title, prompt, image: blob, renderMode, timecode, duration: activeShot.duration }, url: URL.createObjectURL(blob), added: false });
            setInspectorOpen(true);
            setInspectorDocked(true);
            saveAs(blob, fileName);
            message.success(translateStudio("studioCopy.s4c9f7ee304c0"));
        } catch (error) {
            if (!controller.signal.aborted) message.error(error instanceof Error ? error.message : translateStudio("studioCopy.saa6477207270"));
        } finally {
            captureRequestRef.current = null;
            setCapturing(false);
        }
    }

    /** 内置录屏 A：镜头摄影机按镜头时长录当前渲染模式，下载 WebM/MP4 原始录制。 */
    const recordShotToFile = async () => {
        if (!viewportRef.current || !activeShot || screenRecording || !acquireOutputLock()) return;
        const controller = new AbortController();
        recordAbortRef.current = controller;
        setScreenRecording("shot");
        try {
            const range = renderMode === "depth" ? resolveShotDepthRange() : null;
            const blob = await viewportRef.current.recordVideo(activeShot.duration, activeShot.fps, renderMode, { depthNear: range?.near, depthFar: range?.far, signal: controller.signal });
            saveAs(blob, outputFileName(translateStudio("studioCopy.sfc3b5844b24e", { p0: renderModeFileLabel() }), blob.type.includes("mp4") ? "mp4" : "webm"));
            message.success(translateStudio("studioCopy.s4b22f4e1eeed"));
        } catch (error) {
            if (!controller.signal.aborted) message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sc8789bae068f"));
        } finally {
            recordAbortRef.current = null;
            setScreenRecording(null);
            releaseOutputLock();
        }
    };

    /** 内置录屏 B：录整个世界引擎窗口（含面板与操作过程），用于教学、评审和问题复现。 */
    const recordWindowToFile = async () => {
        if (screenRecording || recordAbortRef.current) return;
        if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === "undefined") {
            message.error(translateStudio("studioCopy.s6c6cff9d44df"));
            return;
        }
        const controller = new AbortController();
        recordAbortRef.current = controller;
        setScreenRecording("window");
        let stream: MediaStream | undefined;
        let recorder: MediaRecorder | undefined;
        let failure: string | null = null;
        const finish = () => {
            stream?.getTracks().forEach((track) => track.stop());
            if (recordAbortRef.current === controller) {
                recordAbortRef.current = null;
                windowRecorderRef.current = null;
                setScreenRecording(null);
            }
        };
        try {
            stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions);
            // 共享选择器可能晚于工作台关闭才返回，绝不让晚到的流继续采集。
            if (controller.signal.aborted) {
                finish();
                return;
            }
            const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/mp4", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
            if (!mimeType) throw new Error(translateStudio("studioCopy.scd2109aa858a"));
            const activeRecorder = (recorder = new MediaRecorder(stream, { mimeType }));
            const chunks: Blob[] = [];
            const stop = () => {
                if (activeRecorder.state !== "inactive") activeRecorder.stop();
            };
            activeRecorder.ondataavailable = (event) => {
                if (event.data.size) chunks.push(event.data);
            };
            activeRecorder.onerror = () => {
                failure = translateStudio("studioCopy.s1fbf83df4806");
                stop();
            };
            activeRecorder.onstop = () => {
                controller.signal.removeEventListener("abort", stop);
                finish();
                if (controller.signal.aborted) return;
                const blob = new Blob(chunks, { type: activeRecorder.mimeType });
                if (failure || !blob.size) message.error(failure || translateStudio("studioCopy.sef5dc10ccc0e"));
                else saveAs(blob, outputFileName(translateStudio("studioCopy.s97c4daee17ea"), blob.type.includes("mp4") ? "mp4" : "webm"));
            };
            // 浏览器共享条停止与产品停止按钮共用收尾；取消或卸载不触发迟到下载。
            stream.getVideoTracks()[0]?.addEventListener("ended", stop, { once: true });
            controller.signal.addEventListener("abort", stop, { once: true });
            windowRecorderRef.current = { stop };
            activeRecorder.start(500);
        } catch (error) {
            if (recorder && recorder.state !== "inactive") recorder.stop();
            finish();
            if (!controller.signal.aborted && !(error instanceof DOMException && ["NotAllowedError", "AbortError"].includes(error.name))) {
                message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sa269eb2d677f"));
            }
        }
    };

    const stopScreenRecording = () => {
        if (windowRecorderRef.current) windowRecorderRef.current.stop();
        else recordAbortRef.current?.abort();
    };

    /** 第二屏监看：镜头摄影机画面投放到独立窗口，可拖到外接屏全屏。 */
    const toggleMonitor = () => {
        if (monitorRef.current && !monitorRef.current.closed()) {
            monitorRef.current.close();
            return;
        }
        const viewport = viewportRef.current;
        if (!viewport) return;
        let surface: ReturnType<PrevisViewportHandle["createShotSurface"]> | null = null;
        try {
            surface = viewport.createShotSurface({ longEdge: 1920 });
            const activeSurface = surface;
            monitorRef.current = openPrevisMonitorWindow({
                brandName,
                renderFrame: () => {
                    const state = monitorStateRef.current;
                    if (!state.shot) return null;
                    return { canvas: activeSurface.render(state.mode, state.playhead), shotName: state.shot.name, timecode: formatPrevisTimecode(state.playhead, state.shot.fps), mode: state.mode };
                },
                onClosed: () => {
                    activeSurface.dispose();
                    monitorRef.current = null;
                    setMonitorOpen(false);
                },
            });
            setMonitorOpen(true);
            message.info(translateStudio("studioCopy.s170453f118b7"));
        } catch (error) {
            surface?.dispose();
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.sbe7ecd86281d"));
        }
    };

    // 监看窗口每帧读取最新的镜头、渲染模式与播放头；只写 ref，不触发重渲染。
    const monitorStateRef = useRef({ shot: activeShot, mode: renderMode, playhead });
    monitorStateRef.current = { shot: activeShot, mode: renderMode, playhead };
    useEffect(() => {
        monitorRef.current?.setBrandName(brandName);
    }, [brandName]);
    useEffect(
        () => () => {
            monitorRef.current?.close();
            recordAbortRef.current?.abort();
            windowRecorderRef.current?.stop();
        },
        [],
    );

    const sceneActors = draft?.objects.filter((item) => item.kind === "actor" || item.primitive === "character") || [];
    const sceneProps = draft?.objects.filter((item) => item.kind !== "actor" && item.primitive !== "character") || [];
    const normalizedSceneQuery = sceneQuery.trim().toLowerCase();
    const matchesSceneQuery = (name: string, meta = "") => !normalizedSceneQuery || `${name} ${meta}`.toLowerCase().includes(normalizedSceneQuery);
    const visibleSceneActors = sceneActors.filter((actor) => matchesSceneQuery(actor.name, `${actor.archetype || ""} ${actor.pose || ""}`));
    const visibleSceneProps = sceneProps.filter((object) => matchesSceneQuery(object.name, `${object.kind} ${object.primitive || ""}`));
    const visibleCameras = draft?.cameras.filter((camera) => matchesSceneQuery(camera.name, `${camera.focalLength}mm`)) || [];
    const visibleLights = draft?.lights.filter((light) => matchesSceneQuery(light.name, light.type)) || [];
    const selectedActor = sceneActors.find((item) => item.id === selectedObjectId) ?? null;
    /**
     * 点击布景里的单栋建筑 / 单棵树：从布景中移除这个实例，换成同位置、同造型的独立道具并选中，
     * 之后就能像其他道具一样直接拖动、旋转、换造型或删除。一次提交，一步撤销。
     */
    const extractLayoutInstance = useCallback(
        (layoutId: string, index: number) => {
            const layoutObject = draft?.objects.find((item) => item.id === layoutId);
            if (!layoutObject?.layout) return;
            const world = resolvePrevisLayoutInstanceWorld(layoutObject, index);
            if (!world) return;
            const catalog = resolvePrevisCatalogProp(world.instance.propId);
            const extracted = createPrevisCatalogProp({
                propId: world.instance.propId,
                name: catalog?.name ?? translateStudio("studioCopy.s7483f8ec95d8"),
                color: world.instance.color || defaultPrevisPropColor(world.instance.propId),
                variant: world.instance.variant,
            });
            const placed = { ...extracted, transform: { position: world.position, rotation: world.rotation, scale: world.scale } };
            commit((current) => ({
                ...current,
                objects: [...current.objects.map((item) => (item.id === layoutId && item.layout ? { ...item, layout: { ...item.layout, removed: [...(item.layout.removed ?? []), index] } } : item)), placed],
            }));
            setSelectedObjectId(placed.id);
            setSelectedLightId(null);
            setInspectorOpen(true);
            setInspectorDocked(true);
            message.success(translateStudio("studioCopy.s0b4cce190db8", { p0: placed.name }));
        },
        [commit, draft?.objects, message],
    );

    /** 右键取点菜单：屏幕位置 + 地面坐标。 */
    const [pointMenu, setPointMenu] = useState<{ point: PrevisGroundPoint; screen: { x: number; y: number } } | null>(null);
    const closePointMenu = useCallback(() => setPointMenu(null), []);
    const handleGroundContextMenu = useCallback((point: PrevisGroundPoint, screen: { x: number; y: number }) => setPointMenu({ point, screen }), []);
    const addMarkerAt = (point: PrevisGroundPoint) => {
        const label = nextPrevisMarkerLabel(draft?.markers ?? []);
        commit((current) => ({ ...current, markers: [...(current.markers ?? []), { id: nanoid(), label, position: [Number(point.x.toFixed(2)), 0, Number(point.z.toFixed(2))] }] }));
        message.success(translateStudio("studioCopy.s241ce942b6c1", { p0: label, p1: point.x.toFixed(1), p2: point.z.toFixed(1), p3: label }));
    };
    const travelSelectedActorTo = (point: PrevisGroundPoint, style: PrevisTravelStyle, duration: number) => {
        if (!selectedActor || !activeShot) return;
        const start = Math.min(snappedPlayhead, Math.max(0, activeShot.duration - 0.1));
        const length = Math.min(duration, activeShot.duration - start);
        commit((current) => ({ ...current, objects: current.objects.map((object) => (object.id === selectedActor.id ? applyPrevisActorTravel(object, { to: [point.x, 0, point.z], start, duration: length, style }) : object)) }));
        setMode("animate");
        setSequencerVisible(true);
        setPlayhead(start);
        setPlaying(true);
        message.success(translateStudio("studioCopy.sa27087b41667", { p0: selectedActor.name, p1: start.toFixed(1), p2: (start + length).toFixed(1), p3: resolvePrevisTravelStyle(style).verb }));
    };

    const handleGroundClick = useCallback(
        (point: PrevisGroundPoint) => {
            if (!selectedActor || !selectedObjectId) {
                message.info(translateStudio("studioCopy.s64917fcc6f77"));
                return;
            }
            setSelectedObjectId(selectedActor.id);
            handleObjectTransform(selectedActor.id, selectedActor.transform, {
                ...selectedActor.transform,
                position: [point.x, selectedActor.transform.position[1], point.z],
            });
            message.success(translateStudio("studioCopy.s8203af65ed23"));
        },
        [handleObjectTransform, message, selectedActor],
    );

    // 画给谁：选中的人物或道具优先（布景不能整体移动），其次是选中的摄影机；都没有时保存为参考轨迹。
    // 视口里点道具不会取消摄影机选中，所以对象必须排在摄影机前面，否则道具的「画路径」会画成运镜。
    const trajectoryObject = selectedObject && selectedObject.kind !== "layout" ? selectedObject : null;
    const trajectoryTarget = trajectoryObject
        ? { kind: trajectoryObject.kind === "actor" || trajectoryObject.primitive === "character" ? ("actor" as const) : ("object" as const), id: trajectoryObject.id, name: trajectoryObject.name }
        : selectedCamera
          ? { kind: "camera" as const, id: selectedCamera.id, name: selectedCamera.name }
          : null;
    const trajectoryPreviousViewModeRef = useRef(viewMode);
    const trajectorySessionRef = useRef(false);
    useEffect(() => {
        if (trajectoryDrawing && !trajectorySessionRef.current) {
            trajectorySessionRef.current = true;
            trajectoryPreviousViewModeRef.current = viewMode;
            if (viewMode !== "top") setViewMode("top");
            // 播放中画：目标在笔下移动、起点时间也跟着变；先停下，画完会从起点重放。
            setPlaying(false);
            // 摄影机的运镜路径和删除入口都在「镜头」页，画之前就切过去。
            if (trajectoryTarget?.kind === "camera") setSceneTab("shot");
            setTrajectoryDraft([]);
            // 绘制高度默认：演员贴地，道具沿用它在播放头处的高度，摄影机沿用当前机位高度。
            const height =
                trajectoryTarget?.kind === "camera" && selectedCamera
                    ? selectedCamera.transform.position[1]
                    : trajectoryTarget?.kind === "object" && trajectoryObject
                      ? interpolatePrevisTransform(trajectoryObject.transform, trajectoryObject.keyframes, playhead).position[1]
                      : 0;
            setTrajectoryHeight(Number(Math.max(0, height).toFixed(2)));
            message.info(trajectoryTarget ? translateStudio("studioCopy.s76f167546963", { p0: trajectoryTarget.name, p1: PREVIS_TRAJECTORY_LABELS[trajectoryTarget.kind] }) : translateStudio("studioCopy.sc43a3460e970"));
            return;
        }
        if (!trajectoryDrawing && trajectorySessionRef.current) {
            trajectorySessionRef.current = false;
            setTrajectoryDraft([]);
            setViewMode(trajectoryPreviousViewModeRef.current);
        }
    }, [message, playhead, selectedCamera, setPlaying, setViewMode, trajectoryDrawing, trajectoryObject, trajectoryTarget, viewMode]);
    /**
     * 完成一条轨迹：选中演员或摄影机时写成它的路径（起点是它在播放头处的位置，经过画下的途经点），
     * 没有选中时保存为场景参考轨迹，之后可在属性面板套用，或让 Agent 按标签使用。
     * 画笔笔迹先去抖、保留拐角并用平滑曲线；折线保留每个点击点。
     */
    const finishTrajectory = useCallback(
        (points: PrevisGroundPoint[], tool: "brush" | "polyline") => {
            const current = draftRef.current;
            const shot = current?.shots.find((item) => item.id === current.activeShotId) || current?.shots[0];
            setTrajectoryDraft([]);
            const height = Math.max(0, Number.isFinite(trajectoryHeight) ? trajectoryHeight : 0);
            const raw = points.map((point) => [point.x, height, point.z] as PrevisVec3);
            const waypoints = tool === "brush" ? previsPathPointsFromStroke(raw) : raw;
            if (!current || !shot) {
                setTrajectoryDrawing(false);
                return;
            }
            if (!trajectoryTarget) {
                if (waypoints.length < 2) {
                    message.info(translateStudio("studioCopy.s35a8acaf218a"));
                    return;
                }
                const label = nextPrevisSketchPathLabel(current.paths);
                commit((scene) => ({ ...scene, paths: [...(scene.paths ?? []), { id: nanoid(), label, points: waypoints }] }));
                setTrajectoryDrawing(false);
                // 参考轨迹列在「镜头」页（含删除），画完切过去，免得只在视口里看到一条虚线却找不到它。
                setSceneTab("shot");
                message.success(translateStudio("studioCopy.s7c60a6f33839", { p0: label, p1: label }));
                return;
            }
            if (!waypoints.length) return;
            // 重画是替换原路径：沿用原来的开始时间。否则上一笔画完自动播放、播放头停在中途，
            // 新路径会从那里起步，被压进镜头末尾很短的一段。
            const replacedStart = (trajectoryObject ?? selectedCamera)?.motionPath?.startDelay;
            const start = replacedStart !== undefined ? Math.min(replacedStart, Math.max(0, shot.duration - 0.5)) : capabilities.timeline ? Math.min(snappedPlayhead, Math.max(0, shot.duration - 0.5)) : 0;
            const curve = tool === "brush" && waypoints.length > 2;
            try {
                if (trajectoryObject) {
                    // 人物贴地走、面朝前进方向，高度写进 lift；道具按画下的高度移动，不转向。
                    const locked = trajectoryTarget.kind === "actor";
                    const at = interpolatePrevisTransform(trajectoryObject.transform, trajectoryObject.keyframes, start).position;
                    const origin: PrevisVec3 = locked ? [at[0], interpolatePrevisKeyframeLift(trajectoryObject.keyframes, start), at[2]] : at;
                    const updated = applyPrevisMotionPath(trajectoryObject, { points: [origin, ...waypoints], speed: "walk", metersPerSecond: locked ? 1.4 : 1.2, startDelay: start, orientToPath: locked, curve }, shot.duration, locked);
                    commit((scene) => ({ ...scene, objects: scene.objects.map((object) => (object.id === trajectoryObject.id ? { ...object, keyframes: updated.keyframes, motionPath: updated.motionPath } : object)) }));
                } else if (selectedCamera) {
                    const origin = interpolatePrevisTransform(selectedCamera.transform, selectedCamera.keyframes, start).position;
                    const updated = applyPrevisMotionPath(selectedCamera, { points: [origin, ...waypoints], speed: "walk", metersPerSecond: 1.2, startDelay: start, orientToPath: false, curve }, shot.duration, false);
                    commit((scene) => ({ ...scene, cameras: scene.cameras.map((camera) => (camera.id === selectedCamera.id ? { ...camera, keyframes: updated.keyframes, motionPath: updated.motionPath } : camera)) }));
                }
            } catch (error) {
                message.warning(error instanceof Error ? error.message : translateStudio("studioCopy.s9f17fc8237a5"));
                return;
            }
            setTrajectoryDrawing(false);
            // 画完立刻看到效果：切到动画模式、打开时间轴，从起点播放一遍。
            setMode("animate");
            setSequencerVisible(true);
            setPlayhead(start);
            setPlaying(true);
            message.success(translateStudio("studioCopy.sb420a469a94f", { p0: PREVIS_TRAJECTORY_LABELS[trajectoryTarget.kind], p1: waypoints.length + 1 }));
        },
        [capabilities.timeline, commit, message, selectedCamera, setMode, setPlayhead, setPlaying, setSequencerVisible, snappedPlayhead, trajectoryHeight, trajectoryObject, trajectoryTarget],
    );
    const handleTrajectoryComplete = useCallback((points: PrevisGroundPoint[]) => finishTrajectory(points, "brush"), [finishTrajectory]);
    const handleTrajectoryPoint = useCallback((point: PrevisGroundPoint) => setTrajectoryDraft((points) => [...points, point]), []);
    const finishPolyline = useCallback(() => {
        const points = trajectoryDraftRef.current;
        if (!points.length) return;
        finishTrajectory(points, "polyline");
    }, [finishTrajectory]);
    // 绘制中：Esc 退出（画笔、折线都适用）；折线另有回车完成、退格撤销上一个点。捕获阶段处理，不触发全局快捷键。
    useEffect(() => {
        if (!trajectoryDrawing) return;
        const onKeyDown = (event: KeyboardEvent) => {
            // Esc 不看焦点：点完「画运镜」「画走位」按钮焦点还留在按钮上，按控件守卫会把 Esc 吞掉，退不出绘制。
            if (event.key === "Escape") {
                setTrajectoryDraft([]);
                setTrajectoryDrawing(false);
            } else if (trajectoryTool !== "polyline" || blocksPrevisShortcut(event.target)) return;
            else if (event.key === "Enter") finishPolyline();
            else if (event.key === "Backspace") setTrajectoryDraft((points) => points.slice(0, -1));
            else return;
            event.preventDefault();
            event.stopPropagation();
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [finishPolyline, trajectoryDrawing, trajectoryTool]);

    /**
     * 拖动路径点：有路径时改途经点（含高度）并重新展开关键帧；只有关键帧时改该关键帧的 XZ。
     */
    const handleMovePathWaypoint = useCallback(
        (kind: "object" | "camera", id: string, index: number, point: PrevisPathDragPoint) => {
            const current = draftRef.current;
            const shot = current?.shots.find((item) => item.id === current.activeShotId) || current?.shots[0];
            const syncPath = <T extends { id: string; transform: PrevisTransform; keyframes: PrevisObject["keyframes"]; motionPath?: PrevisObject["motionPath"] }>(item: T, locked: boolean): T => {
                if (item.motionPath && shot) {
                    try {
                        return applyPrevisMotionPath(item, updatePrevisPathPoint(item.motionPath, index, point), shot.duration, locked);
                    } catch {
                        return item;
                    }
                }
                const keyframes = movePrevisPathKeyframe(item.keyframes, index, point, Boolean(item.motionPath?.orientToPath));
                return { ...item, keyframes };
            };
            commit((scene) =>
                kind === "object"
                    ? { ...scene, objects: scene.objects.map((item) => (item.id === id ? syncPath(item, item.kind === "actor" || item.primitive === "character") : item)) }
                    : { ...scene, cameras: scene.cameras.map((item) => (item.id === id ? syncPath(item, false) : item)) },
            );
        },
        [commit],
    );

    /** 改一条已有路径（拖点、右键插入 / 删除途经点）后重新展开关键帧。 */
    const editOwnerPath = useCallback(
        (kind: "object" | "camera", id: string, edit: (path: NonNullable<PrevisObject["motionPath"]>) => NonNullable<PrevisObject["motionPath"]> | null) => {
            const current = draftRef.current;
            const shot = current?.shots.find((item) => item.id === current.activeShotId) || current?.shots[0];
            if (!current || !shot) return;
            const rewrite = <T extends { id: string; transform: PrevisTransform; keyframes: PrevisObject["keyframes"]; motionPath?: PrevisObject["motionPath"] }>(item: T, locked: boolean): T => {
                if (!item.motionPath) return item;
                const next = edit(item.motionPath);
                if (!next) return { ...item, keyframes: [], motionPath: undefined };
                try {
                    return applyPrevisMotionPath(item, next, shot.duration, locked);
                } catch (error) {
                    message.warning(error instanceof Error ? error.message : translateStudio("studioCopy.s1f83ecf93757"));
                    return item;
                }
            };
            commit((scene) =>
                kind === "object"
                    ? { ...scene, objects: scene.objects.map((item) => (item.id === id ? rewrite(item, item.kind === "actor" || item.primitive === "character") : item)) }
                    : { ...scene, cameras: scene.cameras.map((item) => (item.id === id ? rewrite(item, false) : item)) },
            );
        },
        [commit, message],
    );

    /** 人物走一条轨迹（摄影机路径、参考轨迹），镜头按 cameraMode 跟随；写完从路径起点播放一遍。 */
    const transferPathToActor = useCallback(
        (source: PrevisPathSource, input: { actorId: string; keepHeight: boolean; cameraMode: PrevisPathCameraMode; cameraId?: string }) => {
            const current = draftRef.current;
            const shot = current?.shots.find((item) => item.id === current.activeShotId) || current?.shots[0];
            if (!current || !shot) return;
            let next: PrevisScene;
            try {
                next = transferPrevisPathToActor(current, { source, actorId: input.actorId, keepHeight: input.keepHeight, cameraMode: input.cameraMode, cameraId: input.cameraId ?? shot.cameraId, shotDuration: shot.duration });
            } catch (error) {
                message.warning(error instanceof Error ? error.message : translateStudio("studioCopy.s3e99129823be"));
                return;
            }
            commit(() => next);
            const actor = next.objects.find((item) => item.id === input.actorId);
            setMode("animate");
            setSequencerVisible(true);
            setPlayhead(actor?.motionPath?.startDelay ?? 0);
            setPlaying(true);
            message.success(translateStudio("studioCopy.sd8c7842ca3d7", { p0: actor?.name ?? translateStudio("studioCopy.s8d7aff5a595f"), p1: input.cameraMode === "none" ? "" : translateStudio("studioCopy.sa6380f23cbdd") }));
        },
        [commit, message, setMode, setPlayhead, setPlaying, setSequencerVisible],
    );

    const deleteSketchPath = useCallback(
        (id: string) => {
            const label = draftRef.current?.paths?.find((item) => item.id === id)?.label;
            commit((scene) => {
                const paths = (scene.paths ?? []).filter((item) => item.id !== id);
                return { ...scene, paths: paths.length ? paths : undefined };
            });
            if (label) message.success(translateStudio("studioCopy.sc5c96a935c8d", { p0: label }));
        },
        [commit, message],
    );

    /** 当前摄影机沿参考轨迹运镜（保留轨迹高度，贴地时抬到 1.6 米）。 */
    const flyCameraAlongSketch = useCallback(
        (id: string) => {
            const current = draftRef.current;
            const shot = current?.shots.find((item) => item.id === current.activeShotId) || current?.shots[0];
            const camera = current?.cameras.find((item) => item.id === shot?.cameraId) || current?.cameras[0];
            const sketch = current?.paths?.find((item) => item.id === id);
            if (!current || !shot || !camera || !sketch) return;
            try {
                const updated = applyPrevisMotionPath(
                    camera,
                    { points: sketch.points.map(([x, y, z]) => [x, y > 0.05 ? y : 1.6, z] as PrevisVec3), speed: "walk", metersPerSecond: 1.2, startDelay: 0, orientToPath: false, curve: sketch.points.length > 2 },
                    shot.duration,
                    false,
                );
                commit((scene) => ({ ...scene, cameras: scene.cameras.map((item) => (item.id === camera.id ? { ...item, keyframes: updated.keyframes, motionPath: updated.motionPath } : item)) }));
                message.success(translateStudio("studioCopy.sb1333bca5970", { p0: camera.name, p1: sketch.label }));
            } catch (error) {
                message.warning(error instanceof Error ? error.message : translateStudio("studioCopy.s9f17fc8237a5"));
            }
        },
        [commit, message],
    );

    const [pathMenu, setPathMenu] = useState<{ target: PrevisPathMenuTarget; screen: { x: number; y: number } } | null>(null);
    const closePathMenu = useCallback(() => setPathMenu(null), []);
    const handlePathContextMenu = useCallback((target: PrevisPathMenuTarget, screen: { x: number; y: number }) => setPathMenu({ target, screen }), []);

    const enterAnimationMode = useCallback(() => {
        stagedTransaction.end("commit");
        if (selectedActor) {
            setSelectedObjectId(selectedActor.id);
            setSelectedLightId(null);
            setSelectedBone(null);
        }
        setPlaying(false);
        setMode("animate");
        setSequencerVisible(true);
    }, [selectedActor, setMode, setPlaying, setSelectedBone, setSelectedLightId, setSelectedObjectId, setSequencerVisible, stagedTransaction]);

    useEffect(() => {
        const onPreviewRequested = (event: Event) => {
            const detail = (event as CustomEvent<PrevisPreviewRequest>).detail;
            if (!isPrevisPreviewRequestForWorkbench({ request: detail, canvasId: effectiveCanvasId, sceneId: draft?.id, activeShotId: activeShot?.id })) return;
            const requestKey = previsPreviewRequestKey(detail);
            if (handledPreviewRequestsRef.current.has(requestKey)) return;
            // 标记发生在 recording 判断之前：录制期间的重复/并发事件也不能在录制结束后再次执行。
            handledPreviewRequestsRef.current.add(requestKey);
            if (handledPreviewRequestsRef.current.size > 64) {
                const oldest = handledPreviewRequestsRef.current.values().next().value;
                if (typeof oldest === "string") handledPreviewRequestsRef.current.delete(oldest);
            }
            // 正在录制或转码（含深度捕捉、镜头录屏）时不并发启动第二路录制：两路转码共用一个 FFmpeg 实例。
            if (outputLockRef.current) {
                message.info(translateStudio("studioCopy.sb59a8c02d5fc"));
                return;
            }
            void exportClayVideo();
        };
        window.addEventListener("previs:preview-requested", onPreviewRequested);
        return () => window.removeEventListener("previs:preview-requested", onPreviewRequested);
    }, [activeShot?.id, draft?.id, effectiveCanvasId, exportClayVideo, message]);

    if (!open || !draft || !activeShot) return null;

    const saveStatusClass = saveIndicator.tone === "danger" ? "is-danger" : saveIndicator.busy ? "is-busy" : "";
    // 世界引擎固定浅色：白色磨砂面板悬浮在世界视口上，不跟随应用暗色模式。
    const workbenchThemeStyle = PREVIS_LIGHT_TOKENS;

    return (
        <ConfigProvider theme={PREVIS_LIGHT_ANT_THEME}>
            <div data-canvas-previs-workbench data-canvas-no-zoom className="previs-desk is-floating fixed inset-0 z-[var(--z-toast)] flex min-h-0 min-w-0 flex-col overflow-hidden" style={workbenchThemeStyle}>
                <header className="previs-desk-header">
                    <div className="pv-float-group pv-float-group--left">
                        <button type="button" className="previs-desk-icon-button" aria-label={translateStudio("studioCopy.sb3b3ee421cd8")} title={translateStudio("studioCopy.sb3b3ee421cd8")} onClick={closeWorkbench}>
                            <X className="size-4" />
                        </button>
                        <input className="previs-desk-scene-title" aria-label={translateStudio("studioCopy.s0a3b2f816a66")} value={draft.title} onChange={(event) => replaceWithoutHistory((current) => ({ ...current, title: event.target.value }))} />
                        <div className="previs-desk-history">
                            <button type="button" aria-label={translateStudio("studioCopy.s926a50b98ece")} title={translateStudio("studioCopy.sb3d5fe5c6ee2")} disabled={!history.length} onClick={undo}>
                                <Undo2 className="size-4" />
                            </button>
                            <button type="button" aria-label={translateStudio("studioCopy.s03717b6f1070")} title={translateStudio("studioCopy.se65a00b78ebc")} disabled={!future.length} onClick={redo}>
                                <Redo2 className="size-4" />
                            </button>
                        </div>
                        <span className={`previs-desk-save ${saveStatusClass}`} aria-live="polite">
                            {saveIndicator.label}
                        </span>
                        {saveController.progress.status === "error" ? (
                            <button type="button" className="previs-desk-header-action" onClick={() => void saveController.retrySave()}>
                                <Save className="size-3.5" />
                                {translateStudio("studioCopy.s917e75040547")}
                            </button>
                        ) : null}
                    </div>
                    <div className="pv-float-group pv-float-group--center">
                        <button type="button" className="pv-world-status" title={translateStudio("studioCopy.s2ed0877fa5ae")} aria-label={translateStudio("studioCopy.s634ffb57d06c")} onClick={openWorldSettings}>
                            {draft.world ? <WorldStatusIcon weather={draft.world.weather} /> : <Globe2 className="size-3.5" />}
                            <span>{draft.world ? formatPrevisTimeOfDay(draft.world.timeOfDay) : translateStudio("studioCopy.s260240461c1e")}</span>
                        </button>
                        <span className="pv-float-divider" />
                        <div className="previs-desk-context-summary" aria-label={translateStudio("studioCopy.s55068445cb7f")}>
                            <span className="previs-desk-context-dot" />
                            <span>
                                {selectedActor
                                    ? translateStudio("studioCopy.s8057e054f362", { p0: selectedActor.name })
                                    : selectedLight
                                      ? translateStudio("studioCopy.s0abcd99c6a84", { p0: selectedLight.name })
                                      : selectedCameraId
                                        ? translateStudio("studioCopy.s4e938a2550cf", { p0: selectedCamera?.name || activeCamera?.name || translateStudio("studioCopy.sa4cfa40611ee") })
                                        : translateStudio("studioCopy.sf06a20a82889", { p0: activeShot.name })}
                            </span>
                        </div>
                        <nav className="previs-mode-switch" aria-label={translateStudio("studioCopy.sf1fd180543a7")}>
                            {PREVIS_MODES.map((item) => (
                                <button
                                    key={item.mode}
                                    type="button"
                                    className={`previs-mode-switch-button ${mode === item.mode ? "is-active" : ""}`}
                                    aria-pressed={mode === item.mode}
                                    data-mode={item.mode}
                                    title={item.hint}
                                    onClick={(event) => {
                                        setMode(item.mode);
                                        releasePrevisFocusAfterPointer(event);
                                    }}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </nav>
                    </div>
                    {/* 窄屏下右侧输出组横向滚动，避免回写按钮被裁掉。 */}
                    <div className="pv-float-group pv-float-group--right thin-scrollbar overflow-x-auto overflow-y-hidden">
                        {onboardingScope ? (
                            <button
                                type="button"
                                className="previs-desk-icon-button"
                                aria-label={translateStudio("studioCopy.s69e86e2b3019")}
                                title={translateStudio("studioCopy.s69e86e2b3019")}
                                onClick={() => setOnboardingRestartSignal((value) => value + 1)}
                            >
                                <Lightbulb className="size-4" />
                            </button>
                        ) : null}
                        <Select className="previs-desk-header-select" aria-label={translateStudio("studioCopy.s82f7e529303d")} value={renderMode} options={renderModeOptions} onChange={(value: PrevisRenderMode) => setRenderMode(value)} size="small" />
                        <button type="button" className="previs-desk-header-action" title={translateStudio("studioCopy.s39b53d9df57a")} disabled={capturing} onClick={() => void downloadShotScreenshot()}>
                            <Aperture className="size-3.5" />
                            {translateStudio("studioCopy.sc95dc99afe57")}
                        </button>
                        {screenRecording ? (
                            <button type="button" className="previs-desk-header-action is-recording" aria-pressed onClick={stopScreenRecording}>
                                <RecordDot className="size-3.5" />
                                {translateStudio("studioCopy.s94b41466e6b3")}
                            </button>
                        ) : (
                            <Dropdown
                                trigger={["click"]}
                                placement="bottomRight"
                                classNames={{ root: "previs-add-menu-overlay" }}
                                menu={{
                                    items: [
                                        { key: "shot", label: translateStudio("studioCopy.s5b0e04014786"), disabled: recording || depthExporting, onClick: () => void recordShotToFile() },
                                        { key: "window", label: translateStudio("studioCopy.s807558a12b8c"), onClick: () => void recordWindowToFile() },
                                    ],
                                }}
                            >
                                <button type="button" className="previs-desk-header-action" title={translateStudio("studioCopy.s2e38f6a57313")}>
                                    <RecordDot className="size-3.5" />
                                    {translateStudio("studioCopy.sa249ef2d2b67")}
                                </button>
                            </Dropdown>
                        )}
                        <button
                            type="button"
                            className={`previs-desk-header-action ${monitorOpen ? "is-active" : ""}`}
                            aria-pressed={monitorOpen}
                            title={monitorOpen ? translateStudio("studioCopy.s676fb46976c3") : translateStudio("studioCopy.sace783071b4b")}
                            onClick={toggleMonitor}
                        >
                            <MonitorUp className="size-3.5" />
                            {monitorOpen ? translateStudio("studioCopy.s07b0d261ee50") : translateStudio("studioCopy.sdc1cd6e4b6fb")}
                        </button>
                        <button
                            type="button"
                            className="previs-desk-header-action"
                            onClick={() => void exportClayVideo()}
                            disabled={recording || depthExporting || screenRecording === "shot"}
                            aria-busy={recording}
                            title={translateStudio("studioCopy.sa9b5cb902b55")}
                        >
                            <Video className="size-3.5" />
                            {recording ? (outputStage ?? translateStudio("studioCopy.s7645d421b276")) : translateStudio("studioCopy.sc342decbe7c3")}
                        </button>
                        <button
                            type="button"
                            className="previs-desk-header-action"
                            onClick={() => void exportDepthPass()}
                            disabled={recording || depthExporting || screenRecording === "shot"}
                            aria-busy={depthExporting}
                            title={translateStudio("studioCopy.sbb343b0e2ad3")}
                        >
                            <Layers className="size-3.5" />
                            {depthExporting ? (outputStage ?? translateStudio("studioCopy.s941813ce5266")) : translateStudio("studioCopy.s7316f9e4d2a5")}
                        </button>
                        <button type="button" className="previs-desk-header-action is-primary" onClick={() => void applyToCanvas()} disabled={saving}>
                            <Save className="size-3.5" />
                            {translateStudio("studioCopy.sa03873ca1811")}
                        </button>
                    </div>
                </header>

                <div className={`pv-layout ${sceneDocked ? "" : "is-scene-collapsed"} ${inspectorDocked ? "" : "is-inspector-collapsed"}`}>
                    <PrevisWorldToolbar
                        busy={recording || depthExporting}
                        active={{
                            world: !selectedObject && !selectedLight && sceneTab === "world" && inspectorDocked,
                            shot: !selectedObject && !selectedLight && sceneTab === "shot" && inspectorDocked,
                            animate: mode === "animate",
                            list: compactLayout ? scenePanelOpen : sceneDocked,
                            shortcuts: shortcutHelpOpen,
                        }}
                        onAction={(action) => {
                            if (action === "world") openWorldSettings();
                            else if (action === "shot") openShotSettings();
                            else if (action === "layout") openAddDialog("layout");
                            else if (action === "building") openAddDialog("prop", "base");
                            else if (action === "nature") openAddDialog("prop", "plant");
                            else if (action === "base") openAddDialog("prop", "base");
                            else if (action === "actor") openAddDialog("actor");
                            else if (action === "camera") openAddDialog("camera");
                            else if (action === "animate") mode === "animate" ? setMode("layout") : enterAnimationMode();
                            else if (action === "clay") void exportClayVideo();
                            else if (action === "depth") void exportDepthPass();
                            else if (action === "list") compactLayout ? setScenePanelOpen((value) => !value) : setSceneDocked((value) => !value);
                            else if (action === "shortcuts") setShortcutHelpOpen((value) => !value);
                        }}
                    />
                    {/* LEFT: Scene Entity List */}
                    <aside className={`pv-panel pv-panel--left thin-scrollbar ${scenePanelOpen ? "is-open" : ""}`}>
                        <div className="pv-panel-header">
                            <div className="pv-panel-header__title">
                                <span className="pv-panel-header__label">{translateStudio("studioCopy.s7f72f06a8877")}</span>
                                <span className="pv-panel-header__count">{draft.objects.length + draft.cameras.length}</span>
                            </div>
                            <div className="pv-panel-header__actions">
                                <button type="button" className="pv-icon-btn" aria-label={translateStudio("studioCopy.sdfc4ce8d4398")} title={translateStudio("studioCopy.s96d518a8cc30")} onClick={() => openAddDialog("actor")}>
                                    <Plus className="size-4" />
                                </button>
                                <button type="button" className="pv-icon-btn pv-panel-close" aria-label={translateStudio("studioCopy.sbd444f80b5fb")} title={translateStudio("studioCopy.sbd444f80b5fb")} onClick={() => setScenePanelOpen(false)}>
                                    <X className="size-3.5" />
                                </button>
                            </div>
                        </div>
                        <label className="pv-scene-search">
                            <Search className="size-3.5" />
                            <input aria-label={translateStudio("studioCopy.sba8221332945")} value={sceneQuery} onChange={(event) => setSceneQuery(event.target.value)} placeholder={translateStudio("studioCopy.sf9cca7599bb1")} />
                            {sceneQuery ? (
                                <button type="button" aria-label={translateStudio("studioCopy.see32f25f7050")} onClick={() => setSceneQuery("")}>
                                    <X className="size-3" />
                                </button>
                            ) : null}
                        </label>
                        <div className="pv-add-row" role="group" aria-label={translateStudio("studioCopy.sdfc4ce8d4398")}>
                            {PREVIS_ADD_BUTTONS.map((item) => (
                                <button key={item.kind} type="button" className="pv-add-row__btn" onClick={() => openAddDialog(item.kind)}>
                                    <item.icon className="size-3.5" />
                                    {item.label}
                                </button>
                            ))}
                        </div>

                        {visibleSceneActors.length > 0 ? (
                            <section className="pv-entity-section">
                                <div className="pv-entity-section__label">
                                    {translateStudio("studioCopy.sc47b54e84e79")}{" "}
                                    <span>
                                        {visibleSceneActors.length}
                                        {visibleSceneActors.length !== sceneActors.length ? `/${sceneActors.length}` : ""}
                                    </span>
                                </div>
                                {visibleSceneActors.map((actor) => {
                                    const isSelected = selectedActor?.id === actor.id;
                                    const color = resolvePrevisActorColor(actor.color);
                                    return (
                                        <div key={actor.id} className={`pv-entity-row ${isSelected ? "pv-entity-row--active" : ""}`}>
                                            <button type="button" className="pv-entity-row__main" onMouseDown={stopPrevisEntityPointer} onPointerDown={stopPrevisEntityPointer} onClick={() => selectSceneObject(actor.id)} aria-pressed={isSelected}>
                                                <span className="pv-entity-row__avatar" style={{ background: color }}>
                                                    <UserRound className="size-3" />
                                                </span>
                                                <span className="pv-entity-row__info">
                                                    <span className="pv-entity-row__name">{actor.name}</span>
                                                    <span className="pv-entity-row__meta">
                                                        {previsActorArchetypeLabel(actor.archetype)} · {actor.pose ? previsPoseLabel(actor.pose) : translateStudio("studioCopy.s464fbc400e8a")}
                                                    </span>
                                                </span>
                                            </button>
                                            <button type="button" className="pv-entity-row__del" aria-label={translateStudio("studioCopy.s389b1195ca8f", { p0: actor.name })} onClick={() => removeObject(actor.id)}>
                                                <X className="size-3" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </section>
                        ) : (
                            <div className="pv-empty-hint">
                                <UserRound className="size-5 opacity-30" />
                                <span>{translateStudio("studioCopy.s90c06ac3df48")}</span>
                                <button type="button" className="pv-btn pv-btn--accent pv-btn--sm" onClick={() => openAddDialog("actor")}>
                                    {translateStudio("studioCopy.s14f349a94f26")}
                                </button>
                            </div>
                        )}

                        <section className="pv-entity-section">
                            <div className="pv-entity-section__label">
                                <span>
                                    {translateStudio("studioCopy.sf43578c9ee0f")}{" "}
                                    <span className="pv-entity-section__count">
                                        {visibleCameras.length}
                                        {visibleCameras.length !== draft.cameras.length ? `/${draft.cameras.length}` : ""}
                                    </span>
                                </span>
                            </div>
                            {visibleCameras.map((camera) => {
                                const isViewed = (selectedCameraId || activeShot?.cameraId) === camera.id;
                                const isActiveShotCamera = activeShot?.cameraId === camera.id;
                                return (
                                    <div key={camera.id} className={`pv-entity-row ${isViewed && !selectedObjectId ? "pv-entity-row--active" : ""}`}>
                                        <button type="button" className="pv-entity-row__main" onMouseDown={stopPrevisEntityPointer} onPointerDown={stopPrevisEntityPointer} onClick={() => selectSceneCamera(camera.id)} aria-pressed={isViewed}>
                                            <span className="pv-entity-row__icon">
                                                <Camera className="size-3.5" />
                                            </span>
                                            <span className="pv-entity-row__info">
                                                <span className="pv-entity-row__name">{camera.name}</span>
                                                <span className="pv-entity-row__meta">
                                                    {camera.focalLength}mm · f/{camera.aperture}
                                                </span>
                                            </span>
                                            {isViewed ? <span className="pv-entity-row__badge">{isActiveShotCamera ? translateStudio("studioCopy.scb62ebd689ee") : translateStudio("studioCopy.sdb8db0530432")}</span> : null}
                                        </button>
                                        {draft.cameras.length > 1 ? (
                                            <button type="button" className="pv-entity-row__del" aria-label={translateStudio("studioCopy.s389b1195ca8f", { p0: camera.name })} onClick={() => removeCamera(camera.id)}>
                                                <X className="size-3" />
                                            </button>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </section>

                        {visibleSceneProps.length > 0 ? (
                            <section className="pv-entity-section">
                                <div className="pv-entity-section__label">
                                    {translateStudio("studioCopy.s7483f8ec95d8")}{" "}
                                    <span>
                                        {visibleSceneProps.length}
                                        {visibleSceneProps.length !== sceneProps.length ? `/${sceneProps.length}` : ""}
                                    </span>
                                </div>
                                {visibleSceneProps.map((obj) => (
                                    <div key={obj.id} className={`pv-entity-row ${selectedObjectId === obj.id ? "pv-entity-row--active" : ""}`}>
                                        <button type="button" className="pv-entity-row__main" onMouseDown={stopPrevisEntityPointer} onPointerDown={stopPrevisEntityPointer} onClick={() => selectSceneObject(obj.id)}>
                                            <span className="pv-entity-row__color-dot" style={{ background: obj.color }} />
                                            <span className="pv-entity-row__info">
                                                <span className="pv-entity-row__name">{obj.name}</span>
                                                <span className="pv-entity-row__meta">
                                                    {obj.kind === "layout" && obj.layout
                                                        ? translateStudio("studioCopy.sb458a1f344b6", { p0: Math.round(obj.layout.size) })
                                                        : obj.kind === "prop"
                                                          ? (resolvePrevisCatalogProp(obj.propId)?.name ?? translateStudio("studioCopy.s7483f8ec95d8"))
                                                          : `${obj.kind === "billboard" ? translateStudio("studioCopy.s165ef1ff9181") : obj.kind === "model" ? translateStudio("studioCopy.sc98e118e0a43") : obj.primitive === "plane" ? translateStudio("studioCopy.se5af0394e285") : obj.primitive === "sphere" ? translateStudio("studioCopy.sc712128ea2f9") : obj.primitive === "cylinder" ? translateStudio("studioCopy.scdf5906373bf") : translateStudio("studioCopy.s92c344f3959d")} · ${obj.transform.scale.map((v) => v.toFixed(1)).join("×")}m`}
                                                </span>
                                            </span>
                                        </button>
                                        <button type="button" className="pv-entity-row__del" aria-label={translateStudio("studioCopy.s389b1195ca8f", { p0: obj.name })} onClick={() => removeObject(obj.id)}>
                                            <X className="size-3" />
                                        </button>
                                    </div>
                                ))}
                            </section>
                        ) : null}

                        {imageNodes.length > 0 ? (
                            <section className="pv-entity-section">
                                <div className="pv-entity-section__label">{translateStudio("studioCopy.s36887d9b2ad3")}</div>
                                <div className="pv-bg-list">
                                    {imageNodes.slice(0, 4).map((node) => {
                                        const linked = draft.objects.find((o) => o.sourceNodeId === node.id);
                                        const isPanorama = draft.environment?.sourceNodeId === node.id;
                                        return (
                                            <div key={node.id} className="pv-bg-row">
                                                <button
                                                    type="button"
                                                    className="pv-bg-row__thumb"
                                                    onMouseDown={stopPrevisEntityPointer}
                                                    onPointerDown={stopPrevisEntityPointer}
                                                    onClick={() => (linked ? selectSceneObject(linked.id) : void addBillboard(node))}
                                                    title={node.title || translateStudio("studioCopy.s2cfcfd31ff3f")}
                                                >
                                                    {node.metadata?.content ? <img src={node.metadata.content} alt="" className="pv-bg-row__img" /> : <ImageIcon className="size-3.5 opacity-50" />}
                                                    <span className="pv-bg-row__name">{node.title || translateStudio("studioCopy.sd24c10d37db0")}</span>
                                                </button>
                                                <div className="pv-bg-row__btns">
                                                    <button type="button" className={`pv-bg-btn ${isPanorama ? "pv-bg-btn--active" : ""}`} title={translateStudio("studioCopy.s8f7876c48c95")} onClick={() => setPanoramaEnvironment(node)}>
                                                        360°
                                                    </button>
                                                    {linked ? (
                                                        <button type="button" className="pv-bg-btn pv-bg-btn--danger" title={translateStudio("studioCopy.s6135d4159e89")} onClick={() => removeObject(linked.id)}>
                                                            <X className="size-3" />
                                                        </button>
                                                    ) : (
                                                        <button type="button" className="pv-bg-btn" title={translateStudio("studioCopy.sbc5fd3786ea2")} onClick={() => void addBillboard(node)}>
                                                            {translateStudio("studioCopy.s451755e3831f")}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                {draft.environment?.mode === "panorama" ? (
                                    <div className="pv-panorama-badge">
                                        <span>{translateStudio("studioCopy.sbf46811694a3")}</span>
                                        <button type="button" onClick={clearPanoramaEnvironment}>
                                            {translateStudio("studioCopy.s6135d4159e89")}
                                        </button>
                                    </div>
                                ) : null}
                            </section>
                        ) : null}

                        {visibleLights.length > 0 ? (
                            <section className="pv-entity-section">
                                <div className="pv-entity-section__label">
                                    {translateStudio("studioCopy.s3b579010a041")}{" "}
                                    <span>
                                        {visibleLights.length}
                                        {visibleLights.length !== draft.lights.length ? `/${draft.lights.length}` : ""}
                                    </span>
                                </div>
                                {visibleLights.map((light) => (
                                    <div key={light.id} className={`pv-entity-row ${selectedLightId === light.id ? "pv-entity-row--active" : ""}`}>
                                        <button
                                            type="button"
                                            className="pv-entity-row__main"
                                            onClick={() => {
                                                setSelectedObjectId(null);
                                                setSelectedCameraId(null);
                                                setSelectedLightId(light.id);
                                                setInspectorOpen(true);
                                                setInspectorDocked(true);
                                            }}
                                        >
                                            <Lightbulb className="size-3.5 opacity-50 flex-shrink-0" />
                                            <span className="pv-entity-row__info">
                                                <span className="pv-entity-row__name">{light.name}</span>
                                                <span className="pv-entity-row__meta">
                                                    {light.type === "directional"
                                                        ? translateStudio("studioCopy.sc52b109e547b")
                                                        : light.type === "point"
                                                          ? translateStudio("studioCopy.s000d7019c018")
                                                          : light.type === "spot"
                                                            ? translateStudio("studioCopy.s2c6e4ffdbe4d")
                                                            : translateStudio("studioCopy.s904dd029c768")}{" "}
                                                    × {light.intensity.toFixed(1)}
                                                </span>
                                            </span>
                                        </button>
                                        <button type="button" className="pv-entity-row__del" aria-label={translateStudio("studioCopy.s389b1195ca8f", { p0: light.name })} onClick={() => removeLight(light.id)}>
                                            <X className="size-3" />
                                        </button>
                                    </div>
                                ))}
                            </section>
                        ) : null}
                    </aside>

                    {/* CENTER: Single viewport with contextual tool layer */}
                    <main className="pv-viewport-area">
                        <PrevisViewport
                            ref={viewportRef}
                            scene={draft}
                            selectedObjectId={selectedObjectId}
                            selectedBone={null}
                            transformMode={transformMode}
                            renderMode={renderMode}
                            playhead={playhead}
                            playing={playing}
                            showMotionPaths
                            trajectoryDrawing={trajectoryDrawing}
                            onTrajectoryComplete={handleTrajectoryComplete}
                            trajectoryTool={trajectoryTool}
                            trajectoryHeight={trajectoryHeight}
                            trajectoryDraft={trajectoryDraft}
                            onTrajectoryPoint={handleTrajectoryPoint}
                            onTrajectoryFinish={finishPolyline}
                            viewMode={viewMode}
                            // 绘制中笔画常从摄影机、人物或道具上起笔：不改选中目标，否则这一笔会画给别人，或切走俯视图。
                            onSelectObject={trajectoryDrawing ? ignoreViewportSelection : setSelectedObjectId}
                            onSelectBone={setSelectedBone}
                            onGroundClick={handleGroundClick}
                            onObjectTransform={handleObjectTransform}
                            onBoneTransform={handleBoneTransform}
                            onActorRigReady={handleActorRigReady}
                            selectedCameraId={selectedCameraId}
                            // 视口里点机位 = 要编辑它：留在可编辑视图（CAM 视图会隐藏机位与 gizmo，导致无法拖动）。
                            onSelectCamera={trajectoryDrawing ? undefined : selectSceneCamera}
                            onCameraTransform={handleCameraTransform}
                            onMovePathWaypoint={handleMovePathWaypoint}
                            onPathContextMenu={handlePathContextMenu}
                            onPickLayoutInstance={trajectoryDrawing ? undefined : extractLayoutInstance}
                            onGroundContextMenu={handleGroundContextMenu}
                            showModelLoadNotice
                            showNavigation={false}
                        />
                        <CanvasPrevisOnboarding scope={onboardingScope} open={open} restartSignal={onboardingRestartSignal} className="pv-onboarding" />
                        {viewMode === "camera" && (selectedCamera || activeCamera) ? (
                            <div className="pv-cam-hud" role="status">
                                <Camera className="size-3" />
                                <span>{(selectedCamera || activeCamera)?.name}</span>
                                <span className="pv-cam-hud__meta">{(selectedCamera || activeCamera)?.focalLength}mm</span>
                                <span className="pv-cam-hud__meta">{previsAspectOption(activeShot.aspectRatio).label}</span>
                            </div>
                        ) : null}
                        {trajectoryDrawing ? (
                            <div className="pv-trajectory-guide" role="status" data-canvas-no-zoom onPointerDown={(event) => event.stopPropagation()}>
                                <Route className="size-3.5" />
                                <span>{trajectoryTarget ? translateStudio("studioCopy.s95f4ce8cabaf", { p0: trajectoryTarget.name, p1: PREVIS_TRAJECTORY_LABELS[trajectoryTarget.kind] }) : translateStudio("studioCopy.s78e74b9564a1")}</span>
                                <div className="pv-trajectory-guide__tools" role="radiogroup" aria-label={translateStudio("studioCopy.see44ca687c0c")}>
                                    {(
                                        [
                                            ["brush", translateStudio("studioCopy.s05731b92ad31")],
                                            ["polyline", translateStudio("studioCopy.sf5b8cf7d59b7")],
                                        ] as const
                                    ).map(([tool, label]) => (
                                        <button
                                            key={tool}
                                            type="button"
                                            role="radio"
                                            aria-checked={trajectoryTool === tool}
                                            className={trajectoryTool === tool ? "is-active" : ""}
                                            onClick={() => {
                                                setTrajectoryTool(tool);
                                                setTrajectoryDraft([]);
                                            }}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                                <label className="pv-trajectory-guide__height">
                                    <span>{translateStudio("studioCopy.s968dd036cbb1")}</span>
                                    <InputNumber size="small" min={0} max={500} step={0.5} value={trajectoryHeight} suffix="m" onChange={(value) => setTrajectoryHeight(Math.max(0, value ?? 0))} aria-label={translateStudio("studioCopy.sa751c348b68d")} />
                                </label>
                                {trajectoryTool === "polyline" ? (
                                    <>
                                        <small>
                                            {translateStudio("studioCopy.s7656a859b886")}
                                            {trajectoryDraft.length}
                                            {translateStudio("studioCopy.s395abb11b15e")}
                                        </small>
                                        <button type="button" className="pv-trajectory-guide__action" disabled={!trajectoryDraft.length} onClick={() => setTrajectoryDraft((points) => points.slice(0, -1))}>
                                            {translateStudio("studioCopy.s926a50b98ece")}
                                        </button>
                                        <button type="button" className="pv-trajectory-guide__action is-primary" disabled={!trajectoryDraft.length} onClick={finishPolyline}>
                                            {translateStudio("studioCopy.sc0b3fbff51cc")}
                                        </button>
                                    </>
                                ) : (
                                    <small>{translateStudio("studioCopy.sef9df45dc481")}</small>
                                )}
                                <button
                                    type="button"
                                    className="pv-trajectory-guide__action"
                                    onClick={() => {
                                        setTrajectoryDraft([]);
                                        setTrajectoryDrawing(false);
                                    }}
                                >
                                    {translateStudio("studioCopy.s498e1d59b4d7")}
                                </button>
                            </div>
                        ) : null}
                        <PrevisCanvasDock
                            theme={theme}
                            transformMode={transformMode}
                            onTransformModeChange={setTransformMode}
                            trajectoryDrawing={trajectoryDrawing}
                            trajectoryKind={trajectoryTarget?.kind ?? null}
                            onToggleTrajectory={() => setTrajectoryDrawing((active) => !active)}
                            viewMode={viewMode}
                            onViewModeChange={setViewMode}
                            aspectRatio={activeShot.aspectRatio}
                            onAspectRatioChange={(aspectRatio) => {
                                if (aspectRatio !== previsAspectOption(activeShot.aspectRatio).value) updateShot(activeShot.id, { aspectRatio });
                                // 画幅只在机位视图里有安全框：选完直接切过去，看到的就是成片取景。
                                setViewMode("camera");
                            }}
                            cameras={draft.cameras}
                            viewedCameraId={selectedCameraId || activeShot.cameraId || null}
                            onViewCamera={(id) => {
                                setSelectedCameraId(id);
                                setSelectedObjectId(null);
                                setSelectedLightId(null);
                                setViewMode("camera");
                            }}
                            onFocusSelected={() => viewportRef.current?.focusSelected()}
                            onFrameScene={() => viewportRef.current?.frameScene()}
                            onZoom={(factor) => viewportRef.current?.zoom(factor)}
                            timelineOpen={capabilities.timeline && sequencerVisible}
                            onToggleTimeline={() => (capabilities.timeline && sequencerVisible ? setSequencerVisible(false) : enterAnimationMode())}
                            scenePanelOpen={compactLayout ? scenePanelOpen : sceneDocked}
                            onToggleScenePanel={() => (compactLayout ? setScenePanelOpen((value) => !value) : setSceneDocked((value) => !value))}
                            inspectorOpen={compactLayout ? inspectorOpen : inspectorDocked}
                            onToggleInspector={() => (compactLayout ? setInspectorOpen((value) => !value) : setInspectorDocked((value) => !value))}
                            shortcutHelpOpen={shortcutHelpOpen}
                            onToggleShortcutHelp={() => setShortcutHelpOpen((value) => !value)}
                        />
                        {shortcutHelpOpen ? (
                            <div className="pv-shortcut-panel" role="dialog" aria-label={translateStudio("studioCopy.s3f9063a1870b")} data-canvas-no-zoom>
                                <div className="pv-shortcut-panel__head">
                                    <span>{translateStudio("studioCopy.see2638183d3e")}</span>
                                    <button type="button" className="pv-icon-btn" aria-label={translateStudio("studioCopy.s6d6f363fd7de")} onClick={() => setShortcutHelpOpen(false)}>
                                        <X className="size-3.5" />
                                    </button>
                                </div>
                                {PREVIS_SHORTCUT_GUIDE.map((group) => (
                                    <section key={group.group} className="pv-shortcut-panel__group">
                                        <div className="pv-shortcut-panel__title">{group.group}</div>
                                        {group.items.map((item) => (
                                            <div key={item.label} className="pv-shortcut-panel__row">
                                                <span>{item.label}</span>
                                                <span className="pv-shortcut-panel__keys">
                                                    {item.keys.map((key) => (
                                                        <kbd key={key}>{key}</kbd>
                                                    ))}
                                                </span>
                                            </div>
                                        ))}
                                    </section>
                                ))}
                            </div>
                        ) : null}
                    </main>

                    {/* RIGHT: 属性面板。选中对象/灯光看对象，什么都没选看镜头；底部固定镜头列表与提示词。 */}
                    <aside className={`pv-panel pv-panel--right thin-scrollbar ${inspectorOpen ? "is-open" : ""} ${!selectedObject && !selectedLight ? "is-scene-settings" : ""}`}>
                        <div className="pv-panel-header">
                            <div className="pv-panel-header__title">
                                <span className="pv-panel-header__sub">
                                    {selectedObject
                                        ? selectedObject.kind === "actor" || selectedObject.primitive === "character"
                                            ? translateStudio("studioCopy.sc47b54e84e79")
                                            : selectedObject.kind === "layout"
                                              ? translateStudio("studioCopy.s625110a576fa")
                                              : translateStudio("studioCopy.s7483f8ec95d8")
                                        : selectedLight
                                          ? translateStudio("studioCopy.s3b579010a041")
                                          : sceneTab === "world"
                                            ? translateStudio("studioCopy.s33650a369521")
                                            : translateStudio("studioCopy.sbec5dd6e9068")}
                                </span>
                            </div>
                            <div className="pv-panel-header__actions">
                                {selectedObject || selectedLight ? (
                                    <button
                                        type="button"
                                        className="pv-inspector-back"
                                        title={translateStudio("studioCopy.s623024eb91b0")}
                                        onClick={() => {
                                            setSelectedObjectId(null);
                                            setSelectedLightId(null);
                                        }}
                                    >
                                        {translateStudio("studioCopy.s352585d3abae")}
                                    </button>
                                ) : null}
                                <button type="button" className="pv-icon-btn pv-mobile-inspector-close" aria-label={translateStudio("studioCopy.s62a89bcee1ce")} title={translateStudio("studioCopy.s62a89bcee1ce")} onClick={() => setInspectorOpen(false)}>
                                    <X className="size-3.5" />
                                </button>
                            </div>
                        </div>

                        {screenshot ? (
                            <section className="pv-screenshot" aria-label={translateStudio("studioCopy.sd2232a00f443")} data-canvas-no-zoom>
                                <div className="pv-screenshot__heading">
                                    <span>{translateStudio("studioCopy.s0c8f9bc99ec7")}</span>
                                    <span>{screenshot.output.timecode}</span>
                                </div>
                                <img src={screenshot.url} alt={`${screenshot.output.title}，${screenshot.output.timecode}`} />
                                <div className="pv-screenshot__caption">{screenshot.output.title}</div>
                                <Button size="small" block disabled={screenshot.added || addingToCanvas} loading={addingToCanvas && !screenshot.added} onClick={() => void addToCanvas(screenshot.output)}>
                                    {screenshot.added
                                        ? translateStudio("studioCopy.sf4c6fbbac0c1")
                                        : screenshot.output.renderMode === "beauty" || screenshot.output.renderMode === "clay"
                                          ? translateStudio("studioCopy.sa5c7f477cd54")
                                          : translateStudio("studioCopy.se22146b257b0")}
                                </Button>
                            </section>
                        ) : null}
                        <div className="pv-detail-block">
                            {selectedObject ? (
                                <ObjectInspector
                                    object={selectedObject}
                                    markers={draft.markers ?? []}
                                    sketchPaths={draft.paths ?? []}
                                    onDeleteSketchPath={deleteSketchPath}
                                    shotDuration={activeShot.duration}
                                    rendered={selectedObjectRendered || selectedObject.transform}
                                    playhead={snappedPlayhead}
                                    selectedBone={selectedBone}
                                    capabilities={capabilities}
                                    playing={playing}
                                    pathDrawing={trajectoryDrawing}
                                    onSelectBone={setSelectedBone}
                                    onUpdate={(patch) => updateObject(selectedObject.id, patch)}
                                    onTransformEdit={(edited) => handleObjectTransform(selectedObject.id, selectedObjectRendered || selectedObject.transform, edited)}
                                    onBoneRotationStage={(rotation) => selectedBone && writeBoneRotation(selectedObject.id, selectedBone, rotation, "stage")}
                                    onBoneRotationCommit={() => stagedTransaction.end("commit")}
                                    onAddKeyframe={recordSelectedKeyframe}
                                    onTogglePlay={() => setPlaying(!playing)}
                                    onToggleDrawPath={() => setTrajectoryDrawing((active) => !active)}
                                    onClearPath={() => updateObject(selectedObject.id, { keyframes: [], motionPath: undefined })}
                                    onDuplicate={() => duplicateObject(selectedObject.id)}
                                    onDelete={() => removeObject(selectedObject.id)}
                                />
                            ) : selectedLight ? (
                                <LightInspector light={selectedLight} onUpdate={(patch) => updateLight(selectedLight.id, patch)} onDelete={() => removeLight(selectedLight.id)} />
                            ) : (
                                <>
                                    <div className="pv-inspector-tabs" role="tablist" aria-label={translateStudio("studioCopy.s9625badf7283")}>
                                        {(
                                            [
                                                ["world", translateStudio("studioCopy.s33650a369521")],
                                                ["shot", translateStudio("studioCopy.sbec5dd6e9068")],
                                            ] as const
                                        ).map(([id, label]) => (
                                            <button key={id} type="button" role="tab" aria-selected={sceneTab === id} className={sceneTab === id ? "is-active" : ""} onClick={() => setSceneTab(id)}>
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    {sceneTab === "world" ? (
                                        <PrevisWorldPanel world={draft.world} onChange={(world) => commit((current) => ({ ...current, world }))} />
                                    ) : (
                                        <ShotInspector
                                            shot={activeShot}
                                            camera={inspectorCamera}
                                            cameras={draft.cameras}
                                            scene={draft}
                                            playhead={snappedPlayhead}
                                            capabilities={capabilities}
                                            pathDrawing={trajectoryDrawing}
                                            onUpdateShot={(patch) => updateShot(activeShot.id, patch)}
                                            onUpdateCamera={(patch) => inspectorCamera && commit((current) => ({ ...current, cameras: current.cameras.map((item) => (item.id === inspectorCamera.id ? { ...item, ...patch } : item)) }))}
                                            onAddCameraKeyframe={addCameraKeyframe}
                                            onAlignCameraToView={alignCameraToView}
                                            onSeek={(time) => {
                                                setPlaying(false);
                                                setPlayhead(time);
                                            }}
                                            onTransferCameraPath={(input) => inspectorCamera && transferPathToActor({ kind: "camera", id: inspectorCamera.id }, { ...input, cameraId: inspectorCamera.id })}
                                            onDeleteSketchPath={deleteSketchPath}
                                            onToggleDrawPath={() => {
                                                // 运镜路径作用于当前镜头的摄影机：先选中它再进入绘制。
                                                if (inspectorCamera) setSelectedCameraId(inspectorCamera.id);
                                                setTrajectoryDrawing((active) => !active);
                                            }}
                                        />
                                    )}
                                </>
                            )}
                        </div>

                        <div className="pv-inspector-footer">
                            <div className="pv-shot-list" aria-label={translateStudio("studioCopy.s2c206c7e631f")}>
                                {draft.shots.map((shot, index) => (
                                    <button
                                        key={shot.id}
                                        type="button"
                                        className={`pv-shot-list__item ${shot.id === activeShot.id ? "is-active" : ""}`}
                                        onClick={() => {
                                            commit((current) => ({ ...current, activeShotId: shot.id }));
                                            setPlayhead(0);
                                        }}
                                    >
                                        <span>{index + 1}</span>
                                        <strong>{shot.name}</strong>
                                        <small>{shot.duration}s</small>
                                    </button>
                                ))}
                                <button type="button" className="pv-shot-list__add" aria-label={translateStudio("studioCopy.sdbe367c3af8e")} title={translateStudio("studioCopy.sdbe367c3af8e")} onClick={addShot}>
                                    <Plus className="size-3.5" />
                                </button>
                            </div>
                            <details className="pv-prompt-preview">
                                <summary className="pv-prompt-preview__label">
                                    {translateStudio("studioCopy.sf20e548c6e32")}
                                    <span
                                        className={`pv-output-dot ${lastClayExport?.shotId === activeShot.id ? "pv-output-dot--done" : recording ? "pv-output-dot--recording" : ""}`}
                                        title={lastClayExport?.shotId === activeShot.id ? translateStudio("studioCopy.s9826f49f63fe") : recording ? translateStudio("studioCopy.s20f9fd472fac") : translateStudio("studioCopy.sce7366bdf1eb")}
                                    />
                                    <button
                                        type="button"
                                        className="pv-prompt-copy"
                                        onClick={(event) => {
                                            event.preventDefault();
                                            void copyCompiledPrompt();
                                        }}
                                    >
                                        {translateStudio("studioCopy.s63d90d977348")}
                                    </button>
                                    <button
                                        type="button"
                                        className="pv-prompt-copy"
                                        aria-label={translateStudio("studioCopy.sb5e0511dd52a")}
                                        disabled={!compiledPrompt || addingToCanvas}
                                        onClick={(event) => {
                                            event.preventDefault();
                                            addPromptToCanvas();
                                        }}
                                    >
                                        {translateStudio("studioCopy.se22146b257b0")}
                                    </button>
                                </summary>
                                <div className="pv-prompt-preview__text">{compiledPrompt || translateStudio("studioCopy.sedae81d07f03")}</div>
                            </details>
                        </div>
                    </aside>
                </div>
                {capabilities.timeline ? (
                    <section className={`pv-inline-timeline ${sequencerVisible ? "" : "is-collapsed"}`}>
                        <PrevisSequencer
                            scene={draft}
                            shot={activeShot}
                            camera={activeCamera}
                            objects={draft.objects}
                            selectedObjectId={selectedObjectId}
                            selectedBone={selectedBone}
                            playhead={playhead}
                            playing={playing}
                            autoKey={autoKey}
                            height={sequencerHeight}
                            visible={sequencerVisible}
                            onPlayToggle={() => setPlaying(!playing)}
                            onPlayheadChange={setPlayhead}
                            onAutoKeyChange={setAutoKey}
                            onHeightChange={setSequencerHeight}
                            onVisibilityChange={setSequencerVisible}
                            onSelectObject={setSelectedObjectId}
                            onSelectBone={setSelectedBone}
                            onRecordKeyframe={recordSelectedKeyframe}
                            onAddShot={addShot}
                            onDeleteKeyframe={deleteKeyframe}
                            onSetKeyframeEasing={setKeyframeEasing}
                            onDeleteCameraMove={deleteCameraMove}
                            onDeletePath={(kind, id) => editOwnerPath(kind, id, () => null)}
                            onSelectShot={(id) => {
                                commit((current) => ({ ...current, activeShotId: id }));
                                setPlayhead(0);
                            }}
                        />
                    </section>
                ) : null}
                {/* 上传模型的隐藏文件选择器：添加弹窗与历史入口共用。 */}
                <input
                    ref={modelInputRef}
                    type="file"
                    accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
                    className="hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        void uploadModel(file).catch((error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s03b4bf252d63")));
                    }}
                />
                {pathMenu && draft
                    ? (() => {
                          const { target } = pathMenu;
                          const actors = draft.objects.filter((object) => object.kind === "actor" || object.primitive === "character").map((object) => ({ id: object.id, name: object.name }));
                          if (target.kind === "sketch") {
                              const sketch = draft.paths?.find((item) => item.id === target.id);
                              if (!sketch) return null;
                              return (
                                  <PrevisPathMenu
                                      screen={pathMenu.screen}
                                      title={translateStudio("studioCopy.s0618738b0e9d", { p0: sketch.label })}
                                      canRemovePoint={false}
                                      actors={actors}
                                      onRemovePath={() => deleteSketchPath(sketch.id)}
                                      onActorWalk={(actorId) => transferPathToActor({ kind: "sketch", id: sketch.id }, { actorId, keepHeight: false, cameraMode: "follow" })}
                                      onCameraFly={() => flyCameraAlongSketch(sketch.id)}
                                      onClose={closePathMenu}
                                  />
                              );
                          }
                          const owner = target.kind === "object" ? draft.objects.find((item) => item.id === target.id) : draft.cameras.find((item) => item.id === target.id);
                          if (!owner?.motionPath) return null;
                          const isCameraPath = target.kind === "camera";
                          return (
                              <PrevisPathMenu
                                  screen={pathMenu.screen}
                                  title={translateStudio("studioCopy.sd3212321b60d", { p0: owner.name, p1: target.index + 1 })}
                                  canRemovePoint={owner.motionPath.points.length > 2}
                                  actors={isCameraPath ? actors : []}
                                  onInsertPoint={() => editOwnerPath(target.kind, target.id, (path) => insertPrevisPathPoint(path, target.index))}
                                  onRemovePoint={() => editOwnerPath(target.kind, target.id, (path) => removePrevisPathPoint(path, target.index))}
                                  onRemovePath={() => editOwnerPath(target.kind, target.id, () => null)}
                                  onActorWalk={isCameraPath ? (actorId) => transferPathToActor({ kind: "camera", id: target.id }, { actorId, keepHeight: false, cameraMode: "trail", cameraId: target.id }) : undefined}
                                  onClose={closePathMenu}
                              />
                          );
                      })()
                    : null}
                {pointMenu ? (
                    <PrevisPointMenu
                        point={pointMenu.point}
                        screen={pointMenu.screen}
                        nextLabel={nextPrevisMarkerLabel(draft.markers ?? [])}
                        markers={draft.markers ?? []}
                        actorName={selectedActor?.name}
                        cameraName={selectedCamera?.name}
                        playhead={snappedPlayhead}
                        shotDuration={activeShot.duration}
                        onAddMarker={() => {
                            addMarkerAt(pointMenu.point);
                            closePointMenu();
                        }}
                        onCopy={() => {
                            void navigator.clipboard?.writeText(`(${pointMenu.point.x.toFixed(2)}, 0, ${pointMenu.point.z.toFixed(2)})`).then(
                                () => message.success(translateStudio("studioCopy.sc514939265ad")),
                                () => message.warning(translateStudio("studioCopy.sf933b52c1a71")),
                            );
                            closePointMenu();
                        }}
                        onPlaceSelected={() => {
                            if (selectedActor) handleObjectTransform(selectedActor.id, selectedActor.transform, { ...selectedActor.transform, position: [pointMenu.point.x, selectedActor.transform.position[1], pointMenu.point.z] });
                            else if (selectedCamera) handleCameraTransform(selectedCamera.id, selectedCamera.transform, { ...selectedCamera.transform, position: [pointMenu.point.x, selectedCamera.transform.position[1], pointMenu.point.z] });
                            closePointMenu();
                        }}
                        onTravel={(style, duration) => {
                            travelSelectedActorTo(pointMenu.point, style, duration);
                            closePointMenu();
                        }}
                        onClearMarkers={() => {
                            commit((current) => ({ ...current, markers: [] }));
                            closePointMenu();
                        }}
                        onClose={closePointMenu}
                    />
                ) : null}
                <PrevisAddDialog
                    open={addDialog.open}
                    initialKind={addDialog.kind}
                    initialPropCategory={addDialog.category}
                    counts={addCounts}
                    readCurrentView={() => viewportRef.current?.readCameraTransform() ?? null}
                    onClose={closeAddDialog}
                    onConfirm={confirmAddDialog}
                    onUploadModel={() => {
                        closeAddDialog();
                        modelInputRef.current?.click();
                    }}
                />
            </div>
        </ConfigProvider>
    );
}

/** 顶部世界状态胶囊里的天气图标。 */
function WorldStatusIcon({ weather }: { weather: PrevisWeather }) {
    const Icon = weather === "clear" ? Sun : weather === "cloudy" ? CloudSun : weather === "overcast" ? Cloud : weather === "snow" ? Snowflake : weather === "fog" ? CloudFog : CloudRain;
    return <Icon className="size-3.5" aria-hidden />;
}

/** 浅色 token：覆盖 canvas-previs-workbench.css 的深色默认值，面板为半透明白底配背景模糊。 */
const PREVIS_LIGHT_TOKENS = {
    "--pd-s0": "#eef0f3",
    "--pd-s1": "rgba(255, 255, 255, 0.86)",
    "--pd-s2": "#f3f4f6",
    "--pd-s3": "#eaecef",
    "--pd-s4": "#e2e5e9",
    "--pd-s5": "#ffffff",
    "--pd-b0": "rgba(17, 24, 39, 0.07)",
    "--pd-b1": "rgba(17, 24, 39, 0.13)",
    "--pd-b2": "rgba(17, 24, 39, 0.24)",
    "--pd-t0": "#1d2026",
    "--pd-t1": "#5a616c",
    "--pd-t2": "#8b919b",
    "--pd-t3": "#b5bac2",
    "--pd-a0": "#1d2026",
    "--pd-a1": "#1d2026",
    "--pd-a-bg": "rgba(29, 32, 38, 0.06)",
    "--pd-a-bd": "rgba(29, 32, 38, 0.55)",
    "--pd-a-on": "#ffffff",
    "--pd-accent-rgb": "29 32 38",
    "--previs-accent": "#1d2026",
    "--pd-a-on-theme": "#ffffff",
    "--pd-a-bg-theme": "rgba(29, 32, 38, 0.06)",
    "--pd-a-bd-theme": "rgba(29, 32, 38, 0.55)",
    "--pd-shadow-raised": "0 1px 2px rgba(17, 24, 39, 0.06), 0 1px 3px rgba(17, 24, 39, 0.08)",
    "--pd-shadow-floating": "0 12px 32px rgba(17, 24, 39, 0.12), 0 2px 6px rgba(17, 24, 39, 0.06)",
} as CSSProperties;

/** 世界引擎固定使用浅色主题：白色悬浮面板压在世界视口上，不跟随应用暗色模式。 */
const PREVIS_LIGHT_ANT_THEME = getAntThemeConfig(false);

/** 画轨迹期间视口点选不生效：模块级常量，避免每次渲染换引用。 */
function ignoreViewportSelection() {}

/** 轨迹画给谁，提示条与提示语里叫什么。 */
const PREVIS_TRAJECTORY_LABELS = { actor: translateStudio("studioCopy.sf39ab61cbce5"), object: translateStudio("studioCopy.s77e1ea5c5688"), camera: translateStudio("studioCopy.s747fe8247a76") } as const;

/** 渲染视图全集。实际可选项由当前模式的 capabilities.renderModes 过滤。 */
const PREVIS_RENDER_MODE_LABELS: Array<{ label: string; value: PrevisRenderMode }> = [
    { label: translateStudio("studioCopy.s13d61fea9f17"), value: "beauty" },
    { label: translateStudio("studioCopy.sf1dc19a5d72b"), value: "clay" },
    { label: translateStudio("studioCopy.s7fbaf8247802"), value: "pose" },
    { label: translateStudio("studioCopy.sd1b31cf84bae"), value: "depth" },
    { label: translateStudio("studioCopy.sfd2663572423"), value: "normal" },
];
