"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import type {
  PracticeEdge,
  PracticeEdgeKind,
  PracticeExercise,
  PracticeNode,
  PracticeSampleTrace,
  PracticeSimulationResult,
  PracticeTrayGroup,
  PracticeTrayItem,
} from "@/types/practice";
import { PRACTICE_EXERCISES } from "@/data/practice-exercises";
import {
  runPracticeSimulation,
  validatePracticeArchitecture,
} from "@/lib/practice-simulator";
import { PracticeTimelineChart } from "./PracticeTimelineChart";

type AnalysisTab = "timeline" | "traces" | "results";
type MobileTab = "canvas" | "brief" | "inspector" | "analysis";
type WorkspaceView = "architecture" | "trace" | "run";

interface FlowPulse {
  id: string;
  edgeId: string;
  progress: number;
  color: string;
}

const PROGRESS_KEY = "ss_practice_progress_v1";
const TRAY_GROUPS: PracticeTrayGroup[] = [
  "Traffic",
  "Compute",
  "Data",
  "Messaging",
  "Reliability",
];

function savePracticeProgress(exerciseId: string, passed: boolean) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    const data = raw
      ? (JSON.parse(raw) as Record<string, { started?: boolean; passed?: boolean }>)
      : {};
    const prev = data[exerciseId] ?? {};
    data[exerciseId] = {
      started: true,
      passed: Boolean(prev.passed || passed),
    };
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(data));
  } catch {}
}

function cloneNodes(nodes: PracticeNode[]): PracticeNode[] {
  return nodes.map((n) => ({ ...n, config: { ...n.config } }));
}

function cloneEdges(edges: PracticeEdge[]): PracticeEdge[] {
  return edges.map((e) => ({ ...e }));
}

function computeEdgeGeometry(
  from: PracticeNode,
  to: PracticeNode,
  hasReverse: boolean
) {
  const fx = from.x + from.width / 2;
  const fy = from.y + from.height / 2;
  const tx = to.x + to.width / 2;
  const ty = to.y + to.height / 2;
  const dx = tx - fx;
  const dy = ty - fy;

  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;

  if (Math.abs(dx) >= Math.abs(dy)) {
    const dir = dx >= 0 ? 1 : -1;
    x1 = dir > 0 ? from.x + from.width : from.x;
    y1 = fy + (hasReverse ? dir * 12 : 0);
    x2 = dir > 0 ? to.x : to.x + to.width;
    y2 = ty + (hasReverse ? dir * 12 : 0);
  } else {
    const dir = dy >= 0 ? 1 : -1;
    x1 = fx + (hasReverse ? dir * 14 : 0);
    y1 = dir > 0 ? from.y + from.height : from.y;
    x2 = tx + (hasReverse ? dir * 14 : 0);
    y2 = dir > 0 ? to.y : to.y + to.height;
  }

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  if (hasReverse) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    const bend = 24;
    const cx = mx + nx * bend;
    const cy = my + ny * bend;
    const labelX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
    const labelY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      x1,
      y1,
      cx,
      cy,
      x2,
      y2,
      labelX,
      labelY,
      curved: true,
    };
  }

  const labelOffsetY = Math.abs(dx) >= Math.abs(dy) ? -11 : 0;
  return {
    path: `M ${x1} ${y1} L ${x2} ${y2}`,
    x1,
    y1,
    cx: mx,
    cy: my,
    x2,
    y2,
    labelX: mx,
    labelY: my + labelOffsetY,
    curved: false,
  };
}

function pointOnEdge(
  geom: ReturnType<typeof computeEdgeGeometry>,
  t: number
) {
  if (!geom.curved) {
    return {
      x: geom.x1 + (geom.x2 - geom.x1) * t,
      y: geom.y1 + (geom.y2 - geom.y1) * t,
    };
  }
  const u = 1 - t;
  return {
    x: u * u * geom.x1 + 2 * u * t * geom.cx + t * t * geom.x2,
    y: u * u * geom.y1 + 2 * u * t * geom.cy + t * t * geom.y2,
  };
}

function edgeStrokeColor(edge: PracticeEdge, active: boolean): string {
  if (edge.flowGroup === "webhook") return "#D97706";
  if (edge.flowGroup === "confirm") return "#0F766E";
  if (edge.flowGroup === "checkout") return "#1B4DFF";
  return active ? "#1B4DFF" : "#8C857B";
}

function statusColors(status: "healthy" | "warning" | "overloaded" | "offline") {
  if (status === "offline") {
    return { dot: "#6B655D", bar: "#9C948A", bg: "#EFECE6", text: "#5C574F" };
  }
  if (status === "overloaded") {
    return { dot: "#DC2626", bar: "#DC2626", bg: "#FEF2F2", text: "#B91C1C" };
  }
  if (status === "warning") {
    return { dot: "#D97706", bar: "#D97706", bg: "#FFFBEB", text: "#B45309" };
  }
  return { dot: "#0F766E", bar: "#1B4DFF", bg: "#F0FDF9", text: "#0F766E" };
}

