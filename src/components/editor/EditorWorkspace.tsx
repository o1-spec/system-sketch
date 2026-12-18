"use client";

import "@xyflow/react/dist/style.css";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import Link from "next/link";
import {
  Background,
  BackgroundVariant,
  ConnectionLineType,
  ConnectionMode,
  EdgeChangeset,
  NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type OnNodeDrag,
} from "@xyflow/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  COMPONENT_PALETTE,
  PALETTE_BY_KIND,
  createEdgeMarker,
  createPaymentExampleSnapshot,
  createStableEdgeId,
  createStableNodeId,
} from "@/data/editor-presets";
import type {
  ComponentKind,
  DiagramSnapshot,
  SavedDiagramPayload,
  SketchEdge,
  SketchNode,
} from "@/types/editor";
import { ComponentIcon } from "./ComponentIcon";
import { SketchEdge as SketchEdgeComponent } from "./SketchEdge";
import { SketchNode as SketchNodeComponent } from "./SketchNode";
import { useDiagramHistory } from "./useDiagramHistory";

const STORAGE_KEY = "system-sketch:diagram:v1";

const NODE_TYPES = {
  sketchNode: SketchNodeComponent,
};

const EDGE_TYPES = {
  sketchEdge: SketchEdgeComponent,
};

const EMPTY_SNAPSHOT: DiagramSnapshot = { nodes: [], edges: [] };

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

function sanitizeForStorage(snapshot: DiagramSnapshot): SavedDiagramPayload {
  return {
    version: 1,
    nodes: snapshot.nodes.map((n) => ({
      ...n,
      selected: false,
      dragging: false,
    })),
    edges: snapshot.edges.map((e) => ({
      ...e,
      selected: false,
    })),
    updatedAt: new Date().toISOString(),
  };
}

