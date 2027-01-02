"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { createUserJourneySampleBoard } from "@/data/sample-whiteboard";
import type { CanvasBackground } from "@/types/whiteboard";
import { CANVAS_BACKGROUNDS, getCanvasBackgroundColor } from "@/lib/canvas-background";
import { instantiatePersonalStencil, type PersonalStencil } from "@/lib/personal-stencil-library";
import {
  createBoard,
  getBoard,
  migrateLegacyBoardIfNeeded,
  saveBoard,
} from "@/lib/boards-storage";
import {
  addLocalCommentReply,
  createLocalCheckpoint,
  createLocalCommentThread,
  deleteLocalCheckpoint,
  deleteLocalComment,
  loadLocalCheckpoints,
  loadLocalComments,
  toggleLocalCommentResolved,
  type BoardCheckpoint,
  type BoardCommentThread,
  type CommentTargetType,
} from "@/lib/board-comments-checkpoints";
import {
  clearPendingCloudEdit,
  readPendingCloudEdit,
  writePendingCloudEdit,
} from "@/lib/cloud-pending";
import type { CloudBoardRecord } from "@/types/cloud";
import {
  computeCameraForRect,
  computeSnapGuides,
  createId,
  findShapeAtPoint,
  getElementBounds,
  getElementsInsideFrame,
  getSelectionBounds,
  hitTestElement,
  isShapeElement,
  normalizeRect,
  rectsIntersect,
  resolveArrowEndpoints,
  type SnapGuide,
} from "@/lib/whiteboard-geometry";
import type {
  ArrowElement,
  ArrowRouting,
  Camera,
  ElementStrokeColor,
  FrameElement,
  GuidedStep,
  Point,
  Rect,
  WhiteboardElement,
  WhiteboardTool,
} from "@/types/whiteboard";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  strokeToken,
  useWhiteboardIdPrefix,
} from "./WhiteboardElementsLayer";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { BoardReader } from "./BoardReader";
import {
  downloadBoardPng,
  downloadBoardSvg,
} from "@/lib/whiteboard-export";
import { exportBoardToMermaid } from "@/lib/whiteboard-to-mermaid";
import { FAILURE_SCENARIO_OPTIONS } from "@/lib/walkthrough-failure-scenarios";
import {
  alignElements,
  applyElementStyle,
  CLIPBOARD_STORAGE_KEY,
  CLIPBOARD_TEXT_PREFIX,
  distributeElements,
  duplicateElements,
  expandSelectionWithGroups,
  extractElementStyle,
  groupElements,
  preparePastedElements,
  reorderElements,
  ungroupElements,
  type AlignmentKind,
  type CopiedElementStyle,
} from "@/lib/whiteboard-selection-ops";
import {
  applyTheme,
  readStoredDarkTheme,
  THEME_CHANGE_EVENT,
} from "@/components/ui/ThemeToggle";
import {
  ArchitectureStencilsDialog,
  buildStencilElement,
  type ArchitecturePattern,
  type ArchitectureStencil,
} from "./ArchitectureStencilsDialog";
import { BoardCheckpointsDrawer } from "./BoardCheckpointsDrawer";
import { BoardCommentsDrawer } from "./BoardCommentsDrawer";
import { BoardSwitcherSidebar } from "./BoardSwitcherSidebar";
import { CanvasMinimap } from "./CanvasMinimap";
import {
  CommandPaletteModal,
  type CommandPaletteItem,
} from "./CommandPaletteModal";
import { ExportBoardDialog } from "./ExportBoardDialog";
import { MermaidImportDialog } from "./MermaidImportDialog";
import { ShareBoardDialog, type CloudPublishProps } from "./ShareBoardDialog";
import { ShortcutsHelpModal } from "./ShortcutsHelpModal";
import { useWhiteboardHistory, type BoardState } from "./useWhiteboardHistory";

type CloudSaveStatus = "saved" | "saving" | "failed" | "conflict";

const EMPTY_BOARD: BoardState = { canvasBackground: "paper", elements: [], steps: [] };

type ResizeHandle = "nw" | "ne" | "se" | "sw";

type InteractionState =
  | { kind: "none" }
  | { kind: "pan"; startClient: Point; startCamera: Camera }
  | {
      kind: "move";
      startWorld: Point;
      baseBoard: BoardState;
      selectedIds: Set<string>;
      moved: boolean;
    }
  | {
      kind: "resize";
      elementId: string;
      handle: ResizeHandle;
      startBounds: Rect;
      baseBoard: BoardState;
      moved: boolean;
    }
  | {
      kind: "arrow-endpoint";
      elementId: string;
      endpoint: "start" | "end";
      baseBoard: BoardState;
      moved: boolean;
    }
  | {
      kind: "draw-shape";
      shapeType: "rectangle" | "diamond" | "ellipse";
      elementId: string;
      startWorld: Point;
      baseBoard: BoardState;
    }
  | {
      kind: "draw-arrow";
      elementId: string;
      startWorld: Point;
      baseBoard: BoardState;
    }
  | {
      kind: "draw-freehand";
      elementId: string;
      baseBoard: BoardState;
    }
  | {
      kind: "erase";
      baseBoard: BoardState;
      erasedIds: Set<string>;
      trail: Point[];
    }
  | {
      kind: "marquee";
      startWorld: Point;
    }
  | {
      kind: "frame";
      startWorld: Point;
    }
  | {
      kind: "laser";
    };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function eraseElementsFromBoard(
  prev: BoardState,
  idsToDelete: Set<string>
): BoardState {
  if (idsToDelete.size === 0) return prev;
  return {
    ...prev,
    elements: prev.elements
      .filter((el) => !idsToDelete.has(el.id))
      .map((el) => {
        if (el.type !== "arrow") return el;
        const startDetached =
          el.startBinding && idsToDelete.has(el.startBinding.elementId);
        const endDetached =
          el.endBinding && idsToDelete.has(el.endBinding.elementId);
        if (!startDetached && !endDetached) return el;
        const resolved = resolveArrowEndpoints(el, prev.elements);
        return {
          ...el,
          start: resolved.start,
          end: resolved.end,
          startBinding: startDetached ? null : el.startBinding,
          endBinding: endDetached ? null : el.endBinding,
        };
      }),
  };
}

const TOOL_ITEMS: { id: WhiteboardTool; label: string; shortcut: string }[] = [
  { id: "select", label: "Select", shortcut: "V" },
  { id: "pan", label: "Pan", shortcut: "H" },
  { id: "rectangle", label: "Rect", shortcut: "R" },
  { id: "diamond", label: "Diamond", shortcut: "D" },
  { id: "ellipse", label: "Ellipse", shortcut: "O" },
  { id: "arrow", label: "Arrow", shortcut: "A" },
  { id: "line", label: "Line", shortcut: "L" },
  { id: "freehand", label: "Draw", shortcut: "P" },
  { id: "eraser", label: "Eraser", shortcut: "E" },
  { id: "text", label: "Text", shortcut: "T" },
  { id: "frame", label: "Frame", shortcut: "F" },
  { id: "laser", label: "Laser", shortcut: "K" },
];

const STROKE_PALETTE: { id: ElementStrokeColor; label: string; bg: string }[] = [
  { id: "ink", label: "Charcoal", bg: "bg-[#1B1A17]" },
  { id: "cobalt", label: "Cobalt", bg: "bg-[#1B4DFF]" },
  { id: "emerald", label: "Emerald", bg: "bg-[#0F766E]" },
  { id: "amber", label: "Amber", bg: "bg-[#D97706]" },
  { id: "coral", label: "Coral", bg: "bg-[#DC2626]" },
  { id: "muted", label: "Muted", bg: "bg-[#7E786C]" },
];

const FILL_PALETTE: {
  id:
    | "sheet"
    | "paper"
    | "cobalt-tint"
    | "emerald-tint"
    | "amber-tint"
    | "coral-tint"
    | "none";
  label: string;
  bg: string;
}[] = [
  { id: "sheet", label: "Sheet", bg: "bg-[#FCFBF8]" },
  { id: "paper", label: "Paper", bg: "bg-[#F7F4EE]" },
  { id: "cobalt-tint", label: "Cobalt tint", bg: "bg-[#EEF3FF]" },
  { id: "emerald-tint", label: "Emerald tint", bg: "bg-[#ECFDF5]" },
  { id: "amber-tint", label: "Amber tint", bg: "bg-[#FFFBEB]" },
  { id: "coral-tint", label: "Coral tint", bg: "bg-[#FEF2F2]" },
  { id: "none", label: "Transparent", bg: "bg-transparent" },
];

function ToolIcon({ tool }: { tool: WhiteboardTool }) {
  switch (tool) {
    case "select":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M3.5 2.5L12.5 8L8 9.25L6.25 13.5L3.5 2.5Z" strokeLinejoin="round" />
        </svg>
      );
    case "pan":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M8 2.5V8M5.75 4V8.5M10.25 4V8.5M12.5 6.25V9.5C12.5 11.7 10.7 13.5 8.5 13.5H7.25C5.45 13.5 4 12.05 4 10.25V7.25" />
        </svg>
      );
    case "rectangle":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-3.5 w-3.5" aria-hidden="true">
          <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" />
        </svg>
      );
    case "diamond":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <polygon points="8,2 14,8 8,14 2,8" />
        </svg>
      );
    case "ellipse":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className="h-3.5 w-3.5" aria-hidden="true">
          <ellipse cx="8" cy="8" rx="5.5" ry="4.25" />
        </svg>
      );
    case "arrow":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M3 13L13 3M7.5 3H13V8.5" />
        </svg>
      );
    case "line":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M3 13L13 3" />
        </svg>
      );
    case "freehand":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M2.5 12.25C4.5 9 6 6.25 7.5 8.25C9 10.25 10.75 4.25 13.5 3.75" />
        </svg>
      );
    case "eraser":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M9.6 3.1L13.4 6.9C13.8 7.3 13.8 7.95 13.4 8.35L8.65 13.1H5.1L2.6 10.6C2.2 10.2 2.2 9.55 2.6 9.15L8.15 3.1C8.55 2.7 9.2 2.7 9.6 3.1Z" />
          <path d="M6.2 5.4L10.9 10.1" />
          <path d="M8.65 13.1H13.5" />
        </svg>
      );
    case "text":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M3.5 3.5H12.5M8 3.5V13M6 13H10" />
        </svg>
      );
    case "laser":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="h-3.5 w-3.5" aria-hidden="true">
          <circle cx="8" cy="8" r="2" fill="currentColor" />
          <path d="M8 2V4.5M8 11.5V14M2 8H4.5M11.5 8H14M3.8 3.8L5.5 5.5M10.5 10.5L12.2 12.2M12.2 3.8L10.5 5.5M5.5 10.5L3.8 12.2" />
        </svg>
      );
    case "frame":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.5 2" className="h-3.5 w-3.5" aria-hidden="true">
          <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
        </svg>
      );
  }
}

interface WhiteboardEditorProps {
  boardId: string;
  storageMode?: "local" | "cloud";
  initialOpenPublish?: boolean;
  initialOpenMermaid?: boolean;
}