export function PracticeWorkspace({
  exercise,
}: {
  exercise: PracticeExercise;
}) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [nodes, setNodes] = useState<PracticeNode[]>(() =>
    cloneNodes(exercise.starterNodes)
  );
  const [edges, setEdges] = useState<PracticeEdge[]>(() =>
    cloneEdges(exercise.starterEdges)
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectKind, setConnectKind] = useState<PracticeEdgeKind>("sync");
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [traySearch, setTraySearch] = useState("");

  const [simResult, setSimResult] = useState<PracticeSimulationResult | null>(
    null
  );
  const [previousResult, setPreviousResult] =
    useState<PracticeSimulationResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [currentSecond, setCurrentSecond] = useState(0);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [designNote, setDesignNote] = useState("");
  const [showHints, setShowHints] = useState(false);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>("timeline");
  const [mobileTab, setMobileTab] = useState<MobileTab>("canvas");
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("run");
  const [showDeployment, setShowDeployment] = useState(false);
  const [pulses, setPulses] = useState<FlowPulse[]>([]);
  const [zoom, setZoom] = useState(1);
  const [nodeSeq, setNodeSeq] = useState(1);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const pulseCounterRef = useRef(1);

  const validationErrors = validatePracticeArchitecture(exercise, nodes, edges);
  const canRun = validationErrors.length === 0;

  useEffect(() => {
    document.title = `${exercise.shortTitle} — System Design Practice — System Sketch`;
    savePracticeProgress(exercise.id, false);
  }, [exercise.id, exercise.shortTitle]);

  const currentFrame =
    simResult && simResult.frames.length > 0
      ? simResult.frames[Math.min(currentSecond, simResult.frames.length - 1)]
      : null;

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedTrace: PracticeSampleTrace | null =
    simResult?.sampleTraces.find((t) => t.id === selectedTraceId) ?? null;

  const activePhase =
    exercise.phases.find(
      (p) => currentSecond >= p.startSec && currentSecond <= p.endSec
    ) ?? exercise.phases[0];

  const pressureNode = (() => {
    if (currentFrame) {
      let topNode: PracticeNode | null = null;
      let topScore = -1;
      for (const n of nodes) {
        const snap = currentFrame.nodeSnapshots[n.id];
        if (!snap) continue;
        const score =
          snap.status === "offline"
            ? 120
            : snap.status === "overloaded"
              ? 100 + snap.utilizationPct
              : snap.utilizationPct + (snap.queueDepth ? 25 : 0);
        if (score > topScore) {
          topScore = score;
          topNode = n;
        }
      }
      return topNode;
    }
    return (
      nodes.find(
        (n) =>
          n.id === "webhook-worker" ||
          n.kind === "worker" ||
          n.id === "primary-db" ||
          n.id === "inventory-db" ||
          n.id === "chat-gw" ||
          n.id === "sms-provider"
      ) ?? nodes[0] ?? null
    );
  })();

  useEffect(() => {
    if (!isRunning || !simResult) return;
    const maxIndex = simResult.frames.length - 1;
    const timer = window.setInterval(() => {
      setCurrentSecond((prev) => {
        if (prev >= maxIndex) {
          setIsRunning(false);
          return maxIndex;
        }
        return prev + 1;
      });
    }, 320);
    return () => window.clearInterval(timer);
  }, [isRunning, simResult]);

  useEffect(() => {
    if (!isRunning || prefersReducedMotion || edges.length === 0) return;
    let rafId = 0;
    let lastTime = performance.now();
    let spawnAcc = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      spawnAcc += dt;

      setPulses((prev) => {
        const next: FlowPulse[] = [];
        for (const p of prev) {
          const progress = p.progress + dt * 1.1;
          if (progress < 1) next.push({ ...p, progress });
        }
        if (spawnAcc >= 0.3) {
          spawnAcc = 0;
          for (const edge of edges) {
            const targetSnap = currentFrame?.nodeSnapshots[edge.to];
            const color =
              targetSnap?.status === "overloaded"
                ? "#DC2626"
                : targetSnap?.status === "offline"
                  ? "#9C948A"
                  : edgeStrokeColor(edge, true);
            if (next.length < 32) {
              next.push({
                id: `p-${pulseCounterRef.current++}`,
                edgeId: edge.id,
                progress: 0,
                color,
              });
            }
          }
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      setPulses([]);
    };
  }, [isRunning, prefersReducedMotion, edges, currentFrame]);

  function executeFreshRun(): PracticeSimulationResult | null {
    if (!canRun) return null;
    if (simResult && simResult.valid) {
      setPreviousResult(simResult);
    }
    const result = runPracticeSimulation(exercise, nodes, edges);
    setSimResult(result);
    if (result.valid) {
      savePracticeProgress(exercise.id, result.allPassed);
    }
    return result;
  }

  function handleRun() {
    const result = executeFreshRun();
    if (!result) return;
    setHighlightedNodeIds([]);
    if (!simResult || currentSecond >= result.frames.length - 1 || !result.valid) {
      setCurrentSecond(0);
    }
    setIsRunning(true);
  }

  function handlePause() {
    setIsRunning(false);
  }

  function handleStep() {
    if (!canRun) return;
    setIsRunning(false);
    const result = simResult && simResult.valid ? simResult : executeFreshRun();
    if (!result || result.frames.length === 0) return;
    setCurrentSecond((prev) =>
      prev < result.frames.length - 1 ? prev + 1 : prev
    );
  }

  function handleResetRun() {
    setIsRunning(false);
    setCurrentSecond(0);
    setSimResult(null);
    setSubmitted(false);
    setSelectedTraceId(null);
    setHighlightedNodeIds([]);
    setPulses([]);
  }

  function handleRestoreStarter() {
    setIsRunning(false);
    setCurrentSecond(0);
    setSimResult(null);
    setPreviousResult(null);
    setSubmitted(false);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSelectedTraceId(null);
    setHighlightedNodeIds([]);
    setConnectMode(false);
    setConnectFromId(null);
    setPulses([]);
    setZoom(1);
    setNodes(cloneNodes(exercise.starterNodes));
    setEdges(cloneEdges(exercise.starterEdges));
  }

  function handleSubmitDesign() {
    const result = executeFreshRun();
    if (!result) return;
    setIsRunning(false);
    setCurrentSecond(Math.max(0, result.frames.length - 1));
    setSubmitted(true);
    setAnalysisTab("results");
    setMobileTab("analysis");
  }

  function handleSeek(second: number) {
    setIsRunning(false);
    const result = simResult && simResult.valid ? simResult : executeFreshRun();
    if (!result) return;
    setCurrentSecond(Math.max(0, Math.min(second, result.frames.length - 1)));
  }

  function handleSwitchView(nextView: WorkspaceView) {
    setWorkspaceView(nextView);
    if (nextView === "trace") {
      const res = simResult && simResult.valid ? simResult : executeFreshRun();
      if (res && res.sampleTraces.length > 0) {
        const chosen =
          res.sampleTraces.find((t) => t.id === selectedTraceId) ??
          res.sampleTraces[0];
        handleInspectTrace(chosen);
      }
      setAnalysisTab("traces");
    } else if (nextView === "architecture") {
      setIsRunning(false);
      setHighlightedNodeIds([]);
    }
  }

  function handleInspectTrace(trace: PracticeSampleTrace) {
    setIsRunning(false);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSelectedTraceId(trace.id);
    setCurrentSecond(trace.arrivalSec);
    setHighlightedNodeIds(trace.hops.map((h) => h.nodeId));
    if (window.innerWidth < 1024) {
      setMobileTab("inspector");
    }
  }

  function handleAddTrayItem(item: PracticeTrayItem) {
    const idx = nodeSeq;
    setNodeSeq((prev) => prev + 1);
    const id = `${item.kind}-${idx}`;
    const offset = (idx % 4) * 24;
    const defaultPos =
      item.kind === "cache"
        ? { x: 472, y: 42 }
        : item.kind === "replica"
          ? { x: 526, y: 58 }
          : item.kind === "dlq"
            ? { x: 646, y: 186 }
            : item.kind === "rate-limiter" || item.kind === "load-balancer"
              ? { x: 186, y: 46 }
              : item.kind === "idempotency"
                ? { x: 16, y: 158 }
                : { x: 300 + offset, y: 44 + offset };

    const newNode: PracticeNode = {
      id,
      label: item.label,
      role: item.role,
      kind: item.kind,
      x: defaultPos.x,
      y: defaultPos.y,
      width: 154,
      height: 76,
      config: { ...item.defaultConfig },
    };

    if (simResult && simResult.valid) setPreviousResult(simResult);
    setNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    setSelectedTraceId(null);
    setSubmitted(false);
    setSimResult(null);
    setMobileTab("canvas");
  }

  function handleDeleteSelected() {
    if (selectedEdgeId) {
      if (simResult && simResult.valid) setPreviousResult(simResult);
      setEdges((prev) => prev.filter((e) => e.id !== selectedEdgeId));
      setSelectedEdgeId(null);
      setSubmitted(false);
      setSimResult(null);
      return;
    }
    if (selectedNode && !selectedNode.locked) {
      if (simResult && simResult.valid) setPreviousResult(simResult);
      const id = selectedNode.id;
      setNodes((prev) => prev.filter((n) => n.id !== id));
      setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id));
      setSelectedNodeId(null);
      setSubmitted(false);
      setSimResult(null);
    }
  }

  function handleNodeClick(node: PracticeNode) {
    setSelectedEdgeId(null);
    setSelectedTraceId(null);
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
      const duplicate = edges.some(
        (e) => e.from === connectFromId && e.to === node.id
      );
      if (!duplicate) {
        const isAsync =
          connectKind === "async" ||
          node.kind === "queue" ||
          node.kind === "dlq";
        const label =
          node.kind === "cache"
            ? "Cache lookup"
            : node.kind === "replica"
              ? "Read replica"
              : node.kind === "dlq"
                ? "Dead-letter"
                : node.kind === "rate-limiter"
                  ? "Throttle"
                  : node.kind === "load-balancer"
                    ? "Route"
                    : node.kind === "idempotency"
                      ? "Check key"
                      : node.kind === "queue"
                        ? "Enqueue"
                        : "Request";
        if (simResult && simResult.valid) setPreviousResult(simResult);
        setEdges((prev) => [
          ...prev,
          {
            id: `edge-${Date.now()}-${prev.length}`,
            from: connectFromId,
            to: node.id,
            label,
            kind: isAsync ? "async" : "sync",
          },
        ]);
        setSubmitted(false);
        setSimResult(null);
      }
      setConnectFromId(null);
      setConnectMode(false);
      setSelectedNodeId(node.id);
      return;
    }
    setSelectedNodeId(node.id);
  }

  function handleNodePointerDown(
    event: React.PointerEvent<SVGGElement>,
    node: PracticeNode
  ) {
    if (connectMode || !svgRef.current) return;
    event.stopPropagation();
    const rect = svgRef.current.getBoundingClientRect();
    const vbW = 820 / zoom;
    const vbH = 380 / zoom;
    const vbX = (820 - vbW) / 2;
    const vbY = (380 - vbH) / 2;
    const svgX = vbX + ((event.clientX - rect.left) / rect.width) * vbW;
    const svgY = vbY + ((event.clientY - rect.top) / rect.height) * vbH;
    dragRef.current = {
      nodeId: node.id,
      offsetX: svgX - node.x,
      offsetY: svgY - node.y,
    };
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setSelectedTraceId(null);
  }

  function handleSvgPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const vbW = 820 / zoom;
    const vbH = 380 / zoom;
    const vbX = (820 - vbW) / 2;
    const vbY = (380 - vbH) / 2;
    const svgX = vbX + ((event.clientX - rect.left) / rect.width) * vbW;
    const svgY = vbY + ((event.clientY - rect.top) / rect.height) * vbH;
    const { nodeId, offsetX, offsetY } = dragRef.current;

    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== nodeId) return n;
        const clampedX = Math.max(8, Math.min(820 - n.width - 8, svgX - offsetX));
        const clampedY = Math.max(8, Math.min(380 - n.height - 8, svgY - offsetY));
        return { ...n, x: Math.round(clampedX), y: Math.round(clampedY) };
      })
    );
  }

  function handleSvgPointerUp() {
    dragRef.current = null;
  }

  function updateSelectedConfig(patch: Partial<PracticeNode["config"]>) {
    if (!selectedNodeId) return;
    if (simResult && simResult.valid) setPreviousResult(simResult);
    setNodes((prev) =>
      prev.map((n) =>
        n.id === selectedNodeId
          ? { ...n, config: { ...n.config, ...patch } }
          : n
      )
    );
    setSubmitted(false);
    setSimResult(null);
  }

  function handleJumpToEvent(eventId?: string) {
    if (!eventId || !simResult) return;
    const found = simResult.events.find((ev) => ev.id === eventId);
    if (!found) return;
    setIsRunning(false);
    setCurrentSecond(found.second);
    setHighlightedNodeIds(found.nodeIds);
    setAnalysisTab("timeline");
  }

  function handleJumpToTrace(traceId?: string) {
    if (!traceId || !simResult) return;
    const found = simResult.sampleTraces.find((t) => t.id === traceId);
    if (!found) return;
    handleInspectTrace(found);
  }

  const vbW = 820 / zoom;
  const vbH = 380 / zoom;
  const vbX = (820 - vbW) / 2;
  const vbY = (380 - vbH) / 2;

  const filteredTray = exercise.trayItems.filter((item) => {
    const q = traySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.label.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  const renderChallengePanel = () => (
    <div className="space-y-3">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-cobalt">
            {exercise.skill}
          </span>
          <span className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[9.5px] text-ink-subtle">
            {exercise.difficulty}
          </span>
        </div>
        <h2 className="mt-1 font-display text-[15px] font-semibold leading-snug text-ink">
          {exercise.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {exercise.brief}
        </p>
        <a
          href={exercise.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-flex items-center gap-1 font-mono text-[10px] text-cobalt hover:underline"
        >
          <span>Source: {exercise.sourceLabel}</span>
          <span aria-hidden="true">↗</span>
        </a>
      </div>

      <div className="rounded-md border border-rule bg-paper/70 p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Constraints & workload
          </span>
          <span className="rounded border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink-subtle">
            Simulated
          </span>
        </div>
        <ul className="mt-1.5 space-y-1 text-[11.5px] text-ink">
          {exercise.constraints.map((line) => (
            <li key={line} className="flex items-start gap-1.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-md border border-rule bg-paper/70 p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Targets
          </span>
          <span className="font-mono text-[10px] text-ink-subtle">
            {simResult
              ? `${simResult.evaluations.filter((e) => e.passed).length}/${simResult.evaluations.length} met`
              : "Idle"}
          </span>
        </div>
        <ul className="mt-1.5 space-y-1.5">
          {exercise.targets.map((target) => {
            const evalRow = simResult?.evaluations.find(
              (ev) => ev.targetId === target.id
            );
            return (
              <li
                key={target.id}
                className="rounded border border-rule bg-sheet px-2 py-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11.5px] font-medium leading-snug text-ink">
                    {target.label}
                  </span>
                  {evalRow ? (
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                        evalRow.passed
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {evalRow.passed ? "Pass" : "Miss"}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[9.5px] text-ink-subtle">
                      Target
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-ink-subtle">
                  {evalRow ? evalRow.measured : target.targetText}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-md border border-rule bg-sheet p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Component tray
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setConnectKind((k) => (k === "sync" ? "async" : "sync"))
              }
              className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted hover:text-ink"
              title="Toggle sync (solid) or async (dashed) connector"
            >
              {connectKind === "sync" ? "Sync" : "Async"}
            </button>
            <button
              type="button"
              onClick={() => {
                setConnectMode((prev) => !prev);
                setConnectFromId(null);
              }}
              className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                connectMode
                  ? "bg-cobalt text-white"
                  : "border border-rule bg-paper text-ink-muted hover:border-cobalt hover:text-cobalt"
              }`}
            >
              {connectMode
                ? connectFromId
                  ? "Target…"
                  : "Source…"
                : "Connect"}
            </button>
          </div>
        </div>

        <input
          type="search"
          value={traySearch}
          onChange={(e) => setTraySearch(e.target.value)}
          placeholder="Search components…"
          aria-label="Search supported components"
          className="mt-2 h-8 w-full rounded border border-rule bg-paper/70 px-2.5 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
        />

        <div className="mt-2 space-y-2">
          {TRAY_GROUPS.map((group) => {
            const items = filteredTray.filter((i) => i.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group}>
                <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-subtle">
                  {group}
                </div>
                <div className="mt-1 space-y-1">
                  {items.map((item) => (
                    <button
                      key={`${item.kind}-${item.label}`}
                      type="button"
                      onClick={() => handleAddTrayItem(item)}
                      className="flex w-full items-start justify-between gap-2 rounded border border-rule bg-paper/60 px-2 py-1.5 text-left transition hover:border-cobalt hover:bg-cobalt-tint/40"
                    >
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-medium text-ink">
                          <span className="mr-1 font-mono text-cobalt">+</span>
                          {item.label}
                        </div>
                        <div className="truncate text-[10px] text-ink-subtle">
                          {item.description}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {filteredTray.length === 0 && (
            <p className="text-[11px] text-ink-subtle">
              No matching components for this challenge.
            </p>
          )}
        </div>

        {(selectedEdgeId || (selectedNode && !selectedNode.locked)) && (
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="mt-2 w-full rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 transition hover:bg-red-100"
          >
            Delete selected {selectedEdgeId ? "connector" : "component"}
          </button>
        )}
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowHints((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-md border border-rule bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-rule-strong"
        >
          <span>{showHints ? "Hide hints & assumptions" : "Hints & assumptions"}</span>
          <span className="font-mono text-[10px] text-ink-subtle">
            {exercise.hints.length}
          </span>
        </button>
        {showHints && (
          <div className="mt-1.5 space-y-2 rounded-md border border-rule bg-sheet p-2.5 text-[11px] leading-relaxed text-ink-muted">
            <ul className="space-y-1">
              {exercise.hints.map((hint, idx) => (
                <li key={hint}>
                  <span className="font-mono text-[10px] text-cobalt">
                    0{idx + 1}.
                  </span>{" "}
                  {hint}
                </li>
              ))}
            </ul>
            <div className="border-t border-rule pt-2">
              <div className="font-mono text-[9.5px] uppercase text-ink-subtle">
                Simulated assumptions
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-3.5 text-[10.5px]">
                {exercise.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const renderInspectorPanel = () => {
    if (selectedTrace) {
      return (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-cobalt">
                Order / Request trace
              </div>
              <h3 className="font-mono text-sm font-semibold text-ink">
                {selectedTrace.subjectId}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedTraceId(null);
                setHighlightedNodeIds([]);
              }}
              className="rounded border border-rule bg-paper px-2 py-0.5 font-mono text-[10px] text-ink-muted hover:text-ink"
            >
              Summary
            </button>
          </div>

          <div
            className={`rounded-md border px-2.5 py-2 text-xs ${
              selectedTrace.status === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : selectedTrace.status === "slow"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <div className="font-semibold">{selectedTrace.stateLabel}</div>
            <p className="mt-0.5 text-[11px] opacity-90">
              {selectedTrace.summary}
            </p>
          </div>

          <ol className="space-y-1.5">
            {selectedTrace.hops.map((hop, idx) => (
              <li key={`${hop.nodeId}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setHighlightedNodeIds([hop.nodeId])}
                  className="w-full rounded-md border border-rule bg-sheet p-2 text-left transition hover:border-cobalt"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium text-ink-subtle">
                      0{idx + 1} · {hop.nodeLabel}
                    </span>
                    <span className="font-mono text-[10px] text-cobalt">
                      {hop.timing}
                    </span>
                  </div>
                  <p className="mt-1 text-[11.5px] text-ink">{hop.action}</p>
                </button>
              </li>
            ))}
          </ol>
        </div>
      );
    }

    if (!selectedNode) {
      const pressureSnap =
        pressureNode && currentFrame
          ? currentFrame.nodeSnapshots[pressureNode.id]
          : null;

      return (
        <div className="space-y-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              System summary
            </div>
            <h3 className="mt-0.5 font-display text-[15px] font-semibold text-ink">
              {currentFrame
                ? `Snapshot at t=${currentSecond}s`
                : "Starter topology ready"}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Select any node to edit its behaviour, or inspect a request trace.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-rule bg-paper/70 p-2">
              <div className="font-mono text-[9.5px] text-ink-subtle">Phase</div>
              <div className="mt-0.5 truncate text-xs font-semibold text-ink">
                {activePhase?.label ?? "Baseline"}
              </div>
            </div>
            <div className="rounded-md border border-rule bg-paper/70 p-2">
              <div className="font-mono text-[9.5px] text-ink-subtle">
                Incoming
              </div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-ink">
                {currentFrame?.incomingRate ?? activePhase?.rate ?? 0}{" "}
                {exercise.unitLabel}
              </div>
            </div>
          </div>

          {pressureNode && (
            <div className="rounded-md border border-rule-strong bg-sheet p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-amber-700">
                  Most pressure
                </span>
                {pressureSnap && (
                  <span className="font-mono text-[10px] font-semibold text-ink">
                    {pressureSnap.utilizationPct}% util
                  </span>
                )}
              </div>
              <div className="mt-1 font-display text-sm font-semibold text-ink">
                {pressureNode.label}
              </div>
              <p className="mt-1 text-[11px] text-ink-muted">
                {pressureSnap
                  ? `Load: ${pressureSnap.load} / ${pressureSnap.capacity}`
                  : "Click to inspect and tune its capacity or reliability settings."}
              </p>
              <button
                type="button"
                onClick={() => setSelectedNodeId(pressureNode.id)}
                className="mt-2 w-full rounded border border-cobalt bg-cobalt-tint px-2.5 py-1.5 text-xs font-medium text-cobalt transition hover:bg-cobalt hover:text-white"
              >
                Inspect {pressureNode.label} →
              </button>
            </div>
          )}

          {simResult && simResult.sampleTraces.length > 0 && (
            <div className="rounded-md border border-rule bg-paper/60 p-2.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
                Sample traces
              </div>
              <div className="mt-1.5 space-y-1.5">
                {simResult.sampleTraces.map((trace) => (
                  <button
                    key={trace.id}
                    type="button"
                    onClick={() => handleInspectTrace(trace)}
                    className="flex w-full items-center justify-between gap-2 rounded border border-rule bg-sheet px-2 py-1.5 text-left text-xs transition hover:border-cobalt"
                  >
                    <span className="font-mono text-[11px] font-medium text-cobalt">
                      {trace.subjectId}
                    </span>
                    <span className="truncate text-[10.5px] text-ink-muted">
                      {trace.stateLabel}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    const snap = currentFrame?.nodeSnapshots[selectedNode.id];
    const palette = statusColors(
      snap?.status ?? (selectedNode.config.offline ? "offline" : "healthy")
    );
    const nodeEvents = (simResult?.events ?? [])
      .filter(
        (ev) =>
          ev.second <= currentSecond && ev.nodeIds.includes(selectedNode.id)
      )
      .slice(-3)
      .reverse();

    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              {selectedNode.role}
            </div>
            <h3 className="font-display text-[15px] font-semibold text-ink">
              {selectedNode.label}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className="rounded-full px-2 py-0.5 font-mono text-[10px] font-medium capitalize"
              style={{ backgroundColor: palette.bg, color: palette.text }}
            >
              {snap?.status ??
                (selectedNode.config.offline ? "offline" : "ready")}
            </span>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink-muted hover:text-ink"
              title="Back to system summary"
            >
              ×
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md border border-rule bg-paper/70 p-2">
            <div className="font-mono text-[9.5px] text-ink-subtle">
              {selectedNode.kind === "dlq"
                ? "DLQ jobs"
                : selectedNode.kind === "queue"
                  ? "Queue depth"
                  : selectedNode.kind === "search-index" || selectedNode.kind === "partitioned-log"
                    ? "Index / Part. lag"
                    : "Current load"}
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
              {snap
                ? selectedNode.kind === "dlq"
                  ? `${snap.dlqCount ?? 0}`
                  : selectedNode.kind === "queue"
                    ? `${snap.queueDepth ?? 0}`
                    : snap.lagSec !== undefined
                      ? `${snap.lagSec}s`
                      : `${snap.load}/s`
                : "—"}
            </div>
          </div>
          <div className="rounded-md border border-rule bg-paper/70 p-2">
            <div className="font-mono text-[9.5px] text-ink-subtle">
              {selectedNode.kind === "replica" && snap?.staleReadPct !== undefined
                ? "Stale reads"
                : "Capacity"}
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
              {selectedNode.kind === "replica" && snap?.staleReadPct !== undefined
                ? `${snap.staleReadPct}%`
                : snap
                  ? `${snap.capacity}`
                  : `${selectedNode.config.capacityRps ?? selectedNode.config.rateLimitRps ?? selectedNode.config.maxQueueDepth ?? "—"}`}
            </div>
          </div>
        </div>

        {snap?.downstreamImpact && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em]">
              Downstream impact:
            </span>{" "}
            {snap.downstreamImpact}
          </div>
        )}

        <div className="space-y-2.5 rounded-md border border-rule bg-sheet p-2.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Settings
          </div>

          {selectedNode.kind === "worker" && (
            <>
              <label className="block">
                <div className="flex items-center justify-between text-xs text-ink">
                  <span>Workers</span>
                  <span className="font-mono font-semibold text-cobalt">
                    {selectedNode.config.workers ?? 2}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={8}
                  step={1}
                  value={selectedNode.config.workers ?? 2}
                  onChange={(e) =>
                    updateSelectedConfig({ workers: Number(e.target.value) })
                  }
                  className="mt-1 w-full accent-cobalt"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-xs text-ink">
                  <span>Per-worker rate</span>
                  <span className="font-mono font-semibold text-cobalt">
                    {selectedNode.config.perWorkerRate ?? 60}/s
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={120}
                  step={5}
                  value={selectedNode.config.perWorkerRate ?? 60}
                  onChange={(e) =>
                    updateSelectedConfig({ perWorkerRate: Number(e.target.value) })
                  }
                  className="mt-1 w-full accent-cobalt"
                />
              </label>
            </>
          )}

          {selectedNode.config.retryLimit !== undefined && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Retry limit</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.retryLimit} retries
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={selectedNode.config.retryLimit}
                onChange={(e) =>
                  updateSelectedConfig({ retryLimit: Number(e.target.value) })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.config.instances !== undefined && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Service instances</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.instances}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={selectedNode.config.instances}
                onChange={(e) =>
                  updateSelectedConfig({ instances: Number(e.target.value) })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.kind === "rate-limiter" && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Rate limit</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.rateLimitRps ?? 120}/s
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={500}
                step={10}
                value={selectedNode.config.rateLimitRps ?? 120}
                onChange={(e) =>
                  updateSelectedConfig({ rateLimitRps: Number(e.target.value) })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.config.priorityUrgent !== undefined && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-1.5">
              <span className="text-xs font-medium text-ink">Priority urgent</span>
              <button
                type="button"
                onClick={() =>
                  updateSelectedConfig({
                    priorityUrgent: !selectedNode.config.priorityUrgent,
                  })
                }
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                  selectedNode.config.priorityUrgent
                    ? "bg-cobalt text-white"
                    : "border border-rule-strong bg-sheet text-ink-muted"
                }`}
              >
                {selectedNode.config.priorityUrgent ? "ON" : "OFF"}
              </button>
            </div>
          )}

          {selectedNode.kind === "cache" && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Cache hit rate</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.cacheHitPct ?? 85}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={98}
                step={1}
                value={selectedNode.config.cacheHitPct ?? 85}
                onChange={(e) =>
                  updateSelectedConfig({ cacheHitPct: Number(e.target.value) })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.kind === "replica" && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Replica lag</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.replicaLagSec ?? 2}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                step={1}
                value={selectedNode.config.replicaLagSec ?? 2}
                onChange={(e) =>
                  updateSelectedConfig({ replicaLagSec: Number(e.target.value) })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.config.lockMode !== undefined && (
            <div>
              <div className="mb-1 text-xs font-medium text-ink">
                Concurrency lock
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(["none", "pessimistic", "optimistic"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateSelectedConfig({ lockMode: m })}
                    className={`rounded border py-1 font-mono text-[10px] capitalize ${
                      selectedNode.config.lockMode === m
                        ? "border-cobalt bg-cobalt text-white"
                        : "border-rule bg-paper text-ink-muted hover:text-ink"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedNode.config.jitterEnabled !== undefined && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-1.5">
              <span className="text-xs font-medium text-ink">Jitter backoff</span>
              <button
                type="button"
                onClick={() =>
                  updateSelectedConfig({
                    jitterEnabled: !selectedNode.config.jitterEnabled,
                  })
                }
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                  selectedNode.config.jitterEnabled
                    ? "bg-cobalt text-white"
                    : "border border-rule-strong bg-sheet text-ink-muted"
                }`}
              >
                {selectedNode.config.jitterEnabled ? "ON" : "OFF"}
              </button>
            </div>
          )}

          {selectedNode.config.idempotencyEnabled !== undefined && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-1.5">
              <span className="text-xs font-medium text-ink">Idempotency check</span>
              <button
                type="button"
                role="switch"
                aria-checked={selectedNode.config.idempotencyEnabled}
                onClick={() =>
                  updateSelectedConfig({
                    idempotencyEnabled: !selectedNode.config.idempotencyEnabled,
                  })
                }
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                  selectedNode.config.idempotencyEnabled
                    ? "bg-cobalt text-white"
                    : "border border-rule-strong bg-sheet text-ink-muted"
                }`}
              >
                {selectedNode.config.idempotencyEnabled ? "ON" : "OFF"}
              </button>
            </div>
          )}

          {selectedNode.config.batchGrouping !== undefined && (
            <div>
              <div className="mb-1 text-xs font-medium text-ink">
                Work grouping
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ["global", "Global FIFO"],
                    ["by-shard", "By Shard"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => updateSelectedConfig({ batchGrouping: val })}
                    className={`rounded border py-1 font-mono text-[10px] ${
                      selectedNode.config.batchGrouping === val
                        ? "border-cobalt bg-cobalt text-white"
                        : "border-rule bg-paper text-ink-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedNode.config.staleLocationTtlSec !== undefined && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Freshness TTL</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.staleLocationTtlSec}s
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={30}
                step={1}
                value={selectedNode.config.staleLocationTtlSec}
                onChange={(e) =>
                  updateSelectedConfig({
                    staleLocationTtlSec: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.config.prewarmEnabled !== undefined && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-1.5">
              <span className="text-xs font-medium text-ink">Pre-warm cache</span>
              <button
                type="button"
                onClick={() =>
                  updateSelectedConfig({
                    prewarmEnabled: !selectedNode.config.prewarmEnabled,
                  })
                }
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                  selectedNode.config.prewarmEnabled
                    ? "bg-cobalt text-white"
                    : "border border-rule-strong bg-sheet text-ink-muted"
                }`}
              >
                {selectedNode.config.prewarmEnabled ? "ON" : "OFF"}
              </button>
            </div>
          )}

          {selectedNode.config.partitionKey !== undefined && (
            <div>
              <div className="mb-1 text-xs font-medium text-ink">
                Partition key
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ["tenant_id", "tenant_id"],
                    ["tenant_salted", "tenant_salted"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => updateSelectedConfig({ partitionKey: val })}
                    className={`rounded border py-1 font-mono text-[10px] ${
                      selectedNode.config.partitionKey === val
                        ? "border-cobalt bg-cobalt text-white"
                        : "border-rule bg-paper text-ink-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedNode.config.watermarkSec !== undefined && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Late-event watermark</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.watermarkSec}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={selectedNode.config.watermarkSec}
                onChange={(e) =>
                  updateSelectedConfig({
                    watermarkSec: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {(selectedNode.kind === "cache" ||
            selectedNode.kind === "replica" ||
            selectedNode.kind === "worker" ||
            selectedNode.kind === "reconciler" ||
            selectedNode.kind === "rate-limiter" ||
            selectedNode.kind === "load-balancer" ||
            selectedNode.kind === "dlq" ||
            selectedNode.kind === "idempotency") && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-1.5">
              <span className="text-xs font-medium text-ink">Node state</span>
              <button
                type="button"
                onClick={() =>
                  updateSelectedConfig({ offline: !selectedNode.config.offline })
                }
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
                  selectedNode.config.offline
                    ? "bg-red-600 text-white"
                    : "bg-emerald-700 text-white"
                }`}
              >
                {selectedNode.config.offline ? "Offline" : "Online"}
              </button>
            </div>
          )}
        </div>

        <div className="rounded-md border border-rule bg-paper/60 p-2.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Recent activity
          </div>
          {nodeEvents.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {nodeEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-2 rounded border border-rule bg-sheet px-2 py-1 text-[11px]"
                >
                  <span className="truncate font-medium text-ink">{ev.title}</span>
                  <span className="shrink-0 font-mono text-[10px] text-ink-subtle">
                    t={ev.second}s
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-ink-muted">
              {currentFrame
                ? `Active at ${snap?.load ?? 0} (${snap?.utilizationPct ?? 0}% util).`
                : "Press Run or Step to record activity."}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderAnalysisPanel = () => (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/60 px-3 py-1.5">
        <div className="flex items-center gap-1">
          {(
            [
              ["timeline", "Timeline"],
              ["traces", `Traces (${simResult?.sampleTraces.length ?? 0})`],
              ["results", submitted ? "Results *" : "Results"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setAnalysisTab(key)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                analysisTab === key
                  ? "bg-cobalt text-white"
                  : "text-ink-muted hover:bg-sheet hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
          {exercise.id === "payment-checkout" ? (
            <>
              <span className="text-ink-muted">
                Pending:{" "}
                <strong className={(currentFrame?.pendingOrders ?? 0) > 0 ? "text-amber-700" : "text-ink"}>
                  {currentFrame?.pendingOrders ?? 0}
                </strong>
              </span>
              <span className="text-ink-muted">
                Paid:{" "}
                <strong className="text-emerald-700">
                  {currentFrame?.paidOrdersTotal ?? 0}
                </strong>
              </span>
              <span className="text-ink-muted">
                Retries:{" "}
                <strong className="text-ink">
                  {currentFrame?.retriesTotal ?? 0}
                </strong>
              </span>
              <span className="text-ink-muted">
                Duplicates:{" "}
                <strong className={(currentFrame?.duplicatePaidTotal ?? 0) > 0 ? "text-red-600" : "text-ink"}>
                  {currentFrame?.duplicatePaidTotal ?? 0}
                </strong>
              </span>
            </>
          ) : (
            <>
              <span className="text-ink-muted">
                In:{" "}
                <strong className="text-ink">
                  {currentFrame?.incomingRate ?? activePhase?.rate ?? 0}/s
                </strong>
              </span>
              <span className="text-ink-muted">
                Out:{" "}
                <strong className="text-cobalt">
                  {currentFrame ? `${currentFrame.processedRate}/s` : "—"}
                </strong>
              </span>
              <span className="text-ink-muted">
                {exercise.secondaryMetricLabel}:{" "}
                <strong className="text-ink">
                  {currentFrame ? currentFrame.secondaryValue : "—"}
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {analysisTab === "timeline" && (
          <div className="grid h-full gap-3 lg:grid-cols-[minmax(0,1fr)_270px]">
            <div className="min-h-[155px]">
              <PracticeTimelineChart
                exercise={exercise}
                simResult={simResult}
                currentSecond={currentSecond}
                onSeek={handleSeek}
              />
            </div>

            <div className="flex min-h-0 flex-col rounded-md border border-rule bg-paper/50">
              <div className="border-b border-rule px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
                Event log
              </div>
              <div className="flex-1 space-y-1 overflow-y-auto p-2">
                {!simResult ? (
                  <p className="px-1 py-2 text-xs text-ink-muted">
                    Press <strong>Run</strong> or <strong>Step</strong> to
                    record burst, incident, and recovery events.
                  </p>
                ) : (
                  simResult.events.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setIsRunning(false);
                        setCurrentSecond(ev.second);
                        setHighlightedNodeIds(ev.nodeIds);
                        if (ev.nodeIds[0]) {
                          setSelectedNodeId(ev.nodeIds[0]);
                          setSelectedTraceId(null);
                        }
                      }}
                      className={`flex w-full items-start justify-between gap-2 rounded border px-2 py-1.5 text-left transition ${
                        currentSecond === ev.second
                          ? "border-cobalt bg-cobalt-tint/70"
                          : "border-transparent bg-sheet hover:border-rule-strong"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            ev.severity === "error"
                              ? "bg-red-600"
                              : ev.severity === "warning"
                                ? "bg-amber-500"
                                : ev.severity === "success"
                                  ? "bg-emerald-600"
                                  : "bg-cobalt"
                          }`}
                        />
                        <span className="truncate text-[11.5px] font-medium text-ink">
                          {ev.title}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-ink-subtle">
                        t={ev.second}s
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {analysisTab === "traces" && (
          <div>
            {!simResult ? (
              <p className="text-xs text-ink-muted">
                Run the simulation to inspect order and request traces.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {simResult.sampleTraces.map((trace) => (
                  <button
                    key={trace.id}
                    type="button"
                    onClick={() => handleInspectTrace(trace)}
                    className={`flex flex-col justify-between rounded-md border p-2.5 text-left transition ${
                      selectedTraceId === trace.id
                        ? "border-cobalt bg-cobalt-tint/50"
                        : "border-rule bg-sheet hover:border-cobalt"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-cobalt">
                          {trace.subjectId}
                        </span>
                        <span className="font-mono text-[10px] text-ink-subtle">
                          t={trace.arrivalSec}s
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium text-ink">
                        {trace.stateLabel}
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {trace.summary}
                      </p>
                    </div>
                    <span className="mt-2 font-mono text-[10px] text-cobalt">
                      Inspect trace →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {analysisTab === "results" && (
          <div>
            {!simResult ? (
              <p className="text-xs text-ink-muted">
                Click <strong>Submit design</strong> to grade your architecture
                against every target.
              </p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
                <div className="space-y-2">
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${
                      simResult.allPassed
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      {simResult.allPassed
                        ? "All simulated targets passed."
                        : "Some targets missed — adjust and replay."}
                      {previousResult && (
                        <span className="ml-2 font-mono text-[10.5px] font-normal opacity-90">
                          (Previous run:{" "}
                          {previousResult.evaluations.filter((e) => e.passed).length}/
                          {previousResult.evaluations.length} → Now:{" "}
                          {simResult.evaluations.filter((e) => e.passed).length}/
                          {simResult.evaluations.length})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleRun}
                      className="rounded bg-cobalt px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-cobalt/90"
                    >
                      Replay workload
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {simResult.evaluations.map((ev) => (
                      <div
                        key={ev.targetId}
                        className="rounded-md border border-rule bg-sheet p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {ev.label}
                          </span>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              ev.passed
                                ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border border-red-200 bg-red-50 text-red-700"
                            }`}
                          >
                            {ev.passed ? "Pass" : "Miss"}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[10.5px] text-ink-subtle">
                          Actual: <strong className="text-ink">{ev.measured}</strong>
                        </div>
                        <p className="mt-1 text-[11px] text-ink-muted">
                          {ev.explanation}
                        </p>
                        <p className="mt-1 font-mono text-[9.5px] text-ink-subtle">
                          Measured: {ev.howMeasured}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3">
                          {ev.relevantEventId && (
                            <button
                              type="button"
                              onClick={() => handleJumpToEvent(ev.relevantEventId)}
                              className="font-mono text-[10px] font-medium text-cobalt hover:underline"
                            >
                              Timeline →
                            </button>
                          )}
                          {ev.relevantTraceId && (
                            <button
                              type="button"
                              onClick={() => handleJumpToTrace(ev.relevantTraceId)}
                              className="font-mono text-[10px] font-medium text-cobalt hover:underline"
                            >
                              Order trace →
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-md border border-rule bg-paper/60 p-2.5">
                  <label
                    htmlFor="design-choice-note"
                    className="block text-xs font-medium text-ink"
                  >
                    Design choice note
                  </label>
                  <textarea
                    id="design-choice-note"
                    rows={3}
                    value={designNote}
                    onChange={(e) => setDesignNote(e.target.value)}
                    placeholder="Summarize your architecture trade-off..."
                    className="mt-1.5 w-full rounded border border-rule bg-sheet px-2 py-1.5 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink lg:h-dvh lg:overflow-hidden">
      <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rule bg-sheet/95 px-3 py-2 backdrop-blur sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/practice"
            className="rounded border border-rule bg-paper px-2 py-1 text-xs font-medium text-ink-muted transition hover:border-rule-strong hover:text-ink"
          >
            ← Library
          </Link>

          <label className="sr-only" htmlFor="challenge-switcher">
            Switch challenge
          </label>
          <select
            id="challenge-switcher"
            value={exercise.id}
            onChange={(e) => router.push(`/practice/${e.target.value}`)}
            className="max-w-[180px] truncate rounded border border-rule bg-paper px-2 py-1 font-display text-xs font-semibold text-ink focus:border-cobalt focus:outline-none sm:max-w-none sm:text-sm"
          >
            {PRACTICE_EXERCISES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.shortTitle}
              </option>
            ))}
          </select>

          <div className="hidden items-center gap-1.5 rounded border border-rule bg-paper px-2 py-1 font-mono text-[11px] text-ink-muted md:flex">
            <span className="font-semibold text-ink">t={currentSecond}s</span>
            <span>/ {exercise.durationSec - 1}s</span>
            <span className="text-rule-strong">|</span>
            <span className="text-cobalt">{activePhase?.label}</span>
          </div>

          <div
            role="tablist"
            aria-label="Workspace view mode"
            className="hidden items-center rounded border border-rule bg-paper p-0.5 sm:flex"
          >
            {(
              [
                ["architecture", "Architecture"],
                ["trace", "Trace"],
                ["run", "Run"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={workspaceView === key}
                onClick={() => handleSwitchView(key)}
                className={`rounded-xs px-2 py-0.5 text-[11px] font-medium transition ${
                  workspaceView === key
                    ? "bg-sheet text-cobalt shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isRunning ? (
            <button
              type="button"
              onClick={handlePause}
              className="rounded bg-ink px-3 py-1.5 text-xs font-medium text-paper transition hover:bg-ink/90"
            >
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              disabled={!canRun}
              className="rounded bg-cobalt px-3 py-1.5 text-xs font-medium text-white transition hover:bg-cobalt/90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Run
            </button>
          )}

          <button
            type="button"
            onClick={handleStep}
            disabled={!canRun || isRunning}
            className="rounded border border-rule bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-rule-strong disabled:cursor-not-allowed disabled:opacity-45"
          >
            Step
          </button>

          <button
            type="button"
            onClick={handleResetRun}
            className="rounded border border-rule bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-rule-strong"
          >
            Reset run
          </button>

          <button
            type="button"
            onClick={handleRestoreStarter}
            className="hidden rounded border border-rule bg-paper px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:border-rule-strong hover:text-ink sm:inline-flex"
          >
            Restore starter
          </button>

          <button
            type="button"
            onClick={handleSubmitDesign}
            disabled={!canRun}
            className="rounded border border-cobalt bg-cobalt-tint px-3 py-1.5 text-xs font-semibold text-cobalt transition hover:bg-cobalt hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            Submit design
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[292px_minmax(0,1fr)_292px]">
        <aside className="hidden overflow-y-auto border-r border-rule bg-sheet/85 p-3.5 lg:block">
          {renderChallengePanel()}
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {validationErrors.length > 0 && (
            <div
              role="alert"
              className="shrink-0 border-b border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-800"
            >
              <strong className="font-semibold">Architecture incomplete:</strong>{" "}
              {validationErrors[0]}
            </div>
          )}

          <div
            className={`relative min-h-[300px] flex-1 overflow-hidden bg-paper ${
              mobileTab === "canvas" ? "block" : "hidden lg:block"
            }`}
          >
            <svg
              ref={svgRef}
              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
              className="h-full w-full touch-none select-none"
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerLeave={handleSvgPointerUp}
              onClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
                setSelectedTraceId(null);
                setHighlightedNodeIds([]);
              }}
            >
              <defs>
                <pattern
                  id="practice-grid-v3"
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="#E5DFD5"
                    strokeWidth="0.75"
                  />
                </pattern>
                <marker
                  id="prac-arr-gray"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#7D766B" />
                </marker>
                <marker
                  id="prac-arr-cobalt"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#1B4DFF" />
                </marker>
                <marker
                  id="prac-arr-amber"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#D97706" />
                </marker>
                <marker
                  id="prac-arr-teal"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0F766E" />
                </marker>
              </defs>

              <rect
                x={-400}
                y={-400}
                width={1700}
                height={1200}
                fill="url(#practice-grid-v3)"
              />

              {(workspaceView === "architecture" || showDeployment) &&
                exercise.boundaries.map((b) => (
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
                              : "#F3EFE7"
                      }
                      fillOpacity={showDeployment ? 0.52 : 0.32}
                      stroke={
                        b.tone === "amber"
                          ? "#D97706"
                          : b.tone === "teal"
                            ? "#0F766E"
                            : b.tone === "cobalt"
                              ? "#1B4DFF"
                              : "#A8A095"
                      }
                      strokeWidth={1.1}
                      strokeDasharray="6 4"
                      opacity={0.75}
                    />
                    <text
                      x={b.x + 10}
                      y={b.y + 14}
                      fontSize="8.5"
                      fontFamily="var(--font-mono), monospace"
                      fontWeight="600"
                      fill="#5C574F"
                      letterSpacing="0.06em"
                    >
                      {b.label.toUpperCase()}
                    </text>
                  </g>
                ))}

              {edges.map((edge) => {
                const from = nodes.find((n) => n.id === edge.from);
                const to = nodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;
                const hasReverse = edges.some(
                  (e) => e.from === edge.to && e.to === edge.from
                );
                const geom = computeEdgeGeometry(from, to, hasReverse);
                const isSelected = selectedEdgeId === edge.id;
                const isHighlighted =
                  highlightedNodeIds.includes(edge.from) &&
                  highlightedNodeIds.includes(edge.to);
                const stroke = edgeStrokeColor(
                  edge,
                  isSelected || isHighlighted || isRunning
                );
                const marker =
                  stroke === "#D97706"
                    ? "url(#prac-arr-amber)"
                    : stroke === "#0F766E"
                      ? "url(#prac-arr-teal)"
                      : stroke === "#1B4DFF"
                        ? "url(#prac-arr-cobalt)"
                        : "url(#prac-arr-gray)";

                return (
                  <g
                    key={edge.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
                      setSelectedTraceId(null);
                    }}
                    className="cursor-pointer"
                  >
                    <path
                      d={geom.path}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                    />
                    <path
                      d={geom.path}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected || isHighlighted ? 2.2 : 1.5}
                      strokeDasharray={
                        edge.kind === "async"
                          ? "5 3.5"
                          : edge.kind === "replication"
                            ? "2 3"
                            : undefined
                      }
                      opacity={
                        workspaceView === "trace" &&
                        highlightedNodeIds.length > 0 &&
                        !isHighlighted
                          ? 0.25
                          : 1
                      }
                      markerEnd={marker}
                    />
                    <rect
                      x={geom.labelX - 42}
                      y={geom.labelY - 8}
                      width={84}
                      height={16}
                      rx={3.5}
                      fill="#FCFBF8"
                      stroke={isSelected ? "#1B4DFF" : "#E5DFD5"}
                      strokeWidth={0.8}
                    />
                    <text
                      x={geom.labelX}
                      y={geom.labelY + 2.8}
                      textAnchor="middle"
                      fontSize="8.8"
                      fontFamily="var(--font-mono), monospace"
                      fill="#5C574F"
                    >
                      {edge.label}
                    </text>
                  </g>
                );
              })}

              {!prefersReducedMotion &&
                pulses.map((pulse) => {
                  const edge = edges.find((e) => e.id === pulse.edgeId);
                  if (!edge) return null;
                  const from = nodes.find((n) => n.id === edge.from);
                  const to = nodes.find((n) => n.id === edge.to);
                  if (!from || !to) return null;
                  const hasReverse = edges.some(
                    (e) => e.from === edge.to && e.to === edge.from
                  );
                  const geom = computeEdgeGeometry(from, to, hasReverse);
                  const pt = pointOnEdge(geom, pulse.progress);
                  return (
                    <circle
                      key={pulse.id}
                      cx={pt.x}
                      cy={pt.y}
                      r={4.2}
                      fill={pulse.color}
                      stroke="#FCFBF8"
                      strokeWidth={1.1}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        const trace = simResult?.sampleTraces[0];
                        if (trace) handleInspectTrace(trace);
                      }}
                    />
                  );
                })}

              {nodes.map((node) => {
                const snap = currentFrame?.nodeSnapshots[node.id];
                const status =
                  snap?.status ?? (node.config.offline ? "offline" : "healthy");
                const colors = statusColors(status);
                const isSelected = selectedNodeId === node.id;
                const isEventHit = highlightedNodeIds.includes(node.id);
                const isConnectSource = connectFromId === node.id;
                const queueDepth = snap?.queueDepth ?? 0;

                return (
                    <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={
                      workspaceView === "trace" &&
                      highlightedNodeIds.length > 0 &&
                      !isEventHit
                        ? 0.38
                        : 1
                    }
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNodeClick(node);
                    }}
                    className="cursor-pointer"
                  >
                    {(isSelected || isEventHit || isConnectSource) && (
                      <rect
                        x={-4}
                        y={-4}
                        width={node.width + 8}
                        height={node.height + 8}
                        rx={11}
                        fill="none"
                        stroke={isConnectSource ? "#0F766E" : "#1B4DFF"}
                        strokeWidth={2}
                        strokeDasharray={isEventHit ? "4 3" : undefined}
                      />
                    )}

                    <rect
                      width={node.width}
                      height={node.height}
                      rx={8}
                      fill={status === "offline" ? "#EFECE6" : "#FCFBF8"}
                      stroke={
                        status === "overloaded"
                          ? "#DC2626"
                          : status === "warning"
                            ? "#D97706"
                            : isSelected
                              ? "#1B4DFF"
                              : "#CFC8BC"
                      }
                      strokeWidth={
                        isSelected || status === "overloaded" ? 1.8 : 1.15
                      }
                    />

                    <circle
                      cx={node.width - 12}
                      cy={13}
                      r={3.8}
                      fill={colors.dot}
                    />

                    <text
                      x={10}
                      y={15}
                      fontSize="8"
                      fontFamily="var(--font-mono), monospace"
                      fill="#787168"
                      letterSpacing="0.07em"
                    >
                      {node.role}
                    </text>

                    <text
                      x={10}
                      y={32}
                      fontSize="12"
                      fontWeight="600"
                      fill="#1B1A17"
                    >
                      {node.label}
                    </text>

                    <text
                      x={10}
                      y={47}
                      fontSize="9.5"
                      fontFamily="var(--font-mono), monospace"
                      fill="#5C574F"
                    >
                      {status === "offline"
                        ? "OFFLINE"
                        : node.kind === "queue"
                          ? `Depth: ${queueDepth}`
                          : node.kind === "dlq"
                            ? `DLQ: ${snap?.dlqCount ?? 0}`
                            : node.kind === "worker"
                              ? `${node.config.workers ?? 2}w · ${(node.config.workers ?? 2) * (node.config.perWorkerRate ?? 60)}/s`
                              : node.kind === "replica"
                                ? `Lag ${node.config.replicaLagSec ?? 2}s`
                                : node.kind === "rate-limiter"
                                  ? `Cap ${node.config.rateLimitRps ?? 120}/s`
                                  : node.config.lockMode !== undefined
                                    ? `Lock: ${node.config.lockMode}`
                                    : node.config.instances !== undefined
                                      ? `${node.config.instances}x instances`
                                      : snap
                                        ? `${snap.load}/${snap.capacity}`
                                        : `Cap ${node.config.capacityRps ?? "—"}`}
                    </text>

                    <rect
                      x={10}
                      y={node.height - 11}
                      width={node.width - 20}
                      height={4.5}
                      rx={2}
                      fill="#ECE7DE"
                    />
                    <rect
                      x={10}
                      y={node.height - 11}
                      width={
                        ((node.width - 20) *
                          Math.min(100, snap?.utilizationPct ?? 0)) /
                        100
                      }
                      height={4.5}
                      rx={2}
                      fill={colors.bar}
                    />
                  </g>
                );
              })}
            </svg>

            {exercise.hasDeploymentView && (
              <button
                type="button"
                onClick={() => setShowDeployment((v) => !v)}
                className={`absolute top-2.5 left-3 rounded border px-2.5 py-1 font-mono text-[10px] font-medium backdrop-blur transition ${
                  showDeployment
                    ? "border-cobalt bg-cobalt text-white"
                    : "border-rule bg-sheet/95 text-ink-muted hover:border-cobalt hover:text-cobalt"
                }`}
              >
                {showDeployment ? "Deployment zones: ON" : "Deployment zones"}
              </button>
            )}

            <div className="pointer-events-none absolute bottom-2.5 left-3 hidden items-center gap-3 rounded border border-rule bg-sheet/90 px-2.5 py-1 font-mono text-[10px] text-ink-muted backdrop-blur sm:flex">
              {exercise.id === "payment-checkout" ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 bg-cobalt" />
                    Checkout (sync)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 border-t border-dashed border-amber-600" />
                    Webhook (async)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 bg-emerald-700" />
                    Confirm (sync)
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 bg-cobalt" />
                    Sync call
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3 border-t border-dashed border-ink-muted" />
                    Async event
                  </span>
                </>
              )}
            </div>

            <div className="absolute right-3 bottom-2.5 flex items-center gap-1 rounded border border-rule bg-sheet/95 p-0.5 font-mono text-[10.5px] backdrop-blur">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))
                }
                className="rounded px-1.5 py-0.5 text-ink-muted hover:bg-paper hover:text-ink"
                aria-label="Zoom out"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded px-1.5 py-0.5 text-ink hover:bg-paper"
                aria-label="Fit to view"
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))
                }
                className="rounded px-1.5 py-0.5 text-ink-muted hover:bg-paper hover:text-ink"
                aria-label="Zoom in"
              >
                +
              </button>
            </div>
          </div>

          <div className="hidden h-[244px] shrink-0 border-t border-rule bg-sheet lg:block">
            {renderAnalysisPanel()}
          </div>

          <div className="flex-1 overflow-y-auto bg-sheet p-3.5 pb-20 lg:hidden">
            {mobileTab === "brief" && renderChallengePanel()}
            {mobileTab === "inspector" && renderInspectorPanel()}
            {mobileTab === "analysis" && renderAnalysisPanel()}
            {mobileTab === "canvas" && (
              <div className="space-y-2 border-t border-rule pt-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">
                    {selectedNode ? selectedNode.label : activePhase?.label}
                  </span>
                  <span className="font-mono text-[11px] text-ink-subtle">
                    t={currentSecond}s
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Mobile simulation timeline"
                  min={0}
                  max={Math.max(
                    0,
                    (simResult?.frames.length ?? exercise.durationSec) - 1
                  )}
                  value={currentSecond}
                  disabled={!simResult}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="w-full accent-cobalt disabled:opacity-40"
                />
              </div>
            )}
          </div>
        </div>

        <aside className="hidden overflow-y-auto border-l border-rule bg-sheet/85 p-3.5 lg:block">
          {renderInspectorPanel()}
        </aside>
      </div>

      <nav
        aria-label="Practice workspace panels"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-rule bg-sheet/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {(
          [
            ["canvas", "Canvas"],
            ["brief", "Brief"],
            ["inspector", "Inspector"],
            ["analysis", "Analysis"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMobileTab(key)}
            className={`py-2.5 text-center text-[11px] font-medium ${
              mobileTab === key ? "text-cobalt" : "text-ink-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