function parseSavedPayload(raw: string | null): DiagramSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedDiagramPayload>;
    if (
      parsed &&
      parsed.version === 1 &&
      Array.isArray(parsed.nodes) &&
      Array.isArray(parsed.edges)
    ) {
      return {
        nodes: parsed.nodes as SketchNode[],
        edges: (parsed.edges as SketchEdge[]).map((e) => ({
          ...e,
          type: "sketchEdge",
          markerEnd: createEdgeMarker(false),
          data: { label: e.data?.label ?? "", ...e.data },
        })),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function EditorWorkspaceInner() {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { fitView, zoomIn, zoomOut, screenToFlowPosition } = useReactFlow<
    SketchNode,
    SketchEdge
  >();

  const {
    snapshot,
    canUndo,
    canRedo,
    commit,
    commitWithBase,
    setLive,
    undo,
    redo,
    reset,
  } = useDiagramHistory(EMPTY_SNAPSHOT);

  const [isHydrated, setIsHydrated] = useState(false);
  const [showEmptyPrompt, setShowEmptyPrompt] = useState(true);
  const [saveNotice, setSaveNotice] = useState<"idle" | "saved">("saved");

  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const addOffsetRef = useRef(0);
  const dragStartSnapshotRef = useRef<DiagramSnapshot | null>(null);
  const labelEditBaseRef = useRef<DiagramSnapshot | null>(null);
  const snapshotRef = useRef<DiagramSnapshot>(snapshot);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  // Restore saved diagram from localStorage after mount
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const saved = parseSavedPayload(window.localStorage.getItem(STORAGE_KEY));
      if (saved && saved.nodes.length > 0) {
        reset(saved);
        setShowEmptyPrompt(false);
        window.requestAnimationFrame(() => {
          fitView({ padding: 0.2, duration: 0 });
        });
      } else {
        setShowEmptyPrompt(true);
      }
      setIsHydrated(true);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [reset, fitView]);

  // Autosave to localStorage whenever diagram changes after hydration
  useEffect(() => {
    if (!isHydrated) return;
    try {
      const payload = sanitizeForStorage(snapshot);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private mode errors gracefully
    }
  }, [snapshot, isHydrated]);

  const selectedNodes = useMemo(
    () => snapshot.nodes.filter((n) => n.selected),
    [snapshot.nodes]
  );
  const selectedEdges = useMemo(
    () => snapshot.edges.filter((e) => e.selected),
    [snapshot.edges]
  );

  const activeNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const activeEdge =
    selectedNodes.length === 0 && selectedEdges.length === 1
      ? selectedEdges[0]
      : null;

  // Keep edge marker arrowhead color synced with selection state
  const styledEdges = useMemo(
    () =>
      snapshot.edges.map((edge) => ({
        ...edge,
        markerEnd: createEdgeMarker(Boolean(edge.selected)),
      })),
    [snapshot.edges]
  );

  const scheduleFitView = useCallback(() => {
    window.requestAnimationFrame(() => {
      fitView({
        padding: 0.2,
        duration: prefersReducedMotion ? 0 : 280,
      });
    });
  }, [fitView, prefersReducedMotion]);

  const handleLoadExample = useCallback(() => {
    const example = createPaymentExampleSnapshot();
    commit(() => example);
    setShowEmptyPrompt(false);
    setSaveNotice("saved");
    scheduleFitView();
  }, [commit, scheduleFitView]);

  const handleStartBlank = useCallback(() => {
    setShowEmptyPrompt(false);
    if (snapshotRef.current.nodes.length > 0) {
      commit(() => EMPTY_SNAPSHOT);
    }
  }, [commit]);

  const addComponentAt = useCallback(
    (kind: ComponentKind, position: { x: number; y: number }) => {
      const meta = PALETTE_BY_KIND[kind];
      const snappedX = Math.round(position.x / 12) * 12;
      const snappedY = Math.round(position.y / 12) * 12;

      const newNode: SketchNode = {
        id: createStableNodeId(kind),
        type: "sketchNode",
        position: { x: snappedX, y: snappedY },
        selected: true,
        data: {
          label: meta.defaultName,
          kind,
        },
      };

      setShowEmptyPrompt(false);
      commit((current) => ({
        nodes: [
          ...current.nodes.map((n) => ({ ...n, selected: false })),
          newNode,
        ],
        edges: current.edges.map((e) => ({ ...e, selected: false })),
      }));
      setSaveNotice("saved");
    },
    [commit]
  );

  const handleAddFromPalette = useCallback(
    (kind: ComponentKind) => {
      const rect = canvasWrapperRef.current?.getBoundingClientRect();
      const offsetStep = (addOffsetRef.current % 6) * 28;
      addOffsetRef.current += 1;

      const screenPoint = rect
        ? {
            x: rect.left + rect.width * 0.42 + offsetStep,
            y: rect.top + rect.height * 0.38 + offsetStep,
          }
        : { x: 260 + offsetStep, y: 200 + offsetStep };

      const flowPosition = screenToFlowPosition(screenPoint);
      addComponentAt(kind, {
        x: flowPosition.x - 90,
        y: flowPosition.y - 36,
      });
    },
    [addComponentAt, screenToFlowPosition]
  );

  const handlePaletteDragStart = useCallback(
    (event: DragEvent<HTMLButtonElement>, kind: ComponentKind) => {
      event.dataTransfer.setData("application/system-sketch-kind", kind);
      event.dataTransfer.effectAllowed = "move";
    },
    []
  );

  const handleCanvasDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const handleCanvasDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const kind = event.dataTransfer.getData(
        "application/system-sketch-kind"
      ) as ComponentKind;
      if (!kind || !PALETTE_BY_KIND[kind]) return;

      const flowPos = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      addComponentAt(kind, { x: flowPos.x - 90, y: flowPos.y - 36 });
    },
    [addComponentAt, screenToFlowPosition]
  );

  const deleteSelection = useCallback(() => {
    const current = snapshotRef.current;
    const nodeIds = new Set(
      current.nodes.filter((n) => n.selected).map((n) => n.id)
    );
    const edgeIds = new Set(
      current.edges.filter((e) => e.selected).map((e) => e.id)
    );

    if (nodeIds.size === 0 && edgeIds.size === 0) return;

    // Remove selected nodes and all their connected edges in a single atomic edit
    commit((prev) => ({
      nodes: prev.nodes.filter((n) => !nodeIds.has(n.id)),
      edges: prev.edges.filter(
        (e) =>
          !edgeIds.has(e.id) && !nodeIds.has(e.source) && !nodeIds.has(e.target)
      ),
    }));
    setSaveNotice("saved");
  }, [commit]);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<SketchNode>) => {
      const nonRemove = changes.toArray().filter((c) => c.type !== "remove");
      if (nonRemove.length > 0) {
        const filtered = new NodeChangeset(nonRemove);
        setLive((current) => ({
          ...current,
          nodes: filtered.applyTo(current.nodes),
        }));
      }
    },
    [setLive]
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<SketchEdge>) => {
      const nonRemove = changes.toArray().filter((c) => c.type !== "remove");
      if (nonRemove.length > 0) {
        const filtered = new EdgeChangeset(nonRemove);
        setLive((current) => ({
          ...current,
          edges: filtered.applyTo(current.edges),
        }));
      }
    },
    [setLive]
  );

  const onNodeDragStart: OnNodeDrag<SketchNode> = useCallback(() => {
    dragStartSnapshotRef.current = {
      nodes: snapshotRef.current.nodes.map((n) => ({
        ...n,
        position: { ...n.position },
        data: { ...n.data },
      })),
      edges: snapshotRef.current.edges.map((e) => ({
        ...e,
        data: e.data ? { ...e.data } : { label: "" },
      })),
    };
  }, []);

  const onNodeDragStop: OnNodeDrag<SketchNode> = useCallback(() => {
    const base = dragStartSnapshotRef.current;
    dragStartSnapshotRef.current = null;
    if (!base) return;

    const current = snapshotRef.current;
    const moved = current.nodes.some((node) => {
      const prev = base.nodes.find((n) => n.id === node.id);
      return (
        prev &&
        (prev.position.x !== node.position.x ||
          prev.position.y !== node.position.y)
      );
    });

    if (moved) {
      commitWithBase(base, current);
      setSaveNotice("saved");
    }
  }, [commitWithBase]);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) return;

      const newEdge: SketchEdge = {
        id: createStableEdgeId(),
        type: "sketchEdge",
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? undefined,
        targetHandle: connection.targetHandle ?? undefined,
        selected: true,
        markerEnd: createEdgeMarker(true),
        data: {
          label: "",
        },
      };

      commit((current) => ({
        nodes: current.nodes.map((n) => ({ ...n, selected: false })),
        edges: [
          ...current.edges.map((e) => ({ ...e, selected: false })),
          newEdge,
        ],
      }));
      setSaveNotice("saved");
    },
    [commit]
  );

  // Label editing: live preview on keystroke, single atomic history commit on blur/Enter
  const beginLabelEdit = useCallback(() => {
    if (!labelEditBaseRef.current) {
      labelEditBaseRef.current = {
        nodes: snapshotRef.current.nodes.map((n) => ({
          ...n,
          position: { ...n.position },
          data: { ...n.data },
        })),
        edges: snapshotRef.current.edges.map((e) => ({
          ...e,
          data: e.data ? { ...e.data } : { label: "" },
        })),
      };
    }
  }, []);

  const finishLabelEdit = useCallback(() => {
    const base = labelEditBaseRef.current;
    labelEditBaseRef.current = null;
    if (!base) return;

    const current = snapshotRef.current;
    const changed =
      JSON.stringify(base.nodes.map((n) => n.data.label)) !==
        JSON.stringify(current.nodes.map((n) => n.data.label)) ||
      JSON.stringify(base.edges.map((e) => e.data?.label ?? "")) !==
        JSON.stringify(current.edges.map((e) => e.data?.label ?? ""));

    if (changed) {
      commitWithBase(base, current);
      setSaveNotice("saved");
    }
  }, [commitWithBase]);

  const updateSelectedNodeLabel = useCallback(
    (nodeId: string, nextLabel: string) => {
      beginLabelEdit();
      setLive((current) => ({
        ...current,
        nodes: current.nodes.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, label: nextLabel } } : n
        ),
      }));
    },
    [beginLabelEdit, setLive]
  );

  const updateSelectedEdgeLabel = useCallback(
    (edgeId: string, nextLabel: string) => {
      beginLabelEdit();
      setLive((current) => ({
        ...current,
        edges: current.edges.map((e) =>
          e.id === edgeId
            ? { ...e, data: { ...e.data, label: nextLabel } }
            : e
        ),
      }));
    },
    [beginLabelEdit, setLive]
  );

  // Global keyboard shortcuts: Undo, Redo, Delete/Backspace
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;

      if (mod && event.key.toLowerCase() === "z" && !event.shiftKey) {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        undo();
        return;
      }

      if (
        (mod && event.key.toLowerCase() === "z" && event.shiftKey) ||
        (mod && event.key.toLowerCase() === "y")
      ) {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        redo();
        return;
      }

      if (event.key === "Backspace" || event.key === "Delete") {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        deleteSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo, redo, deleteSelection]);

  const edgeSourceNode = activeEdge
    ? snapshot.nodes.find((n) => n.id === activeEdge.source)
    : null;
  const edgeTargetNode = activeEdge
    ? snapshot.nodes.find((n) => n.id === activeEdge.target)
    : null;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-paper text-ink">
      {/* Compact top toolbar */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/95 px-3 py-2 sm:px-4">
        {/* Wordmark / back to landing page */}
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            aria-label="System Sketch home"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="2.25"
                y="2.25"
                width="7.5"
                height="7.5"
                rx="1.25"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <rect
                x="14.25"
                y="14.25"
                width="7.5"
                height="7.5"
                rx="1.25"
                stroke="#1B4DFF"
                strokeWidth="1.6"
                fill="#EEF3FF"
              />
              <path
                d="M9.75 6H15.5C16.8807 6 18 7.11929 18 8.5V14.25"
                stroke="#1B4DFF"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
            </svg>
            <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">
              System Sketch
            </span>
          </Link>

          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-rule-strong sm:inline-block"
          />

          <span className="hidden font-mono text-[10.5px] tracking-[0.08em] text-ink-subtle uppercase sm:inline">
            Editor
          </span>
        </div>

        {/* Component palette */}
        <div
          className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:pb-0"
          role="toolbar"
          aria-label="Add system components"
        >
          {COMPONENT_PALETTE.map((item) => (
            <button
              key={item.kind}
              type="button"
              draggable
              onDragStart={(e) => handlePaletteDragStart(e, item.kind)}
              onClick={() => handleAddFromPalette(item.kind)}
              title={`Add ${item.label} (click or drag onto canvas)`}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:bg-cobalt-tint/50 hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <ComponentIcon kind={item.kind} className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Right utility controls: Undo, Redo, Fit, Example, Saved status */}
        <div className="order-2 flex items-center gap-1.5 lg:order-3">
          <div className="flex items-center gap-1" role="group" aria-label="History">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo"
              title="Undo (Ctrl/Cmd+Z)"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4.5 6.5H10.5C12.16 6.5 13.5 7.84 13.5 9.5C13.5 11.16 12.16 12.5 10.5 12.5H7" />
                <path d="M6.75 4L4.25 6.5L6.75 9" />
              </svg>
            </button>

            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              aria-label="Redo"
              title="Redo (Ctrl/Cmd+Shift+Z)"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M11.5 6.5H5.5C3.84 6.5 2.5 7.84 2.5 9.5C2.5 11.16 3.84 12.5 5.5 12.5H9" />
                <path d="M9.25 4L11.75 6.5L9.25 9" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            onClick={scheduleFitView}
            aria-label="Fit to view"
            title="Fit to view"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2.5 5.5V3.5C2.5 2.95 2.95 2.5 3.5 2.5H5.5" />
              <path d="M10.5 2.5H12.5C13.05 2.5 13.5 2.95 13.5 3.5V5.5" />
              <path d="M13.5 10.5V12.5C13.5 13.05 13.05 13.5 12.5 13.5H10.5" />
              <path d="M5.5 13.5H3.5C2.95 13.5 2.5 13.05 2.5 12.5V10.5" />
            </svg>
            <span className="hidden sm:inline">Fit to view</span>
          </button>

          {snapshot.nodes.length === 0 && !showEmptyPrompt && (
            <button
              type="button"
              onClick={handleLoadExample}
              className="hidden h-8 cursor-pointer items-center rounded-sm border border-cobalt/35 bg-cobalt-tint px-2.5 text-xs font-medium text-cobalt transition-colors hover:bg-cobalt hover:text-white sm:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              Load payment example
            </button>
          )}

          <div
            className="hidden items-center gap-1.5 pl-1.5 font-mono text-[10.5px] text-ink-subtle md:flex"
            aria-live="polite"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-cobalt/75"
            />
            <span>{saveNotice === "saved" ? "Saved on this device" : "Saving…"}</span>
          </div>
        </div>
      </header>

      {/* Main diagram canvas */}
      <div
        ref={canvasWrapperRef}
        onDragOver={handleCanvasDragOver}
        onDrop={handleCanvasDrop}
        className="relative flex-1 bg-sheet"
      >
        <ReactFlow
          nodes={snapshot.nodes}
          edges={styledEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStart={onNodeDragStart}
          onNodeDragStop={onNodeDragStop}
          onConnect={onConnect}
          connectionMode={ConnectionMode.Loose}
          connectionLineType={ConnectionLineType.SmoothStep}
          connectionLineStyle={{ stroke: "#1b4dff", strokeWidth: 1.8 }}
          snapToGrid
          snapGrid={[12, 12]}
          deleteKeyCode={null}
          minZoom={0.35}
          maxZoom={2}
          defaultEdgeOptions={{
            type: "sketchEdge",
            markerEnd: createEdgeMarker(false),
          }}
        >
          <Background
            id="minor-grid"
            variant={BackgroundVariant.Lines}
            gap={24}
            lineWidth={0.75}
            color="rgba(27, 26, 23, 0.05)"
          />
          <Background
            id="major-grid"
            variant={BackgroundVariant.Lines}
            gap={96}
            lineWidth={0.9}
            color="rgba(27, 26, 23, 0.085)"
          />
        </ReactFlow>

        {/* Empty canvas starter overlay */}
        <AnimatePresence>
          {isHydrated && snapshot.nodes.length === 0 && showEmptyPrompt && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4"
            >
              <div className="pointer-events-auto w-full max-w-md rounded-md border border-rule-strong bg-paper/95 p-6 shadow-[0_1px_2px_rgba(27,26,23,0.06),0_18px_38px_-20px_rgba(27,26,23,0.2)] backdrop-blur-xs">
                <p className="font-mono text-[10.5px] tracking-[0.12em] text-cobalt uppercase">
                  New Architecture Sheet
                </p>
                <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] text-ink">
                  Start sketching a system.
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  Begin with a blank drafting sheet or load the editable Payment
                  Integration Service diagram from the landing page.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleLoadExample}
                    className="inline-flex h-10 cursor-pointer items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    Load payment example
                  </button>
                  <button
                    type="button"
                    onClick={handleStartBlank}
                    className="inline-flex h-10 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-4 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    Start blank
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Small inspector panel for editing selected component or arrow labels */}
        <AnimatePresence>
          {(activeNode || activeEdge) && (
            <motion.aside
              key={activeNode ? `node-${activeNode.id}` : `edge-${activeEdge?.id}`}
              initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
              aria-label="Selection inspector"
              className="absolute top-3 right-3 z-10 w-[calc(100%-1.5rem)] max-w-[272px] rounded-md border border-rule-strong bg-paper/95 p-3.5 shadow-[0_1px_2px_rgba(27,26,23,0.05),0_12px_28px_-18px_rgba(27,26,23,0.18)] backdrop-blur-xs"
            >
              {activeNode && (
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] text-cobalt uppercase">
                      <ComponentIcon
                        kind={activeNode.data.kind}
                        className="h-3 w-3"
                      />
                      <span>{PALETTE_BY_KIND[activeNode.data.kind].label}</span>
                    </span>
                    <span className="font-mono text-[9.5px] text-ink-subtle">
                      {activeNode.id}
                    </span>
                  </div>

                  <label
                    htmlFor="node-label-input"
                    className="mb-1 block font-mono text-[10.5px] text-ink-muted"
                  >
                    Component label
                  </label>
                  <input
                    id="node-label-input"
                    type="text"
                    value={activeNode.data.label}
                    onChange={(e) =>
                      updateSelectedNodeLabel(activeNode.id, e.target.value)
                    }
                    onBlur={finishLabelEdit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.currentTarget.blur();
                      }
                    }}
                    placeholder="Component name"
                    className="h-9 w-full rounded-sm border border-rule-strong bg-sheet px-2.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-cobalt"
                  />

                  <div className="mt-3 flex items-center justify-between border-t border-rule pt-2.5">
                    <span className="font-mono text-[10px] text-ink-subtle">
                      Drag handle to connect
                    </span>
                    <button
                      type="button"
                      onClick={deleteSelection}
                      className="cursor-pointer rounded-xs px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-ink hover:text-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}

              {activeEdge && (
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] tracking-[0.1em] text-cobalt uppercase">
                      Directed Arrow
                    </span>
                    <span className="font-mono text-[9.5px] text-ink-subtle">
                      {activeEdge.id}
                    </span>
                  </div>

                  <p className="mb-2.5 truncate font-mono text-[11px] text-ink-muted">
                    {edgeSourceNode?.data.label ?? activeEdge.source}{" "}
                    <span className="text-cobalt" aria-hidden="true">
                      →
                    </span>{" "}
                    {edgeTargetNode?.data.label ?? activeEdge.target}
                  </p>

                  <label
                    htmlFor="edge-label-input"
                    className="mb-1 block font-mono text-[10.5px] text-ink-muted"
                  >
                    Arrow label
                  </label>
                  <input
                    id="edge-label-input"
                    type="text"
                    value={activeEdge.data?.label ?? ""}
                    onChange={(e) =>
                      updateSelectedEdgeLabel(activeEdge.id, e.target.value)
                    }
                    onBlur={finishLabelEdit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.currentTarget.blur();
                      }
                    }}
                    placeholder="e.g. Create checkout"
                    className="h-9 w-full rounded-sm border border-rule-strong bg-sheet px-2.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus-visible:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-cobalt"
                  />

                  <div className="mt-3 flex items-center justify-end border-t border-rule pt-2.5">
                    <button
                      type="button"
                      onClick={deleteSelection}
                      className="cursor-pointer rounded-xs px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-ink hover:text-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                    >
                      Delete arrow
                    </button>
                  </div>
                </div>
              )}
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Compact bottom-left zoom & canvas controls */}
        <div
          className="absolute bottom-3 left-3 z-10 flex items-center gap-1 rounded-sm border border-rule-strong bg-paper/95 p-1 shadow-[0_1px_2px_rgba(27,26,23,0.06)]"
          role="group"
          aria-label="Canvas zoom controls"
        >
          <button
            type="button"
            onClick={() => zoomOut({ duration: prefersReducedMotion ? 0 : 180 })}
            aria-label="Zoom out"
            title="Zoom out"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="3.5" y1="8" x2="12.5" y2="8" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => zoomIn({ duration: prefersReducedMotion ? 0 : 180 })}
            aria-label="Zoom in"
            title="Zoom in"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="8" y1="3.5" x2="8" y2="12.5" />
              <line x1="3.5" y1="8" x2="12.5" y2="8" />
            </svg>
          </button>
          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-rule-strong" />
          <button
            type="button"
            onClick={scheduleFitView}
            aria-label="Fit diagram to view"
            title="Fit to view"
            className="inline-flex h-7 cursor-pointer items-center px-2 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
          >
            Fit
          </button>
        </div>

        {/* Quiet bottom-right hint / mobile saved indicator */}
        <div className="pointer-events-none absolute right-3 bottom-3 z-10 flex items-center gap-2 rounded-sm border border-rule bg-paper/90 px-2.5 py-1 font-mono text-[10px] text-ink-subtle">
          <span className="md:hidden">Saved on this device</span>
          <span className="hidden md:inline">
            Click a node or arrow to edit · Drag handles to connect
          </span>
        </div>
      </div>
    </div>
  );
}

export function EditorWorkspace() {
  return (
    <ReactFlowProvider>
      <EditorWorkspaceInner />
    </ReactFlowProvider>
  );
}
