"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ALL_CURRICULUM_CHALLENGES } from "@/data/curriculum-index";
import { createBoard } from "@/lib/boards-storage";
import {
  computeRubricTotal,
  createInitialCurriculumState,
  evaluateBaselineBoard,
  evaluateIncidentOutcome,
  evaluateScaleEstimate,
  exportCurriculumMarkdown,
  exportCurriculumToWhiteboard,
  loadCurriculumProgress,
  resetCurriculumProgress,
  RUBRIC_DIMENSIONS,
  saveCurriculumProgress,
} from "@/lib/curriculum-engine";
import {
  CurriculumTourTooltip,
  type TourStep,
} from "@/components/practice/CurriculumTourTooltip";
import type {
  CurriculumCanvasView,
  CurriculumChallenge,
  CurriculumChapterNumber,
  CurriculumEdge,
  CurriculumNode,
  CurriculumProgressState,
  RubricDimensionId,
} from "@/types/curriculum";

interface CurriculumWorkspaceProps {
  challenge: CurriculumChallenge;
}

type MobileTab = "chapters" | "board" | "task";
type BoardSource = "learner" | "reference";
type TraceKind = "normal" | "failure";

const LAYER_ORDER: Record<CurriculumNode["layer"], number> = {
  context: 1,
  baseline: 2,
  deepdive: 3,
  ops: 4,
};

function chapterVisibleLayer(chapter: CurriculumChapterNumber): number {
  if (chapter <= 3) return 1;
  if (chapter === 4) return 2;
  if (chapter === 5) return 3;
  return 4;
}

function nodeAccent(node: CurriculumNode): { fill: string; stroke: string; badge: string } {
  if (node.external) {
    return { fill: "#F5F2EC", stroke: "#8C857B", badge: "#787168" };
  }
  if (node.kind === "database" || node.kind === "storage" || node.kind === "index") {
    return { fill: "#FCFBF8", stroke: "#0F766E", badge: "#0F766E" };
  }
  if (node.kind === "queue" || node.kind === "worker") {
    return { fill: "#FFFBEB", stroke: "#D97706", badge: "#B45309" };
  }
  if (node.kind === "cache" || node.kind === "gateway") {
    return { fill: "#EEF3FF", stroke: "#1B4DFF", badge: "#1B4DFF" };
  }
  if (node.kind === "monitor") {
    return { fill: "#F3F1EC", stroke: "#57534E", badge: "#57534E" };
  }
  return { fill: "#FCFBF8", stroke: "#1B1A17", badge: "#1B1A17" };
}

const TOUR_STORAGE_KEY = "ss_curriculum_tour_done_v1";
const LAYOUT_STORAGE_KEY = "ss_curriculum_layout_v1";
const LEFT_MIN = 180;
const LEFT_MAX = 340;
const LEFT_DEFAULT = 248;
const RIGHT_MIN = 300;
const RIGHT_MAX = 560;
const RIGHT_DEFAULT = 384;
const CENTER_MIN = 360;

const WORKSPACE_TOUR_STEPS: TourStep[] = [
  {
    id: "task",
    targetSelector: '[data-tour="task"]',
    placement: "left",
    title: "1. Start in the Chapter Panel",
    body: "Read the brief, click Ask to uncover hidden requirements, and submit each chapter to unlock the worked reference answer.",
  },
  {
    id: "canvas",
    targetSelector: '[data-tour="canvas"]',
    placement: "bottom",
    title: "2. Sketch & Connect on My Board",
    body: "Click + components to place them, drag to arrange, and use Connect to draw arrows. Switch to Reference anytime without losing your edits.",
  },
  {
    id: "traces",
    targetSelector: '[data-tour="traces"]',
    placement: "top",
    title: "3. Play Normal & Failure Traces",
    body: "Step through how a request flows normally and how the system recovers during an incident, with active nodes highlighted on the canvas.",
  },
  {
    id: "whiteboard",
    targetSelector: '[data-tour="whiteboard"]',
    placement: "bottom",
    title: "4. Graduate to the Whiteboard",
    body: "Click Whiteboard ↗ anytime to open this diagram and its traces in the full editor for freehand sketching, Guided View, publishing, or collaboration.",
  },
];

function clipSegmentToBoxes(
  from: CurriculumNode,
  to: CurriculumNode
): { x1: number; y1: number; x2: number; y2: number; mx: number; my: number } {
  const cx1 = from.x + from.width / 2;
  const cy1 = from.y + from.height / 2;
  const cx2 = to.x + to.width / 2;
  const cy2 = to.y + to.height / 2;
  const dx = cx2 - cx1;
  const dy = cy2 - cy1;

  function boxExit(
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    vx: number,
    vy: number,
    pad: number
  ) {
    const tx = vx !== 0 ? (hw + pad) / Math.abs(vx) : Number.POSITIVE_INFINITY;
    const ty = vy !== 0 ? (hh + pad) / Math.abs(vy) : Number.POSITIVE_INFINITY;
    const t = Math.min(tx, ty, 0.45);
    return { x: cx + vx * t, y: cy + vy * t };
  }

  const p1 = boxExit(cx1, cy1, from.width / 2, from.height / 2, dx, dy, 2);
  const p2 = boxExit(cx2, cy2, to.width / 2, to.height / 2, -dx, -dy, 6);
  return {
    x1: p1.x,
    y1: p1.y,
    x2: p2.x,
    y2: p2.y,
    mx: (p1.x + p2.x) / 2,
    my: (p1.y + p2.y) / 2,
  };
}