export function WhiteboardEditor({
  boardId,
  storageMode = "local",
  initialOpenPublish = false,
  initialOpenMermaid = false,
}: WhiteboardEditorProps) {
  const router = useRouter();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const idPrefix = useWhiteboardIdPrefix();

  const {
    board,
    canUndo,
    canRedo,
    commit,
    commitWithBase,
    setLive,
    undo,
    redo,
    reset,
  } = useWhiteboardHistory(EMPTY_BOARD);

  const [isHydrated, setIsHydrated] = useState(false);
  const [boardMissing, setBoardMissing] = useState(false);
  const [boardLoadError, setBoardLoadError] = useState<string | null>(null);
  const [boardTitle, setBoardTitle] = useState("Untitled Board");
  const boardCreatedAtRef = useRef<string>(new Date().toISOString());

  const [isSignedIn, setIsSignedIn] = useState(storageMode === "cloud");
  const [authConfigured, setAuthConfigured] = useState(storageMode === "cloud");
  const [cloudRevision, setCloudRevision] = useState<number>(1);
  const [cloudAccessRole, setCloudAccessRole] = useState<"owner" | "editor" | "viewer">("owner");
  const [publicSlug, setPublicSlug] = useState<string | null>(null);
  const [publishedRevision, setPublishedRevision] = useState<number | null>(null);
  const [cloudSaveStatus, setCloudSaveStatus] = useState<CloudSaveStatus>("saved");
  const [cloudSaveError, setCloudSaveError] = useState<string | null>(null);
  const [conflictInfo, setConflictInfo] = useState<{
    serverRevision: number;
    serverUpdatedAt: string;
  } | null>(null);
  const [savingConflictCopy, setSavingConflictCopy] = useState(false);

  const cloudRevisionRef = useRef<number>(1);
  const lastSavedSignatureRef = useRef<string>("");
  const boardTitleRef = useRef<string>(boardTitle);
  const isSavingCloudRef = useRef<boolean>(false);
  const cloudSaveQueuedRef = useRef<boolean>(false);
  const flushCloudSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const [tool, setTool] = useState<WhiteboardTool>("select");
  const [activeColor, setActiveColor] = useState<ElementStrokeColor>("ink");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [snapTargetId, setSnapTargetId] = useState<string | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
  const [draftFrameRect, setDraftFrameRect] = useState<Rect | null>(null);
  const [eraserTrail, setEraserTrail] = useState<Point[]>([]);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [guidedOpen, setGuidedOpen] = useState(true);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewStepIndex, setPreviewStepIndex] = useState(0);
  const [activeAuthorStepId, setActiveAuthorStepId] = useState<string | null>(null);
  const [pendingStepDraft, setPendingStepDraft] = useState<{
    focus: Rect;
    title: string;
    caption: string;
  } | null>(null);
  const [reframingStepId, setReframingStepId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(initialOpenPublish);
  const [insertMenuPos, setInsertMenuPos] = useState<{
    top: number;
    right: number;
  } | null>(null);
  const [mermaidOpen, setMermaidOpen] = useState(initialOpenMermaid);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [toolLocked, setToolLocked] = useState(false);
  const [darkCanvas, setDarkCanvas] = useState(false);
  const [laserTrail, setLaserTrail] = useState<{ x: number; y: number; t: number }[]>([]);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const isDark = readStoredDarkTheme();
      if (isDark) {
        setDarkCanvas(true);
        document.documentElement.dataset.theme = "dark";
      }
    });
    function onThemeChange(e: Event) {
      const custom = e as CustomEvent<{ dark?: boolean }>;
      if (typeof custom.detail?.dark === "boolean") {
        setDarkCanvas(custom.detail.dark);
      }
    }
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  const toggleDarkCanvas = useCallback(() => {
    setDarkCanvas((prev) => {
      const next = !prev;
      applyTheme(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (laserTrail.length === 0) return;
    let rafId = 0;
    function prune() {
      const cutoff = performance.now() - 850;
      setLaserTrail((prev) => {
        const next = prev.filter((p) => p.t >= cutoff);
        return next.length === prev.length ? prev : next;
      });
      rafId = window.requestAnimationFrame(prune);
    }
    rafId = window.requestAnimationFrame(prune);
    return () => window.cancelAnimationFrame(rafId);
  }, [laserTrail.length]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [guidedFrameMode, setGuidedFrameMode] = useState(false);
  const [copiedStyle, setCopiedStyle] = useState<CopiedElementStyle | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [stencilsOpen, setStencilsOpen] = useState(false);
  const [stencilsPinned, setStencilsPinned] = useState(false);
  const [backgroundMenuOpen, setBackgroundMenuOpen] = useState(false);
  const [clearBoardConfirmOpen, setClearBoardConfirmOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [checkpointsOpen, setCheckpointsOpen] = useState(false);
  const [commentThreads, setCommentThreads] = useState<BoardCommentThread[]>([]);
  const [commentsBusy, setCommentsBusy] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentTargetOverride, setCommentTargetOverride] = useState<{
    targetType: CommentTargetType;
    targetId: string;
    label: string;
  } | null>(null);
  const [checkpoints, setCheckpoints] = useState<BoardCheckpoint[]>([]);
  const [checkpointsBusy, setCheckpointsBusy] = useState(false);
  const [checkpointsError, setCheckpointsError] = useState<string | null>(null);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findMatchIdx, setFindMatchIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1200, height: 760 });
  const [camera, setCamera] = useState<Camera>({ x: 80, y: 60, zoom: 1 });
  const cameraRef = useRef<Camera>(camera);
  const cameraAnimRef = useRef<{ stop: () => void } | null>(null);

  const boardRef = useRef<BoardState>(board);
  const interactionRef = useRef<InteractionState>({ kind: "none" });
  const editBaseRef = useRef<BoardState | null>(null);
  const activePointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStartRef = useRef<{
    distance: number;
    midpoint: Point;
    startCamera: Camera;
  } | null>(null);

  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  useEffect(() => {
    boardTitleRef.current = boardTitle;
  }, [boardTitle]);

  useEffect(() => {
    cloudRevisionRef.current = cloudRevision;
  }, [cloudRevision]);

  useEffect(() => {
    if (storageMode !== "local") return;
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { configured?: boolean; user?: { id: string } | null }) => {
        if (!active) return;
        setAuthConfigured(Boolean(data.configured));
        setIsSignedIn(Boolean(data.user));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [storageMode]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  useEffect(() => {
    if (!isHydrated) return;
    const el = canvasRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setViewport({ width: r.width, height: r.height });
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isHydrated]);

  useEffect(() => {
    // Read the persisted dock preference after hydration to keep SSR markup stable.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStencilsPinned(window.localStorage.getItem("ss_wb_stencils_pinned_v1") === "1");
  }, []);

  const handlePinStencils = useCallback((pinned: boolean) => {
    setStencilsPinned(pinned);
    try {
      window.localStorage.setItem("ss_wb_stencils_pinned_v1", pinned ? "1" : "0");
    } catch {
      // Pinning remains active for this editor session if storage is unavailable.
    }
  }, []);

  const animateCameraTo = useCallback(
    (target: Camera, immediate = false) => {
      cameraAnimRef.current?.stop();
      if (immediate || prefersReducedMotion) {
        cameraRef.current = target;
        setCamera(target);
        return;
      }

      const from = cameraRef.current;
      const controls = animate(0, 1, {
        duration: 0.48,
        ease: [0.22, 1, 0.36, 1],
        onUpdate: (t) => {
          const next: Camera = {
            x: from.x + (target.x - from.x) * t,
            y: from.y + (target.y - from.y) * t,
            zoom: from.zoom + (target.zoom - from.zoom) * t,
          };
          cameraRef.current = next;
          setCamera(next);
        },
      });
      cameraAnimRef.current = controls;
    },
    [prefersReducedMotion]
  );

  const fitRectToView = useCallback(
    (rect: Rect, immediate = false, padding = 68) => {
      const el = canvasRef.current;
      const w = el ? el.clientWidth : viewport.width;
      const h = el ? el.clientHeight : viewport.height;
      const next = computeCameraForRect(rect, w, h, padding, 1.75, 0.25);
      animateCameraTo(next, immediate);
    },
    [animateCameraTo, viewport.width, viewport.height]
  );

  const handleFitToContent = useCallback(() => {
    const bounds = getSelectionBounds(boardRef.current.elements);
    if (!bounds) {
      animateCameraTo({ x: 80, y: 60, zoom: 1 });
      return;
    }
    fitRectToView(bounds, false, 72);
  }, [animateCameraTo, fitRectToView]);

  const makeSignature = useCallback(
    (title: string, state: BoardState) =>
      JSON.stringify({
        title: title.trim() || "Untitled Board",
        canvasBackground: state.canvasBackground,
        elements: state.elements,
        steps: state.steps,
      }),
    []
  );

  useEffect(() => {
    let cancelled = false;

    if (storageMode === "local") {
      const frame = window.requestAnimationFrame(() => {
        if (cancelled) return;
        if (window.innerWidth < 900) {
          setGuidedOpen(false);
        }
        migrateLegacyBoardIfNeeded();
        const record = getBoard(boardId);
        if (!record) {
          setBoardMissing(true);
          setIsHydrated(true);
          return;
        }

        setBoardMissing(false);
        setBoardTitle(record.title);
        boardCreatedAtRef.current = record.createdAt;
        reset({ canvasBackground: record.canvasBackground ?? "paper", elements: record.elements, steps: record.steps });

        if (record.elements.length > 0) {
          const bounds = getSelectionBounds(record.elements);
          if (bounds) {
            window.requestAnimationFrame(() => fitRectToView(bounds, true, 72));
          }
        }
        setIsHydrated(true);
      });
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
      };
    }

    async function loadCloudBoard() {
      if (typeof window !== "undefined" && window.innerWidth < 900) {
        setGuidedOpen(false);
      }
      try {
        const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
          cache: "no-store",
        });
        if (cancelled) return;

        if (res.status === 401) {
          router.replace(
            `/auth/sign-in?next=${encodeURIComponent(`/editor/cloud/${boardId}`)}`
          );
          return;
        }
        if (res.status === 404) {
          setBoardMissing(true);
          setIsHydrated(true);
          return;
        }
        if (!res.ok) {
          const payload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          setBoardLoadError(payload?.error || "Could not load this cloud board.");
          setIsHydrated(true);
          return;
        }

        const { board: cloud } = (await res.json()) as {
          board: CloudBoardRecord;
        };
        if (cancelled) return;

        setBoardMissing(false);
        setBoardLoadError(null);
        setCloudRevision(cloud.revision);
        cloudRevisionRef.current = cloud.revision;
        setCloudAccessRole(cloud.accessRole ?? "owner");
        setPublicSlug(cloud.publicSlug);
        setPublishedRevision(cloud.publishedRevision);
        boardCreatedAtRef.current = cloud.createdAt;
        lastSavedSignatureRef.current = makeSignature(cloud.title, {
          canvasBackground: cloud.canvasBackground ?? "paper",
          elements: cloud.elements,
          steps: cloud.steps,
        });

        const pending = readPendingCloudEdit(boardId);
        if (pending) {
          setBoardTitle(pending.title);
          reset({ canvasBackground: pending.canvasBackground ?? cloud.canvasBackground ?? "paper", elements: pending.elements, steps: pending.steps });
          if (pending.baseRevision !== cloud.revision) {
            setConflictInfo({
              serverRevision: cloud.revision,
              serverUpdatedAt: cloud.updatedAt,
            });
            setCloudSaveStatus("conflict");
          } else {
            setCloudSaveStatus("failed");
            setCloudSaveError(
              "Recovered unsaved edits from this device. Click Retry to save to the cloud."
            );
          }
          const bounds = getSelectionBounds(pending.elements);
          if (bounds) {
            window.requestAnimationFrame(() => fitRectToView(bounds, true, 72));
          }
        } else {
          setBoardTitle(cloud.title);
          reset({ canvasBackground: cloud.canvasBackground ?? "paper", elements: cloud.elements, steps: cloud.steps });
          setCloudSaveStatus("saved");
          const bounds = getSelectionBounds(cloud.elements);
          if (bounds) {
            window.requestAnimationFrame(() => fitRectToView(bounds, true, 72));
          }
        }

        setIsHydrated(true);
      } catch {
        if (!cancelled) {
          setBoardLoadError("Network error while loading this cloud board.");
          setIsHydrated(true);
        }
      }
    }

    loadCloudBoard();
    return () => {
      cancelled = true;
    };
  }, [boardId, storageMode, reset, fitRectToView, makeSignature, router]);

  useEffect(() => {
    if (storageMode !== "cloud" || !isHydrated || boardMissing) return;
    let active = true;

    const pollCollaboratorUpdates = async () => {
      if (
        !active ||
        document.hidden ||
        isSavingCloudRef.current ||
        interactionRef.current.kind !== "none" ||
        inlineEditId !== null
      ) {
        return;
      }

      const currentSig = makeSignature(
        boardTitleRef.current.trim() || "Untitled Board",
        boardRef.current
      );
      if (currentSig !== lastSavedSignatureRef.current) return;

      try {
        const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
          cache: "no-store",
        });
        if (!res.ok || !active) return;
        const { board: latest } = (await res.json()) as {
          board: CloudBoardRecord;
        };
        if (!active || latest.revision <= cloudRevisionRef.current) return;

        cloudRevisionRef.current = latest.revision;
        setCloudRevision(latest.revision);
        setPublicSlug(latest.publicSlug);
        setPublishedRevision(latest.publishedRevision);
        setBoardTitle(latest.title);
        reset({ canvasBackground: latest.canvasBackground ?? "paper", elements: latest.elements, steps: latest.steps });
        lastSavedSignatureRef.current = makeSignature(latest.title, {
          canvasBackground: latest.canvasBackground ?? "paper",
          elements: latest.elements,
          steps: latest.steps,
        });
        setToastMessage("Synced collaborator update");
      } catch {}
    };

    const timer = window.setInterval(() => {
      void pollCollaboratorUpdates();
    }, 4000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [
    boardId,
    storageMode,
    isHydrated,
    boardMissing,
    inlineEditId,
    makeSignature,
    reset,
  ]);

  const flushCloudSave = useCallback(async (): Promise<boolean> => {
    if (storageMode !== "cloud" || !isHydrated || boardMissing) return true;
    if (cloudAccessRole === "viewer") return true;
    if (conflictInfo) return false;

    const currentTitle = boardTitleRef.current.trim() || "Untitled Board";
    const currentBoard = boardRef.current;
    const sig = makeSignature(currentTitle, currentBoard);

    if (isSavingCloudRef.current) {
      cloudSaveQueuedRef.current = true;
      return false;
    }
    if (sig === lastSavedSignatureRef.current) {
      clearPendingCloudEdit(boardId);
      setCloudSaveStatus("saved");
      return true;
    }
    isSavingCloudRef.current = true;
    setCloudSaveStatus("saving");
    setCloudSaveError(null);
    let saveSucceeded = false;

    writePendingCloudEdit({
      boardId,
      baseRevision: cloudRevisionRef.current,
      title: currentTitle,
      canvasBackground: currentBoard.canvasBackground,
      elements: currentBoard.elements,
      steps: currentBoard.steps,
      savedAt: new Date().toISOString(),
    });

    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedRevision: cloudRevisionRef.current,
          title: currentTitle,
          canvasBackground: currentBoard.canvasBackground,
          elements: currentBoard.elements,
          steps: currentBoard.steps,
        }),
      });

      if (res.status === 409) {
        const data = (await res.json().catch(() => ({}))) as {
          serverRevision?: number;
          serverUpdatedAt?: string;
        };
        setConflictInfo({
          serverRevision: data.serverRevision ?? cloudRevisionRef.current + 1,
          serverUpdatedAt: data.serverUpdatedAt ?? new Date().toISOString(),
        });
        cloudSaveQueuedRef.current = false;
        setCloudSaveStatus("conflict");
        return false;
      }

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setCloudSaveStatus("failed");
        setCloudSaveError(data.error || "Could not save changes to the cloud.");
        return false;
      }

      const updated = (await res.json()) as {
        revision: number;
        publicSlug: string | null;
        publishedRevision: number | null;
      };
      cloudRevisionRef.current = updated.revision;
      setCloudRevision(updated.revision);
      setPublicSlug(updated.publicSlug);
      setPublishedRevision(updated.publishedRevision);
      lastSavedSignatureRef.current = sig;
      saveSucceeded = true;

      const latestSig = makeSignature(boardTitleRef.current, boardRef.current);
      if (latestSig === sig) {
        clearPendingCloudEdit(boardId);
        setCloudSaveStatus("saved");
      } else {
        cloudSaveQueuedRef.current = true;
      }
      return true;
    } catch {
      setCloudSaveStatus("failed");
      setCloudSaveError("Network error. Your edits are kept on this device.");
      return false;
    } finally {
      isSavingCloudRef.current = false;
      const shouldFlushQueuedSave = saveSucceeded && cloudSaveQueuedRef.current;
      cloudSaveQueuedRef.current = false;
      if (shouldFlushQueuedSave) {
        window.setTimeout(() => {
          void flushCloudSaveRef.current?.();
        }, 0);
      }
    }
  }, [
    storageMode,
    isHydrated,
    boardMissing,
    cloudAccessRole,
    conflictInfo,
    boardId,
    makeSignature,
  ]);

  useEffect(() => {
    flushCloudSaveRef.current = flushCloudSave;
  }, [flushCloudSave]);

  useEffect(() => {
    if (!isHydrated || boardMissing || boardLoadError) return;

    if (storageMode === "local") {
      saveBoard({
        version: 1,
        id: boardId,
        title: boardTitle.trim() || "Untitled Board",
        canvasBackground: board.canvasBackground,
        elements: board.elements,
        steps: board.steps,
        createdAt: boardCreatedAtRef.current,
        updatedAt: new Date().toISOString(),
      });
      return;
    }

    if (conflictInfo) return;

    const sig = makeSignature(boardTitle, board);
    if (sig === lastSavedSignatureRef.current) return;

    writePendingCloudEdit({
      boardId,
      baseRevision: cloudRevisionRef.current,
      title: boardTitle.trim() || "Untitled Board",
      canvasBackground: board.canvasBackground,
      elements: board.elements,
      steps: board.steps,
      savedAt: new Date().toISOString(),
    });

    const timer = window.setTimeout(() => {
      void flushCloudSave();
    }, 850);

    return () => window.clearTimeout(timer);
  }, [
    storageMode,
    boardId,
    boardTitle,
    board,
    isHydrated,
    boardMissing,
    boardLoadError,
    conflictInfo,
    makeSignature,
    flushCloudSave,
  ]);

  const handleSaveConflictAsCopy = useCallback(async () => {
    setSavingConflictCopy(true);
    try {
      const copyTitle = `${boardTitleRef.current.trim() || "Untitled Board"} (My edits)`;
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: copyTitle,
          canvasBackground: boardRef.current.canvasBackground,
          elements: boardRef.current.elements,
          steps: boardRef.current.steps,
        }),
      });
      if (!res.ok) {
        setCloudSaveError("Could not save a copy right now. Please try again.");
        return;
      }
      const { board: created } = (await res.json()) as {
        board: CloudBoardRecord;
      };
      clearPendingCloudEdit(boardId);
      router.push(`/editor/cloud/${created.id}`);
    } catch {
      setCloudSaveError("Network error while saving your copy.");
    } finally {
      setSavingConflictCopy(false);
    }
  }, [boardId, router]);

  const handleReloadLatestServerVersion = useCallback(async () => {
    clearPendingCloudEdit(boardId);
    setConflictInfo(null);
    setCloudSaveError(null);
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const { board: cloud } = (await res.json()) as { board: CloudBoardRecord };
      cloudRevisionRef.current = cloud.revision;
      setCloudRevision(cloud.revision);
      setPublicSlug(cloud.publicSlug);
      setPublishedRevision(cloud.publishedRevision);
      setBoardTitle(cloud.title);
      reset({ canvasBackground: cloud.canvasBackground ?? "paper", elements: cloud.elements, steps: cloud.steps });
      lastSavedSignatureRef.current = makeSignature(cloud.title, {
        canvasBackground: cloud.canvasBackground ?? "paper",
        elements: cloud.elements,
        steps: cloud.steps,
      });
      setCloudSaveStatus("saved");
    } catch {
      setCloudSaveError("Could not reload latest board version.");
    }
  }, [boardId, reset, makeSignature]);

  const handlePublishCloudBoard = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const saved = await flushCloudSave();
    if (!saved) {
      return {
        ok: false,
        error: conflictInfo
          ? "Resolve the revision conflict before publishing."
          : "Save your latest draft changes before publishing.",
      };
    }

    try {
      const res = await fetch(
        `/api/boards/${encodeURIComponent(boardId)}/publish`,
        { method: "POST" }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          error: data.error || "Failed to publish snapshot.",
        };
      }
      const data = (await res.json()) as {
        publicSlug: string;
        publishedRevision: number;
      };
      setPublicSlug(data.publicSlug);
      setPublishedRevision(data.publishedRevision);
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while publishing." };
    }
  }, [boardId, flushCloudSave, conflictInfo]);

  const handleUnpublishCloudBoard = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    try {
      const res = await fetch(
        `/api/boards/${encodeURIComponent(boardId)}/publish`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          error: data.error || "Failed to unpublish board.",
        };
      }
      setPublishedRevision(null);
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while unpublishing." };
    }
  }, [boardId]);

  const handlePrepareGuestPublish = useCallback(() => {
    if (storageMode !== "local") return;
    saveBoard({
      version: 1,
      id: boardId,
      title: boardTitleRef.current.trim() || "Untitled Board",
      canvasBackground: boardRef.current.canvasBackground,
      elements: boardRef.current.elements,
      steps: boardRef.current.steps,
      createdAt: boardCreatedAtRef.current,
      updatedAt: new Date().toISOString(),
    });
  }, [storageMode, boardId]);

  const handleImportLocalAndPublish = useCallback(async () => {
    if (storageMode !== "local") return;
    handlePrepareGuestPublish();
    const res = await fetch("/api/boards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: boardTitleRef.current.trim() || "Untitled Board",
        canvasBackground: boardRef.current.canvasBackground,
        elements: boardRef.current.elements,
        steps: boardRef.current.steps,
        sourceLocalId: boardId,
      }),
    });
    if (!res.ok) throw new Error("Import failed");
    const { board: cloud } = (await res.json()) as { board: CloudBoardRecord };
    router.push(`/editor/cloud/${cloud.id}?openPublish=1`);
  }, [storageMode, boardId, handlePrepareGuestPublish, router]);

  const screenToWorld = useCallback((clientX: number, clientY: number): Point => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const cam = cameraRef.current;
    if (!rect) return { x: clientX, y: clientY };
    return {
      x: (clientX - rect.left - cam.x) / cam.zoom,
      y: (clientY - rect.top - cam.y) / cam.zoom,
    };
  }, []);

  const handleZoomBy = useCallback(
    (factor: number) => {
      const cam = cameraRef.current;
      const nextZoom = Math.min(2.6, Math.max(0.25, cam.zoom * factor));
      const cx = viewport.width / 2;
      const cy = viewport.height / 2;
      const worldX = (cx - cam.x) / cam.zoom;
      const worldY = (cy - cam.y) / cam.zoom;
      animateCameraTo({
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
        zoom: nextZoom,
      });
    },
    [animateCameraTo, viewport.width, viewport.height]
  );

  const handleWheel = useCallback(
    (event: ReactWheelEvent<SVGSVGElement>) => {
      if (isPreviewing) return;
      cameraAnimRef.current?.stop();

      const cam = cameraRef.current;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;
        const mouseX = event.clientX - rect.left;
        const mouseY = event.clientY - rect.top;
        const zoomFactor = Math.exp(-event.deltaY * 0.0025);
        const nextZoom = Math.min(2.6, Math.max(0.25, cam.zoom * zoomFactor));
        const worldX = (mouseX - cam.x) / cam.zoom;
        const worldY = (mouseY - cam.y) / cam.zoom;
        const next: Camera = {
          x: mouseX - worldX * nextZoom,
          y: mouseY - worldY * nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = next;
        setCamera(next);
      } else {
        const next: Camera = {
          x: cam.x - event.deltaX,
          y: cam.y - event.deltaY,
          zoom: cam.zoom,
        };
        cameraRef.current = next;
        setCamera(next);
      }
    },
    [isPreviewing]
  );

  const deleteSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const idsToDelete = new Set(selectedIds);

    commit((prev) => ({
      ...prev,
      elements: prev.elements
        .filter((el) => !idsToDelete.has(el.id))
        .map((el) => {
          if (el.type !== "arrow") return el;
          const startDetached =
            el.startBinding && idsToDelete.has(el.startBinding.elementId);
          const endDetached =
            el.endBinding && idsToDelete.has(el.endBinding.elementId);
          if (!startDetached && !endDetached) return el;
          const resolved = resolveArrowEndpoints(el, prev.elements);
          return {
            ...el,
            start: resolved.start,
            end: resolved.end,
            startBinding: startDetached ? null : el.startBinding,
            endBinding: endDetached ? null : el.endBinding,
          };
        }),
    }));
    setSelectedIds(new Set());
  }, [selectedIds, commit]);

  const computeFocusFromSelectionOrView = useCallback(
    (explicitFocus?: Rect): Rect => {
      if (explicitFocus && explicitFocus.width > 16 && explicitFocus.height > 16) {
        return { ...explicitFocus };
      }
      if (draftFrameRect && draftFrameRect.width > 16 && draftFrameRect.height > 16) {
        return { ...draftFrameRect };
      }
      if (selectedIds.size > 0) {
        const chosen = boardRef.current.elements.filter((el) =>
          selectedIds.has(el.id)
        );
        const bounds = getSelectionBounds(chosen, boardRef.current.elements);
        if (bounds) {
          return {
            x: bounds.x - 28,
            y: bounds.y - 28,
            width: bounds.width + 56,
            height: bounds.height + 56,
          };
        }
      }
      const cam = cameraRef.current;
      const pad = 44;
      return {
        x: (pad - cam.x) / cam.zoom,
        y: (pad - cam.y) / cam.zoom,
        width: Math.max((viewport.width - pad * 2) / cam.zoom, 200),
        height: Math.max((viewport.height - pad * 2) / cam.zoom, 160),
      };
    },
    [draftFrameRect, selectedIds, viewport.width, viewport.height]
  );

  const openStepDraft = useCallback(
    (explicitFocus?: Rect) => {
      const focus = computeFocusFromSelectionOrView(explicitFocus);
      const nextStepNumber = boardRef.current.steps.length + 1;
      setPendingStepDraft({
        focus,
        title: `Step ${nextStepNumber}`,
        caption: "",
      });
      setReframingStepId(null);
      setActiveAuthorStepId(null);
      setDraftFrameRect(null);
      setGuidedOpen(true);
      setTool("select");
      fitRectToView(focus, false, 72);
    },
    [computeFocusFromSelectionOrView, fitRectToView]
  );

  const savePendingStepDraft = useCallback(() => {
    if (!pendingStepDraft) return;
    const newStep: GuidedStep = {
      id: createId("step"),
      title: pendingStepDraft.title.trim() || `Step ${boardRef.current.steps.length + 1}`,
      caption: pendingStepDraft.caption.trim(),
      focus: pendingStepDraft.focus,
    };
    commit((prev) => ({
      ...prev,
      steps: [...prev.steps, newStep],
    }));
    setPendingStepDraft(null);
    setActiveAuthorStepId(newStep.id);
  }, [commit, pendingStepDraft]);

  const applyReframeToStep = useCallback(
    (stepId: string, explicitFocus?: Rect) => {
      const focus = computeFocusFromSelectionOrView(explicitFocus);
      commit((prev) => ({
        ...prev,
        steps: prev.steps.map((s) =>
          s.id === stepId ? { ...s, focus } : s
        ),
      }));
      setReframingStepId(null);
      setDraftFrameRect(null);
      setActiveAuthorStepId(stepId);
      setTool("select");
      fitRectToView(focus, false, 72);
    },
    [commit, computeFocusFromSelectionOrView, fitRectToView]
  );

  const startReframingStep = useCallback((step: GuidedStep) => {
    setPendingStepDraft(null);
    setReframingStepId(step.id);
    setActiveAuthorStepId(step.id);
    setTool("frame");
  }, []);

  const moveStep = useCallback(
    (index: number, direction: -1 | 1) => {
      const target = index + direction;
      if (target < 0 || target >= boardRef.current.steps.length) return;
      commit((prev) => {
        const copy = [...prev.steps];
        const [item] = copy.splice(index, 1);
        copy.splice(target, 0, item);
        return { ...prev, steps: copy };
      });
    },
    [commit]
  );

  const deleteStep = useCallback(
    (stepId: string) => {
      commit((prev) => ({
        ...prev,
        steps: prev.steps.filter((s) => s.id !== stepId),
      }));
      if (activeAuthorStepId === stepId) {
        setActiveAuthorStepId(null);
      }
    },
    [commit, activeAuthorStepId]
  );

  const startPreview = useCallback((startIndex = 0) => {
    const clamped =
      boardRef.current.steps.length > 0
        ? Math.max(0, Math.min(startIndex, boardRef.current.steps.length - 1))
        : 0;
    setSelectedIds(new Set());
    setDraftFrameRect(null);
    setPreviewStepIndex(clamped);
    setIsPreviewing(true);
  }, []);

  const exitPreview = useCallback(() => {
    setIsPreviewing(false);
  }, []);

  const handleLoadSampleBoard = useCallback(() => {
    const sample = createUserJourneySampleBoard();
    commit(() => ({ ...sample, canvasBackground: boardRef.current.canvasBackground }));
    setSelectedIds(new Set());
    setDraftFrameRect(null);
    setActiveAuthorStepId(sample.steps[0]?.id ?? null);
    setGuidedOpen(true);
    const bounds = getSelectionBounds(sample.elements);
    if (bounds) {
      window.requestAnimationFrame(() => fitRectToView(bounds, false, 64));
    }
  }, [commit, fitRectToView]);

  const handleClearBoard = useCallback(() => {
    commit((prev) => ({ ...prev, elements: [], steps: [] }));
    setSelectedIds(new Set());
    setDraftFrameRect(null);
    setActiveAuthorStepId(null);
    setIsPreviewing(false);
    setToastMessage("Board cleared · Cmd/Ctrl+Z to undo");
  }, [commit]);

  const handleSetCanvasBackground = useCallback((canvasBackground: CanvasBackground) => {
    commit((prev) => ({ ...prev, canvasBackground }));
    setBackgroundMenuOpen(false);
    setToastMessage("Canvas background updated");
  }, [commit]);

  const duplicateSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const expanded = expandSelectionWithGroups(boardRef.current.elements, selectedIds);
    const { nextElements, newSelectedIds } = duplicateElements(
      boardRef.current.elements,
      expanded
    );
    commit((prev) => ({ ...prev, elements: nextElements }));
    setSelectedIds(newSelectedIds);
    setToastMessage(
      newSelectedIds.size === 1
        ? "Duplicated object"
        : `Duplicated ${newSelectedIds.size} objects`
    );
  }, [selectedIds, commit]);

  const groupSelected = useCallback(() => {
    if (selectedIds.size < 2) return;
    const { nextElements, groupId } = groupElements(
      boardRef.current.elements,
      selectedIds
    );
    if (!groupId) return;
    commit((prev) => ({ ...prev, elements: nextElements }));
    setToastMessage(`Grouped ${selectedIds.size} objects`);
  }, [selectedIds, commit]);

  const reorderSelected = useCallback(
    (dir: "back" | "backward" | "forward" | "front") => {
      if (selectedIds.size === 0) return;
      const expanded = expandSelectionWithGroups(
        boardRef.current.elements,
        selectedIds
      );
      const nextElements = reorderElements(
        boardRef.current.elements,
        expanded,
        dir
      );
      commit((prev) => ({ ...prev, elements: nextElements }));
    },
    [selectedIds, commit]
  );

  const ungroupSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const nextElements = ungroupElements(boardRef.current.elements, selectedIds);
    commit((prev) => ({ ...prev, elements: nextElements }));
    setToastMessage("Ungrouped selection");
  }, [selectedIds, commit]);

  const handleInsertMermaidElements = useCallback(
    (imported: WhiteboardElement[]) => {
      if (imported.length === 0) return;
      commit((prev) => ({
        ...prev,
        elements: [...prev.elements, ...imported],
      }));
      const importedIds = new Set(imported.map((el) => el.id));
      setSelectedIds(importedIds);
      setTool("select");
      setActiveAuthorStepId(null);
      const bounds = getSelectionBounds(imported, imported);
      if (bounds && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const targetCam = computeCameraForRect(
            bounds,
            rect.width,
            rect.height,
            72
          );
          setCamera(targetCam);
        }
      }
      setToastMessage(`Inserted ${imported.length} elements from Mermaid`);
    },
    [commit]
  );

  const insertImageFromFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => {
        const rawUrl = typeof reader.result === "string" ? reader.result : null;
        if (!rawUrl) return;
        const img = new Image();
        img.onload = () => {
          const maxStore = 1200;
          const scaleStore = Math.min(
            1,
            maxStore / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
          );
          const sw = Math.max(1, Math.round(img.naturalWidth * scaleStore));
          const sh = Math.max(1, Math.round(img.naturalHeight * scaleStore));
          let finalSrc = rawUrl;
          try {
            const canvas = document.createElement("canvas");
            canvas.width = sw;
            canvas.height = sh;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0, sw, sh);
              finalSrc = canvas.toDataURL("image/webp", 0.86);
            }
          } catch {
            finalSrc = rawUrl;
          }

          const maxDisplay = 420;
          const displayScale = Math.min(1, maxDisplay / Math.max(sw, sh));
          const w = Math.max(80, Math.round(sw * displayScale));
          const h = Math.max(60, Math.round(sh * displayScale));
          const cam = cameraRef.current;
          const rect = canvasRef.current?.getBoundingClientRect();
          const cx = rect ? (rect.width / 2 - cam.x) / cam.zoom : 320;
          const cy = rect ? (rect.height / 2 - cam.y) / cam.zoom : 200;
          const id = createId("img");
          const newImg: WhiteboardElement = {
            id,
            type: "image",
            x: Math.round(cx - w / 2),
            y: Math.round(cy - h / 2),
            width: w,
            height: h,
            src: finalSrc,
            alt: file.name || "Pasted image",
            stroke: "ink",
          };
          commit((prev) => ({
            ...prev,
            elements: [...prev.elements, newImg],
          }));
          setSelectedIds(new Set([id]));
          setTool("select");
          setToastMessage("Inserted image");
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    },
    [commit]
  );

  const copySelectedElements = useCallback(() => {
    const selected = boardRef.current.elements.filter((el) =>
      selectedIds.has(el.id)
    );
    if (selected.length === 0) return;
    try {
      window.localStorage.setItem(
        CLIPBOARD_STORAGE_KEY,
        JSON.stringify(selected)
      );
    } catch {}
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(`${CLIPBOARD_TEXT_PREFIX}${JSON.stringify(selected)}`)
        .catch(() => {});
    }
    setToastMessage(
      `Copied ${selected.length} ${selected.length === 1 ? "object" : "objects"}`
    );
  }, [selectedIds]);

  const pasteCopiedElements = useCallback(
    (rawText?: string) => {
      let parsed: WhiteboardElement[] | null = null;
      if (rawText && rawText.startsWith(CLIPBOARD_TEXT_PREFIX)) {
        try {
          const data = JSON.parse(rawText.slice(CLIPBOARD_TEXT_PREFIX.length));
          if (Array.isArray(data) && data.length > 0) {
            parsed = data as WhiteboardElement[];
          }
        } catch {}
      }
      if (!parsed) {
        try {
          const stored = window.localStorage.getItem(CLIPBOARD_STORAGE_KEY);
          if (stored) {
            const data = JSON.parse(stored);
            if (Array.isArray(data) && data.length > 0) {
              parsed = data as WhiteboardElement[];
            }
          }
        } catch {}
      }
      if (!parsed || parsed.length === 0) return false;
      const { pasted, newSelectedIds } = preparePastedElements(parsed, 28);
      if (pasted.length === 0) return false;
      commit((prev) => ({
        ...prev,
        elements: [...prev.elements, ...pasted],
      }));
      setSelectedIds(newSelectedIds);
      setTool("select");
      setToastMessage(
        `Pasted ${pasted.length} ${pasted.length === 1 ? "object" : "objects"}`
      );
      return true;
    },
    [commit]
  );

  const copySelectedStyle = useCallback(() => {
    const first = boardRef.current.elements.find((el) =>
      selectedIds.has(el.id)
    );
    if (!first) return;
    setCopiedStyle(extractElementStyle(first));
    setToastMessage("Copied style");
  }, [selectedIds]);

  const pasteSelectedStyle = useCallback(() => {
    if (!copiedStyle || selectedIds.size === 0) return;
    commit((prev) => ({
      ...prev,
      elements: prev.elements.map((el) =>
        selectedIds.has(el.id) ? applyElementStyle(el, copiedStyle) : el
      ),
    }));
    setToastMessage("Applied style");
  }, [copiedStyle, selectedIds, commit]);

  const alignSelected = useCallback(
    (kind: AlignmentKind) => {
      if (selectedIds.size < 2) return;
      commit((prev) => ({
        ...prev,
        elements: alignElements(prev.elements, selectedIds, kind),
      }));
    },
    [selectedIds, commit]
  );

  const distributeSelected = useCallback(
    (axis: "horizontal" | "vertical") => {
      if (selectedIds.size < 3) return;
      commit((prev) => ({
        ...prev,
        elements: distributeElements(prev.elements, selectedIds, axis),
      }));
    },
    [selectedIds, commit]
  );

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    return board.elements.filter((el) => {
      if (el.type === "text") return el.text.toLowerCase().includes(q);
      if (el.type === "frame") return el.name.toLowerCase().includes(q);
      if (
        el.type === "rectangle" ||
        el.type === "diamond" ||
        el.type === "ellipse" ||
        el.type === "arrow"
      ) {
        return (el.label ?? "").toLowerCase().includes(q);
      }
      return false;
    });
  }, [board.elements, findQuery]);

  const focusFoundMatch = useCallback(
    (index: number) => {
      if (findMatches.length === 0) return;
      const safeIdx =
        ((index % findMatches.length) + findMatches.length) % findMatches.length;
      setFindMatchIdx(safeIdx);
      const target = findMatches[safeIdx];
      setSelectedIds(new Set([target.id]));
      const b = getElementBounds(target, boardRef.current.elements);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        const nextCam = computeCameraForRect(b, rect.width, rect.height, 140, 1.4);
        cameraRef.current = nextCam;
        setCamera(nextCam);
      }
    },
    [findMatches]
  );

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      if (isPreviewing || shareOpen || mermaidOpen || commandOpen) return;
      if (isEditableTarget(event.target)) return;
      const items = event.clipboardData?.items;
      if (items) {
        for (const item of Array.from(items)) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              event.preventDefault();
              insertImageFromFile(file);
              return;
            }
          }
        }
      }
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (pasteCopiedElements(text)) {
        event.preventDefault();
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [
    isPreviewing,
    shareOpen,
    mermaidOpen,
    commandOpen,
    insertImageFromFile,
    pasteCopiedElements,
  ]);

  const handleUndo = useCallback(() => {
    setSelectedIds(new Set());
    setInlineEditId(null);
    setDraftFrameRect(null);
    undo();
  }, [undo]);

  const handleRedo = useCallback(() => {
    setSelectedIds(new Set());
    setInlineEditId(null);
    setDraftFrameRect(null);
    redo();
  }, [redo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !isEditableTarget(event.target)) {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (isPreviewing || shareOpen || mermaidOpen) {
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((v) => !v);
        return;
      }
      if (mod && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setFindOpen(true);
        window.requestAnimationFrame(() => findInputRef.current?.focus());
        return;
      }

      if (commandOpen || shortcutsOpen) {
        return;
      }

      if (isEditableTarget(event.target)) return;

      if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (mod && event.altKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        copySelectedStyle();
        return;
      }
      if (mod && event.altKey && event.key.toLowerCase() === "v") {
        event.preventDefault();
        pasteSelectedStyle();
        return;
      }
      if (mod && !event.altKey && event.key.toLowerCase() === "c") {
        if (selectedIds.size > 0) {
          event.preventDefault();
          copySelectedElements();
          return;
        }
      }
      if (mod && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
        return;
      }
      if (
        (mod && event.key.toLowerCase() === "z" && event.shiftKey) ||
        (mod && event.key.toLowerCase() === "y")
      ) {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (mod && event.key.toLowerCase() === "d") {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if (mod && event.key.toLowerCase() === "g" && !event.shiftKey) {
        event.preventDefault();
        groupSelected();
        return;
      }
      if (mod && event.key.toLowerCase() === "g" && event.shiftKey) {
        event.preventDefault();
        ungroupSelected();
        return;
      }

      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        deleteSelected();
        return;
      }

      if (event.key === "Escape") {
        setSelectedIds(new Set());
        setDraftFrameRect(null);
        setGuidedFrameMode(false);
        setInsertMenuPos(null);
        setFindOpen(false);
        setTool("select");
        return;
      }

      const key = event.key.toLowerCase();
      if (!mod) {
        if (key === "v") setTool("select");
        else if (key === "h") setTool("pan");
        else if (key === "r") setTool("rectangle");
        else if (key === "d") setTool("diamond");
        else if (key === "o") setTool("ellipse");
        else if (key === "a") setTool("arrow");
        else if (key === "l") setTool("line");
        else if (key === "p") setTool("freehand");
        else if (key === "e") setTool("eraser");
        else if (key === "t") setTool("text");
        else if (key === "f") {
          setGuidedFrameMode(false);
          setReframingStepId(null);
          setTool("frame");
        } else if (key === "k") setTool("laser");
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        setSpacePressed(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    isPreviewing,
    shareOpen,
    mermaidOpen,
    commandOpen,
    shortcutsOpen,
    selectedIds.size,
    copySelectedElements,
    copySelectedStyle,
    pasteSelectedStyle,
    handleUndo,
    handleRedo,
    deleteSelected,
    duplicateSelected,
    groupSelected,
    ungroupSelected,
  ]);

  const measureTextBox = useCallback(
    (text: string, fontSize: number, variant?: "sans" | "mono" | "note") => {
      const lines = (text || " ").split("\n");
      const longest = lines.reduce((m, l) => Math.max(m, l.length), 1);
      const charFactor = variant === "mono" ? 0.64 : 0.56;
      const width = Math.max(80, Math.round(longest * fontSize * charFactor + 20));
      const height = Math.max(
        Math.round(fontSize * 1.5),
        Math.round(lines.length * fontSize * 1.38 + 8)
      );
      return { width, height };
    },
    []
  );

  const finishInlineEdit = useCallback(() => {
    if (!inlineEditId) return;
    const targetId = inlineEditId;
    setInlineEditId(null);

    const current = boardRef.current;
    const el = current.elements.find((e) => e.id === targetId);
    const base = editBaseRef.current;
    editBaseRef.current = null;

    if (el && el.type === "text" && el.text.trim() === "") {
      if (base && !base.elements.some((b) => b.id === targetId)) {
        setLive(() => base);
      } else {
        commit((prev) => ({
          ...prev,
          elements: prev.elements.filter((item) => item.id !== targetId),
        }));
      }
      setSelectedIds(new Set());
      return;
    }

    if (base && JSON.stringify(base) !== JSON.stringify(current)) {
      commitWithBase(base, current);
    }
  }, [inlineEditId, setLive, commit, commitWithBase]);

  const startInlineTextAt = useCallback(
    (world: Point) => {
      const baseBoard = boardRef.current;
      const newText: WhiteboardElement = {
        id: createId("text"),
        type: "text",
        x: world.x,
        y: world.y - 10,
        width: 120,
        height: 28,
        text: "",
        fontSize: 16,
        variant: "sans",
        stroke: activeColor,
      };
      editBaseRef.current = baseBoard;
      setLive((prev) => ({
        ...prev,
        elements: [...prev.elements, newText],
      }));
      setSelectedIds(new Set([newText.id]));
      setInlineEditId(newText.id);
      setTool("select");
    },
    [activeColor, setLive]
  );

  const handleCanvasDoubleClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (isPreviewing) return;
      const world = screenToWorld(event.clientX, event.clientY);
      const hit = hitTestElement(
        world,
        boardRef.current.elements,
        cameraRef.current.zoom
      );

      if (hit && hit.type !== "freehand") {
        editBaseRef.current = boardRef.current;
        setSelectedIds(new Set([hit.id]));
        setInlineEditId(hit.id);
        return;
      }

      if (!hit && tool === "select") {
        startInlineTextAt(world);
      }
    },
    [isPreviewing, screenToWorld, tool, startInlineTextAt]
  );

  useEffect(() => {
    if (!inlineEditId) return;
    const frame = window.requestAnimationFrame(() => {
      const ta = inlineTextareaRef.current;
      if (ta) {
        ta.focus();
        const len = ta.value.length;
        ta.setSelectionRange(len, len);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [inlineEditId]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (isPreviewing) return;
      cameraAnimRef.current?.stop();

      const svg = event.currentTarget;
      svg.setPointerCapture(event.pointerId);

      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (activePointersRef.current.size === 2) {
        const prevInteraction = interactionRef.current;
        if (
          prevInteraction.kind === "draw-freehand" ||
          prevInteraction.kind === "draw-shape" ||
          prevInteraction.kind === "draw-arrow" ||
          prevInteraction.kind === "erase"
        ) {
          setLive(() => prevInteraction.baseBoard);
          setSelectedIds(new Set());
          setEraserTrail([]);
        } else if (prevInteraction.kind === "marquee") {
          setMarqueeRect(null);
        } else if (prevInteraction.kind === "frame") {
          setDraftFrameRect(null);
        }
        interactionRef.current = { kind: "none" };
        setSnapTargetId(null);
      setSnapGuides([]);

        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };
        pinchStartRef.current = {
          distance: Math.max(dist, 1),
          midpoint: mid,
          startCamera: { ...cameraRef.current },
        };
        return;
      }

      const world = screenToWorld(event.clientX, event.clientY);
      const effectiveTool: WhiteboardTool =
        event.button === 1 || spacePressed ? "pan" : tool;

      if (effectiveTool === "laser") {
        setLaserTrail([{ x: world.x, y: world.y, t: performance.now() }]);
        interactionRef.current = { kind: "laser" };
        return;
      }

      if (effectiveTool === "pan") {
        interactionRef.current = {
          kind: "pan",
          startClient: { x: event.clientX, y: event.clientY },
          startCamera: { ...cameraRef.current },
        };
        return;
      }

      if (effectiveTool === "frame") {
        setDraftFrameRect({ x: world.x, y: world.y, width: 0, height: 0 });
        interactionRef.current = { kind: "frame", startWorld: world };
        return;
      }

      if (effectiveTool === "text") {
        startInlineTextAt(world);
        return;
      }

      if (
        effectiveTool === "rectangle" ||
        effectiveTool === "diamond" ||
        effectiveTool === "ellipse"
      ) {
        const prefix =
          effectiveTool === "rectangle"
            ? "rect"
            : effectiveTool === "diamond"
              ? "diamond"
              : "ellipse";
        const id = createId(prefix);
        const baseBoard = boardRef.current;
        const newShape: WhiteboardElement =
          effectiveTool === "rectangle"
            ? {
                id,
                type: "rectangle",
                x: world.x,
                y: world.y,
                width: 1,
                height: 1,
                label: "",
                fill: "sheet",
                stroke: activeColor,
              }
            : effectiveTool === "diamond"
              ? {
                  id,
                  type: "diamond",
                  x: world.x,
                  y: world.y,
                  width: 1,
                  height: 1,
                  label: "",
                  fill: "sheet",
                  stroke: activeColor,
                }
              : {
                  id,
                  type: "ellipse",
                  x: world.x,
                  y: world.y,
                  width: 1,
                  height: 1,
                  label: "",
                  fill: "sheet",
                  stroke: activeColor,
                };

        setLive((prev) => ({
          ...prev,
          elements: [...prev.elements, newShape],
        }));
        setSelectedIds(new Set([id]));
        interactionRef.current = {
          kind: "draw-shape",
          shapeType: effectiveTool,
          elementId: id,
          startWorld: world,
          baseBoard,
        };
        return;
      }

      if (effectiveTool === "arrow" || effectiveTool === "line") {
        const id = createId(effectiveTool === "line" ? "line" : "arrow");
        const baseBoard = boardRef.current;
        const startShape = findShapeAtPoint(world, baseBoard.elements, 14);
        const newArrow: ArrowElement = {
          id,
          type: "arrow",
          start: world,
          end: world,
          startBinding: startShape
            ? { elementId: startShape.id, rx: 0.5, ry: 0.5 }
            : null,
          endBinding: null,
          label: "",
          noArrowhead: effectiveTool === "line" ? true : undefined,
          stroke: activeColor,
        };
        setSnapTargetId(startShape?.id ?? null);
        setLive((prev) => ({
          ...prev,
          elements: [...prev.elements, newArrow],
        }));
        setSelectedIds(new Set([id]));
        interactionRef.current = {
          kind: "draw-arrow",
          elementId: id,
          startWorld: world,
          baseBoard,
        };
        return;
      }

      if (effectiveTool === "eraser") {
        const baseBoard = boardRef.current;
        const erasedIds = new Set<string>();
        const hit = hitTestElement(
          world,
          baseBoard.elements,
          cameraRef.current.zoom
        );
        if (hit) {
          erasedIds.add(hit.id);
          setLive(() => eraseElementsFromBoard(baseBoard, erasedIds));
        }
        setSelectedIds(new Set());
        setEraserTrail([world]);
        interactionRef.current = {
          kind: "erase",
          baseBoard,
          erasedIds,
          trail: [world],
        };
        return;
      }

      if (effectiveTool === "freehand") {
        const id = createId("stroke");
        const baseBoard = boardRef.current;
        const newStroke: WhiteboardElement = {
          id,
          type: "freehand",
          points: [world],
          stroke: activeColor,
          strokeWidth: 2,
        };
        setLive((prev) => ({
          ...prev,
          elements: [...prev.elements, newStroke],
        }));
        setSelectedIds(new Set());
        interactionRef.current = {
          kind: "draw-freehand",
          elementId: id,
          baseBoard,
        };
        return;
      }

      const hit = hitTestElement(
        world,
        boardRef.current.elements,
        cameraRef.current.zoom
      );
      if (hit) {
        let nextSelected: Set<string>;
        if (event.shiftKey) {
          nextSelected = new Set(selectedIds);
          if (nextSelected.has(hit.id)) nextSelected.delete(hit.id);
          else nextSelected.add(hit.id);
          nextSelected = expandSelectionWithGroups(
            boardRef.current.elements,
            nextSelected
          );
        } else if (selectedIds.has(hit.id)) {
          nextSelected = expandSelectionWithGroups(
            boardRef.current.elements,
            new Set(selectedIds)
          );
        } else {
          nextSelected = expandSelectionWithGroups(
            boardRef.current.elements,
            new Set([hit.id])
          );
        }
        setSelectedIds(nextSelected);
        setActiveAuthorStepId(null);

        if (nextSelected.size > 0) {
          const moveIds = new Set(nextSelected);
          for (const el of boardRef.current.elements) {
            if (moveIds.has(el.id) && el.type === "frame") {
              for (const childId of getElementsInsideFrame(
                el,
                boardRef.current.elements
              )) {
                moveIds.add(childId);
              }
            }
          }
          interactionRef.current = {
            kind: "move",
            startWorld: world,
            baseBoard: boardRef.current,
            selectedIds: moveIds,
            moved: false,
          };
        }
      } else {
        if (!event.shiftKey) {
          setSelectedIds(new Set());
        }
        setActiveAuthorStepId(null);
        setMarqueeRect({ x: world.x, y: world.y, width: 0, height: 0 });
        interactionRef.current = { kind: "marquee", startWorld: world };
      }
    },
    [
      isPreviewing,
      screenToWorld,
      spacePressed,
      tool,
      activeColor,
      startInlineTextAt,
      setLive,
      selectedIds,
    ]
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (activePointersRef.current.has(event.pointerId)) {
        activePointersRef.current.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });
      }

      if (activePointersRef.current.size === 2 && pinchStartRef.current) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;

        const { distance: startDist, midpoint: startMid, startCamera } =
          pinchStartRef.current;
        const scale = dist / startDist;
        const nextZoom = Math.min(2.6, Math.max(0.25, startCamera.zoom * scale));

        const startRelX = startMid.x - rect.left;
        const startRelY = startMid.y - rect.top;
        const curRelX = mid.x - rect.left;
        const curRelY = mid.y - rect.top;

        const worldX = (startRelX - startCamera.x) / startCamera.zoom;
        const worldY = (startRelY - startCamera.y) / startCamera.zoom;

        const next: Camera = {
          x: curRelX - worldX * nextZoom,
          y: curRelY - worldY * nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = next;
        setCamera(next);
        return;
      }

      const state = interactionRef.current;
      if (state.kind === "none") return;

      if (state.kind === "laser") {
        const w = screenToWorld(event.clientX, event.clientY);
        setLaserTrail((prev) => [
          ...prev.slice(-48),
          { x: w.x, y: w.y, t: performance.now() },
        ]);
        return;
      }

      if (state.kind === "pan") {
        const dx = event.clientX - state.startClient.x;
        const dy = event.clientY - state.startClient.y;
        const next: Camera = {
          x: state.startCamera.x + dx,
          y: state.startCamera.y + dy,
          zoom: state.startCamera.zoom,
        };
        cameraRef.current = next;
        setCamera(next);
        return;
      }

      const world = screenToWorld(event.clientX, event.clientY);

      if (state.kind === "marquee") {
        setMarqueeRect(normalizeRect(state.startWorld, world));
        return;
      }

      if (state.kind === "frame") {
        setDraftFrameRect(normalizeRect(state.startWorld, world));
        return;
      }

      if (state.kind === "draw-shape") {
        const rect = normalizeRect(state.startWorld, world);
        setLive((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === state.elementId && isShapeElement(el)
              ? { ...el, x: rect.x, y: rect.y, width: rect.width, height: rect.height }
              : el
          ),
        }));
        return;
      }

      if (state.kind === "draw-arrow") {
        const arrow = boardRef.current.elements.find(
          (e): e is ArrowElement => e.id === state.elementId && e.type === "arrow"
        );
        const targetShape = findShapeAtPoint(
          world,
          state.baseBoard.elements,
          16,
          arrow?.startBinding?.elementId
        );
        setSnapTargetId(targetShape?.id ?? null);
        setLive((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === state.elementId && el.type === "arrow"
              ? {
                  ...el,
                  end: world,
                  endBinding: targetShape
                    ? { elementId: targetShape.id, rx: 0.5, ry: 0.5 }
                    : null,
                }
              : el
          ),
        }));
        return;
      }

      if (state.kind === "erase") {
        const prevPt = state.trail[state.trail.length - 1];
        const nextTrail = [...state.trail.slice(-18), world];
        state.trail = nextTrail;
        setEraserTrail(nextTrail);

        const zoom = cameraRef.current.zoom;
        const samplePoints = prevPt
          ? [
              { x: (prevPt.x + world.x) / 2, y: (prevPt.y + world.y) / 2 },
              world,
            ]
          : [world];

        let changed = false;
        for (const pt of samplePoints) {
          const hit = hitTestElement(pt, boardRef.current.elements, zoom);
          if (hit && !state.erasedIds.has(hit.id)) {
            state.erasedIds.add(hit.id);
            changed = true;
          }
        }
        if (changed) {
          setLive(() => eraseElementsFromBoard(state.baseBoard, state.erasedIds));
        }
        return;
      }

      if (state.kind === "draw-freehand") {
        setLive((prev) => ({
          ...prev,
          elements: prev.elements.map((el) => {
            if (el.id !== state.elementId || el.type !== "freehand") return el;
            const last = el.points[el.points.length - 1];
            if (last && Math.hypot(world.x - last.x, world.y - last.y) < 2.2) {
              return el;
            }
            return { ...el, points: [...el.points, world] };
          }),
        }));
        return;
      }

      if (state.kind === "move") {
        let dx = world.x - state.startWorld.x;
        let dy = world.y - state.startWorld.y;
        if (Math.hypot(dx, dy) > 1.5) state.moved = true;

        if (!event.altKey) {
          const movingEls = state.baseBoard.elements.filter((el) =>
            state.selectedIds.has(el.id)
          );
          const baseBounds = getSelectionBounds(
            movingEls,
            state.baseBoard.elements
          );
          if (baseBounds) {
            const shiftedBounds: Rect = {
              x: baseBounds.x + dx,
              y: baseBounds.y + dy,
              width: baseBounds.width,
              height: baseBounds.height,
            };
            const snap = computeSnapGuides(
              state.selectedIds,
              shiftedBounds,
              state.baseBoard.elements,
              6 / Math.max(cameraRef.current.zoom, 0.4)
            );
            dx += snap.dx;
            dy += snap.dy;
            setSnapGuides(snap.guides);
          } else {
            setSnapGuides([]);
          }
        } else {
          setSnapGuides([]);
        }

        setLive(() => ({
          ...state.baseBoard,
          elements: state.baseBoard.elements.map((el) => {
            if (!state.selectedIds.has(el.id)) return el;
            if (
              el.type === "rectangle" ||
              el.type === "diamond" ||
              el.type === "ellipse" ||
              el.type === "text" ||
              el.type === "image" ||
              el.type === "frame"
            ) {
              return { ...el, x: el.x + dx, y: el.y + dy };
            }
            if (el.type === "freehand") {
              return {
                ...el,
                points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
              };
            }

            return {
              ...el,
              start: el.startBinding
                ? el.start
                : { x: el.start.x + dx, y: el.start.y + dy },
              end: el.endBinding
                ? el.end
                : { x: el.end.x + dx, y: el.end.y + dy },
            };
          }),
        }));
        return;
      }

      if (state.kind === "resize") {
        state.moved = true;
        const b = state.startBounds;
        let x1 = b.x;
        let y1 = b.y;
        let x2 = b.x + b.width;
        let y2 = b.y + b.height;

        if (state.handle.includes("w")) x1 = Math.min(world.x, x2 - 28);
        if (state.handle.includes("e")) x2 = Math.max(world.x, x1 + 28);
        if (state.handle.includes("n")) y1 = Math.min(world.y, y2 - 24);
        if (state.handle.includes("s")) y2 = Math.max(world.y, y1 + 24);

        const nextW = Math.max(x2 - x1, 28);
        const nextH = Math.max(y2 - y1, 24);

        setLive(() => ({
          ...state.baseBoard,
          elements: state.baseBoard.elements.map((el) => {
            if (el.id !== state.elementId) return el;
            if (
              el.type === "rectangle" ||
              el.type === "diamond" ||
              el.type === "ellipse" ||
              el.type === "text" ||
              el.type === "image" ||
              el.type === "frame"
            ) {
              return { ...el, x: x1, y: y1, width: nextW, height: nextH };
            }
            if (el.type === "freehand") {
              const scaleX = nextW / Math.max(b.width, 1);
              const scaleY = nextH / Math.max(b.height, 1);
              return {
                ...el,
                points: el.points.map((p) => ({
                  x: x1 + (p.x - b.x) * scaleX,
                  y: y1 + (p.y - b.y) * scaleY,
                })),
              };
            }
            return el;
          }),
        }));
        return;
      }

      if (state.kind === "arrow-endpoint") {
        state.moved = true;
        const otherBindingId = (() => {
          const baseArrow = state.baseBoard.elements.find(
            (e): e is ArrowElement => e.id === state.elementId && e.type === "arrow"
          );
          if (!baseArrow) return undefined;
          return state.endpoint === "start"
            ? baseArrow.endBinding?.elementId
            : baseArrow.startBinding?.elementId;
        })();

        const targetShape = findShapeAtPoint(
          world,
          state.baseBoard.elements,
          16,
          otherBindingId
        );
        setSnapTargetId(targetShape?.id ?? null);

        setLive(() => ({
          ...state.baseBoard,
          elements: state.baseBoard.elements.map((el) => {
            if (el.id !== state.elementId || el.type !== "arrow") return el;
            if (state.endpoint === "start") {
              return {
                ...el,
                start: world,
                startBinding: targetShape
                  ? { elementId: targetShape.id, rx: 0.5, ry: 0.5 }
                  : null,
              };
            }
            return {
              ...el,
              end: world,
              endBinding: targetShape
                ? { elementId: targetShape.id, rx: 0.5, ry: 0.5 }
                : null,
            };
          }),
        }));
      }
    },
    [screenToWorld, setLive]
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      activePointersRef.current.delete(event.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }

      const state = interactionRef.current;
      interactionRef.current = { kind: "none" };
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      setSnapTargetId(null);
      setSnapGuides([]);

      if (state.kind === "marquee") {
        const rect = marqueeRect;
        setMarqueeRect(null);
        if (rect && (rect.width > 4 || rect.height > 4)) {
          const hits = boardRef.current.elements
            .filter((el) =>
              rectsIntersect(rect, getElementBounds(el, boardRef.current.elements))
            )
            .map((el) => el.id);
          setSelectedIds(new Set(hits));
        }
        return;
      }

      if (state.kind === "frame") {
        if (draftFrameRect && draftFrameRect.width > 24 && draftFrameRect.height > 24) {
          if (reframingStepId) {
            applyReframeToStep(reframingStepId, draftFrameRect);
            setGuidedFrameMode(false);
          } else if (guidedFrameMode) {
            openStepDraft(draftFrameRect);
            setGuidedFrameMode(false);
          } else {
            const frameCount =
              boardRef.current.elements.filter((e) => e.type === "frame").length +
              1;
            const newFrame: FrameElement = {
              id: createId("frame"),
              type: "frame",
              x: Math.round(draftFrameRect.x),
              y: Math.round(draftFrameRect.y),
              width: Math.round(draftFrameRect.width),
              height: Math.round(draftFrameRect.height),
              name: `Frame ${frameCount}`,
              stroke: activeColor,
              strokeStyle: "dashed",
            };
            commit((prev) => ({
              ...prev,
              elements: [newFrame, ...prev.elements],
            }));
            setSelectedIds(new Set([newFrame.id]));
            setDraftFrameRect(null);
            if (!toolLocked) setTool("select");
          }
        } else {
          setDraftFrameRect(null);
          setGuidedFrameMode(false);
          setTool("select");
        }
        return;
      }

      if (state.kind === "draw-shape") {

        const current = boardRef.current;
        const created = current.elements.find((e) => e.id === state.elementId);
        let nextBoard = current;
        if (created && isShapeElement(created) && created.width < 12 && created.height < 12) {
          nextBoard = {
            ...current,
            elements: current.elements.map((el) =>
              el.id === state.elementId && isShapeElement(el)
                ? { ...el, width: 148, height: 84 }
                : el
            ),
          };
        }
        commitWithBase(state.baseBoard, nextBoard);
        if (!toolLocked) setTool("select");
        return;
      }

      if (state.kind === "draw-arrow") {
        const current = boardRef.current;
        const created = current.elements.find(
          (e): e is ArrowElement => e.id === state.elementId && e.type === "arrow"
        );
        if (
          !created ||
          (!created.endBinding &&
            Math.hypot(
              created.end.x - created.start.x,
              created.end.y - created.start.y
            ) < 12)
        ) {

          setLive(() => state.baseBoard);
          setSelectedIds(new Set());
        } else {
          commitWithBase(state.baseBoard, current);
          if (!toolLocked) setTool("select");
        }
        return;
      }

      if (state.kind === "erase") {
        setEraserTrail([]);
        if (state.erasedIds.size > 0) {
          commitWithBase(state.baseBoard, boardRef.current);
        }
        return;
      }

      if (state.kind === "draw-freehand") {
        const current = boardRef.current;
        const created = current.elements.find((e) => e.id === state.elementId);
        if (!created || (created.type === "freehand" && created.points.length < 2)) {
          setLive(() => state.baseBoard);
        } else {
          commitWithBase(state.baseBoard, current);
        }
        return;
      }

      if (
        (state.kind === "move" ||
          state.kind === "resize" ||
          state.kind === "arrow-endpoint") &&
        state.moved
      ) {
        commitWithBase(state.baseBoard, boardRef.current);
      }
    },
    [
      marqueeRect,
      draftFrameRect,
      reframingStepId,
      guidedFrameMode,
      activeColor,
      commit,
      applyReframeToStep,
      openStepDraft,
      commitWithBase,
      setLive,
      toolLocked,
    ]
  );

  const startResize = useCallback(
    (
      event: ReactPointerEvent<SVGRectElement>,
      elementId: string,
      handle: ResizeHandle,
      bounds: Rect
    ) => {
      event.stopPropagation();
      interactionRef.current = {
        kind: "resize",
        elementId,
        handle,
        startBounds: { ...bounds },
        baseBoard: boardRef.current,
        moved: false,
      };
    },
    []
  );

  const startArrowEndpointDrag = useCallback(
    (
      event: ReactPointerEvent<SVGCircleElement>,
      elementId: string,
      endpoint: "start" | "end"
    ) => {
      event.stopPropagation();
      interactionRef.current = {
        kind: "arrow-endpoint",
        elementId,
        endpoint,
        baseBoard: boardRef.current,
        moved: false,
      };
    },
    []
  );

  const beginFieldEdit = useCallback(() => {
    if (!editBaseRef.current) {
      editBaseRef.current = boardRef.current;
    }
  }, []);

  const finishFieldEdit = useCallback(() => {
    const base = editBaseRef.current;
    editBaseRef.current = null;
    if (!base) return;
    if (JSON.stringify(base) !== JSON.stringify(boardRef.current)) {
      commitWithBase(base, boardRef.current);
    }
  }, [commitWithBase]);

  const updateElementLive = useCallback(
    (id: string, updater: (el: WhiteboardElement) => WhiteboardElement) => {
      beginFieldEdit();
      setLive((prev) => ({
        ...prev,
        elements: prev.elements.map((el) => (el.id === id ? updater(el) : el)),
      }));
    },
    [beginFieldEdit, setLive]
  );

  const updateElementImmediate = useCallback(
    (id: string, updater: (el: WhiteboardElement) => WhiteboardElement) => {
      commit((prev) => ({
        ...prev,
        elements: prev.elements.map((el) => (el.id === id ? updater(el) : el)),
      }));
    },
    [commit]
  );

  const updateStepLive = useCallback(
    (stepId: string, updater: (s: GuidedStep) => GuidedStep) => {
      beginFieldEdit();
      setLive((prev) => ({
        ...prev,
        steps: prev.steps.map((s) => (s.id === stepId ? updater(s) : s)),
      }));
    },
    [beginFieldEdit, setLive]
  );

  const selectedElements = useMemo(
    () => board.elements.filter((el) => selectedIds.has(el.id)),
    [board.elements, selectedIds]
  );

  const singleSelected =
    selectedElements.length === 1 ? selectedElements[0] : null;

  const singleBounds = useMemo(() => {
    if (!singleSelected || singleSelected.type === "arrow") return null;
    return getElementBounds(singleSelected, board.elements);
  }, [singleSelected, board.elements]);

  const singleArrowEndpoints = useMemo(() => {
    if (!singleSelected || singleSelected.type !== "arrow") return null;
    return resolveArrowEndpoints(singleSelected, board.elements);
  }, [singleSelected, board.elements]);

  const inlineEditingElement = useMemo(() => {
    if (!inlineEditId) return null;
    return board.elements.find((e) => e.id === inlineEditId) ?? null;
  }, [inlineEditId, board.elements]);

  const inlineEditorStyle = useMemo(() => {
    if (!inlineEditingElement) return null;

    if (inlineEditingElement.type === "text") {
      const fontSize = (inlineEditingElement.fontSize ?? 16) * camera.zoom;
      return {
        left: camera.x + inlineEditingElement.x * camera.zoom,
        top: camera.y + inlineEditingElement.y * camera.zoom,
        minWidth: Math.max(120, inlineEditingElement.width * camera.zoom + 24),
        fontSize,
        lineHeight: `${fontSize * 1.38}px`,
        color: strokeToken(inlineEditingElement.stroke),
        textAlign: "left" as const,
        fontClass:
          inlineEditingElement.variant === "mono"
            ? "font-mono font-medium"
            : inlineEditingElement.variant === "note"
              ? "font-sans italic"
              : "font-sans",
        value: inlineEditingElement.text,
      };
    }

    if (
      inlineEditingElement.type === "rectangle" ||
      inlineEditingElement.type === "ellipse"
    ) {
      const fontSize = 14 * camera.zoom;
      const boxW = inlineEditingElement.width * camera.zoom;
      const boxH = inlineEditingElement.height * camera.zoom;
      return {
        left: camera.x + inlineEditingElement.x * camera.zoom + 6,
        top:
          camera.y +
          inlineEditingElement.y * camera.zoom +
          (inlineEditingElement.type === "rectangle" &&
          inlineEditingElement.height > 120
            ? 14 * camera.zoom
            : Math.max(6, boxH / 2 - fontSize * 0.85)),
        minWidth: Math.max(60, boxW - 12),
        width: Math.max(60, boxW - 12),
        fontSize,
        lineHeight: `${fontSize * 1.3}px`,
        color:
          inlineEditingElement.type === "ellipse" &&
          inlineEditingElement.stroke === "cobalt"
            ? "#102882"
            : "#1B1A17",
        textAlign: "center" as const,
        fontClass: "font-sans font-medium",
        value: inlineEditingElement.label ?? "",
      };
    }

    if (inlineEditingElement.type === "frame") {
      const fontSize = Math.max(11, 11 * camera.zoom);
      return {
        left: camera.x + inlineEditingElement.x * camera.zoom + 6,
        top: camera.y + (inlineEditingElement.y - 22) * camera.zoom + 2,
        minWidth: 120,
        width: Math.max(140, Math.min(260, inlineEditingElement.width * camera.zoom)),
        fontSize,
        lineHeight: `${fontSize * 1.3}px`,
        color: strokeToken(inlineEditingElement.stroke, darkCanvas),
        textAlign: "left" as const,
        fontClass: "font-mono font-semibold",
        value: inlineEditingElement.name,
      };
    }

    if (inlineEditingElement.type === "arrow") {
      const { start, end } = resolveArrowEndpoints(
        inlineEditingElement,
        board.elements
      );
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2;
      const fontSize = Math.max(11, 10.5 * camera.zoom);
      return {
        left: camera.x + midX * camera.zoom - 70,
        top: camera.y + midY * camera.zoom - 13,
        minWidth: 140,
        width: 140,
        fontSize,
        lineHeight: `${fontSize * 1.3}px`,
        color: strokeToken(inlineEditingElement.stroke),
        textAlign: "center" as const,
        fontClass: "font-mono font-medium",
        value: inlineEditingElement.label ?? "",
      };
    }

    return null;
  }, [inlineEditingElement, camera, board.elements, darkCanvas]);

  const handleInsertStencil = useCallback(
    (stencil: ArchitectureStencil) => {
      const cam = cameraRef.current;
      const rect = canvasRef.current?.getBoundingClientRect();
      const cx = rect ? (rect.width / 2 - cam.x) / cam.zoom : 320;
      const cy = rect ? (rect.height / 2 - cam.y) / cam.zoom : 200;
      const el = buildStencilElement(stencil, cx, cy);
      commit((prev) => ({
        ...prev,
        elements: [...prev.elements, el],
      }));
      setSelectedIds(new Set([el.id]));
      setTool("select");
      setToastMessage(`Inserted ${stencil.name}`);
    },
    [commit]
  );

  const handleInsertPattern = useCallback(
    (pattern: ArchitecturePattern) => {
      const cam = cameraRef.current;
      const rect = canvasRef.current?.getBoundingClientRect();
      const cx = rect ? (rect.width / 2 - cam.x) / cam.zoom : 360;
      const cy = rect ? (rect.height / 2 - cam.y) / cam.zoom : 240;
      const built = pattern.build(cx, cy);
      const frames = built.filter((el) => el.type === "frame");
      const others = built.filter((el) => el.type !== "frame");
      commit((prev) => ({
        ...prev,
        elements: [...frames, ...prev.elements, ...others],
      }));
      setSelectedIds(new Set(built.map((el) => el.id)));
      setTool("select");
      setToastMessage(`Inserted pattern: ${pattern.name}`);
    },
    [commit]
  );

  const handleInsertPersonalStencil = useCallback((stencil: PersonalStencil) => {
    const cam = cameraRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width / 2 - cam.x) / cam.zoom : 320;
    const cy = rect ? (rect.height / 2 - cam.y) / cam.zoom : 200;
    const elements = instantiatePersonalStencil(stencil, cx, cy);
    if (!elements.length) return;
    const ids = new Set(elements.map((element) => element.id));
    commit((prev) => ({ ...prev, elements: [...prev.elements, ...elements] }));
    setSelectedIds(ids);
    setTool("select");
    setToastMessage(`Inserted ${stencil.name}`);
  }, [commit]);

  const handleCopyAsMermaid = useCallback(async () => {
    const code = exportBoardToMermaid(boardRef.current.elements);
    if (!code) {
      setToastMessage("Add at least one shape before copying as Mermaid");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setToastMessage("Copied Mermaid diagram to clipboard");
    } catch {
      setToastMessage("Could not access clipboard");
    }
  }, []);

  useEffect(() => {
    if (storageMode === "local") {
      const raf = window.requestAnimationFrame(() => {
        setCommentThreads(loadLocalComments(boardId));
        setCheckpoints(loadLocalCheckpoints(boardId));
      });
      return () => window.cancelAnimationFrame(raf);
    }

    let cancelled = false;
    fetch(`/api/boards/${encodeURIComponent(boardId)}/comments`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { threads?: BoardCommentThread[] } | null) => {
        if (!cancelled && Array.isArray(data?.threads)) {
          setCommentThreads(data.threads);
        }
      })
      .catch(() => {});

    fetch(`/api/boards/${encodeURIComponent(boardId)}/checkpoints`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { checkpoints?: BoardCheckpoint[] } | null) => {
        if (!cancelled && Array.isArray(data?.checkpoints)) {
          setCheckpoints(data.checkpoints);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [boardId, storageMode]);

  const handleCreateCommentThread = useCallback(
    async (
      targetType: CommentTargetType,
      targetId: string,
      body: string
    ) => {
      setCommentsError(null);
      if (storageMode === "local") {
        setCommentThreads(
          createLocalCommentThread(boardId, { targetType, targetId, body })
        );
        setToastMessage("Added comment");
        return;
      }
      setCommentsBusy(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetType, targetId, body }),
          }
        );
        const data = (await res.json().catch(() => null)) as {
          threads?: BoardCommentThread[];
          error?: string;
        } | null;
        if (res.ok && Array.isArray(data?.threads)) {
          setCommentThreads(data.threads);
          setToastMessage("Added comment");
        } else {
          setCommentsError(data?.error || "Could not post comment.");
        }
      } catch {
        setCommentsError("Network error while posting comment.");
      } finally {
        setCommentsBusy(false);
      }
    },
    [boardId, storageMode]
  );

  const handleReplyComment = useCallback(
    async (threadId: string, body: string) => {
      setCommentsError(null);
      if (storageMode === "local") {
        setCommentThreads(addLocalCommentReply(boardId, threadId, body));
        return;
      }
      setCommentsBusy(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ parentId: threadId, body }),
          }
        );
        const data = (await res.json().catch(() => null)) as {
          threads?: BoardCommentThread[];
          error?: string;
        } | null;
        if (res.ok && Array.isArray(data?.threads)) {
          setCommentThreads(data.threads);
        } else {
          setCommentsError(data?.error || "Could not post reply.");
        }
      } catch {
        setCommentsError("Network error while posting reply.");
      } finally {
        setCommentsBusy(false);
      }
    },
    [boardId, storageMode]
  );

  const handleToggleCommentResolved = useCallback(
    async (threadId: string, resolved: boolean) => {
      setCommentsError(null);
      if (storageMode === "local") {
        setCommentThreads(
          toggleLocalCommentResolved(boardId, threadId, resolved)
        );
        return;
      }
      setCommentsBusy(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/comments/${encodeURIComponent(threadId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ resolved }),
          }
        );
        if (res.ok) {
          setCommentThreads((prev) =>
            prev.map((t) => (t.id === threadId ? { ...t, resolved } : t))
          );
        } else {
          setCommentsError("Could not update thread status.");
        }
      } catch {
        setCommentsError("Network error while updating thread.");
      } finally {
        setCommentsBusy(false);
      }
    },
    [boardId, storageMode]
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      setCommentsError(null);
      if (storageMode === "local") {
        setCommentThreads(deleteLocalComment(boardId, commentId));
        return;
      }
      setCommentsBusy(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/comments/${encodeURIComponent(commentId)}`,
          { method: "DELETE" }
        );
        if (res.ok) {
          setCommentThreads((prev) =>
            prev
              .filter((t) => t.id !== commentId)
              .map((t) => ({
                ...t,
                replies: t.replies.filter((r) => r.id !== commentId),
              }))
          );
        } else {
          setCommentsError("Could not delete comment.");
        }
      } catch {
        setCommentsError("Network error while deleting comment.");
      } finally {
        setCommentsBusy(false);
      }
    },
    [boardId, storageMode]
  );

  const handleFocusCommentTarget = useCallback(
    (targetType: CommentTargetType, targetId: string) => {
      if (targetType === "step") {
        const step = boardRef.current.steps.find((s) => s.id === targetId);
        if (step) {
          setGuidedOpen(true);
          setActiveAuthorStepId(step.id);
          fitRectToView(step.focus, false, 72);
        }
        return;
      }
      const el = boardRef.current.elements.find((e) => e.id === targetId);
      if (el) {
        setSelectedIds(new Set([el.id]));
        const b = getElementBounds(el, boardRef.current.elements);
        fitRectToView(b, false, 120);
      }
    },
    [fitRectToView]
  );

  const handleSaveCheckpoint = useCallback(
    async (name: string) => {
      setCheckpointsError(null);
      const current = boardRef.current;
      if (storageMode === "local") {
        setCheckpoints(
          createLocalCheckpoint(boardId, {
            name,
            elements: current.elements,
            steps: current.steps,
          })
        );
        setToastMessage(`Saved checkpoint “${name}”`);
        return;
      }
      setCheckpointsBusy(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/checkpoints`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              elements: current.elements,
              steps: current.steps,
            }),
          }
        );
        const data = (await res.json().catch(() => null)) as {
          checkpoint?: BoardCheckpoint;
          error?: string;
        } | null;
        if (res.ok && data?.checkpoint) {
          setCheckpoints((prev) => [data.checkpoint!, ...prev]);
          setToastMessage(`Saved checkpoint “${name}”`);
        } else {
          setCheckpointsError(data?.error || "Could not save checkpoint.");
        }
      } catch {
        setCheckpointsError("Network error while saving checkpoint.");
      } finally {
        setCheckpointsBusy(false);
      }
    },
    [boardId, storageMode]
  );

  const handleRestoreCheckpoint = useCallback(
    (cp: BoardCheckpoint) => {
      commit(() => ({
        canvasBackground: boardRef.current.canvasBackground,
        elements: JSON.parse(JSON.stringify(cp.elements)) as WhiteboardElement[],
        steps: JSON.parse(JSON.stringify(cp.steps)) as GuidedStep[],
      }));
      setSelectedIds(new Set());
      setActiveAuthorStepId(null);
      setToastMessage(`Restored checkpoint “${cp.name}” (Cmd/Ctrl+Z to undo)`);
    },
    [commit]
  );

  const handleRestoreCheckpointAsCopy = useCallback(
    async (cp: BoardCheckpoint) => {
      const copyTitle = `${boardTitleRef.current} (${cp.name})`;
      if (storageMode === "cloud") {
        setCheckpointsBusy(true);
        try {
          const res = await fetch("/api/boards", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: copyTitle,
              elements: cp.elements,
              steps: cp.steps,
            }),
          });
          const data = (await res.json().catch(() => null)) as {
            board?: { id: string };
          } | null;
          if (res.ok && data?.board?.id) {
            router.push(`/editor/cloud/${data.board.id}`);
            return;
          }
        } catch {
          setCheckpointsError("Could not create cloud copy.");
        } finally {
          setCheckpointsBusy(false);
        }
        return;
      }
      const created = createBoard({
        title: copyTitle,
        elements: cp.elements,
        steps: cp.steps,
      });
      router.push(`/editor/${created.id}`);
    },
    [router, storageMode]
  );

  const handleDeleteCheckpoint = useCallback(
    async (checkpointId: string) => {
      setCheckpointsError(null);
      if (storageMode === "local") {
        setCheckpoints(deleteLocalCheckpoint(boardId, checkpointId));
        return;
      }
      setCheckpointsBusy(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/checkpoints/${encodeURIComponent(checkpointId)}`,
          { method: "DELETE" }
        );
        if (res.ok) {
          setCheckpoints((prev) => prev.filter((c) => c.id !== checkpointId));
        } else {
          setCheckpointsError("Could not delete checkpoint.");
        }
      } catch {
        setCheckpointsError("Network error while deleting checkpoint.");
      } finally {
        setCheckpointsBusy(false);
      }
    },
    [boardId, storageMode]
  );

  const openCommentsCount = useMemo(
    () => commentThreads.filter((t) => !t.resolved).length,
    [commentThreads]
  );

  const openElementCommentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of commentThreads) {
      if (!t.resolved && t.targetType === "element") {
        counts.set(t.targetId, (counts.get(t.targetId) ?? 0) + 1);
      }
    }
    return counts;
  }, [commentThreads]);

  const activeCommentTarget = useMemo(() => {
    if (commentTargetOverride) return commentTargetOverride;
    if (singleSelected) {
      const lbl =
        singleSelected.type === "frame"
          ? singleSelected.name || "Frame"
          : singleSelected.type === "text"
            ? singleSelected.text.slice(0, 24) || "Text"
            : singleSelected.type === "rectangle" ||
                singleSelected.type === "diamond" ||
                singleSelected.type === "ellipse" ||
                singleSelected.type === "arrow"
              ? singleSelected.label?.trim().split("\n")[0] ||
                singleSelected.type
              : singleSelected.type;
      return {
        targetType: "element" as const,
        targetId: singleSelected.id,
        label: lbl,
      };
    }
    if (activeAuthorStepId) {
      const step = board.steps.find((s) => s.id === activeAuthorStepId);
      if (step) {
        return {
          targetType: "step" as const,
          targetId: step.id,
          label: step.title,
        };
      }
    }
    return null;
  }, [commentTargetOverride, singleSelected, activeAuthorStepId, board.steps]);

  const commandPaletteItems: CommandPaletteItem[] = useMemo(
    () => [
      {
        id: "tool-select",
        section: "Tool",
        label: "Select",
        shortcut: "V",
        onSelect: () => setTool("select"),
      },
      {
        id: "tool-pan",
        section: "Tool",
        label: "Pan canvas",
        shortcut: "H",
        onSelect: () => setTool("pan"),
      },
      {
        id: "tool-rect",
        section: "Tool",
        label: "Rectangle",
        shortcut: "R",
        onSelect: () => setTool("rectangle"),
      },
      {
        id: "tool-diamond",
        section: "Tool",
        label: "Diamond",
        shortcut: "D",
        onSelect: () => setTool("diamond"),
      },
      {
        id: "tool-ellipse",
        section: "Tool",
        label: "Ellipse",
        shortcut: "O",
        onSelect: () => setTool("ellipse"),
      },
      {
        id: "tool-arrow",
        section: "Tool",
        label: "Arrow",
        shortcut: "A",
        onSelect: () => setTool("arrow"),
      },
      {
        id: "tool-line",
        section: "Tool",
        label: "Line",
        shortcut: "L",
        onSelect: () => setTool("line"),
      },
      {
        id: "tool-draw",
        section: "Tool",
        label: "Freehand draw",
        shortcut: "P",
        onSelect: () => setTool("freehand"),
      },
      {
        id: "tool-eraser",
        section: "Tool",
        label: "Eraser",
        shortcut: "E",
        onSelect: () => setTool("eraser"),
      },
      {
        id: "tool-text",
        section: "Tool",
        label: "Text",
        shortcut: "T",
        onSelect: () => setTool("text"),
      },
      {
        id: "tool-frame",
        section: "Tool",
        label: "Frame / Boundary",
        shortcut: "F",
        onSelect: () => {
          setGuidedFrameMode(false);
          setReframingStepId(null);
          setTool("frame");
        },
      },
      {
        id: "tool-laser",
        section: "Tool",
        label: "Laser pointer",
        shortcut: "K",
        onSelect: () => setTool("laser"),
      },
      {
        id: "insert-stencil",
        section: "Insert",
        label: "Insert architecture block",
        keywords: "stencil redis db queue lb gateway service",
        onSelect: () => setStencilsOpen(true),
      },
      {
        id: "insert-mermaid",
        section: "Insert",
        label: "Insert from Mermaid diagram",
        keywords: "code flowchart diagram",
        onSelect: () => setMermaidOpen(true),
      },
      {
        id: "export-mermaid",
        section: "Export",
        label: "Copy board as Mermaid",
        keywords: "markdown github code flowchart",
        onSelect: () => void handleCopyAsMermaid(),
      },
      {
        id: "insert-image",
        section: "Insert",
        label: "Insert image from file",
        keywords: "photo png jpg",
        onSelect: () => imageInputRef.current?.click(),
      },
      {
        id: "view-find",
        section: "View",
        label: "Find text on canvas",
        shortcut: "⌘F",
        onSelect: () => {
          setFindOpen(true);
          window.requestAnimationFrame(() => findInputRef.current?.focus());
        },
      },
      {
        id: "view-minimap",
        section: "View",
        label: minimapOpen ? "Hide minimap" : "Show minimap",
        onSelect: () => setMinimapOpen((v) => !v),
      },
      {
        id: "view-fit",
        section: "View",
        label: "Fit board to screen",
        onSelect: handleFitToContent,
      },
      {
        id: "clear-board",
        section: "Edit",
        label: "Clear board…",
        keywords: "reset canvas remove all undo",
        onSelect: () => setClearBoardConfirmOpen(true),
      },
      {
        id: "view-theme",
        section: "View",
        label: darkCanvas ? "Switch to Light Mode" : "Switch to Dark Mode",
        keywords: "theme appearance",
        onSelect: toggleDarkCanvas,
      },
      {
        id: "view-boards",
        section: "View",
        label: switcherOpen ? "Hide Boards sidebar" : "Open Boards sidebar",
        keywords: "folders switcher",
        onSelect: () => setSwitcherOpen((v) => !v),
      },
      {
        id: "export-dialog",
        section: "Export",
        label: "Export board (Image, File, PDF, Archive)",
        keywords: "download pdf png svg archive file",
        onSelect: () => setExportOpen(true),
      },
      {
        id: "export-png",
        section: "Export",
        label: "Export PNG (2×)",
        onSelect: async () => {
          const ok = await downloadBoardPng(
            boardRef.current.elements,
            boardTitleRef.current,
            darkCanvas,
            2,
            false,
            getCanvasBackgroundColor(boardRef.current.canvasBackground, darkCanvas)
          );
          setToastMessage(ok ? "Exported PNG (2×)" : "PNG export failed");
        },
      },
      {
        id: "export-svg",
        section: "Export",
        label: "Export SVG",
        onSelect: () => {
          downloadBoardSvg(
            boardRef.current.elements,
            boardTitleRef.current,
            darkCanvas,
            false,
            getCanvasBackgroundColor(boardRef.current.canvasBackground, darkCanvas)
          );
          setToastMessage("Exported SVG");
        },
      },
      {
        id: "open-comments",
        section: "Review",
        label: "Open comments panel",
        keywords: "feedback threads review",
        onSelect: () => {
          setCheckpointsOpen(false);
          setCommentsOpen(true);
        },
      },
      {
        id: "open-checkpoints",
        section: "History",
        label: "Save checkpoint / view board history",
        keywords: "version snapshot restore baseline",
        onSelect: () => {
          setCommentsOpen(false);
          setCheckpointsOpen(true);
        },
      },
      {
        id: "share-publish",
        section: "Share",
        label: "Publish / Share board",
        onSelect: () => setShareOpen(true),
      },
      {
        id: "help-shortcuts",
        section: "Help",
        label: "Keyboard shortcuts",
        shortcut: "?",
        onSelect: () => setShortcutsOpen(true),
      },
    ],
    [
      darkCanvas,
      handleCopyAsMermaid,
      handleFitToContent,
      minimapOpen,
      switcherOpen,
      toggleDarkCanvas,
    ]
  );

  const multiSelectionBounds = useMemo(() => {
    if (selectedElements.length <= 1) return null;
    return getSelectionBounds(selectedElements, board.elements);
  }, [selectedElements, board.elements]);

  const activeAuthorStep = activeAuthorStepId
    ? board.steps.find((s) => s.id === activeAuthorStepId) ?? null
    : null;

  const reframingStep = reframingStepId
    ? board.steps.find((s) => s.id === reframingStepId) ?? null
    : null;

  const displayedFocusRect =
    draftFrameRect ?? pendingStepDraft?.focus ?? activeAuthorStep?.focus ?? null;

  const displayedStepBadge = pendingStepDraft
    ? "NEW SHOT"
    : reframingStep
      ? "REFRAME"
      : activeAuthorStep
        ? `0${board.steps.findIndex((s) => s.id === activeAuthorStep.id) + 1}`
        : undefined;

  const canvasCursorClass = isPreviewing
    ? "cursor-default"
    : spacePressed || tool === "pan"
      ? "cursor-grab active:cursor-grabbing"
      : tool === "text"
        ? "cursor-text"
        : tool === "select"
          ? "cursor-default"
          : "cursor-crosshair";

  const hasPendingCloudEdits =
    storageMode === "cloud" &&
    (cloudSaveStatus === "saving" ||
      cloudSaveStatus === "failed" ||
      cloudSaveStatus === "conflict");

  const hasUnpublishedChanges =
    storageMode === "cloud" &&
    publishedRevision !== null &&
    (cloudRevision > publishedRevision || hasPendingCloudEdits);

  const cloudPublishProps: CloudPublishProps | undefined =
    storageMode === "cloud"
      ? {
          boardId,
          publicSlug,
          publishedRevision,
          currentRevision: cloudRevision,
          hasPendingLocalEdits: hasPendingCloudEdits,
          onPublish: handlePublishCloudBoard,
          onUnpublish: handleUnpublishCloudBoard,
        }
      : undefined;

  if (boardLoadError) {
    return (
      <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-paper px-5 text-ink">
        <div className="w-full max-w-md rounded-md border border-rule-strong bg-sheet p-6">
          <p className="font-mono text-[10.5px] tracking-[0.12em] text-cobalt uppercase">
            Cloud board error
          </p>
          <h1 className="mt-2 font-display text-xl font-semibold text-ink">
            Couldn’t open this board
          </h1>
          <p className="mt-2 text-sm text-ink-muted">{boardLoadError}</p>
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-10 cursor-pointer items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
            >
              Retry
            </button>
            <Link
              href="/boards"
              className="inline-flex h-10 items-center rounded-sm border border-rule-strong bg-paper px-4 text-sm font-medium text-ink hover:border-ink"
            >
              My Boards
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (boardMissing) {
    return (
      <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-paper px-5 text-ink">
        <div className="w-full max-w-md rounded-md border border-rule-strong bg-sheet p-6 shadow-[0_12px_32px_-20px_rgba(27,26,23,0.16)]">
          <p className="font-mono text-[10.5px] tracking-[0.12em] text-cobalt uppercase">
            Board not found
          </p>
          <h1 className="mt-2 font-display text-xl font-semibold text-ink">
            This board isn’t saved on this device.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            It may have been deleted or created in another browser. Return to My
            Boards to open an existing sheet or start a new one.
          </p>
          <div className="mt-5">
            <Link
              href="/boards"
              className="inline-flex h-10 items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
            >
              Back to My Boards
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isHydrated) {
    return (
      <div
        className="flex min-h-dvh w-full items-center justify-center bg-paper px-5 text-ink"
        role="status"
        aria-live="polite"
      >
        <p className="font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
          Opening board…
        </p>
      </div>
    );
  }

  if (isPreviewing) {
    return (
      <BoardReader
        elements={board.elements}
        steps={board.steps}
        canvasBackground={board.canvasBackground}
        mode="preview"
        initialWalkthroughActive={board.steps.length > 0}
        initialStepIndex={previewStepIndex}
        onExitPreview={exitPreview}
      />
    );
  }

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0.94 }}
      animate={{ opacity: 1 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
      className="flex h-dvh w-full flex-col overflow-hidden bg-paper text-ink"
    >

      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/95 px-2.5 py-2 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none sm:gap-2">
          <button
            type="button"
            onClick={() => setSwitcherOpen((o) => !o)}
            aria-pressed={switcherOpen}
            aria-label="Toggle boards and folders sidebar"
            title="Switch boards & folders"
            className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
              switcherOpen
                ? "border-cobalt bg-cobalt-tint text-cobalt"
                : "border-rule-strong bg-sheet text-ink-muted hover:border-ink hover:text-ink"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
              <path d="M6 2.5V13.5" />
            </svg>
          </button>

          <Link
            href="/boards"
            aria-label="Back to My Boards"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-sm border border-rule-strong bg-sheet px-2 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt sm:gap-1.5 sm:px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span aria-hidden="true" className="font-mono text-[11px]">
              ←
            </span>
            <span className="hidden sm:inline">My Boards</span>
          </Link>

          <input
            type="text"
            aria-label="Board title"
            value={boardTitle}
            onChange={(e) => setBoardTitle(e.target.value)}
            onBlur={() => {
              if (!boardTitle.trim()) setBoardTitle("Untitled Board");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            className="h-8 min-w-0 flex-1 rounded-sm border border-transparent bg-transparent px-1.5 font-display text-base font-semibold tracking-[-0.015em] text-ink transition-colors hover:border-rule-strong hover:bg-sheet focus-visible:border-cobalt focus-visible:bg-sheet focus-visible:outline-none sm:w-[190px] sm:flex-none sm:px-2 sm:text-[15px]"
          />
        </div>

        {!isPreviewing && (
          <div
            className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:pb-0"
            role="toolbar"
            aria-label="Whiteboard drawing tools"
          >
            {TOOL_ITEMS.map((item) => {
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTool(item.id)}
                  aria-pressed={active}
                  title={`${item.label} (${item.shortcut})`}
                  className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                    active
                      ? "border-cobalt bg-cobalt-tint text-cobalt"
                      : "border-rule-strong bg-sheet text-ink hover:border-ink-subtle"
                  }`}
                >
                  <ToolIcon tool={item.id} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setToolLocked((v) => !v)}
              aria-pressed={toolLocked}
              title={
                toolLocked
                  ? "Tool locked — stays active after drawing"
                  : "Lock active drawing tool"
              }
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-sm border px-2 font-mono text-[11px] transition-colors ${
                toolLocked
                  ? "border-cobalt bg-cobalt-tint text-cobalt"
                  : "border-rule-strong bg-sheet text-ink-muted hover:border-ink hover:text-ink"
              }`}
            >
              {toolLocked ? "Locked" : "Lock"}
            </button>

            <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-rule-strong" />

            <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Ink color">
              {STROKE_PALETTE.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => setActiveColor(swatch.id)}
                  aria-label={swatch.label}
                  aria-pressed={activeColor === swatch.id}
                  title={swatch.label}
                  className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                    activeColor === swatch.id
                      ? "border-cobalt bg-cobalt-tint"
                      : "border-transparent hover:border-rule-strong"
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-full ${
                      swatch.id === "ink" && darkCanvas ? "bg-[#F3F0E8]" : swatch.bg
                    }`}
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleDarkCanvas}
              aria-pressed={darkCanvas}
              title={darkCanvas ? "Switch to warm paper canvas" : "Switch to dark canvas"}
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-sm border px-2 font-mono text-[11px] transition-colors ${
                darkCanvas
                  ? "border-cobalt bg-cobalt-tint text-cobalt"
                  : "border-rule-strong bg-sheet text-ink-muted hover:border-ink hover:text-ink"
              }`}
            >
              {darkCanvas ? "☀" : "☾"}
            </button>

            <div className="shrink-0 pl-1">
              <button
                type="button"
                onClick={(e) => {
                  if (insertMenuPos) {
                    setInsertMenuPos(null);
                  } else {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setInsertMenuPos({
                      top: rect.bottom + 6,
                      right: Math.max(12, window.innerWidth - rect.right),
                    });
                  }
                }}
                aria-expanded={insertMenuPos !== null}
                aria-haspopup="menu"
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-sm border px-2 font-mono text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                  insertMenuPos !== null
                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                    : "border-rule-strong bg-sheet text-ink hover:border-ink"
                }`}
              >
                <span>Insert</span>
                <span aria-hidden="true" className="text-[9px]">▾</span>
              </button>
            </div>
          </div>
        )}

        <div className="order-2 flex items-center gap-1.5 lg:order-3">
          {!isPreviewing && (
            <>
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo (Cmd/Ctrl+Z)"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4.5 6.5H10.5C12.16 6.5 13.5 7.84 13.5 9.5C13.5 11.16 12.16 12.5 10.5 12.5H7" />
                  <path d="M6.75 4L4.25 6.5L6.75 9" />
                </svg>

          {inlineEditingElement && inlineEditorStyle && (
            <textarea
              ref={inlineTextareaRef}
              aria-label="Edit text directly on canvas"
              value={inlineEditorStyle.value}
              rows={Math.max(1, inlineEditorStyle.value.split("\n").length)}
              onChange={(e) => {
                const nextVal = e.target.value;
                setLive((prev) => ({
                  ...prev,
                  elements: prev.elements.map((el) => {
                    if (el.id !== inlineEditingElement.id) return el;
                    if (el.type === "text") {
                      const dims = measureTextBox(
                        nextVal,
                        el.fontSize ?? 16,
                        el.variant
                      );
                      return {
                        ...el,
                        text: nextVal,
                        width: dims.width,
                        height: dims.height,
                      };
                    }
                    if (isShapeElement(el) || el.type === "arrow") {
                      return { ...el, label: nextVal };
                    }
                    if (el.type === "frame") {
                      return { ...el, name: nextVal };
                    }
                    return el;
                  }),
                }));
              }}
              onBlur={finishInlineEdit}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (
                  e.key === "Enter" &&
                  (e.metaKey || e.ctrlKey || inlineEditingElement.type === "arrow")
                ) {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              style={{
                position: "absolute",
                left: inlineEditorStyle.left,
                top: inlineEditorStyle.top,
                minWidth: inlineEditorStyle.minWidth,
                width: inlineEditorStyle.width,
                fontSize: inlineEditorStyle.fontSize,
                lineHeight: inlineEditorStyle.lineHeight,
                color: inlineEditorStyle.color,
                textAlign: inlineEditorStyle.textAlign,
              }}
              className={`z-30 resize-none overflow-hidden bg-transparent p-0 outline-none caret-cobalt ${inlineEditorStyle.fontClass}`}
            />
          )}
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Cmd/Ctrl+Shift+Z)"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M11.5 6.5H5.5C3.84 6.5 2.5 7.84 2.5 9.5C2.5 11.16 3.84 12.5 5.5 12.5H9" />
                  <path d="M9.25 4L11.75 6.5L9.25 9" />
                </svg>

          {inlineEditingElement && inlineEditorStyle && (
            <textarea
              ref={inlineTextareaRef}
              aria-label="Edit text directly on canvas"
              value={inlineEditorStyle.value}
              rows={Math.max(1, inlineEditorStyle.value.split("\n").length)}
              onChange={(e) => {
                const nextVal = e.target.value;
                setLive((prev) => ({
                  ...prev,
                  elements: prev.elements.map((el) => {
                    if (el.id !== inlineEditingElement.id) return el;
                    if (el.type === "text") {
                      const dims = measureTextBox(
                        nextVal,
                        el.fontSize ?? 16,
                        el.variant
                      );
                      return {
                        ...el,
                        text: nextVal,
                        width: dims.width,
                        height: dims.height,
                      };
                    }
                    if (isShapeElement(el) || el.type === "arrow") {
                      return { ...el, label: nextVal };
                    }
                    if (el.type === "frame") {
                      return { ...el, name: nextVal };
                    }
                    return el;
                  }),
                }));
              }}
              onBlur={finishInlineEdit}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (
                  e.key === "Enter" &&
                  (e.metaKey || e.ctrlKey || inlineEditingElement.type === "arrow")
                ) {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              style={{
                position: "absolute",
                left: inlineEditorStyle.left,
                top: inlineEditorStyle.top,
                minWidth: inlineEditorStyle.minWidth,
                width: inlineEditorStyle.width,
                fontSize: inlineEditorStyle.fontSize,
                lineHeight: inlineEditorStyle.lineHeight,
                color: inlineEditorStyle.color,
                textAlign: inlineEditorStyle.textAlign,
              }}
              className={`z-30 resize-none overflow-hidden bg-transparent p-0 outline-none caret-cobalt ${inlineEditorStyle.fontClass}`}
            />
          )}
              </button>

              <button
                type="button"
                onClick={handleLoadSampleBoard}
                title="Load user journey sample board"
                className="hidden h-8 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-ink hover:text-ink xl:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                Sample board
              </button>

              <button
                type="button"
                onClick={() => setGuidedOpen((v) => !v)}
                aria-pressed={guidedOpen}
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                  guidedOpen
                    ? "border-cobalt/40 bg-cobalt-tint text-cobalt"
                    : "border-rule-strong bg-sheet text-ink hover:border-ink"
                }`}
              >
                <span>Guided View</span>
                <span className="font-mono text-[10px] opacity-80">
                  {board.steps.length}
                </span>
              </button>
            </>
          )}

          {board.steps.length > 0 && (
            <button
              type="button"
              onClick={() => startPreview(0)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span>Preview</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCheckpointsOpen(false);
              setCommentTargetOverride(null);
              setCommentsOpen((v) => !v);
            }}
            aria-pressed={commentsOpen}
            title="Board comments"
            aria-label="Toggle board comments"
            className={`relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
              commentsOpen
                ? "border-cobalt bg-cobalt-tint text-cobalt"
                : "border-rule-strong bg-sheet text-ink hover:border-cobalt hover:text-cobalt"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2.5 3.5C2.5 2.95 2.95 2.5 3.5 2.5H12.5C13.05 2.5 13.5 2.95 13.5 3.5V10C13.5 10.55 13.05 11 12.5 11H6L3 13.5V11H3.5C2.95 11 2.5 10.55 2.5 10V3.5Z" />
            </svg>
            {openCommentsCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-cobalt px-1 font-mono text-[9px] font-semibold text-white">
                {openCommentsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setCommentsOpen(false);
              setCheckpointsOpen((v) => !v);
            }}
            aria-pressed={checkpointsOpen}
            title="Named checkpoints & history"
            aria-label="Toggle checkpoints and history"
            className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
              checkpointsOpen
                ? "border-cobalt bg-cobalt-tint text-cobalt"
                : "border-rule-strong bg-sheet text-ink hover:border-cobalt hover:text-cobalt"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" />
              <path d="M8 5V8.2L10.2 9.5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            title="Export (Image, File, PDF, Archive)"
            aria-label="Export board"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 2.5V10" />
              <path d="M5.25 5.25L8 2.5L10.75 5.25" />
              <path d="M3 10.5V12.5C3 13.05 3.45 13.5 4 13.5H12C12.55 13.5 13 13.05 13 12.5V10.5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm bg-cobalt px-3 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span>{storageMode === "cloud" ? "Publish" : "Publish"}</span>
            {hasUnpublishedChanges && (
              <span
                aria-label="Unpublished changes"
                className="h-1.5 w-1.5 rounded-full bg-white"
              />
            )}
          </button>

          {storageMode === "cloud" ? (
            <div
              className="flex items-center gap-1.5 pl-1 font-mono text-[10px] text-ink-subtle"
              aria-live="polite"
            >
              {cloudSaveStatus === "saving" && <span>Saving…</span>}
              {cloudSaveStatus === "saved" && (
                <span className="hidden items-center gap-1.5 md:inline-flex">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-cobalt/80"
                  />
                  <span>Saved</span>
                </span>
              )}
              {cloudSaveStatus === "failed" && (
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <span>Save failed</span>
                  <button
                    type="button"
                    onClick={() => void flushCloudSave()}
                    className="cursor-pointer rounded-xs border border-cobalt/40 bg-cobalt-tint px-1.5 py-0.5 text-[10px] font-medium text-cobalt hover:bg-cobalt hover:text-white"
                  >
                    Retry
                  </button>
                </span>
              )}
              {cloudSaveStatus === "conflict" && (
                <span className="font-medium text-cobalt">Conflict</span>
              )}
            </div>
          ) : (
            <div
              className="hidden items-center gap-1.5 pl-1 font-mono text-[10px] text-ink-subtle md:flex"
              aria-live="polite"
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cobalt/80" />
              <span>Saved on this device</span>
            </div>
          )}

          <AccountMenu compact />
        </div>
      </header>

      {storageMode === "cloud" && conflictInfo && (
        <div
          role="alert"
          className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-cobalt/35 bg-cobalt-tint px-4 py-2 text-xs text-ink"
        >
          <span>
            This board changed in another tab or device (rev {conflictInfo.serverRevision}).
            Your pending edits are preserved—nothing was overwritten.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSaveConflictAsCopy()}
              disabled={savingConflictCopy}
              className="cursor-pointer rounded-sm bg-cobalt px-3 py-1 text-xs font-medium text-white hover:bg-cobalt-deep disabled:opacity-50"
            >
              {savingConflictCopy ? "Saving copy…" : "Save my edits as a copy"}
            </button>
            <button
              type="button"
              onClick={() => void handleReloadLatestServerVersion()}
              className="cursor-pointer rounded-sm border border-rule-strong bg-sheet px-2.5 py-1 text-xs font-medium text-ink hover:border-ink"
            >
              Reload latest version
            </button>
          </div>
        </div>
      )}

      {storageMode === "cloud" && !conflictInfo && cloudSaveError && (
        <div
          role="alert"
          className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-rule-strong bg-paper px-4 py-2 text-xs text-ink"
        >
          <span>{cloudSaveError}</span>
          <button
            type="button"
            onClick={() => void flushCloudSave()}
            className="cursor-pointer rounded-sm bg-cobalt px-3 py-1 text-xs font-medium text-white hover:bg-cobalt-deep"
          >
            Retry save
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!isPreviewing && (
          <BoardSwitcherSidebar
            open={switcherOpen}
            currentBoardId={boardId}
            storageMode={storageMode}
            isSignedIn={isSignedIn}
            onClose={() => setSwitcherOpen(false)}
          />
        )}

        <div ref={canvasRef} className="relative min-w-0 flex-1 overflow-hidden bg-sheet">
          <svg
            width={viewport.width}
            height={viewport.height}
            viewBox={`0 0 ${viewport.width} ${viewport.height}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={handleCanvasDoubleClick}
            onWheel={handleWheel}
            className={`block h-full w-full touch-none select-none ${canvasCursorClass}`}
          >
            <WhiteboardDefs idPrefix={idPrefix} darkMode={darkCanvas} />

            <rect
              x="0"
              y="0"
              width={viewport.width}
              height={viewport.height}
              fill={getCanvasBackgroundColor(board.canvasBackground, darkCanvas)}
            />
            <rect
              x="0"
              y="0"
              width={viewport.width}
              height={viewport.height}
              filter={`url(#${idPrefix}-paper-grain)`}
              opacity={darkCanvas ? "0.025" : "0.04"}
            />

            <g transform={`translate(${camera.x}, ${camera.y}) scale(${camera.zoom})`}>
              <rect
                x="-4000"
                y="-4000"
                width="10000"
                height="10000"
                fill={`url(#${idPrefix}-grid-major)`}
              />

              <WhiteboardElementsLayer
                elements={board.elements}
                idPrefix={idPrefix}
                selectedIds={isPreviewing ? undefined : selectedIds}
                snapTargetId={snapTargetId}
                editingElementId={inlineEditId}
                darkMode={darkCanvas}
                activeFocusRect={displayedFocusRect}
                activeStepBadge={displayedStepBadge}
              />

              {laserTrail.length > 0 && (
                <g className="pointer-events-none">
                  {laserTrail.map((pt, idx) => {
                    if (idx === 0) return null;
                    const prev = laserTrail[idx - 1];
                    const ratio = idx / laserTrail.length;
                    return (
                      <line
                        key={`${pt.t}-${idx}`}
                        x1={prev.x}
                        y1={prev.y}
                        x2={pt.x}
                        y2={pt.y}
                        stroke="#EF4444"
                        strokeWidth={Math.max(1.5, ratio * 5.5)}
                        strokeLinecap="round"
                        strokeOpacity={ratio * 0.85}
                      />
                    );
                  })}
                  {(() => {
                    const tip = laserTrail[laserTrail.length - 1];
                    return (
                      <g>
                        <circle
                          cx={tip.x}
                          cy={tip.y}
                          r={10}
                          fill="#EF4444"
                          fillOpacity={0.22}
                        />
                        <circle
                          cx={tip.x}
                          cy={tip.y}
                          r={4}
                          fill="#EF4444"
                          stroke="#FFFFFF"
                          strokeWidth={1.2}
                        />
                      </g>
                    );
                  })()}
                </g>
              )}

              {!isPreviewing && eraserTrail.length > 0 && (
                <g pointerEvents="none">
                  {eraserTrail.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#DC2626"
                      strokeWidth={14 / camera.zoom}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.14}
                      points={eraserTrail.map((p) => `${p.x},${p.y}`).join(" ")}
                    />
                  )}
                  <circle
                    cx={eraserTrail[eraserTrail.length - 1].x}
                    cy={eraserTrail[eraserTrail.length - 1].y}
                    r={8 / camera.zoom}
                    fill="#FCFBF8"
                    fillOpacity={0.75}
                    stroke="#DC2626"
                    strokeWidth={1.3 / camera.zoom}
                  />
                </g>
              )}

              {!isPreviewing && !inlineEditId && singleSelected && singleBounds && (
                <g>
                  <rect
                    x={singleBounds.x - 4}
                    y={singleBounds.y - 4}
                    width={singleBounds.width + 8}
                    height={singleBounds.height + 8}
                    fill="none"
                    stroke="#1B4DFF"
                    strokeWidth={1.2 / camera.zoom}
                    strokeDasharray={`${4 / camera.zoom} ${3 / camera.zoom}`}
                  />
                  {(
                    [
                      { id: "nw", x: singleBounds.x - 4, y: singleBounds.y - 4, cursor: "nwse-resize" },
                      { id: "ne", x: singleBounds.x + singleBounds.width + 4, y: singleBounds.y - 4, cursor: "nesw-resize" },
                      { id: "se", x: singleBounds.x + singleBounds.width + 4, y: singleBounds.y + singleBounds.height + 4, cursor: "nwse-resize" },
                      { id: "sw", x: singleBounds.x - 4, y: singleBounds.y + singleBounds.height + 4, cursor: "nesw-resize" },
                    ] as const
                  ).map((h) => {
                    const size = 9 / camera.zoom;
                    const hitSize = 24 / camera.zoom;
                    return (
                      <g key={h.id}>
                        <rect
                          x={h.x - hitSize / 2}
                          y={h.y - hitSize / 2}
                          width={hitSize}
                          height={hitSize}
                          fill="transparent"
                          style={{ cursor: h.cursor }}
                          onPointerDown={(e) =>
                            startResize(e, singleSelected.id, h.id, singleBounds)
                          }
                        />
                        <rect
                          x={h.x - size / 2}
                          y={h.y - size / 2}
                          width={size}
                          height={size}
                          rx={1.5 / camera.zoom}
                          fill="#FCFBF8"
                          stroke="#1B4DFF"
                          strokeWidth={1.5 / camera.zoom}
                          pointerEvents="none"
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {!isPreviewing &&
                singleSelected &&
                singleSelected.type === "arrow" &&
                singleArrowEndpoints && (
                  <g>
                    <circle
                      cx={singleArrowEndpoints.start.x}
                      cy={singleArrowEndpoints.start.y}
                      r={5.5 / camera.zoom}
                      fill="#FCFBF8"
                      stroke="#1B4DFF"
                      strokeWidth={1.8 / camera.zoom}
                      className="cursor-move"
                      onPointerDown={(e) =>
                        startArrowEndpointDrag(e, singleSelected.id, "start")
                      }
                    />
                    <circle
                      cx={singleArrowEndpoints.end.x}
                      cy={singleArrowEndpoints.end.y}
                      r={5.5 / camera.zoom}
                      fill="#1B4DFF"
                      stroke="#FCFBF8"
                      strokeWidth={1.5 / camera.zoom}
                      className="cursor-move"
                      onPointerDown={(e) =>
                        startArrowEndpointDrag(e, singleSelected.id, "end")
                      }
                    />
                  </g>
                )}

              {!isPreviewing && snapGuides.length > 0 && (
                <g pointerEvents="none" aria-hidden="true">
                  {snapGuides.map((g, idx) =>
                    g.orientation === "vertical" ? (
                      <line
                        key={`v-${idx}`}
                        x1={g.pos}
                        y1={g.start}
                        x2={g.pos}
                        y2={g.end}
                        stroke="#1B4DFF"
                        strokeWidth={1 / camera.zoom}
                        strokeDasharray={`${4 / camera.zoom} ${3 / camera.zoom}`}
                      />
                    ) : (
                      <line
                        key={`h-${idx}`}
                        x1={g.start}
                        y1={g.pos}
                        x2={g.end}
                        y2={g.pos}
                        stroke="#1B4DFF"
                        strokeWidth={1 / camera.zoom}
                        strokeDasharray={`${4 / camera.zoom} ${3 / camera.zoom}`}
                      />
                    )
                  )}
                </g>
              )}

              {!isPreviewing && openElementCommentCounts.size > 0 && (
                <g>
                  {board.elements.map((el) => {
                    const count = openElementCommentCounts.get(el.id);
                    if (!count) return null;
                    const b = getElementBounds(el, board.elements);
                    const r = 9 / camera.zoom;
                    return (
                      <g
                        key={`cmt-pin-${el.id}`}
                        transform={`translate(${b.x + b.width}, ${b.y})`}
                        className="cursor-pointer"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedIds(new Set([el.id]));
                          setCommentTargetOverride(null);
                          setCheckpointsOpen(false);
                          setCommentsOpen(true);
                        }}
                      >
                        <circle r={r} fill="#1B4DFF" stroke="#FCFBF8" strokeWidth={1.5 / camera.zoom} />
                        <text
                          y={3.5 / camera.zoom}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize={10 / camera.zoom}
                          fontWeight="700"
                          className="font-mono select-none"
                        >
                          {count}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {!isPreviewing && multiSelectionBounds && (
                <rect
                  x={multiSelectionBounds.x - 6}
                  y={multiSelectionBounds.y - 6}
                  width={multiSelectionBounds.width + 12}
                  height={multiSelectionBounds.height + 12}
                  fill="#1B4DFF"
                  fillOpacity="0.03"
                  stroke="#1B4DFF"
                  strokeWidth={1.2 / camera.zoom}
                  strokeDasharray={`${5 / camera.zoom} ${3 / camera.zoom}`}
                  pointerEvents="none"
                />
              )}

              {marqueeRect && (
                <rect
                  x={marqueeRect.x}
                  y={marqueeRect.y}
                  width={marqueeRect.width}
                  height={marqueeRect.height}
                  fill="#1B4DFF"
                  fillOpacity="0.06"
                  stroke="#1B4DFF"
                  strokeWidth={1.1 / camera.zoom}
                  pointerEvents="none"
                />
              )}
            </g>
          </svg>

          {inlineEditingElement && inlineEditorStyle && (
            <textarea
              ref={inlineTextareaRef}
              aria-label="Edit text directly on canvas"
              value={inlineEditorStyle.value}
              rows={Math.max(1, inlineEditorStyle.value.split("\n").length)}
              onChange={(e) => {
                const nextVal = e.target.value;
                setLive((prev) => ({
                  ...prev,
                  elements: prev.elements.map((el) => {
                    if (el.id !== inlineEditingElement.id) return el;
                    if (el.type === "text") {
                      const dims = measureTextBox(
                        nextVal,
                        el.fontSize ?? 16,
                        el.variant
                      );
                      return {
                        ...el,
                        text: nextVal,
                        width: dims.width,
                        height: dims.height,
                      };
                    }
                    if (isShapeElement(el) || el.type === "arrow") {
                      return { ...el, label: nextVal };
                    }
                    if (el.type === "frame") {
                      return { ...el, name: nextVal };
                    }
                    return el;
                  }),
                }));
              }}
              onBlur={finishInlineEdit}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (
                  e.key === "Enter" &&
                  (e.metaKey || e.ctrlKey || inlineEditingElement.type === "arrow")
                ) {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              style={{
                position: "absolute",
                left: inlineEditorStyle.left,
                top: inlineEditorStyle.top,
                minWidth: inlineEditorStyle.minWidth,
                width: inlineEditorStyle.width,
                fontSize: inlineEditorStyle.fontSize,
                lineHeight: inlineEditorStyle.lineHeight,
                color: inlineEditorStyle.color,
                textAlign: inlineEditorStyle.textAlign,
              }}
              className={`z-30 resize-none overflow-hidden bg-transparent p-0 outline-none caret-cobalt ${inlineEditorStyle.fontClass}`}
            />
          )}

          {isHydrated && board.elements.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-sm border border-rule-strong bg-paper/95 px-4 py-2 text-xs text-ink-muted shadow-[0_6px_20px_-12px_rgba(27,26,23,0.18)]">
                <span>
                  Pick <strong className="font-medium text-ink">Rectangle</strong>,{" "}
                  <strong className="font-medium text-ink">Draw</strong>, or{" "}
                  <strong className="font-medium text-ink">Text</strong> above—then
                  open <strong className="font-medium text-ink">Guided View</strong>{" "}
                  to frame steps.
                </span>
                <button
                  type="button"
                  onClick={handleLoadSampleBoard}
                  className="cursor-pointer font-medium text-cobalt underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  Load workshop sample
                </button>
              </div>
            </div>
          )}

          {(tool === "frame" || reframingStep) && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
              <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-sm border border-cobalt/40 bg-cobalt-tint px-3.5 py-2 font-mono text-[11px] text-cobalt shadow-[0_6px_20px_-12px_rgba(27,77,255,0.22)]">
                <span>
                  {reframingStep
                    ? `Reframing “${reframingStep.title}” — drag a new focus area on the board`
                    : guidedFrameMode
                      ? "Drag across any area on the board to frame a Guided View shot"
                      : "Drag on the canvas to draw a named Frame / service boundary"}
                </span>
                {reframingStep && selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => applyReframeToStep(reframingStep.id)}
                    className="cursor-pointer rounded-xs bg-cobalt px-2 py-0.5 text-[10.5px] font-medium text-white"
                  >
                    Use selection
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setReframingStepId(null);
                    setGuidedFrameMode(false);
                    setDraftFrameRect(null);
                    setTool("select");
                  }}
                  className="cursor-pointer underline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {findOpen && !isPreviewing && (
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet/98 px-2.5 py-1.5 shadow-lg backdrop-blur-xs">
              <input
                ref={findInputRef}
                type="text"
                value={findQuery}
                onChange={(e) => {
                  setFindQuery(e.target.value);
                  setFindMatchIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setFindOpen(false);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    focusFoundMatch(e.shiftKey ? findMatchIdx - 1 : findMatchIdx + 1);
                  }
                }}
                placeholder="Find on canvas…"
                className="h-6 w-40 bg-transparent text-xs text-ink placeholder:text-ink-soft focus:outline-none"
              />
              <span className="font-mono text-[10px] text-ink-soft">
                {findMatches.length === 0
                  ? "0/0"
                  : `${(findMatchIdx % findMatches.length) + 1}/${findMatches.length}`}
              </span>
              <button
                type="button"
                disabled={findMatches.length === 0}
                onClick={() => focusFoundMatch(findMatchIdx - 1)}
                aria-label="Previous match"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs border border-rule text-xs text-ink hover:border-cobalt hover:text-cobalt disabled:opacity-40"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={findMatches.length === 0}
                onClick={() => focusFoundMatch(findMatchIdx + 1)}
                aria-label="Next match"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs border border-rule text-xs text-ink hover:border-cobalt hover:text-cobalt disabled:opacity-40"
              >
                ↓
              </button>
              <button
                type="button"
                onClick={() => setFindOpen(false)}
                aria-label="Close find bar"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs text-xs text-ink-soft hover:bg-paper hover:text-ink"
              >
                ×
              </button>
            </div>
          )}

          <AnimatePresence>
            {!isPreviewing && !inlineEditId && selectedElements.length > 0 && (
              <motion.aside
                key={singleSelected ? singleSelected.id : "multi"}
                initial={prefersReducedMotion ? false : { opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                aria-label="Selection properties"
                className={`fixed inset-x-0 bottom-0 z-30 max-h-[46dvh] w-full min-w-0 overflow-x-hidden overflow-y-auto rounded-t-lg border-t border-rule-strong bg-paper/98 p-3.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] shadow-[0_-10px_28px_-14px_rgba(27,26,23,0.22)] backdrop-blur-xs sm:absolute sm:inset-x-auto sm:top-3 sm:bottom-auto sm:z-10 sm:max-h-[calc(100dvh-1.5rem)] sm:w-[280px] sm:rounded-md sm:border sm:p-3 sm:pb-3 sm:shadow-[0_1px_2px_rgba(27,26,23,0.05),0_12px_24px_-16px_rgba(27,26,23,0.18)] sm:transition-[left] sm:duration-200 sm:ease-out ${
                  switcherOpen ? "sm:left-[268px]" : "sm:left-3"
                }`}
              >
                {singleSelected ? (
                  <div className="space-y-2.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono text-[10px] tracking-[0.1em] text-cobalt uppercase">
                        {singleSelected.type}
                      </span>
                      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-1 gap-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCommentTargetOverride(null);
                            setCheckpointsOpen(false);
                            setCommentsOpen(true);
                          }}
                          title="Add comment on this object"
                          className="cursor-pointer rounded-xs px-1.5 py-0.5 text-[11px] font-medium text-cobalt hover:bg-cobalt-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        >
                          Comment
                        </button>
                        <button
                          type="button"
                          onClick={duplicateSelected}
                          title="Duplicate (Cmd/Ctrl+D)"
                          className="cursor-pointer rounded-xs px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={deleteSelected}
                          className="cursor-pointer rounded-xs px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-ink hover:text-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedIds(new Set())}
                          aria-label="Close selection panel"
                          className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[11px] text-ink-subtle hover:bg-sheet hover:text-ink sm:hidden"
                        >
                          Done
                        </button>
                      </div>
                    </div>

                    {(singleSelected.type === "rectangle" ||
                      singleSelected.type === "diamond" ||
                      singleSelected.type === "ellipse") && (
                      <div>
                        <label
                          htmlFor="shape-label-input"
                          className="mb-1 block font-mono text-[10px] text-ink-subtle"
                        >
                          Label
                        </label>
                        <input
                          id="shape-label-input"
                          type="text"
                          value={singleSelected.label ?? ""}
                          onChange={(e) =>
                            updateElementLive(singleSelected.id, (el) =>
                              isShapeElement(el)
                                ? { ...el, label: e.target.value }
                                : el
                            )
                          }
                          onBlur={finishFieldEdit}
                          placeholder="Add label…"
                          className="h-8 w-full rounded-sm border border-rule-strong bg-sheet px-2 text-xs text-ink placeholder:text-ink-subtle"
                        />
                      </div>
                    )}

                    {singleSelected.type === "text" && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1">
                          {(["sans", "note", "mono"] as const).map((variant) => (
                            <button
                              key={variant}
                              type="button"
                              onClick={() =>
                                updateElementImmediate(singleSelected.id, (el) =>
                                  el.type === "text" ? { ...el, variant } : el
                                )
                              }
                              className={`flex-1 cursor-pointer rounded-xs border py-1 font-mono text-[10px] capitalize ${
                                (singleSelected.variant ?? "sans") === variant
                                  ? "border-cobalt bg-cobalt-tint text-cobalt"
                                  : "border-rule bg-sheet text-ink-muted"
                              }`}
                            >
                              {variant}
                            </button>
                          ))}
                        </div>
                        <p className="font-mono text-[9.5px] text-ink-subtle">
                          Double-click text on canvas to edit
                        </p>
                      </div>
                    )}

                    {singleSelected.type === "frame" && (
                      <div className="space-y-2">
                        <div>
                          <label
                            htmlFor="frame-name-input"
                            className="mb-1 block font-mono text-[10px] text-ink-subtle"
                          >
                            Frame name
                          </label>
                          <input
                            id="frame-name-input"
                            type="text"
                            value={singleSelected.name}
                            onChange={(e) =>
                              updateElementLive(singleSelected.id, (el) =>
                                el.type === "frame"
                                  ? { ...el, name: e.target.value }
                                  : el
                              )
                            }
                            onBlur={finishFieldEdit}
                            placeholder="e.g. Auth Boundary"
                            className="h-8 w-full rounded-sm border border-rule-strong bg-sheet px-2 font-mono text-xs text-ink placeholder:text-ink-subtle"
                          />
                        </div>
                        <p className="font-mono text-[9.5px] text-ink-subtle">
                          Dragging a frame moves everything inside it
                        </p>
                      </div>
                    )}

                    {singleSelected.type === "arrow" && (
                      <div className="space-y-2">
                        <div>
                          <label
                            htmlFor="arrow-label-input"
                            className="mb-1 block font-mono text-[10px] text-ink-subtle"
                          >
                            Arrow label
                          </label>
                          <input
                            id="arrow-label-input"
                            type="text"
                            value={singleSelected.label ?? ""}
                            onChange={(e) =>
                              updateElementLive(singleSelected.id, (el) =>
                                el.type === "arrow"
                                  ? { ...el, label: e.target.value }
                                  : el
                              )
                            }
                            onBlur={finishFieldEdit}
                            placeholder="e.g. Open sheet"
                            className="h-8 w-full rounded-sm border border-rule-strong bg-sheet px-2 font-mono text-xs text-ink placeholder:text-ink-subtle"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-ink-subtle">Route</span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ["straight", "Direct"],
                                ["elbow", "Elbow"],
                                ["curved", "Curve"],
                              ] as const
                            ).map(([rt, lbl]) => (
                              <button
                                key={rt}
                                type="button"
                                onClick={() =>
                                  updateElementImmediate(singleSelected.id, (el) =>
                                    el.type === "arrow"
                                      ? { ...el, routing: rt as ArrowRouting }
                                      : el
                                  )
                                }
                                className={`cursor-pointer rounded-xs border px-1.5 py-0.5 font-mono text-[9.5px] ${
                                  (singleSelected.routing ?? "straight") === rt
                                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                                    : "border-rule bg-sheet text-ink-muted"
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="font-mono text-[9.5px] text-ink-subtle">
                          {singleSelected.startBinding || singleSelected.endBinding
                            ? "Attached to shape — moves automatically"
                            : "Drag endpoints onto shapes to attach"}
                        </p>
                      </div>
                    )}

                    <div className="space-y-2 border-t border-rule pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-subtle">Stroke</span>
                        <div className="flex flex-wrap items-center gap-1">
                          {STROKE_PALETTE.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              aria-label={`Set stroke to ${c.label}`}
                              onClick={() =>
                                updateElementImmediate(singleSelected.id, (el) => ({
                                  ...el,
                                  stroke: c.id,
                                }))
                              }
                              className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded-xs border ${
                                singleSelected.stroke === c.id
                                  ? "border-cobalt bg-cobalt-tint"
                                  : "border-rule bg-sheet"
                              }`}
                            >
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${
                                  c.id === "ink" && darkCanvas ? "bg-[#F3F0E8]" : c.bg
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      {(isShapeElement(singleSelected) ||
                        singleSelected.type === "frame") && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-ink-subtle">Fill</span>
                          <div className="flex flex-wrap items-center gap-1">
                            {FILL_PALETTE.map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                aria-label={`Set fill to ${f.label}`}
                                onClick={() =>
                                  updateElementImmediate(singleSelected.id, (el) =>
                                    isShapeElement(el) || el.type === "frame"
                                      ? { ...el, fill: f.id }
                                      : el
                                  )
                                }
                                className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded-xs border ${
                                  (singleSelected.fill ?? "sheet") === f.id
                                    ? "border-cobalt ring-1 ring-cobalt"
                                    : "border-rule-strong"
                                } ${f.bg}`}
                              >
                                {f.id === "none" && (
                                  <span className="font-mono text-[9px] text-ink-subtle">/</span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-subtle">Width</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              [1.5, "Thin"],
                              [2.25, "Med"],
                              [3.25, "Bold"],
                            ] as const
                          ).map(([w, lbl]) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() =>
                                updateElementImmediate(singleSelected.id, (el) => ({
                                  ...el,
                                  strokeWidth: w,
                                }))
                              }
                              className={`cursor-pointer rounded-xs border px-1.5 py-0.5 font-mono text-[9.5px] ${
                                (singleSelected.strokeWidth ?? 1.5) === w
                                  ? "border-cobalt bg-cobalt-tint text-cobalt"
                                  : "border-rule bg-sheet text-ink-muted"
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-subtle">Style</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ["solid", "Solid"],
                              ["dashed", "Dash"],
                              ["dotted", "Dot"],
                            ] as const
                          ).map(([st, lbl]) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                updateElementImmediate(singleSelected.id, (el) => ({
                                  ...el,
                                  strokeStyle: st,
                                  ...(el.type === "arrow" || el.type === "rectangle" || el.type === "diamond"
                                    ? { dashed: st === "dashed" }
                                    : {}),
                                }))
                              }
                              className={`cursor-pointer rounded-xs border px-1.5 py-0.5 font-mono text-[9.5px] ${
                                (singleSelected.strokeStyle ??
                                  ((singleSelected.type === "arrow" ||
                                    singleSelected.type === "rectangle" ||
                                    singleSelected.type === "diamond") &&
                                  singleSelected.dashed
                                    ? "dashed"
                                    : "solid")) === st
                                  ? "border-cobalt bg-cobalt-tint text-cobalt"
                                  : "border-rule bg-sheet text-ink-muted"
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(singleSelected.type === "rectangle" ||
                        singleSelected.type === "diamond") && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-ink-subtle">Edges</span>
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                ["rounded", "Round"],
                                ["sharp", "Sharp"],
                              ] as const
                            ).map(([ed, lbl]) => (
                              <button
                                key={ed}
                                type="button"
                                onClick={() =>
                                  updateElementImmediate(singleSelected.id, (el) =>
                                    el.type === "rectangle" || el.type === "diamond"
                                      ? { ...el, edgeStyle: ed }
                                      : el
                                  )
                                }
                                className={`cursor-pointer rounded-xs border px-2 py-0.5 font-mono text-[9.5px] ${
                                  (singleSelected.edgeStyle ?? "rounded") === ed
                                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                                    : "border-rule bg-sheet text-ink-muted"
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {(isShapeElement(singleSelected) ||
                        singleSelected.type === "arrow") && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-ink-subtle">Feel</span>
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                [0, "Clean"],
                                [1, "Sketchy"],
                              ] as const
                            ).map(([r, lbl]) => (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() =>
                                  updateElementImmediate(singleSelected.id, (el) => ({
                                    ...el,
                                    roughness: r,
                                  }))
                                }
                                className={`cursor-pointer rounded-xs border px-2 py-0.5 font-mono text-[9.5px] ${
                                  (singleSelected.roughness ?? 0) === r
                                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                                    : "border-rule bg-sheet text-ink-muted"
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-subtle">
                          Opacity {Math.round((singleSelected.opacity ?? 1) * 100)}%
                        </span>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={10}
                          aria-label="Opacity"
                          value={Math.round((singleSelected.opacity ?? 1) * 100)}
                          onChange={(e) =>
                            updateElementImmediate(singleSelected.id, (el) => ({
                              ...el,
                              opacity: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-24 accent-cobalt"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-subtle">Layers</span>
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              ["back", "⤓", "Send to back"],
                              ["backward", "↓", "Send backward"],
                              ["forward", "↑", "Bring forward"],
                              ["front", "⤒", "Bring to front"],
                            ] as const
                          ).map(([dir, icon, title]) => (
                            <button
                              key={dir}
                              type="button"
                              title={title}
                              aria-label={title}
                              onClick={() => reorderSelected(dir)}
                              className="cursor-pointer rounded-xs border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[10px] text-ink hover:border-cobalt hover:text-cobalt"
                            >
                              {icon}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={copySelectedStyle}
                          title="Copy style (Alt+Cmd/Ctrl+C)"
                          className="cursor-pointer rounded-xs border border-rule bg-sheet py-0.5 font-mono text-[10px] text-ink-muted hover:border-cobalt hover:text-cobalt"
                        >
                          Copy style
                        </button>
                        <button
                          type="button"
                          onClick={pasteSelectedStyle}
                          disabled={!copiedStyle}
                          title="Paste style (Alt+Cmd/Ctrl+V)"
                          className="cursor-pointer rounded-xs border border-rule bg-sheet py-0.5 font-mono text-[10px] text-ink-muted hover:border-cobalt hover:text-cobalt disabled:opacity-40"
                        >
                          Paste style
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        reframingStep
                          ? applyReframeToStep(reframingStep.id)
                          : singleSelected.type === "frame"
                            ? openStepDraft({
                                x: singleSelected.x,
                                y: singleSelected.y,
                                width: singleSelected.width,
                                height: singleSelected.height,
                              })
                            : openStepDraft()
                      }
                      className="w-full cursor-pointer rounded-sm border border-cobalt/35 bg-cobalt-tint py-1.5 text-xs font-medium text-cobalt transition-colors hover:bg-cobalt hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                    >
                      {reframingStep
                        ? "Use selection for frame"
                        : singleSelected.type === "frame"
                          ? "+ Guided View step from frame"
                          : "+ Frame step from selection"}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] tracking-[0.08em] text-cobalt uppercase">
                        {selectedElements.length} objects selected
                      </span>
                      <button
                        type="button"
                        onClick={deleteSelected}
                        className="cursor-pointer rounded-xs px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-ink hover:text-sheet"
                      >
                        Delete
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={duplicateSelected}
                        title="Duplicate (Cmd/Ctrl+D)"
                        className="cursor-pointer rounded-sm border border-rule-strong bg-sheet py-1 font-mono text-[11px] text-ink hover:border-cobalt hover:text-cobalt"
                      >
                        Duplicate
                      </button>
                      {selectedElements.some((el) => Boolean(el.groupId)) ? (
                        <button
                          type="button"
                          onClick={ungroupSelected}
                          title="Ungroup (Cmd/Ctrl+Shift+G)"
                          className="cursor-pointer rounded-sm border border-rule-strong bg-sheet py-1 font-mono text-[11px] text-ink hover:border-cobalt hover:text-cobalt"
                        >
                          Ungroup
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={groupSelected}
                          title="Group (Cmd/Ctrl+G)"
                          className="cursor-pointer rounded-sm border border-rule-strong bg-sheet py-1 font-mono text-[11px] text-ink hover:border-cobalt hover:text-cobalt"
                        >
                          Group
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5 border-t border-rule pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-ink-subtle">Align</span>
                        <div className="grid grid-cols-6 gap-1">
                          {(
                            [
                              ["left", "⫷", "Align left"],
                              ["center-x", "⫿", "Align horizontal center"],
                              ["right", "⫸", "Align right"],
                              ["top", "⊤", "Align top"],
                              ["center-y", "⊶", "Align vertical middle"],
                              ["bottom", "⊥", "Align bottom"],
                            ] as const
                          ).map(([kind, icon, title]) => (
                            <button
                              key={kind}
                              type="button"
                              title={title}
                              aria-label={title}
                              onClick={() => alignSelected(kind)}
                              className="cursor-pointer rounded-xs border border-rule bg-sheet px-1 py-0.5 font-mono text-[10px] text-ink hover:border-cobalt hover:text-cobalt"
                            >
                              {icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      {selectedElements.length >= 3 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-ink-subtle">Distribute</span>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => distributeSelected("horizontal")}
                              className="cursor-pointer rounded-xs border border-rule bg-sheet px-2 py-0.5 font-mono text-[10px] text-ink hover:border-cobalt hover:text-cobalt"
                            >
                              Horiz
                            </button>
                            <button
                              type="button"
                              onClick={() => distributeSelected("vertical")}
                              className="cursor-pointer rounded-xs border border-rule bg-sheet px-2 py-0.5 font-mono text-[10px] text-ink hover:border-cobalt hover:text-cobalt"
                            >
                              Vert
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        reframingStep
                          ? applyReframeToStep(reframingStep.id)
                          : openStepDraft()
                      }
                      className="w-full cursor-pointer rounded-sm bg-cobalt py-1.5 text-xs font-medium text-white hover:bg-cobalt-deep"
                    >
                      {reframingStep
                        ? "Use selection for frame"
                        : "+ Frame step from selection"}
                    </button>
                  </div>
                )}
              </motion.aside>
            )}
          </AnimatePresence>

          {!isPreviewing && (
            <div
              className={`absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex items-center gap-1 rounded-sm border border-rule-strong bg-paper/95 p-1 shadow-[0_1px_2px_rgba(27,26,23,0.06)] transition-[left] duration-200 ease-out ${
                switcherOpen ? "left-[268px]" : "left-3"
              }`}
              role="group"
              aria-label="Zoom and view controls"
            >
              <button
                type="button"
                onClick={() => handleZoomBy(1 / 1.2)}
                aria-label="Zoom out"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet sm:h-7 sm:w-7"
              >
                −
              </button>
              <span className="min-w-[38px] text-center font-mono text-[10.5px] text-ink-muted">
                {Math.round(camera.zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => handleZoomBy(1.2)}
                aria-label="Zoom in"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet sm:h-7 sm:w-7"
              >
                +
              </button>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-rule-strong" />
              <button
                type="button"
                onClick={handleFitToContent}
                className="inline-flex h-8 cursor-pointer items-center px-2 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink sm:h-7"
              >
                Fit
              </button>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-rule-strong" />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBackgroundMenuOpen((open) => !open)}
                  aria-label="Canvas background"
                  aria-expanded={backgroundMenuOpen}
                  title={`Canvas background: ${CANVAS_BACKGROUNDS.find((background) => background.id === board.canvasBackground)?.name ?? "Drafting paper"}`}
                  className="inline-flex h-7 items-center gap-1.5 rounded-xs px-2 text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink"
                >
                  <span className="h-3.5 w-3.5 rounded-[4px] border border-rule-strong" style={{ backgroundColor: getCanvasBackgroundColor(board.canvasBackground, darkCanvas) }} />
                  <span className="hidden sm:inline">{CANVAS_BACKGROUNDS.find((background) => background.id === board.canvasBackground)?.name ?? "Drafting paper"}</span>
                </button>
                {backgroundMenuOpen && (
                  <div className="absolute bottom-full left-0 z-30 mb-2 w-48 rounded-sm border border-rule-strong bg-sheet p-2 shadow-lg" role="radiogroup" aria-label="Choose canvas background">
                    <p className="px-1 pb-1.5 font-mono text-[10px] uppercase tracking-wide text-ink-subtle">Canvas background</p>
                    {CANVAS_BACKGROUNDS.map((background) => (
                      <button
                        key={background.id}
                        type="button"
                        role="radio"
                        aria-checked={board.canvasBackground === background.id}
                        onClick={() => handleSetCanvasBackground(background.id)}
                        className="flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left text-xs text-ink hover:bg-paper"
                      >
                        <span className={`h-4 w-4 rounded-[4px] border ${board.canvasBackground === background.id ? "border-cobalt ring-1 ring-cobalt" : "border-rule-strong"}`} style={{ backgroundColor: getCanvasBackgroundColor(background.id, darkCanvas) }} />
                        {background.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-rule-strong sm:block" />
              <button
                type="button"
                onClick={() => setMinimapOpen((v) => !v)}
                aria-pressed={minimapOpen}
                title="Toggle minimap"
                className={`hidden h-7 cursor-pointer items-center rounded-xs px-2 font-mono text-[10.5px] sm:inline-flex ${
                  minimapOpen
                    ? "bg-cobalt-soft text-cobalt"
                    : "text-ink-muted hover:bg-sheet hover:text-ink"
                }`}
              >
                Map
              </button>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                title="Command palette (Cmd/Ctrl+K)"
                className="hidden h-7 cursor-pointer items-center rounded-xs px-2 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink sm:inline-flex"
              >
                ⌘K
              </button>
              <button
                type="button"
                onClick={() => setShortcutsOpen(true)}
                title="Keyboard shortcuts (?)"
                aria-label="Keyboard shortcuts"
                className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-xs font-mono text-[11px] text-ink-muted hover:bg-sheet hover:text-ink sm:inline-flex"
              >
                ?
              </button>
            </div>
          )}

          {!isPreviewing && minimapOpen && (
            <div className="absolute right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 hidden sm:block">
              <CanvasMinimap
                elements={board.elements}
                camera={camera}
                viewport={viewport}
                onNavigate={(nextCam) => {
                  cameraRef.current = nextCam;
                  setCamera(nextCam);
                }}
                onClose={() => setMinimapOpen(false)}
              />
            </div>
          )}

          <div className="pointer-events-none absolute right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 rounded-sm border border-rule bg-paper/92 px-2 py-1 font-mono text-[10px] text-ink-muted uppercase sm:hidden">
            {tool === "pan" ? "Pan mode" : `${tool} mode`}
          </div>

        </div>

        {!isPreviewing && (
          <ArchitectureStencilsDialog
            open={stencilsOpen || stencilsPinned}
            pinned={stencilsPinned}
            onClose={() => {
              setStencilsOpen(false);
              if (stencilsPinned) handlePinStencils(false);
            }}
            onPinnedChange={handlePinStencils}
            onInsertStencil={handleInsertStencil}
            onInsertPattern={handleInsertPattern}
            onInsertPersonalStencil={handleInsertPersonalStencil}
            selectedElements={selectedElements}
          />
        )}

        {guidedOpen && (
          <div
            aria-hidden="true"
            onClick={() => setGuidedOpen(false)}
            className="fixed inset-0 z-10 bg-ink/20 md:hidden"
          />
        )}

        {guidedOpen && (
          <aside
            aria-label="Guided View walkthrough editor"
            className="fixed inset-y-0 right-0 z-20 flex w-[292px] max-w-[90vw] shrink-0 flex-col border-l border-rule bg-paper pb-[env(safe-area-inset-bottom)] shadow-[-8px_0_24px_-16px_rgba(27,26,23,0.18)] md:static md:w-[304px] md:pb-0 md:shadow-none"
          >
            <div className="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
              <div>
                <h2 className="font-display text-sm font-semibold text-ink">
                  Guided View
                </h2>
                <p className="font-mono text-[10px] text-ink-subtle">
                  Frame shots across your board
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {board.steps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => startPreview(0)}
                    className="cursor-pointer rounded-sm bg-cobalt px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cobalt-deep"
                  >
                    Preview
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGuidedOpen(false)}
                  aria-label="Close Guided View panel"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-xs text-ink-muted hover:bg-sheet hover:text-ink md:hidden"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 border-b border-rule px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => openStepDraft()}
                title="Preview a focus frame from your selection or current view, then name and save the step"
                className="flex-1 cursor-pointer rounded-sm bg-ink px-3 py-1.5 text-xs font-medium text-sheet transition-colors hover:bg-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                + Add step
              </button>
              <button
                type="button"
                onClick={() => {
                  setReframingStepId(null);
                  setPendingStepDraft(null);
                  if (tool === "frame" && guidedFrameMode) {
                    setGuidedFrameMode(false);
                    setTool("select");
                  } else {
                    setGuidedFrameMode(true);
                    setTool("frame");
                  }
                }}
                aria-pressed={tool === "frame" && guidedFrameMode && !reframingStepId}
                title="Drag a custom focus box anywhere on the board"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  tool === "frame" && guidedFrameMode && !reframingStepId
                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                    : "border-rule-strong bg-sheet text-ink hover:border-ink"
                }`}
              >
                <ToolIcon tool="frame" />
                <span>Frame area</span>
              </button>
            </div>

            {pendingStepDraft && (
              <div className="border-b border-cobalt/35 bg-cobalt-tint/55 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] font-medium tracking-[0.08em] text-cobalt uppercase">
                    Previewing shot
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingStepDraft(null);
                      setTool("frame");
                    }}
                    className="cursor-pointer font-mono text-[10px] text-cobalt underline"
                  >
                    Redraw box
                  </button>
                </div>

                <input
                  type="text"
                  autoFocus
                  aria-label="New step title"
                  value={pendingStepDraft.title}
                  onChange={(e) =>
                    setPendingStepDraft((prev) =>
                      prev ? { ...prev, title: e.target.value } : null
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") savePendingStepDraft();
                    if (e.key === "Escape") setPendingStepDraft(null);
                  }}
                  placeholder="Name this step…"
                  className="mb-1.5 h-8 w-full rounded-xs border border-cobalt/45 bg-sheet px-2 text-xs font-medium text-ink placeholder:text-ink-subtle"
                />

                <textarea
                  rows={2}
                  aria-label="New step caption"
                  value={pendingStepDraft.caption}
                  onChange={(e) =>
                    setPendingStepDraft((prev) =>
                      prev ? { ...prev, caption: e.target.value } : null
                    )
                  }
                  placeholder="Optional caption for viewers…"
                  className="w-full resize-none rounded-xs border border-rule-strong bg-sheet p-1.5 text-[11.5px] leading-snug text-ink placeholder:text-ink-subtle"
                />

                <div className="mt-2 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPendingStepDraft(null)}
                    className="h-7 cursor-pointer rounded-xs border border-rule-strong bg-sheet px-2.5 text-[11px] font-medium text-ink-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={savePendingStepDraft}
                    className="h-7 cursor-pointer rounded-xs bg-cobalt px-3 text-[11px] font-medium text-white hover:bg-cobalt-deep"
                  >
                    Save step
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {board.steps.length === 0 && !pendingStepDraft ? (
                <div className="rounded-sm border border-dashed border-rule-strong bg-sheet/70 p-3.5 text-xs leading-relaxed text-ink-muted">
                  Select objects on the board or click{" "}
                  <span className="font-medium text-ink">Frame area</span>, then
                  click <span className="font-medium text-ink">+ Add step</span>{" "}
                  to preview the shot and save it.
                </div>
              ) : (
                board.steps.map((step, idx) => {
                  const isFocused = activeAuthorStepId === step.id;
                  const isReframingThis = reframingStepId === step.id;
                  return (
                    <div
                      key={step.id}
                      onClick={() => {
                        setActiveAuthorStepId(step.id);
                        fitRectToView(step.focus, false, 72);
                      }}
                      className={`rounded-sm border p-2.5 transition-colors ${
                        isFocused || isReframingThis
                          ? "border-cobalt bg-cobalt-tint/45"
                          : "border-rule-strong bg-sheet hover:border-ink-subtle"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-medium text-cobalt">
                          STEP 0{idx + 1}
                        </span>
                        <div
                          className="flex items-center gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setCommentTargetOverride({
                                targetType: "step",
                                targetId: step.id,
                                label: `Step ${idx + 1}: ${step.title}`,
                              });
                              setCheckpointsOpen(false);
                              setCommentsOpen(true);
                            }}
                            title="Comment on this walkthrough step"
                            className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10px] text-ink-muted hover:bg-paper hover:text-cobalt"
                          >
                            Comment
                          </button>
                          <button
                            type="button"
                            onClick={() => startReframingStep(step)}
                            title="Reframe this step without losing its title or caption"
                            className={`cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                              isReframingThis
                                ? "bg-cobalt text-white"
                                : "text-ink-muted hover:bg-paper hover:text-cobalt"
                            }`}
                          >
                            Reframe
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStep(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move step ${idx + 1} up`}
                            title="Move up"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs text-xs text-ink-muted hover:bg-paper hover:text-ink disabled:opacity-35"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStep(idx, 1)}
                            disabled={idx === board.steps.length - 1}
                            aria-label={`Move step ${idx + 1} down`}
                            title="Move down"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs text-xs text-ink-muted hover:bg-paper hover:text-ink disabled:opacity-35"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteStep(step.id)}
                            aria-label={`Delete step ${idx + 1}`}
                            title="Delete step"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs text-xs text-ink-muted hover:bg-ink hover:text-sheet"
                          >
                            ×
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        aria-label={`Step ${idx + 1} title`}
                        value={step.title}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          updateStepLive(step.id, (s) => ({
                            ...s,
                            title: e.target.value,
                          }))
                        }
                        onBlur={finishFieldEdit}
                        placeholder="Step title"
                        className="mb-1.5 h-7 w-full rounded-xs border border-rule bg-paper/70 px-2 text-xs font-medium text-ink placeholder:text-ink-subtle focus-visible:border-cobalt"
                      />

                      <textarea
                        rows={2}
                        aria-label={`Step ${idx + 1} caption`}
                        value={step.caption}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          updateStepLive(step.id, (s) => ({
                            ...s,
                            caption: e.target.value,
                          }))
                        }
                        onBlur={finishFieldEdit}
                        placeholder="Optional caption…"
                        className="w-full resize-none rounded-xs border border-rule bg-paper/70 p-1.5 text-[11.5px] leading-snug text-ink-muted placeholder:text-ink-subtle focus-visible:border-cobalt"
                      />

                      <div
                        className="mt-1.5 flex items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="font-mono text-[9.5px] text-ink-subtle">
                          Failure scenario
                        </span>
                        <select
                          aria-label={`Attach failure scenario to step ${idx + 1}`}
                          value={step.failureScenarioId ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            commit((prev) => ({
                              ...prev,
                              steps: prev.steps.map((s) =>
                                s.id === step.id
                                  ? {
                                      ...s,
                                      failureScenarioId:
                                        val === "redis-outage" ||
                                        val === "duplicate-webhook" ||
                                        val === "hot-partition"
                                          ? val
                                          : undefined,
                                    }
                                  : s
                              ),
                            }));
                          }}
                          className="h-6 max-w-[155px] cursor-pointer rounded-xs border border-rule bg-paper px-1.5 font-mono text-[9.5px] text-ink focus:border-cobalt focus:outline-none"
                        >
                          <option value="">None</option>
                          {FAILURE_SCENARIO_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-rule px-3.5 py-2 font-mono text-[10px] text-ink-subtle">
              <button
                type="button"
                onClick={handleLoadSampleBoard}
                className="cursor-pointer hover:text-cobalt"
              >
                Load sample
              </button>
              {board.elements.length > 0 && (
                <button
                  type="button"
                  onClick={() => setClearBoardConfirmOpen(true)}
                  className="cursor-pointer hover:text-ink"
                >
                  Clear sheet
                </button>
              )}
            </div>
          </aside>
        )}
        <BoardCommentsDrawer
          open={commentsOpen}
          onClose={() => setCommentsOpen(false)}
          threads={commentThreads}
          elements={board.elements}
          steps={board.steps}
          activeTarget={activeCommentTarget}
          busy={commentsBusy}
          error={commentsError}
          onCreateThread={handleCreateCommentThread}
          onReply={handleReplyComment}
          onToggleResolved={handleToggleCommentResolved}
          onDelete={handleDeleteComment}
          onFocusTarget={handleFocusCommentTarget}
        />

        <BoardCheckpointsDrawer
          open={checkpointsOpen}
          onClose={() => setCheckpointsOpen(false)}
          checkpoints={checkpoints}
          busy={checkpointsBusy}
          error={checkpointsError}
          onSaveCheckpoint={handleSaveCheckpoint}
          onRestoreCheckpoint={handleRestoreCheckpoint}
          onRestoreAsCopy={handleRestoreCheckpointAsCopy}
          onDeleteCheckpoint={handleDeleteCheckpoint}
        />
      </div>
      {insertMenuPos && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40"
            onClick={() => setInsertMenuPos(null)}
          />
          <div
            role="menu"
            style={{ top: insertMenuPos.top, right: insertMenuPos.right }}
            className="fixed z-50 w-48 rounded-md border border-rule-strong bg-sheet p-1 shadow-md"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setInsertMenuPos(null);
                setStencilsOpen(true);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xs px-2.5 py-1.5 text-left text-xs text-ink hover:bg-paper hover:text-cobalt"
            >
              <span>Architecture block</span>
              <span className="font-mono text-[10px] text-ink-subtle">⊞</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setInsertMenuPos(null);
                setMermaidOpen(true);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xs px-2.5 py-1.5 text-left text-xs text-ink hover:bg-paper hover:text-cobalt"
            >
              <span>From Mermaid</span>
              <span className="font-mono text-[10px] text-ink-subtle">{"{}"}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setInsertMenuPos(null);
                imageInputRef.current?.click();
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xs px-2.5 py-1.5 text-left text-xs text-ink hover:bg-paper hover:text-cobalt"
            >
              <span>From Image</span>
              <span className="font-mono text-[10px] text-ink-subtle">img</span>
            </button>
            <div className="my-1 h-px bg-rule" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setInsertMenuPos(null);
                setExportOpen(true);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xs px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-paper hover:text-cobalt"
            >
              <span>Export…</span>
              <span className="font-mono text-[10px] text-ink-subtle">PDF/PNG</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setInsertMenuPos(null);
                void handleCopyAsMermaid();
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xs px-2.5 py-1.5 text-left text-xs text-ink hover:bg-paper hover:text-cobalt"
            >
              <span>Copy as Mermaid</span>
              <span className="font-mono text-[10px] text-ink-subtle">.mmd</span>
            </button>
          </div>
        </>
      )}

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) insertImageFromFile(file);
          e.target.value = "";
        }}
      />

      <MermaidImportDialog
        open={mermaidOpen}
        existingElements={board.elements}
        onClose={() => setMermaidOpen(false)}
        onInsert={handleInsertMermaidElements}
      />

      <ShareBoardDialog
        open={shareOpen}
        boardTitle={boardTitle}
        localBoardId={storageMode === "local" ? boardId : undefined}
        isSignedIn={isSignedIn}
        authConfigured={authConfigured}
        cloudPublish={cloudPublishProps}
        onPrepareGuestPublish={handlePrepareGuestPublish}
        onImportLocalAndPublish={handleImportLocalAndPublish}
        elements={board.elements}
        steps={board.steps}
        canvasBackground={board.canvasBackground}
        onToast={(msg) => setToastMessage(msg)}
        onClose={() => setShareOpen(false)}
      />

      <ExportBoardDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title={boardTitle}
        elements={board.elements}
        steps={board.steps}
        canvasBackground={board.canvasBackground}
        darkMode={darkCanvas}
        onToast={(msg) => setToastMessage(msg)}
      />

      <CommandPaletteModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={commandPaletteItems}
      />

      <ShortcutsHelpModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <ConfirmDialog
        open={clearBoardConfirmOpen}
        eyebrow="Clear board"
        title="Clear this board?"
        description={`This removes ${board.elements.length} object${board.elements.length === 1 ? "" : "s"} and ${board.steps.length} Guided View step${board.steps.length === 1 ? "" : "s"}. You can restore everything with Undo right after clearing.`}
        confirmLabel="Clear board"
        cancelLabel="Keep board"
        destructive
        onConfirm={() => {
          handleClearBoard();
          setClearBoardConfirmOpen(false);
        }}
        onCancel={() => setClearBoardConfirmOpen(false)}
      />

      <ToastBanner
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
      />
    </motion.div>
  );
}
