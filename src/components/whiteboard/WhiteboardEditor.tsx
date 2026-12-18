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
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createUserJourneySampleBoard } from "@/data/sample-whiteboard";
import {
  getBoard,
  migrateLegacyBoardIfNeeded,
  saveBoard,
} from "@/lib/boards-storage";
import {
  computeCameraForRect,
  createId,
  findShapeAtPoint,
  getElementBounds,
  getSelectionBounds,
  hitTestElement,
  isShapeElement,
  normalizeRect,
  rectsIntersect,
  resolveArrowEndpoints,
} from "@/lib/whiteboard-geometry";
import type {
  ArrowElement,
  Camera,
  ElementStrokeColor,
  GuidedStep,
  Point,
  Rect,
  WhiteboardElement,
  WhiteboardTool,
} from "@/types/whiteboard";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  useWhiteboardIdPrefix,
} from "./WhiteboardElementsLayer";
import { BoardReader } from "./BoardReader";
import { ShareBoardDialog } from "./ShareBoardDialog";
import { useWhiteboardHistory, type BoardState } from "./useWhiteboardHistory";

const EMPTY_BOARD: BoardState = { elements: [], steps: [] };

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
      shapeType: "rectangle" | "ellipse";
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
      kind: "marquee";
      startWorld: Point;
    }
  | {
      kind: "frame";
      startWorld: Point;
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

const TOOL_ITEMS: { id: WhiteboardTool; label: string; shortcut: string }[] = [
  { id: "select", label: "Select", shortcut: "V" },
  { id: "pan", label: "Pan", shortcut: "H" },
  { id: "rectangle", label: "Rectangle", shortcut: "R" },
  { id: "ellipse", label: "Ellipse", shortcut: "O" },
  { id: "arrow", label: "Arrow", shortcut: "A" },
  { id: "freehand", label: "Draw", shortcut: "P" },
  { id: "text", label: "Text", shortcut: "T" },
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
    case "freehand":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M2.5 12.25C4.5 9 6 6.25 7.5 8.25C9 10.25 10.75 4.25 13.5 3.75" />
        </svg>
      );
    case "text":
      return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M3.5 3.5H12.5M8 3.5V13M6 13H10" />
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
}