function formatSeconds(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function CurriculumWorkspace({ challenge }: CurriculumWorkspaceProps) {
  const router = useRouter();
  const [state, setState] = useState<CurriculumProgressState>(() =>
    createInitialCurriculumState(challenge)
  );
  const [hydrated, setHydrated] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("task");
  const [boardSource, setBoardSource] = useState<BoardSource>("learner");
  const [canvasView, setCanvasView] = useState<CurriculumCanvasView>("container");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectKind, setConnectKind] = useState<CurriculumEdge["kind"]>("sync");
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [edgeLabelInput, setEdgeLabelInput] = useState("request");
  const [traceKind, setTraceKind] = useState<TraceKind>("normal");
  const [traceStepIndex, setTraceStepIndex] = useState(0);
  const [tracePlaying, setTracePlaying] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showAdvancedAnswer, setShowAdvancedAnswer] = useState(false);
  const [showInterviewerPoints, setShowInterviewerPoints] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [mathFeedback, setMathFeedback] = useState<{ passed: boolean; feedback: string } | null>(null);
  const [baselineFeedback, setBaselineFeedback] = useState<{ passed: boolean; feedback: string } | null>(null);
  const [mockSecondsLeft, setMockSecondsLeft] = useState(45 * 60);
  const [mockRunning, setMockRunning] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [leftWidth, setLeftWidth] = useState(LEFT_DEFAULT);
  const [rightWidth, setRightWidth] = useState(RIGHT_DEFAULT);
  const [resizingSide, setResizingSide] = useState<"left" | "right" | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const loaded = loadCurriculumProgress(challenge);
      setState(loaded);
      setHydrated(true);
      try {
        if (!window.localStorage.getItem(TOUR_STORAGE_KEY)) {
          setTourStep(0);
        }
        const savedLayout = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (savedLayout) {
          const parsed = JSON.parse(savedLayout) as {
            leftWidth?: number;
            rightWidth?: number;
          };
          if (typeof parsed.leftWidth === "number") {
            setLeftWidth(
              Math.max(LEFT_MIN, Math.min(LEFT_MAX, parsed.leftWidth))
            );
          }
          if (typeof parsed.rightWidth === "number") {
            setRightWidth(
              Math.max(RIGHT_MIN, Math.min(RIGHT_MAX, parsed.rightWidth))
            );
          }
        }
      } catch {
        setTourStep(null);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [challenge]);

  function dismissTour() {
    setTourStep(null);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
    } catch {
      return;
    }
  }

  useEffect(() => {
    if (!hydrated) return;
    saveCurriculumProgress(state);
  }, [state, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        LAYOUT_STORAGE_KEY,
        JSON.stringify({ leftWidth, rightWidth })
      );
    } catch {
      return;
    }
  }, [leftWidth, rightWidth, hydrated]);

  useEffect(() => {
    if (!resizingSide) return;

    function onPointerMove(e: PointerEvent) {
      const container = layoutRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (resizingSide === "left") {
        const maxAllowed = Math.min(
          LEFT_MAX,
          rect.width - rightWidth - CENTER_MIN - 12
        );
        const next = Math.round(
          Math.max(LEFT_MIN, Math.min(maxAllowed, e.clientX - rect.left))
        );
        setLeftWidth(next);
      } else {
        const maxAllowed = Math.min(
          RIGHT_MAX,
          rect.width - leftWidth - CENTER_MIN - 12
        );
        const next = Math.round(
          Math.max(RIGHT_MIN, Math.min(maxAllowed, rect.right - e.clientX))
        );
        setRightWidth(next);
      }
    }

    function onPointerUp() {
      setResizingSide(null);
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [resizingSide, leftWidth, rightWidth]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activeTrace =
    traceKind === "normal" ? challenge.normalTrace : challenge.failureTrace;

  useEffect(() => {
    if (!tracePlaying) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const intervalMs = prefersReduced ? 2600 : 2100;
    const timer = window.setInterval(() => {
      setTraceStepIndex((prev) => {
        if (prev + 1 >= activeTrace.steps.length) {
          setTracePlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [tracePlaying, activeTrace.steps.length]);

  useEffect(() => {
    if (state.mode !== "mock" || !mockRunning) return;
    const timer = window.setInterval(() => {
      setMockSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state.mode, mockRunning]);

  const currentChapter = useMemo(() => {
    return (
      challenge.chapters.find((c) => c.number === state.currentChapter) ??
      challenge.chapters[0]
    );
  }, [challenge.chapters, state.currentChapter]);

  const starterIds = useMemo(
    () => new Set(challenge.starterNodes.map((n) => n.id)),
    [challenge.starterNodes]
  );

  const activeTraceStep =
    activeTrace.steps[Math.min(traceStepIndex, activeTrace.steps.length - 1)] ??
    null;

  const displayedNodes = useMemo(() => {
    if (boardSource === "learner") {
      if (canvasView === "context") {
        return state.learnerNodes.filter((n) => n.layer === "context");
      }
      return state.learnerNodes;
    }
    if (canvasView === "context") {
      return challenge.referenceNodes.filter((n) => n.layer === "context");
    }
    if (canvasView === "container") {
      const maxLayer = chapterVisibleLayer(state.currentChapter);
      return challenge.referenceNodes.filter(
        (n) =>
          LAYER_ORDER[n.layer] <= maxLayer ||
          (tracePlaying && activeTraceStep?.nodeId === n.id)
      );
    }
    return challenge.referenceNodes;
  }, [
    boardSource,
    canvasView,
    state.learnerNodes,
    challenge.referenceNodes,
    state.currentChapter,
    tracePlaying,
    activeTraceStep?.nodeId,
  ]);

  const displayedNodeIds = useMemo(
    () => new Set(displayedNodes.map((n) => n.id)),
    [displayedNodes]
  );

  const displayedEdges = useMemo(() => {
    const raw =
      boardSource === "learner" ? state.learnerEdges : challenge.referenceEdges;
    return raw.filter(
      (e) => displayedNodeIds.has(e.from) && displayedNodeIds.has(e.to)
    );
  }, [boardSource, state.learnerEdges, challenge.referenceEdges, displayedNodeIds]);

  const displayedBoundaries = useMemo(() => {
    return challenge.boundaries.filter((b) =>
      canvasView === "deployment" ? true : !b.deploymentOnly
    );
  }, [challenge.boundaries, canvasView]);

  const availablePaletteNodes = useMemo(() => {
    const presentIds = new Set(state.learnerNodes.map((n) => n.id));
    return challenge.referenceNodes.filter((n) => !presentIds.has(n.id));
  }, [challenge.referenceNodes, state.learnerNodes]);

  const isAnswerRevealed = state.revealedAnswers.includes(state.currentChapter);
  const isChapterComplete = state.completedChapters.includes(state.currentChapter);
  const rubricTotal = computeRubricTotal(state.rubricScores);

  function updateState(updater: (prev: CurriculumProgressState) => CurriculumProgressState) {
    setState((prev) => updater(prev));
  }

  function selectChapter(num: CurriculumChapterNumber) {
    updateState((prev) => ({ ...prev, currentChapter: num }));
    setShowHelp(false);
    setShowAdvanced(false);
    setShowAdvancedAnswer(false);
    setMathFeedback(null);
    setBaselineFeedback(null);
  }

  function markChapterComplete(num: CurriculumChapterNumber) {
    updateState((prev) => ({
      ...prev,
      completedChapters: prev.completedChapters.includes(num)
        ? prev.completedChapters
        : [...prev.completedChapters, num],
      revealedAnswers: prev.revealedAnswers.includes(num)
        ? prev.revealedAnswers
        : [...prev.revealedAnswers, num],
    }));
    setToast(`Chapter ${num} saved & reference unlocked`);
  }

  function revealAnswer(num: CurriculumChapterNumber) {
    updateState((prev) => ({
      ...prev,
      revealedAnswers: prev.revealedAnswers.includes(num)
        ? prev.revealedAnswers
        : [...prev.revealedAnswers, num],
    }));
  }

  function addNodeToLearnerBoard(node: CurriculumNode) {
    updateState((prev) => {
      if (prev.learnerNodes.some((n) => n.id === node.id)) return prev;
      return {
        ...prev,
        learnerNodes: [...prev.learnerNodes, { ...node }],
      };
    });
    setBoardSource("learner");
    setSelectedNodeId(node.id);
    setToast(`Added ${node.label} to My Board`);
  }

  function removeNodeFromLearnerBoard(nodeId: string) {
    if (starterIds.has(nodeId)) return;
    updateState((prev) => ({
      ...prev,
      learnerNodes: prev.learnerNodes.filter((n) => n.id !== nodeId),
      learnerEdges: prev.learnerEdges.filter(
        (e) => e.from !== nodeId && e.to !== nodeId
      ),
    }));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  }

  function toggleNodeIdempotency(nodeId: string) {
    updateState((prev) => ({
      ...prev,
      learnerNodes: prev.learnerNodes.map((n) =>
        n.id === nodeId
          ? { ...n, idempotencyEnabled: !n.idempotencyEnabled }
          : n
      ),
    }));
  }

  function removeEdgeFromLearnerBoard(edgeId: string) {
    updateState((prev) => ({
      ...prev,
      learnerEdges: prev.learnerEdges.filter((e) => e.id !== edgeId),
    }));
  }

  function handleNodeClick(node: CurriculumNode) {
    if (boardSource !== "learner") {
      setSelectedNodeId(node.id);
      return;
    }
    if (connectMode) {
      if (!connectFromId) {
        setConnectFromId(node.id);
        setSelectedNodeId(node.id);
        return;
      }
      if (connectFromId === node.id) {
        setConnectFromId(null);
        return;
      }
      const label = edgeLabelInput.trim() || "call";
      updateState((prev) => ({
        ...prev,
        learnerEdges: [
          ...prev.learnerEdges,
          {
            id: `le-${connectFromId}-${node.id}-${prev.learnerEdges.length + 1}`,
            from: connectFromId,
            to: node.id,
            label,
            kind: connectKind,
            layer: "baseline",
          },
        ],
      }));
      setConnectFromId(null);
      setToast(`Connected ${connectKind} edge`);
      return;
    }
    setSelectedNodeId(node.id);
  }

  function toSvgPoint(clientX: number, clientY: number): { x: number; y: number } {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 960;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * 460;
    return { x, y };
  }

  function handleNodePointerDown(
    e: React.PointerEvent<SVGGElement>,
    node: CurriculumNode
  ) {
    if (boardSource !== "learner" || connectMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toSvgPoint(e.clientX, e.clientY);
    dragRef.current = {
      nodeId: node.id,
      offsetX: pt.x - node.x,
      offsetY: pt.y - node.y,
    };
    setSelectedNodeId(node.id);
  }

  function handleSvgPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (!drag || boardSource !== "learner") return;
    const pt = toSvgPoint(e.clientX, e.clientY);
    const nx = Math.max(12, Math.min(770, Math.round(pt.x - drag.offsetX)));
    const ny = Math.max(12, Math.min(370, Math.round(pt.y - drag.offsetY)));
    updateState((prev) => ({
      ...prev,
      learnerNodes: prev.learnerNodes.map((n) =>
        n.id === drag.nodeId ? { ...n, x: nx, y: ny } : n
      ),
    }));
  }

  function handleSvgPointerUp() {
    dragRef.current = null;
  }

  function handleExportMarkdown() {
    const md = exportCurriculumMarkdown(challenge, state);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${challenge.id}-design-package.md`;
    a.click();
    URL.revokeObjectURL(url);
    setToast("Exported Markdown design package");
  }

  function handleOpenInWhiteboard(source: "learner" | "reference") {
    const payload = exportCurriculumToWhiteboard(challenge, state, source);
    const created = createBoard({
      title: payload.title,
      elements: payload.elements,
      steps: payload.steps,
    });
    router.push(`/editor/${created.id}`);
  }

  function handleRunOutcomeCheck() {
    const result = evaluateIncidentOutcome(challenge, state);
    updateState((prev) => ({ ...prev, outcomeCheck: result }));
    if (result.passed) {
      markChapterComplete(6);
    } else {
      setToast("Check completed — review flagged invariants");
    }
  }

  const selectedNode = useMemo(
    () => displayedNodes.find((n) => n.id === selectedNodeId) ?? null,
    [displayedNodes, selectedNodeId]
  );

  const groupedChallenges = useMemo(() => {
    return {
      foundations: ALL_CURRICULUM_CHALLENGES.filter((c) => c.tier === "foundations"),
      core: ALL_CURRICULUM_CHALLENGES.filter((c) => c.tier === "core"),
      advanced: ALL_CURRICULUM_CHALLENGES.filter((c) => c.tier === "advanced"),
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink lg:h-dvh lg:overflow-hidden">
      <header className="sticky top-0 z-30 shrink-0 border-b border-rule bg-sheet/95 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/practice"
              className="rounded border border-rule bg-paper px-2 py-1 font-mono text-[11px] text-ink-muted transition hover:border-rule-strong hover:text-ink"
            >
              ← Practice
            </Link>
            <select
              aria-label="Switch curriculum challenge"
              value={challenge.id}
              onChange={(e) => router.push(`/practice/curriculum/${e.target.value}`)}
              className="max-w-[200px] truncate rounded border border-rule bg-paper px-2 py-1 font-display text-xs font-semibold text-ink focus:border-cobalt focus:outline-none sm:max-w-[280px]"
            >
              <optgroup label="Foundations (01–06)">
                {groupedChallenges.foundations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {String(c.number).padStart(2, "0")}. {c.shortTitle}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Core Interviews (07–16)">
                {groupedChallenges.core.map((c) => (
                  <option key={c.id} value={c.id}>
                    {String(c.number).padStart(2, "0")}. {c.shortTitle}
                    {c.flagship ? " ★" : ""}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Advanced Deep Dives (17–24)">
                {groupedChallenges.advanced.map((c) => (
                  <option key={c.id} value={c.id}>
                    {String(c.number).padStart(2, "0")}. {c.shortTitle}
                  </option>
                ))}
              </optgroup>
            </select>
            {challenge.flagship && (
              <span className="hidden rounded border border-cobalt/30 bg-cobalt-tint px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-cobalt md:inline">
                Flagship
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex rounded border border-rule bg-paper p-0.5">
              <button
                type="button"
                onClick={() => {
                  updateState((prev) => ({ ...prev, mode: "guided" }));
                  setMockRunning(false);
                }}
                className={`rounded px-2 py-0.5 font-mono text-[10.5px] transition ${
                  state.mode === "guided"
                    ? "bg-ink text-sheet"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Guided
              </button>
              <button
                type="button"
                onClick={() => {
                  updateState((prev) => ({ ...prev, mode: "mock" }));
                  setMockRunning(true);
                }}
                className={`rounded px-2 py-0.5 font-mono text-[10.5px] transition ${
                  state.mode === "mock"
                    ? "bg-cobalt text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Timed Mock
              </button>
            </div>

            {state.mode === "mock" && (
              <button
                type="button"
                onClick={() => setMockRunning((r) => !r)}
                title="Toggle mock interview timer"
                className="rounded border border-cobalt/30 bg-cobalt-tint px-2 py-1 font-mono text-[11px] font-semibold text-cobalt"
              >
                {formatSeconds(mockSecondsLeft)} {mockRunning ? "⏸" : "▶"}
              </button>
            )}

            {challenge.simulatorExerciseId && (
              <Link
                href={`/practice/${challenge.simulatorExerciseId}`}
                className="hidden rounded border border-cobalt/30 bg-cobalt-tint px-2.5 py-1 font-mono text-[11px] font-medium text-cobalt transition hover:bg-cobalt hover:text-white sm:inline-flex"
              >
                Simulator ↗
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                if (tourStep !== null) {
                  dismissTour();
                } else {
                  setMobileTab("task");
                  setTourStep(0);
                }
              }}
              aria-pressed={tourStep !== null}
              aria-label="How this workspace works"
              className={`rounded border px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                tourStep !== null
                  ? "border-cobalt bg-cobalt-tint text-cobalt"
                  : "border-rule bg-paper text-ink-muted hover:border-cobalt hover:text-cobalt"
              }`}
            >
              How it works
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="rounded border border-rule bg-paper px-2.5 py-1 font-mono text-[11px] text-ink-muted transition hover:border-rule-strong hover:text-ink"
            >
              Export .md
            </button>
            <button
              type="button"
              data-tour="whiteboard"
              onClick={() => handleOpenInWhiteboard(boardSource)}
              className="rounded bg-ink px-2.5 py-1 font-mono text-[11px] font-medium text-sheet transition hover:bg-cobalt"
            >
              Whiteboard ↗
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 right-4 z-50 rounded-md border border-ink/20 bg-ink px-3 py-2 font-mono text-xs text-sheet shadow-md lg:bottom-4"
        >
          {toast}
        </div>
      )}

      <div
        ref={layoutRef}
        style={
          {
            "--left-w": `${leftWidth}px`,
            "--right-w": `${rightWidth}px`,
          } as React.CSSProperties
        }
        className={`flex flex-1 flex-col lg:grid lg:min-h-0 lg:grid-cols-[var(--left-w)_6px_minmax(360px,1fr)_6px_var(--right-w)] lg:overflow-hidden ${
          resizingSide ? "select-none cursor-col-resize" : ""
        }`}
      >
        <aside
          aria-label="Chapter outline"
          className={`${
            mobileTab === "chapters" ? "flex" : "hidden"
          } no-scrollbar flex-col border-b border-rule bg-sheet lg:flex lg:h-full lg:min-h-0 lg:overflow-y-auto lg:border-b-0`}
        >
          <div className="border-b border-rule p-3.5">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
              <span>{challenge.tier}</span>
              <span className="text-cobalt">
                {state.completedChapters.length} / 7 done
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-paper">
              <div
                className="h-full bg-cobalt transition-all"
                style={{
                  width: `${Math.round((state.completedChapters.length / 7) * 100)}%`,
                }}
              />
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-ink-muted">
              {challenge.skill}
            </p>
          </div>

          <nav className="flex-1 space-y-1 p-2.5">
            {challenge.chapters.map((ch) => {
              const active = ch.number === state.currentChapter;
              const done = state.completedChapters.includes(ch.number);
              return (
                <button
                  key={ch.number}
                  type="button"
                  onClick={() => {
                    selectChapter(ch.number);
                    setMobileTab("task");
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-cobalt bg-cobalt-tint text-ink"
                      : "border-transparent bg-transparent text-ink-muted hover:border-rule hover:bg-paper hover:text-ink"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
                        done
                          ? "bg-emerald-600 text-white"
                          : active
                            ? "bg-cobalt text-white"
                            : "border border-rule-strong bg-paper text-ink-subtle"
                      }`}
                    >
                      {done ? "✓" : ch.number}
                    </span>
                    <span className="truncate text-xs font-medium">
                      {ch.shortTitle}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-ink-subtle">
                    {ch.mockMinutes}m
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-rule p-3.5 text-[11px]">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
              Primary Sources
            </div>
            <ul className="mt-1.5 space-y-1">
              {challenge.sources.map((src) => (
                <li key={src.url}>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cobalt hover:underline"
                  >
                    {src.label} ↗
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-subtle">
              Workloads in Ch. 2 are illustrative exercise inputs; see sources for published production architecture.
            </p>

            <div className="mt-3 border-t border-rule pt-2.5">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="font-mono text-[10.5px] text-ink-subtle hover:text-red-700"
                >
                  Reset challenge progress
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const fresh = resetCurriculumProgress(challenge);
                      setState(fresh);
                      setConfirmReset(false);
                      setToast("Challenge progress reset");
                    }}
                    className="rounded bg-red-700 px-2 py-1 font-mono text-[10px] text-white"
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="font-mono text-[10px] text-ink-muted"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </aside>

        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize left chapter sidebar"
          aria-valuemin={LEFT_MIN}
          aria-valuemax={LEFT_MAX}
          aria-valuenow={leftWidth}
          title="Drag to resize sidebar (double-click to reset)"
          onPointerDown={(e) => {
            e.preventDefault();
            setResizingSide("left");
          }}
          onDoubleClick={() => setLeftWidth(LEFT_DEFAULT)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              setLeftWidth((w) => Math.max(LEFT_MIN, w - 16));
            } else if (e.key === "ArrowRight") {
              setLeftWidth((w) => Math.min(LEFT_MAX, w + 16));
            }
          }}
          className="group hidden cursor-col-resize items-center justify-center bg-paper transition-colors hover:bg-cobalt-tint lg:flex"
        >
          <span
            className={`h-full w-px transition-colors ${
              resizingSide === "left"
                ? "w-[2px] bg-cobalt"
                : "bg-rule group-hover:w-[2px] group-hover:bg-cobalt/70"
            }`}
          />
        </div>

        <main
          className={`${
            mobileTab === "board" ? "flex" : "hidden"
          } flex-col bg-paper lg:flex lg:h-full lg:min-h-0 lg:overflow-hidden`}
        >
          <div
            data-tour="canvas"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-sheet px-3 py-2"
          >
            <div className="flex items-center gap-1 rounded border border-rule bg-paper p-0.5">
              <button
                type="button"
                onClick={() => setBoardSource("learner")}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                  boardSource === "learner"
                    ? "bg-ink text-sheet"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                My Board ({state.learnerNodes.length})
              </button>
              <button
                type="button"
                onClick={() => setBoardSource("reference")}
                className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                  boardSource === "reference"
                    ? "bg-cobalt text-white"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Reference ({challenge.referenceNodes.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ["context", "Context"],
                  ["container", "Architecture"],
                  ["trace", "Trace"],
                  ...(challenge.hasDeploymentView
                    ? ([["deployment", "Deployment"]] as const)
                    : []),
                ] as const
              ).map(([viewKey, label]) => (
                <button
                  key={viewKey}
                  type="button"
                  onClick={() => setCanvasView(viewKey)}
                  className={`rounded border px-2 py-1 font-mono text-[10.5px] transition ${
                    canvasView === viewKey
                      ? "border-cobalt bg-cobalt-tint text-cobalt"
                      : "border-rule bg-paper text-ink-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {boardSource === "reference" ? (
            <div className="flex items-center justify-between gap-2 border-b border-cobalt/20 bg-cobalt-tint/60 px-3 py-1.5 text-[11px] text-cobalt">
              <span>
                Viewing Reference Board (read-only). Your edits on My Board are preserved.
              </span>
              <button
                type="button"
                onClick={() => setBoardSource("learner")}
                className="shrink-0 font-mono font-semibold underline"
              >
                Return to My Board
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-rule bg-paper/90 px-3 py-1.5">
              <button
                type="button"
                onClick={() => {
                  setConnectMode((c) => !c);
                  setConnectFromId(null);
                }}
                className={`rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                  connectMode
                    ? "border-cobalt bg-cobalt text-white"
                    : "border-rule bg-sheet text-ink-muted hover:text-ink"
                }`}
              >
                {connectMode
                  ? connectFromId
                    ? "Click target node…"
                    : "Click source node…"
                  : "Connect"}
              </button>

              {connectMode && (
                <>
                  <select
                    aria-label="Connection type"
                    value={connectKind}
                    onChange={(e) =>
                      setConnectKind(e.target.value as CurriculumEdge["kind"])
                    }
                    className="rounded border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[10.5px]"
                  >
                    <option value="sync">Sync</option>
                    <option value="async">Async</option>
                    <option value="replication">Replication</option>
                  </select>
                  <input
                    type="text"
                    value={edgeLabelInput}
                    onChange={(e) => setEdgeLabelInput(e.target.value)}
                    placeholder="Edge label"
                    aria-label="Edge label"
                    className="w-28 rounded border border-rule bg-sheet px-2 py-0.5 font-mono text-[10.5px]"
                  />
                </>
              )}

              <span className="mx-1 hidden h-3.5 w-px bg-rule sm:inline-block" />

              {availablePaletteNodes.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="font-mono text-[10px] text-ink-subtle">
                    Add:
                  </span>
                  {availablePaletteNodes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => addNodeToLearnerBoard(n)}
                      className="rounded border border-rule bg-sheet px-2 py-0.5 font-mono text-[10.5px] text-ink transition hover:border-cobalt hover:text-cobalt"
                    >
                      + {n.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="font-mono text-[10.5px] text-emerald-700">
                  All reference components placed on My Board
                </span>
              )}
            </div>
          )}

          <div className="no-scrollbar relative flex-1 overflow-auto p-2 sm:p-3">
            <svg
              ref={svgRef}
              viewBox="0 0 960 460"
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerLeave={handleSvgPointerUp}
              className="h-full min-h-[300px] w-full select-none rounded-lg border border-rule bg-sheet shadow-xs"
              role="img"
              aria-label={`${challenge.title} ${boardSource === "learner" ? "learner" : "reference"} architecture diagram`}
            >
              <defs>
                <pattern
                  id="curr-draft-grid"
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="#E8E2D7"
                    strokeWidth="0.8"
                  />
                </pattern>
                <marker
                  id="curr-arrow-sync"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#1B1A17" />
                </marker>
                <marker
                  id="curr-arrow-async"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#1B4DFF" />
                </marker>
                <marker
                  id="curr-arrow-rep"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#0F766E" />
                </marker>
              </defs>

              <rect width="960" height="460" fill="url(#curr-draft-grid)" />

              {displayedBoundaries.map((b) => (
                <g key={b.id}>
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.width}
                    height={b.height}
                    rx={10}
                    fill={
                      b.tone === "amber"
                        ? "#FFFBEB"
                        : b.tone === "teal"
                          ? "#F0FDF9"
                          : b.tone === "cobalt"
                            ? "#EEF3FF"
                            : "#F6F3EC"
                    }
                    fillOpacity={0.45}
                    stroke="#CFC8BC"
                    strokeWidth={1.2}
                    strokeDasharray="6 4"
                  />
                  <text
                    x={b.x + 12}
                    y={b.y + 18}
                    fontSize="10"
                    fontFamily="var(--font-mono), monospace"
                    fill="#787168"
                  >
                    {b.label.toUpperCase()}
                  </text>
                </g>
              ))}

              {displayedEdges.map((edge) => {
                const from = displayedNodes.find((n) => n.id === edge.from);
                const to = displayedNodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;
                const seg = clipSegmentToBoxes(from, to);
                const isTraceEdge =
                  activeTraceStep?.edgeId === edge.id ||
                  (canvasView === "trace" && activeTraceStep?.edgeId === edge.id);
                const stroke = isTraceEdge
                  ? "#1B4DFF"
                  : edge.kind === "async"
                    ? "#1B4DFF"
                    : edge.kind === "replication"
                      ? "#0F766E"
                      : "#4B463F";
                const marker =
                  edge.kind === "async" || isTraceEdge
                    ? "url(#curr-arrow-async)"
                    : edge.kind === "replication"
                      ? "url(#curr-arrow-rep)"
                      : "url(#curr-arrow-sync)";
                return (
                  <line
                    key={edge.id}
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={stroke}
                    strokeWidth={isTraceEdge ? 3 : 1.75}
                    strokeDasharray={
                      edge.kind === "async"
                        ? "6 4"
                        : edge.kind === "replication"
                          ? "3 3"
                          : undefined
                    }
                    markerEnd={marker}
                    opacity={isTraceEdge ? 1 : 0.85}
                  />
                );
              })}

              {displayedNodes.map((node) => {
                const colors = nodeAccent(node);
                const isSelected = selectedNodeId === node.id;
                const isConnectSource = connectFromId === node.id;
                const isTraceNode = activeTraceStep?.nodeId === node.id;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => handleNodeClick(node)}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    style={{
                      cursor:
                        boardSource === "learner"
                          ? connectMode
                            ? "crosshair"
                            : "grab"
                          : "pointer",
                    }}
                  >
                    <rect
                      width={node.width}
                      height={node.height}
                      rx={node.kind === "actor" || node.kind === "client" ? 18 : 8}
                      fill={isTraceNode ? "#EEF3FF" : colors.fill}
                      stroke={
                        isTraceNode || isSelected || isConnectSource
                          ? "#1B4DFF"
                          : colors.stroke
                      }
                      strokeWidth={
                        isTraceNode || isSelected || isConnectSource ? 2.5 : 1.4
                      }
                      strokeDasharray={node.external ? "5 3" : undefined}
                    />
                    <text
                      x={10}
                      y={18}
                      fontSize="9"
                      fontFamily="var(--font-mono), monospace"
                      fill={colors.badge}
                    >
                      {node.role.toUpperCase()}
                    </text>
                    <text
                      x={10}
                      y={38}
                      fontSize="12.5"
                      fontWeight="600"
                      fill="#1B1A17"
                    >
                      {node.label}
                    </text>
                    <text
                      x={10}
                      y={54}
                      fontSize="9.5"
                      fontFamily="var(--font-mono), monospace"
                      fill="#787168"
                    >
                      {node.idempotencyEnabled ? "✓ idempotent · " : ""}
                      {node.owner}
                    </text>
                  </g>
                );
              })}

              <g className="pointer-events-none">
                {displayedEdges.map((edge) => {
                  const from = displayedNodes.find((n) => n.id === edge.from);
                  const to = displayedNodes.find((n) => n.id === edge.to);
                  if (!from || !to) return null;
                  const seg = clipSegmentToBoxes(from, to);
                  const isTraceEdge = activeTraceStep?.edgeId === edge.id;
                  const labelText =
                    edge.label.length > 20
                      ? `${edge.label.slice(0, 18)}…`
                      : edge.label;
                  const pillWidth = Math.min(132, labelText.length * 6 + 14);
                  return (
                    <g key={`lbl-${edge.id}`}>
                      <rect
                        x={seg.mx - pillWidth / 2}
                        y={seg.my - 9}
                        width={pillWidth}
                        height={17}
                        rx={4}
                        fill="#FCFBF8"
                        fillOpacity={0.96}
                        stroke={isTraceEdge ? "#1B4DFF" : "#D5CEC2"}
                        strokeWidth={isTraceEdge ? 1.25 : 0.9}
                      />
                      <text
                        x={seg.mx}
                        y={seg.my + 2.5}
                        textAnchor="middle"
                        fontSize="9"
                        fontFamily="var(--font-mono), monospace"
                        fill={isTraceEdge ? "#1B4DFF" : "#3F3A34"}
                      >
                        {labelText}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>

            {selectedNode && boardSource === "learner" && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-rule bg-sheet px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-ink">
                    {selectedNode.label}
                  </span>{" "}
                  <span className="font-mono text-[10.5px] text-ink-subtle">
                    ({selectedNode.role} · owner: {selectedNode.owner})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleNodeIdempotency(selectedNode.id)}
                    className={`rounded border px-2 py-0.5 font-mono text-[10.5px] ${
                      selectedNode.idempotencyEnabled
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-rule bg-paper text-ink-muted hover:text-ink"
                    }`}
                  >
                    Idempotency: {selectedNode.idempotencyEnabled ? "ON" : "OFF"}
                  </button>
                  {!starterIds.has(selectedNode.id) && (
                    <button
                      type="button"
                      onClick={() => removeNodeFromLearnerBoard(selectedNode.id)}
                      className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[10.5px] text-red-700"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )}

            {boardSource === "learner" && state.learnerEdges.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {state.learnerEdges.map((edge) => {
                  const from = state.learnerNodes.find((n) => n.id === edge.from);
                  const to = state.learnerNodes.find((n) => n.id === edge.to);
                  return (
                    <span
                      key={edge.id}
                      className="inline-flex items-center gap-1 rounded border border-rule bg-sheet px-2 py-0.5 font-mono text-[10px] text-ink-muted"
                    >
                      <span>
                        {from?.label ?? edge.from} → {to?.label ?? edge.to} ({edge.label})
                      </span>
                      <button
                        type="button"
                        onClick={() => removeEdgeFromLearnerBoard(edge.id)}
                        aria-label={`Remove connection ${edge.label}`}
                        className="text-ink-subtle hover:text-red-700"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <section
            data-tour="traces"
            aria-label="Playable traces"
            className="border-t border-rule bg-sheet px-3 py-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setTraceKind("normal");
                    setTraceStepIndex(0);
                    setTracePlaying(false);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10.5px] ${
                    traceKind === "normal"
                      ? "border-cobalt bg-cobalt-tint font-semibold text-cobalt"
                      : "border-rule bg-paper text-ink-muted"
                  }`}
                >
                  Normal Flow
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTraceKind("failure");
                    setTraceStepIndex(0);
                    setTracePlaying(false);
                    if (boardSource === "reference") setCanvasView("trace");
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10.5px] ${
                    traceKind === "failure"
                      ? "border-amber-400 bg-amber-50 font-semibold text-amber-900"
                      : "border-rule bg-paper text-ink-muted"
                  }`}
                >
                  Failure & Recovery
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTracePlaying(false);
                    setTraceStepIndex((i) => Math.max(0, i - 1));
                  }}
                  disabled={traceStepIndex === 0}
                  className="rounded border border-rule bg-paper px-2 py-0.5 font-mono text-[10.5px] disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (traceStepIndex + 1 >= activeTrace.steps.length) {
                      setTraceStepIndex(0);
                    }
                    setTracePlaying((p) => !p);
                  }}
                  className="rounded bg-ink px-2.5 py-0.5 font-mono text-[10.5px] text-sheet hover:bg-cobalt"
                >
                  {tracePlaying ? "Pause" : "Play"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTracePlaying(false);
                    setTraceStepIndex((i) =>
                      Math.min(activeTrace.steps.length - 1, i + 1)
                    );
                  }}
                  disabled={traceStepIndex + 1 >= activeTrace.steps.length}
                  className="rounded border border-rule bg-paper px-2 py-0.5 font-mono text-[10.5px] disabled:opacity-40"
                >
                  Next
                </button>
                <span className="font-mono text-[10.5px] text-ink-subtle">
                  {traceStepIndex + 1}/{activeTrace.steps.length}
                </span>
              </div>
            </div>

            {activeTraceStep && (
              <div className="mt-2 rounded border border-rule bg-paper px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-semibold text-ink">
                    {activeTraceStep.title}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    {activeTraceStep.timing && (
                      <span className="text-ink-subtle">
                        {activeTraceStep.timing}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 uppercase ${
                        activeTraceStep.status === "error"
                          ? "bg-red-100 text-red-800"
                          : activeTraceStep.status === "slow"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {activeTraceStep.status ?? "ok"}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {activeTraceStep.detail}
                </p>
              </div>
            )}
          </section>
        </main>

        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize center canvas and right task panel"
          aria-valuemin={RIGHT_MIN}
          aria-valuemax={RIGHT_MAX}
          aria-valuenow={rightWidth}
          title="Drag to resize canvas and task panel (double-click to reset)"
          onPointerDown={(e) => {
            e.preventDefault();
            setResizingSide("right");
          }}
          onDoubleClick={() => setRightWidth(RIGHT_DEFAULT)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              setRightWidth((w) => Math.min(RIGHT_MAX, w + 16));
            } else if (e.key === "ArrowRight") {
              setRightWidth((w) => Math.max(RIGHT_MIN, w - 16));
            }
          }}
          className="group hidden cursor-col-resize items-center justify-center bg-paper transition-colors hover:bg-cobalt-tint lg:flex"
        >
          <span
            className={`h-full w-px transition-colors ${
              resizingSide === "right"
                ? "w-[2px] bg-cobalt"
                : "bg-rule group-hover:w-[2px] group-hover:bg-cobalt/70"
            }`}
          />
        </div>

        <section
          data-tour="task"
          aria-label="Current chapter task and feedback"
          className={`${
            mobileTab === "task" ? "flex" : "hidden"
          } no-scrollbar flex-col border-t border-rule bg-sheet lg:flex lg:h-full lg:min-h-0 lg:overflow-y-auto lg:border-t-0`}
        >
          <div className="border-b border-rule p-4">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-cobalt">
              <span>
                Chapter {currentChapter.number} of 7 · {currentChapter.mockMinutes}m
              </span>
              {isChapterComplete && (
                <span className="text-emerald-700">✓ Completed</span>
              )}
            </div>
            <h1 className="mt-1 font-display text-lg font-semibold text-ink">
              {currentChapter.title}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {currentChapter.learnerTask}
            </p>
          </div>

          <div className="flex-1 space-y-4 p-4 pb-24 lg:pb-6">
            {currentChapter.number === 1 && (
              <div className="space-y-3">
                <div className="rounded-md border border-rule bg-paper p-3">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                    Interview Brief · {challenge.roleContext}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink">
                    {challenge.brief}
                  </p>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                    Ask the Interviewer ({state.askedQuestionIds.length}/
                    {challenge.clarifyingQAs.length})
                  </div>
                  <div className="mt-1.5 space-y-2">
                    {challenge.clarifyingQAs.map((qa) => {
                      const asked = state.askedQuestionIds.includes(qa.id);
                      return (
                        <div
                          key={qa.id}
                          className="rounded-md border border-rule bg-paper p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (asked) return;
                              updateState((prev) => ({
                                ...prev,
                                askedQuestionIds: [...prev.askedQuestionIds, qa.id],
                              }));
                            }}
                            className="flex w-full items-start justify-between gap-2 text-left text-xs font-medium text-ink"
                          >
                            <span>{qa.question}</span>
                            <span className="shrink-0 font-mono text-[10px] text-cobalt">
                              {asked ? "Asked ✓" : "Ask"}
                            </span>
                          </button>
                          {asked && (
                            <div className="mt-2 border-t border-rule pt-2 text-xs">
                              <p className="text-ink-muted">
                                {qa.interviewerAnswer}
                              </p>
                              <div className="mt-1.5 inline-block rounded bg-cobalt-tint px-1.5 py-0.5 font-mono text-[10px] text-cobalt">
                                Unlocked ({qa.category}): {qa.requirementUnlocked}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    Functional requirements
                  </span>
                  <textarea
                    rows={2}
                    value={state.functionalReqs}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        functionalReqs: e.target.value,
                      }))
                    }
                    placeholder="Summarize the core user/system behaviors in scope..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    Non-functional priorities
                  </span>
                  <textarea
                    rows={2}
                    value={state.nonFunctionalReqs}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        nonFunctionalReqs: e.target.value,
                      }))
                    }
                    placeholder="Latency, correctness, durability, availability..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    Out of scope
                  </span>
                  <input
                    type="text"
                    value={state.outOfScope}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        outOfScope: e.target.value,
                      }))
                    }
                    placeholder="What you are explicitly deferring..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>
              </div>
            )}

            {currentChapter.number === 2 && (
              <div className="space-y-3">
                <div className="rounded-md border border-rule bg-paper p-3">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                    Illustrative Exercise Inputs
                  </div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-ink">
                    {challenge.workload.inputsSummary.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-ink-subtle">
                      {challenge.workload.primaryMetricLabel} ({challenge.workload.primaryUnit})
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={state.estPrimary}
                      onChange={(e) =>
                        updateState((prev) => ({
                          ...prev,
                          estPrimary: e.target.value,
                        }))
                      }
                      placeholder={`e.g. ${challenge.workload.primaryExpected}`}
                      className="mt-1 w-full rounded border border-rule bg-paper p-2 font-mono text-xs focus:border-cobalt focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono text-[10px] uppercase text-ink-subtle">
                      {challenge.workload.peakMetricLabel} ({challenge.workload.peakUnit})
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={state.estPeak}
                      onChange={(e) =>
                        updateState((prev) => ({
                          ...prev,
                          estPeak: e.target.value,
                        }))
                      }
                      placeholder={`e.g. ${challenge.workload.peakExpected}`}
                      className="mt-1 w-full rounded border border-rule bg-paper p-2 font-mono text-xs focus:border-cobalt focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    Which architecture decision do these numbers change?
                  </span>
                  <textarea
                    rows={2}
                    value={state.estDesignDecision}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        estDesignDecision: e.target.value,
                      }))
                    }
                    placeholder="Explain what this changes in caching, batching, partitioning, or worker sizing..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const res = evaluateScaleEstimate(challenge, state);
                    setMathFeedback(res);
                    if (res.passed) markChapterComplete(2);
                  }}
                  className="rounded border border-cobalt bg-cobalt-tint px-3 py-1.5 font-mono text-xs font-medium text-cobalt hover:bg-cobalt hover:text-white"
                >
                  Check scale arithmetic
                </button>

                {mathFeedback && (
                  <div
                    className={`rounded-md border p-2.5 text-xs ${
                      mathFeedback.passed
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : "border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {mathFeedback.feedback}
                  </div>
                )}
              </div>
            )}

            {currentChapter.number === 3 && (
              <div className="space-y-3">
                <div className="rounded-md border border-rule bg-paper p-3 text-xs">
                  <div className="font-mono text-[10px] uppercase text-ink-subtle">
                    Data Owners & Key Identifiers
                  </div>
                  <p className="mt-1 text-ink">
                    {challenge.contracts.dataOwners.join(" · ")}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {challenge.contracts.identifiers.map((id) => (
                      <span
                        key={id}
                        className="rounded border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[10px] text-cobalt"
                      >
                        {id}
                      </span>
                    ))}
                  </div>
                </div>

                <details className="rounded-md border border-rule bg-paper p-3 text-xs">
                  <summary className="cursor-pointer font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-cobalt">
                    Reference API Contracts, States & Invariants ({challenge.contracts.endpoints.length} endpoints)
                  </summary>
                  <div className="mt-2.5 space-y-2.5">
                    {challenge.contracts.endpoints.map((ep) => (
                      <div
                        key={`${ep.method}-${ep.path}`}
                        className="rounded border border-rule bg-sheet p-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                          <span className="rounded bg-cobalt-tint px-1.5 py-0.5 font-semibold text-cobalt">
                            {ep.method}
                          </span>
                          <span className="font-semibold text-ink">{ep.path}</span>
                          <span className="text-ink-subtle">· {ep.name}</span>
                        </div>
                        <div className="mt-1.5 font-mono text-[10px] text-ink-muted">
                          <div>Req: {ep.request}</div>
                          <div>Res: {ep.response}</div>
                        </div>
                      </div>
                    ))}
                    <div className="rounded border border-rule bg-sheet p-2">
                      <div className="font-mono text-[10px] uppercase text-ink-subtle">
                        States & Transitions
                      </div>
                      <div className="mt-1 font-mono text-[10.5px] text-ink">
                        {challenge.contracts.states.join(" → ")}
                      </div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink-muted">
                        {challenge.contracts.transitions.map((t) => (
                          <li key={t}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded border border-rule bg-sheet p-2">
                      <div className="font-mono text-[10px] uppercase text-ink-subtle">
                        Core Invariants
                      </div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink">
                        {challenge.contracts.invariants.map((inv) => (
                          <li key={inv}>{inv}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </details>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    API endpoints / event payloads
                  </span>
                  <textarea
                    rows={3}
                    value={state.contractsDraft}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        contractsDraft: e.target.value,
                      }))
                    }
                    placeholder="Draft key endpoints, idempotency keys, or event schemas..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 font-mono text-[11px] focus:border-cobalt focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    State transitions & invariants
                  </span>
                  <textarea
                    rows={2}
                    value={state.stateModelDraft}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        stateModelDraft: e.target.value,
                      }))
                    }
                    placeholder="List valid states, allowed transitions, and invariants that must never break..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <div className="rounded-md border border-rule bg-paper p-3">
                  <div className="text-xs font-semibold text-ink">
                    {challenge.contracts.keyQuestion}
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {challenge.contracts.keyQuestionOptions.map((opt) => (
                      <label
                        key={opt.id}
                        className="flex cursor-pointer items-start gap-2 rounded border border-rule bg-sheet p-2 text-xs"
                      >
                        <input
                          type="radio"
                          name="contractDecision"
                          checked={state.contractDecisionId === opt.id}
                          onChange={() =>
                            updateState((prev) => ({
                              ...prev,
                              contractDecisionId: opt.id,
                            }))
                          }
                          className="mt-0.5"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {currentChapter.number === 4 && (
              <div className="space-y-3">
                <div className="rounded-md border border-rule bg-paper p-3 text-xs">
                  <p className="text-ink">
                    Use the <span className="font-mono font-semibold">Add</span> palette and{" "}
                    <span className="font-mono font-semibold">Connect</span> tool on{" "}
                    <span className="font-semibold">My Board</span> to draw the end-to-end happy path, then play{" "}
                    <span className="font-mono font-semibold">Normal Flow</span> below the canvas.
                  </p>
                  <div className="mt-2 flex items-center gap-3 font-mono text-[11px] text-ink-muted">
                    <span>Components: {state.learnerNodes.length}</span>
                    <span>Connections: {state.learnerEdges.length}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const res = evaluateBaselineBoard(challenge, state);
                    setBaselineFeedback(res);
                    if (res.passed) markChapterComplete(4);
                  }}
                  className="rounded border border-cobalt bg-cobalt-tint px-3 py-1.5 font-mono text-xs font-medium text-cobalt hover:bg-cobalt hover:text-white"
                >
                  Check baseline board
                </button>

                {baselineFeedback && (
                  <div
                    className={`rounded-md border p-2.5 text-xs ${
                      baselineFeedback.passed
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : "border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {baselineFeedback.feedback}
                  </div>
                )}
              </div>
            )}

            {currentChapter.number === 5 && (
              <div className="space-y-3">
                <div className="rounded-md border border-amber-300 bg-amber-50/70 p-3 text-xs">
                  <div className="font-mono text-[10px] font-semibold uppercase text-amber-900">
                    New Constraint · {challenge.deepDiveConstraint.title}
                  </div>
                  <p className="mt-1 leading-relaxed text-amber-950">
                    {challenge.deepDiveConstraint.prompt}
                  </p>
                </div>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    1. Predict what breaks in your baseline first
                  </span>
                  <textarea
                    rows={2}
                    value={state.deepDivePrediction}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        deepDivePrediction: e.target.value,
                      }))
                    }
                    placeholder="Before editing My Board, predict the bottleneck or correctness bug..."
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    2. Explain your board update & trade-off
                  </span>
                  <textarea
                    rows={3}
                    value={state.deepDiveTradeoff}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        deepDiveTradeoff: e.target.value,
                      }))
                    }
                    placeholder="What component or invariant did you add on My Board, and what cost does it introduce?"
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>
              </div>
            )}

            {currentChapter.number === 6 && (
              <div className="space-y-3">
                <div className="rounded-md border border-rule bg-paper p-3">
                  <div className="font-mono text-[10px] uppercase text-red-700">
                    Incident Timeline · {challenge.incident.title}
                  </div>
                  <ol className="mt-2 space-y-1.5 text-xs">
                    {challenge.incident.timeline.map((item) => (
                      <li key={item.time} className="flex gap-2">
                        <span className="shrink-0 font-mono text-[10.5px] font-semibold text-cobalt">
                          {item.time}
                        </span>
                        <span className="text-ink-muted">{item.event}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    Predict what your current board does during this incident
                  </span>
                  <textarea
                    rows={2}
                    value={state.incidentPrediction}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        incidentPrediction: e.target.value,
                      }))
                    }
                    placeholder="What diverges, stalls, or duplicates?"
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <div>
                  <div className="font-mono text-[10px] uppercase text-ink-subtle">
                    Select high-signal alerts
                  </div>
                  <div className="mt-1.5 space-y-1.5">
                    {challenge.incident.alertOptions.map((opt) => {
                      const checked = state.selectedAlerts.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className="flex cursor-pointer items-start gap-2 rounded border border-rule bg-paper p-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              updateState((prev) => ({
                                ...prev,
                                selectedAlerts: checked
                                  ? prev.selectedAlerts.filter((id) => id !== opt.id)
                                  : [...prev.selectedAlerts, opt.id],
                              }))
                            }
                            className="mt-0.5"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="font-mono text-[10px] uppercase text-ink-subtle">
                    Recovery & verification playbook
                  </span>
                  <textarea
                    rows={2}
                    value={state.recoveryPlan}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        recoveryPlan: e.target.value,
                      }))
                    }
                    placeholder="How do you detect stuck work, retry safely, and prove recovery?"
                    className="mt-1 w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleRunOutcomeCheck}
                  className="w-full rounded bg-cobalt px-3 py-2 font-mono text-xs font-medium text-white transition hover:bg-ink"
                >
                  Run incident outcome check
                </button>

                {state.outcomeCheck && (
                  <div
                    className={`rounded-md border p-3 text-xs ${
                      state.outcomeCheck.passed
                        ? "border-emerald-300 bg-emerald-50"
                        : "border-amber-300 bg-amber-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] font-semibold">
                      <span>{state.outcomeCheck.designPattern}</span>
                      <span>
                        {state.outcomeCheck.passed ? "PASS ✓" : "NEEDS WORK"}
                      </span>
                    </div>
                    <p className="mt-1 text-ink-muted">
                      {state.outcomeCheck.summary}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {state.outcomeCheck.invariants.map((inv) => (
                        <li key={inv.label} className="flex items-start gap-1.5">
                          <span
                            className={
                              inv.passed ? "text-emerald-700" : "text-red-700"
                            }
                          >
                            {inv.passed ? "✓" : "✗"}
                          </span>
                          <div>
                            <div className="font-medium text-ink">
                              {inv.label}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {inv.evidence}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {currentChapter.number === 7 && (
              <div className="space-y-3">
                <div className="rounded-md border border-cobalt/30 bg-cobalt-tint/60 p-3 text-xs">
                  <div className="font-mono text-[10px] font-semibold uppercase text-cobalt">
                    Interviewer Follow-Up Turn
                  </div>
                  <p className="mt-1 font-medium text-ink">
                    {challenge.interviewerTurn.question}
                  </p>
                </div>

                <textarea
                  rows={3}
                  value={state.interviewerTurnAnswer}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      interviewerTurnAnswer: e.target.value,
                    }))
                  }
                  placeholder="Write your concise spoken defense..."
                  className="w-full rounded border border-rule bg-paper p-2 text-xs focus:border-cobalt focus:outline-none"
                />

                <button
                  type="button"
                  onClick={() => setShowInterviewerPoints((v) => !v)}
                  className="font-mono text-[11px] text-cobalt hover:underline"
                >
                  {showInterviewerPoints
                    ? "Hide strong answer rubric points"
                    : "Compare against strong answer points"}
                </button>

                {showInterviewerPoints && (
                  <ul className="list-disc space-y-1 rounded border border-rule bg-paper p-3 pl-6 text-xs text-ink-muted">
                    {challenge.interviewerTurn.strongAnswerPoints.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                )}

                <div className="grid gap-2">
                  <input
                    type="text"
                    value={state.guaranteesNote}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        guaranteesNote: e.target.value,
                      }))
                    }
                    placeholder="Core guarantee your design upholds..."
                    className="w-full rounded border border-rule bg-paper p-2 text-xs"
                  />
                  <input
                    type="text"
                    value={state.breaksFirstNote}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        breaksFirstNote: e.target.value,
                      }))
                    }
                    placeholder="What breaks first at 10x traffic?"
                    className="w-full rounded border border-rule bg-paper p-2 text-xs"
                  />
                  <input
                    type="text"
                    value={state.nextChangeNote}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        nextChangeNote: e.target.value,
                      }))
                    }
                    placeholder="What would you change next with another week?"
                    className="w-full rounded border border-rule bg-paper p-2 text-xs"
                  />
                </div>

                <div className="rounded-md border border-rule bg-paper p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase text-ink-subtle">
                      0–2 Interview Rubric
                    </span>
                    <span className="font-mono text-xs font-semibold text-cobalt">
                      {rubricTotal} / 12
                    </span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {RUBRIC_DIMENSIONS.map((dim) => {
                      const val = state.rubricScores[dim.id];
                      return (
                        <div
                          key={dim.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-ink" title={dim.criteria}>
                            {dim.label}
                          </span>
                          <div className="flex gap-1">
                            {([0, 1, 2] as const).map((score) => (
                              <button
                                key={score}
                                type="button"
                                onClick={() =>
                                  updateState((prev) => ({
                                    ...prev,
                                    rubricScores: {
                                      ...prev.rubricScores,
                                      [dim.id as RubricDimensionId]: score,
                                    },
                                  }))
                                }
                                className={`h-6 w-6 rounded border font-mono text-[10.5px] ${
                                  val === score
                                    ? "border-cobalt bg-cobalt text-white"
                                    : "border-rule bg-sheet text-ink-muted"
                                }`}
                              >
                                {score}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
              <button
                type="button"
                onClick={() => markChapterComplete(currentChapter.number)}
                className="rounded bg-ink px-3 py-1.5 font-mono text-xs font-medium text-sheet transition hover:bg-cobalt"
              >
                {isChapterComplete
                  ? "Update & keep completed"
                  : `Submit Ch. ${currentChapter.number} & unlock answer`}
              </button>

              {currentChapter.number < 7 && (
                <button
                  type="button"
                  onClick={() =>
                    selectChapter(
                      (currentChapter.number + 1) as CurriculumChapterNumber
                    )
                  }
                  className="rounded border border-rule bg-paper px-3 py-1.5 font-mono text-xs text-ink hover:border-cobalt hover:text-cobalt"
                >
                  Next chapter →
                </button>
              )}
            </div>

            <div className="rounded-md border border-rule bg-paper p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                  Worked Reference Answer
                </span>
                {!isAnswerRevealed && (
                  <button
                    type="button"
                    onClick={() => revealAnswer(currentChapter.number)}
                    className="font-mono text-[10.5px] text-cobalt hover:underline"
                  >
                    Reveal anyway
                  </button>
                )}
              </div>

              {isAnswerRevealed ? (
                <div className="mt-2 space-y-2.5 leading-relaxed">
                  <p className="text-ink">{currentChapter.referenceAnswer}</p>
                  <div className="rounded border border-rule bg-sheet p-2">
                    <span className="font-mono text-[10px] uppercase text-cobalt">
                      Why it works:{" "}
                    </span>
                    <span className="text-ink-muted">
                      {currentChapter.whyItWorks}
                    </span>
                  </div>
                  <div className="rounded border border-rule bg-sheet p-2">
                    <span className="font-mono text-[10px] uppercase text-emerald-700">
                      When simpler is valid:{" "}
                    </span>
                    <span className="text-ink-muted">
                      {currentChapter.whenSimplerIsValid}
                    </span>
                  </div>
                  {currentChapter.acceptableAlternatives.length > 0 && (
                    <div>
                      <div className="font-mono text-[10px] uppercase text-ink-subtle">
                        Acceptable alternatives
                      </div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-muted">
                        {currentChapter.acceptableAlternatives.map((alt) => (
                          <li key={alt}>{alt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-ink-muted">
                  Attempt the task above and click Submit to compare your reasoning against the worked reference answer.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="flex w-full items-center justify-between rounded border border-rule bg-paper px-3 py-2 text-left font-mono text-[11px] text-ink-muted hover:text-ink"
              >
                <span>On-demand help (definitions & hints)</span>
                <span>{showHelp ? "−" : "+"}</span>
              </button>
              {showHelp && (
                <div className="space-y-2 rounded border border-rule bg-paper p-3 text-xs">
                  {currentChapter.definitions.map((d) => (
                    <div key={d.term}>
                      <span className="font-semibold text-ink">{d.term}: </span>
                      <span className="text-ink-muted">{d.meaning}</span>
                    </div>
                  ))}
                  <div className="border-t border-rule pt-2">
                    <div className="font-mono text-[10px] uppercase text-ink-subtle">
                      Hints
                    </div>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-muted">
                      {currentChapter.hints.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between rounded border border-rule bg-paper px-3 py-2 text-left font-mono text-[11px] text-ink-muted hover:text-ink"
              >
                <span>Optional advanced follow-up</span>
                <span>{showAdvanced ? "−" : "+"}</span>
              </button>
              {showAdvanced && (
                <div className="space-y-2 rounded border border-rule bg-paper p-3 text-xs">
                  <p className="font-medium text-ink">
                    {currentChapter.advancedFollowUp}
                  </p>
                  <textarea
                    rows={2}
                    value={state.advancedNotes[currentChapter.number] ?? ""}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        advancedNotes: {
                          ...prev.advancedNotes,
                          [currentChapter.number]: e.target.value,
                        },
                      }))
                    }
                    placeholder="Jot down your deeper answer..."
                    className="w-full rounded border border-rule bg-sheet p-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdvancedAnswer((v) => !v)}
                    className="font-mono text-[10.5px] text-cobalt hover:underline"
                  >
                    {showAdvancedAnswer
                      ? "Hide model answer"
                      : "Reveal advanced model answer"}
                  </button>
                  {showAdvancedAnswer && (
                    <p className="rounded border border-rule bg-sheet p-2 text-ink-muted">
                      {currentChapter.advancedModelAnswer}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      <nav
        aria-label="Mobile workspace tabs"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {(
          [
            ["chapters", `Chapters (${state.completedChapters.length}/7)`],
            ["board", `Board (${boardSource === "learner" ? "Mine" : "Ref"})`],
            ["task", `Ch. ${currentChapter.number} Task`],
          ] as const
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setMobileTab(tabKey)}
            className={`py-2.5 font-mono text-[11px] font-medium ${
              mobileTab === tabKey
                ? "border-t-2 border-cobalt bg-cobalt-tint/50 text-cobalt"
                : "text-ink-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
      <CurriculumTourTooltip
        steps={WORKSPACE_TOUR_STEPS}
        activeStepIndex={tourStep}
        onStepChange={(nextIdx) => {
          setTourStep(nextIdx);
          const nextStep = WORKSPACE_TOUR_STEPS[nextIdx];
          if (nextStep?.id === "task") setMobileTab("task");
          if (nextStep?.id === "canvas" || nextStep?.id === "traces") {
            setMobileTab("board");
          }
        }}
        onDismiss={dismissTour}
      />
    </div>
  );
}