export function WhiteboardEditor({ boardId }: WhiteboardEditorProps) {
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
  const [boardTitle, setBoardTitle] = useState("Untitled Board");
  const boardCreatedAtRef = useRef<string>(new Date().toISOString());
  const [tool, setTool] = useState<WhiteboardTool>("select");
  const [activeColor, setActiveColor] = useState<ElementStrokeColor>("ink");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [snapTargetId, setSnapTargetId] = useState<string | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
  const [draftFrameRect, setDraftFrameRect] = useState<Rect | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  // Guided View authoring, Preview & Share state
  const [guidedOpen, setGuidedOpen] = useState(true);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewStepIndex, setPreviewStepIndex] = useState(0);
  const [activeAuthorStepId, setActiveAuthorStepId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  // Camera & viewport
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1200, height: 760 });
  const [camera, setCamera] = useState<Camera>({ x: 80, y: 60, zoom: 1 });
  const cameraRef = useRef<Camera>(camera);
  const cameraAnimRef = useRef<{ stop: () => void } | null>(null);

  const boardRef = useRef<BoardState>(board);
  const interactionRef = useRef<InteractionState>({ kind: "none" });
  const editBaseRef = useRef<BoardState | null>(null);

  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  // Track canvas viewport dimensions
  useEffect(() => {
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

  // Restore this specific board from localStorage on mount
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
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
      reset({ elements: record.elements, steps: record.steps });

      if (record.elements.length > 0) {
        const bounds = getSelectionBounds(record.elements);
        if (bounds) {
          window.requestAnimationFrame(() => fitRectToView(bounds, true, 72));
        }
      }
      setIsHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [boardId, reset, fitRectToView]);

  // Autosave this board's elements, steps, and title to its own localStorage record
  useEffect(() => {
    if (!isHydrated || boardMissing) return;
    saveBoard({
      version: 1,
      id: boardId,
      title: boardTitle.trim() || "Untitled Board",
      elements: board.elements,
      steps: board.steps,
      createdAt: boardCreatedAtRef.current,
      updatedAt: new Date().toISOString(),
    });
  }, [boardId, boardTitle, board, isHydrated, boardMissing]);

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

  // Guided View actions
  const addGuidedStep = useCallback(
    (explicitFocus?: Rect) => {
      let focus: Rect | null = explicitFocus ?? null;

      if (!focus && draftFrameRect && draftFrameRect.width > 16 && draftFrameRect.height > 16) {
        focus = { ...draftFrameRect };
      }

      if (!focus && selectedIds.size > 0) {
        const chosen = boardRef.current.elements.filter((el) =>
          selectedIds.has(el.id)
        );
        const bounds = getSelectionBounds(chosen, boardRef.current.elements);
        if (bounds) {
          focus = {
            x: bounds.x - 28,
            y: bounds.y - 28,
            width: bounds.width + 56,
            height: bounds.height + 56,
          };
        }
      }

      if (!focus) {
        const cam = cameraRef.current;
        const pad = 40;
        focus = {
          x: (pad - cam.x) / cam.zoom,
          y: (pad - cam.y) / cam.zoom,
          width: Math.max((viewport.width - pad * 2) / cam.zoom, 200),
          height: Math.max((viewport.height - pad * 2) / cam.zoom, 160),
        };
      }

      const nextStepNumber = boardRef.current.steps.length + 1;
      const newStep: GuidedStep = {
        id: createId("step"),
        title: `Step ${nextStepNumber}`,
        caption: "",
        focus,
      };

      commit((prev) => ({
        ...prev,
        steps: [...prev.steps, newStep],
      }));
      setDraftFrameRect(null);
      setActiveAuthorStepId(newStep.id);
      setGuidedOpen(true);
      setTool("select");
    },
    [commit, draftFrameRect, selectedIds, viewport.width, viewport.height]
  );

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
    commit(() => sample);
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
    commit(() => EMPTY_BOARD);
    setSelectedIds(new Set());
    setDraftFrameRect(null);
    setActiveAuthorStepId(null);
    setIsPreviewing(false);
  }, [commit]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !isEditableTarget(event.target)) {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (isPreviewing || shareOpen) {
        return;
      }

      if (isEditableTarget(event.target)) return;

      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
        return;
      }
      if (
        (mod && event.key.toLowerCase() === "z" && event.shiftKey) ||
        (mod && event.key.toLowerCase() === "y")
      ) {
        event.preventDefault();
        redo();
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
        setTool("select");
        return;
      }

      const key = event.key.toLowerCase();
      if (!mod) {
        if (key === "v") setTool("select");
        else if (key === "h") setTool("pan");
        else if (key === "r") setTool("rectangle");
        else if (key === "o") setTool("ellipse");
        else if (key === "a") setTool("arrow");
        else if (key === "p") setTool("freehand");
        else if (key === "t") setTool("text");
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
    undo,
    redo,
    deleteSelected,
  ]);

  // Pointer handlers for canvas
  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (isPreviewing) return;
      cameraAnimRef.current?.stop();

      const svg = event.currentTarget;
      svg.setPointerCapture(event.pointerId);

      const world = screenToWorld(event.clientX, event.clientY);
      const effectiveTool: WhiteboardTool =
        event.button === 1 || spacePressed ? "pan" : tool;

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
        const newText: WhiteboardElement = {
          id: createId("text"),
          type: "text",
          x: world.x,
          y: world.y,
          width: 180,
          height: 36,
          text: "Note",
          fontSize: 15,
          variant: "sans",
          stroke: activeColor,
        };
        commit((prev) => ({
          ...prev,
          elements: [...prev.elements, newText],
        }));
        setSelectedIds(new Set([newText.id]));
        setTool("select");
        return;
      }

      if (effectiveTool === "rectangle" || effectiveTool === "ellipse") {
        const id = createId(effectiveTool === "rectangle" ? "rect" : "ellipse");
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

      if (effectiveTool === "arrow") {
        const id = createId("arrow");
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

      // Select tool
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
        } else if (selectedIds.has(hit.id)) {
          nextSelected = new Set(selectedIds);
        } else {
          nextSelected = new Set([hit.id]);
        }
        setSelectedIds(nextSelected);
        setActiveAuthorStepId(null);

        if (nextSelected.size > 0) {
          interactionRef.current = {
            kind: "move",
            startWorld: world,
            baseBoard: boardRef.current,
            selectedIds: nextSelected,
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
      commit,
      setLive,
      selectedIds,
    ]
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      const state = interactionRef.current;
      if (state.kind === "none") return;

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
        const dx = world.x - state.startWorld.x;
        const dy = world.y - state.startWorld.y;
        if (Math.hypot(dx, dy) > 1.5) state.moved = true;

        setLive(() => ({
          ...state.baseBoard,
          elements: state.baseBoard.elements.map((el) => {
            if (!state.selectedIds.has(el.id)) return el;
            if (el.type === "rectangle" || el.type === "ellipse" || el.type === "text") {
              return { ...el, x: el.x + dx, y: el.y + dy };
            }
            if (el.type === "freehand") {
              return {
                ...el,
                points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
              };
            }
            // Arrow: move unbound endpoints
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
            if (el.type === "rectangle" || el.type === "ellipse" || el.type === "text") {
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
      const state = interactionRef.current;
      interactionRef.current = { kind: "none" };
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      setSnapTargetId(null);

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
          addGuidedStep(draftFrameRect);
        } else {
          setDraftFrameRect(null);
          setTool("select");
        }
        return;
      }

      if (state.kind === "draw-shape") {
        // Give a crisp default size if the user just clicked instead of dragging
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
        setTool("select");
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
          // Discard accidental zero-length click
          setLive(() => state.baseBoard);
          setSelectedIds(new Set());
        } else {
          commitWithBase(state.baseBoard, current);
          setTool("select");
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
    [marqueeRect, draftFrameRect, addGuidedStep, commitWithBase, setLive]
  );

  // Start resize from handle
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

  // Inspector field editing with atomic blur commit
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

  const multiSelectionBounds = useMemo(() => {
    if (selectedElements.length <= 1) return null;
    return getSelectionBounds(selectedElements, board.elements);
  }, [selectedElements, board.elements]);

  const activeAuthorStep = activeAuthorStepId
    ? board.steps.find((s) => s.id === activeAuthorStepId) ?? null
    : null;

  const displayedFocusRect = activeAuthorStep?.focus ?? draftFrameRect;

  const displayedStepBadge = activeAuthorStep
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

  if (isPreviewing) {
    return (
      <BoardReader
        elements={board.elements}
        steps={board.steps}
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
      {/* Compact top toolbar */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/95 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/boards"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span aria-hidden="true" className="font-mono text-[11px]">
              ←
            </span>
            <span>My Boards</span>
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
            className="h-8 w-[140px] min-w-0 rounded-sm border border-transparent bg-transparent px-2 font-display text-[15px] font-semibold tracking-[-0.015em] text-ink transition-colors hover:border-rule-strong hover:bg-sheet focus-visible:border-cobalt focus-visible:bg-sheet focus-visible:outline-none sm:w-[190px]"
          />
        </div>

        {/* General-purpose whiteboard palette */}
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

            <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-rule-strong" />

            {/* Compact ink color selector */}
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Ink color">
              {(
                [
                  { id: "ink", label: "Charcoal ink", bg: "bg-[#1B1A17]" },
                  { id: "cobalt", label: "Cobalt accent", bg: "bg-[#1B4DFF]" },
                  { id: "muted", label: "Muted pencil", bg: "bg-[#7E786C]" },
                ] as const
              ).map((swatch) => (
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
                  <span className={`h-3 w-3 rounded-full ${swatch.bg}`} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Right controls: Undo/Redo, Guided View, Preview, Saved status */}
        <div className="order-2 flex items-center gap-1.5 lg:order-3">
          {!isPreviewing && (
            <>
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo (Cmd/Ctrl+Z)"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4.5 6.5H10.5C12.16 6.5 13.5 7.84 13.5 9.5C13.5 11.16 12.16 12.5 10.5 12.5H7" />
                  <path d="M6.75 4L4.25 6.5L6.75 9" />
                </svg>
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Cmd/Ctrl+Shift+Z)"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M11.5 6.5H5.5C3.84 6.5 2.5 7.84 2.5 9.5C2.5 11.16 3.84 12.5 5.5 12.5H9" />
                  <path d="M9.25 4L11.75 6.5L9.25 9" />
                </svg>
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
            onClick={() => setShareOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm bg-cobalt px-3 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span>Share</span>
          </button>

          <div
            className="hidden items-center gap-1.5 pl-1 font-mono text-[10px] text-ink-subtle md:flex"
            aria-live="polite"
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cobalt/80" />
            <span>Saved on this device</span>
          </div>
        </div>
      </header>

      {/* Main workspace: Canvas + optional Guided View drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Infinite whiteboard canvas */}
        <div ref={canvasRef} className="relative min-w-0 flex-1 overflow-hidden bg-sheet">
          <svg
            width={viewport.width}
            height={viewport.height}
            viewBox={`0 0 ${viewport.width} ${viewport.height}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            className={`block h-full w-full touch-none select-none ${canvasCursorClass}`}
          >
            <WhiteboardDefs idPrefix={idPrefix} />

            {/* Warm paper base + subtle grain texture */}
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="#FCFBF8" />
            <rect
              x="0"
              y="0"
              width={viewport.width}
              height={viewport.height}
              filter={`url(#${idPrefix}-paper-grain)`}
              opacity="0.04"
            />

            {/* Camera-transformed world layer */}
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
                activeFocusRect={displayedFocusRect}
                activeStepBadge={displayedStepBadge}
              />

              {/* Single-object selection box + 4 corner resize handles */}
              {!isPreviewing && singleSelected && singleBounds && (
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
                    const size = 8 / camera.zoom;
                    return (
                      <rect
                        key={h.id}
                        x={h.x - size / 2}
                        y={h.y - size / 2}
                        width={size}
                        height={size}
                        rx={1.5 / camera.zoom}
                        fill="#FCFBF8"
                        stroke="#1B4DFF"
                        strokeWidth={1.5 / camera.zoom}
                        style={{ cursor: h.cursor }}
                        onPointerDown={(e) =>
                          startResize(e, singleSelected.id, h.id, singleBounds)
                        }
                      />
                    );
                  })}
                </g>
              )}

              {/* Arrow endpoint drag handles */}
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

              {/* Multi-selection bounding box */}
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

              {/* Marquee drag selection box */}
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

          {/* Subtle empty-board hint bar (does not block blank drawing) */}
          {isHydrated && board.elements.length === 0 && !isPreviewing && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
              <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-sm border border-rule-strong bg-paper/95 px-3.5 py-2 text-xs text-ink-muted shadow-[0_4px_18px_-12px_rgba(27,26,23,0.18)]">
                <span>Blank sheet ready — pick any tool to start sketching.</span>
                <button
                  type="button"
                  onClick={handleLoadSampleBoard}
                  className="cursor-pointer font-medium text-cobalt underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  Load sample board
                </button>
              </div>
            </div>
          )}

          {/* Frame-area instruction banner */}
          {tool === "frame" && !isPreviewing && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
              <div className="pointer-events-auto flex items-center gap-3 rounded-sm border border-cobalt/40 bg-cobalt-tint px-3.5 py-2 font-mono text-[11px] text-cobalt">
                <span>Drag across any area on the canvas to frame a Guided View step.</span>
                <button
                  type="button"
                  onClick={() => setTool("select")}
                  className="cursor-pointer underline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Small floating selection inspector (edit mode only) */}
          <AnimatePresence>
            {!isPreviewing && selectedElements.length > 0 && (
              <motion.aside
                key={singleSelected ? singleSelected.id : "multi"}
                initial={prefersReducedMotion ? false : { opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                aria-label="Selection properties"
                className="absolute top-3 left-3 z-10 w-[248px] rounded-md border border-rule-strong bg-paper/95 p-3 shadow-[0_1px_2px_rgba(27,26,23,0.05),0_12px_24px_-16px_rgba(27,26,23,0.18)] backdrop-blur-xs"
              >
                {singleSelected ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] tracking-[0.1em] text-cobalt uppercase">
                        {singleSelected.type}
                      </span>
                      <button
                        type="button"
                        onClick={deleteSelected}
                        className="cursor-pointer rounded-xs px-1.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-ink hover:text-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                      >
                        Delete
                      </button>
                    </div>

                    {/* Label / Text input */}
                    {(singleSelected.type === "rectangle" ||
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
                        <div>
                          <label
                            htmlFor="text-content-input"
                            className="mb-1 block font-mono text-[10px] text-ink-subtle"
                          >
                            Text
                          </label>
                          <textarea
                            id="text-content-input"
                            rows={2}
                            value={singleSelected.text}
                            onChange={(e) =>
                              updateElementLive(singleSelected.id, (el) =>
                                el.type === "text"
                                  ? { ...el, text: e.target.value }
                                  : el
                              )
                            }
                            onBlur={finishFieldEdit}
                            className="w-full rounded-sm border border-rule-strong bg-sheet p-2 text-xs text-ink"
                          />
                        </div>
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
                      </div>
                    )}

                    {singleSelected.type === "arrow" && (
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
                        <p className="mt-1.5 font-mono text-[9.5px] text-ink-subtle">
                          {singleSelected.startBinding || singleSelected.endBinding
                            ? "Attached to shape — moves automatically"
                            : "Drag endpoints onto shapes to attach"}
                        </p>
                      </div>
                    )}

                    {/* Ink color row */}
                    <div className="flex items-center justify-between border-t border-rule pt-2">
                      <span className="font-mono text-[10px] text-ink-subtle">Ink</span>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: "ink", bg: "bg-[#1B1A17]" },
                            { id: "cobalt", bg: "bg-[#1B4DFF]" },
                            { id: "muted", bg: "bg-[#7E786C]" },
                          ] as const
                        ).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            aria-label={`Set stroke to ${c.id}`}
                            onClick={() =>
                              updateElementImmediate(singleSelected.id, (el) => ({
                                ...el,
                                stroke: c.id,
                              }))
                            }
                            className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-xs border ${
                              singleSelected.stroke === c.id
                                ? "border-cobalt bg-cobalt-tint"
                                : "border-rule bg-sheet"
                            }`}
                          >
                            <span className={`h-2.5 w-2.5 rounded-full ${c.bg}`} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Quick Guided View button */}
                    <button
                      type="button"
                      onClick={() => addGuidedStep()}
                      className="w-full cursor-pointer rounded-sm border border-cobalt/35 bg-cobalt-tint py-1.5 text-xs font-medium text-cobalt transition-colors hover:bg-cobalt hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                    >
                      + Add step from selection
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
                    <button
                      type="button"
                      onClick={() => addGuidedStep()}
                      className="w-full cursor-pointer rounded-sm bg-cobalt py-1.5 text-xs font-medium text-white hover:bg-cobalt-deep"
                    >
                      + Add step from selection
                    </button>
                  </div>
                )}
              </motion.aside>
            )}
          </AnimatePresence>

          {/* Compact bottom-left zoom & Fit to content bar */}
          {!isPreviewing && (
            <div
              className="absolute bottom-3 left-3 z-10 flex items-center gap-1 rounded-sm border border-rule-strong bg-paper/95 p-1 shadow-[0_1px_2px_rgba(27,26,23,0.06)]"
              role="group"
              aria-label="Zoom and view controls"
            >
              <button
                type="button"
                onClick={() => handleZoomBy(1 / 1.2)}
                aria-label="Zoom out"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet"
              >
                −
              </button>
              <span className="min-w-[40px] text-center font-mono text-[10.5px] text-ink-muted">
                {Math.round(camera.zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => handleZoomBy(1.2)}
                aria-label="Zoom in"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet"
              >
                +
              </button>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-rule-strong" />
              <button
                type="button"
                onClick={handleFitToContent}
                className="inline-flex h-7 cursor-pointer items-center px-2 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink"
              >
                Fit
              </button>
            </div>
          )}

        </div>

        {/* Guided View authoring side panel */}
        {!isPreviewing && guidedOpen && (
          <aside
            aria-label="Guided View walkthrough editor"
            className="z-10 flex w-[280px] shrink-0 flex-col border-l border-rule bg-paper sm:w-[300px]"
          >
            <div className="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
              <div>
                <h2 className="font-display text-sm font-semibold text-ink">
                  Guided View
                </h2>
                <p className="font-mono text-[10px] text-ink-subtle">
                  Select objects or frame any area
                </p>
              </div>
              {board.steps.length > 0 && (
                <button
                  type="button"
                  onClick={() => startPreview(0)}
                  className="cursor-pointer rounded-sm bg-cobalt px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cobalt-deep"
                >
                  Preview
                </button>
              )}
            </div>

            {/* Add step / Frame area actions */}
            <div className="flex items-center gap-1.5 border-b border-rule px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => addGuidedStep()}
                className="flex-1 cursor-pointer rounded-sm bg-ink px-3 py-1.5 text-xs font-medium text-sheet transition-colors hover:bg-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                + Add step
              </button>
              <button
                type="button"
                onClick={() => setTool(tool === "frame" ? "select" : "frame")}
                aria-pressed={tool === "frame"}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  tool === "frame"
                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                    : "border-rule-strong bg-sheet text-ink hover:border-ink"
                }`}
              >
                <ToolIcon tool="frame" />
                <span>Frame area</span>
              </button>
            </div>

            {/* Step list */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {board.steps.length === 0 ? (
                <div className="rounded-sm border border-dashed border-rule-strong bg-sheet/70 p-3.5 text-xs leading-relaxed text-ink-muted">
                  No steps yet. Select one or more objects on the canvas—or
                  click <span className="font-medium text-ink">Frame area</span>{" "}
                  to draw a focus box—then click{" "}
                  <span className="font-medium text-ink">+ Add step</span>.
                </div>
              ) : (
                board.steps.map((step, idx) => {
                  const isFocused = activeAuthorStepId === step.id;
                  return (
                    <div
                      key={step.id}
                      onClick={() => {
                        setActiveAuthorStepId(step.id);
                        fitRectToView(step.focus, false, 72);
                      }}
                      className={`rounded-sm border p-2.5 transition-colors ${
                        isFocused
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
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer utilities */}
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
                  onClick={handleClearBoard}
                  className="cursor-pointer hover:text-ink"
                >
                  Clear sheet
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
      <ShareBoardDialog
        open={shareOpen}
        boardTitle={boardTitle}
        elements={board.elements}
        steps={board.steps}
        onClose={() => setShareOpen(false)}
      />
    </motion.div>
  );
}
