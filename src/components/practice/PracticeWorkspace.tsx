"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import type {
  PracticeEdge,
  PracticeExercise,
  PracticeNode,
  PracticeSampleTrace,
  PracticeSimulationResult,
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

interface FlowPulse {
  id: string;
  edgeId: string;
  progress: number;
  color: string;
  traceId?: string;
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

  const labelOffsetY = Math.abs(dx) >= Math.abs(dy) ? -12 : 0;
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

function workloadBullets(exercise: PracticeExercise): string[] {
  if (exercise.id === "order-queue") {
    return [
      "80 jobs/s normally",
      "150 jobs/s for 20 seconds",
      "Clear backlog within 10 seconds after the burst",
    ];
  }
  if (exercise.id === "url-shortener") {
    return [
      "160 req/s steady baseline",
      "520 req/s viral spike for 15 seconds",
      "220 req/s during a 6-second cache outage",
    ];
  }
  return [
    "40 payments/s steady checkout rate",
    "4-second delayed webhooks with 20% duplicates",
    "Mark every paid order exactly once",
  ];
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
  const [connectFromId, setConnectFromId] = useState<string | null>(null);

  const [simResult, setSimResult] = useState<PracticeSimulationResult | null>(
    null
  );
  const [isRunning, setIsRunning] = useState(false);
  const [currentSecond, setCurrentSecond] = useState(0);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [designNote, setDesignNote] = useState("");
  const [showHints, setShowHints] = useState(false);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>("timeline");
  const [mobileTab, setMobileTab] = useState<MobileTab>("canvas");
  const [pulses, setPulses] = useState<FlowPulse[]>([]);
  const [zoom, setZoom] = useState(1);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [nodeSeq, setNodeSeq] = useState(1);
  const pulseCounterRef = useRef(1);

  const validationErrors = validatePracticeArchitecture(exercise, nodes, edges);
  const canRun = validationErrors.length === 0;

  useEffect(() => {
    document.title = `${exercise.shortTitle} — System Design Practice — System Sketch`;
  }, [exercise.shortTitle]);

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
          n.kind === "worker" ||
          n.id === "primary-db" ||
          n.id === "payment-svc"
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
    if (!isRunning || prefersReducedMotion || edges.length === 0) {
      return;
    }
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
          if (progress < 1) {
            next.push({ ...p, progress });
          }
        }
        if (spawnAcc >= 0.28) {
          spawnAcc = 0;
          const activeTraceId = simResult?.sampleTraces[0]?.id;
          for (const edge of edges) {
            const targetNode = nodes.find((n) => n.id === edge.to);
            const targetSnap = currentFrame?.nodeSnapshots[edge.to];
            const color =
              targetSnap?.status === "overloaded"
                ? "#DC2626"
                : targetSnap?.status === "warning"
                  ? "#D97706"
                  : targetNode?.kind === "cache" &&
                      targetSnap?.status !== "offline"
                    ? "#0F766E"
                    : targetSnap?.status === "offline"
                      ? "#9C948A"
                      : "#1B4DFF";
            if (next.length < 32) {
              next.push({
                id: `p-${pulseCounterRef.current++}`,
                edgeId: edge.id,
                progress: 0,
                color,
                traceId: activeTraceId,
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
  }, [isRunning, prefersReducedMotion, edges, nodes, currentFrame, simResult]);

  function ensureSimulation(): PracticeSimulationResult | null {
    if (!canRun) return null;
    if (simResult && simResult.valid) return simResult;
    const result = runPracticeSimulation(exercise, nodes, edges);
    setSimResult(result);
    return result;
  }

  function handleRun() {
    if (!canRun) return;
    const result = runPracticeSimulation(exercise, nodes, edges);
    setSimResult(result);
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
    const result = ensureSimulation();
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
    if (!canRun) return;
    const result = runPracticeSimulation(exercise, nodes, edges);
    setSimResult(result);
    setIsRunning(false);
    setCurrentSecond(Math.max(0, result.frames.length - 1));
    setSubmitted(true);
    setAnalysisTab("results");
    setMobileTab("analysis");
  }

  function handleSeek(second: number) {
    setIsRunning(false);
    const result = ensureSimulation();
    if (!result) return;
    setCurrentSecond(Math.max(0, Math.min(second, result.frames.length - 1)));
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
        ? { x: 472, y: 46 }
        : item.kind === "replica"
          ? { x: 686, y: 118 }
          : item.kind === "idempotency"
            ? { x: 242, y: 30 }
            : { x: 310 + offset, y: 40 + offset };

    const newNode: PracticeNode = {
      id,
      label: item.label,
      role: item.role,
      kind: item.kind,
      x: defaultPos.x,
      y: defaultPos.y,
      width: 158,
      height: 82,
      config: { ...item.defaultConfig },
    };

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
      setEdges((prev) => prev.filter((e) => e.id !== selectedEdgeId));
      setSelectedEdgeId(null);
      setSubmitted(false);
      setSimResult(null);
      return;
    }
    if (selectedNode && !selectedNode.locked) {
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
        const label =
          node.kind === "cache"
            ? "Cache lookup"
            : node.kind === "replica"
              ? "Read replica"
              : node.kind === "idempotency"
                ? "Check key"
                : node.kind === "worker"
                  ? "Consume"
                  : node.kind === "queue"
                    ? "Enqueue"
                    : "Request";
        setEdges((prev) => [
          ...prev,
          {
            id: `edge-${Date.now()}-${prev.length}`,
            from: connectFromId,
            to: node.id,
            label,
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
    const vbW = 860 / zoom;
    const vbH = 380 / zoom;
    const vbX = (860 - vbW) / 2;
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
    const vbW = 860 / zoom;
    const vbH = 380 / zoom;
    const vbX = (860 - vbW) / 2;
    const vbY = (380 - vbH) / 2;
    const svgX = vbX + ((event.clientX - rect.left) / rect.width) * vbW;
    const svgY = vbY + ((event.clientY - rect.top) / rect.height) * vbH;
    const { nodeId, offsetX, offsetY } = dragRef.current;

    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== nodeId) return n;
        const clampedX = Math.max(12, Math.min(860 - n.width - 12, svgX - offsetX));
        const clampedY = Math.max(12, Math.min(380 - n.height - 12, svgY - offsetY));
        return { ...n, x: Math.round(clampedX), y: Math.round(clampedY) };
      })
    );
  }

  function handleSvgPointerUp() {
    dragRef.current = null;
  }

  function updateSelectedConfig(patch: Partial<PracticeNode["config"]>) {
    if (!selectedNodeId) return;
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

  const vbW = 860 / zoom;
  const vbH = 380 / zoom;
  const vbX = (860 - vbW) / 2;
  const vbY = (380 - vbH) / 2;

  const renderChallengePanel = () => (
    <div className="space-y-3.5">
      <div>
        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-cobalt">
          {exercise.category}
        </div>
        <h2 className="mt-0.5 font-display text-[15px] font-semibold leading-snug text-ink">
          {exercise.title}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          {exercise.brief}
        </p>
      </div>

      <div className="rounded-md border border-rule bg-paper/70 p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Workload ({exercise.durationSec}s)
          </span>
          <span className="rounded border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-ink-subtle">
            Simulated
          </span>
        </div>
        <ul className="mt-1.5 space-y-1 text-xs text-ink">
          {workloadBullets(exercise).map((line) => (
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
                className="rounded border border-rule bg-sheet px-2.5 py-1.5"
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
                <div className="mt-0.5 font-mono text-[10.5px] text-ink-subtle">
                  {evalRow ? evalRow.measured : target.targetText}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-md border border-rule bg-sheet p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
            Components
          </span>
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
                ? "Pick target…"
                : "Pick source…"
              : "Connect"}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {exercise.trayItems.map((item) => (
            <button
              key={`${item.kind}-${item.label}`}
              type="button"
              onClick={() => handleAddTrayItem(item)}
              className="flex items-center gap-1.5 rounded border border-rule bg-paper/70 px-2 py-1.5 text-left text-[11.5px] font-medium text-ink transition hover:border-cobalt hover:bg-cobalt-tint/50 hover:text-cobalt"
            >
              <span className="font-mono text-cobalt">+</span>
              <span className="truncate">{item.label}</span>
            </button>
          ))}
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
          <span>{showHints ? "Hide hints" : "Show hints"}</span>
          <span className="font-mono text-[10px] text-ink-subtle">
            {exercise.hints.length}
          </span>
        </button>
        {showHints && (
          <ul className="mt-1.5 space-y-1.5 rounded-md border border-rule bg-sheet p-2.5 text-[11.5px] leading-relaxed text-ink-muted">
            {exercise.hints.map((hint, idx) => (
              <li key={hint}>
                <span className="font-mono text-[10px] text-cobalt">
                  0{idx + 1}.
                </span>{" "}
                {hint}
              </li>
            ))}
          </ul>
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
                Request trace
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
            <p className="mt-0.5 text-[11.5px] opacity-90">
              {selectedTrace.summary}
            </p>
          </div>

          <ol className="space-y-2">
            {selectedTrace.hops.map((hop, idx) => (
              <li key={`${hop.nodeId}-${idx}`}>
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedNodeIds([hop.nodeId]);
                  }}
                  className="w-full rounded-md border border-rule bg-sheet p-2.5 text-left transition hover:border-cobalt"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium text-ink-subtle">
                      0{idx + 1} · {hop.nodeLabel}
                    </span>
                    <span className="font-mono text-[10px] text-cobalt">
                      {hop.timing}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink">{hop.action}</p>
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
      const totalWorkerCap = nodes
        .filter((n) => n.kind === "worker" && !n.config.offline)
        .reduce(
          (sum, w) =>
            sum + (w.config.workers ?? 2) * (w.config.perWorkerRate ?? 60),
          0
        );

      return (
        <div className="space-y-3.5">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
              System summary
            </div>
            <h3 className="mt-0.5 font-display text-[15px] font-semibold text-ink">
              {currentFrame
                ? `Snapshot at t=${currentSecond}s`
                : "Starter architecture ready"}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Click any node to adjust its settings, or click a live request on
              the canvas to inspect its trace.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-rule bg-paper/70 p-2.5">
              <div className="font-mono text-[10px] text-ink-subtle">
                Phase
              </div>
              <div className="mt-0.5 truncate text-xs font-semibold text-ink">
                {activePhase?.label ?? "Baseline"}
              </div>
            </div>
            <div className="rounded-md border border-rule bg-paper/70 p-2.5">
              <div className="font-mono text-[10px] text-ink-subtle">
                {exercise.id === "order-queue" ? "Worker cap" : "Incoming"}
              </div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-ink">
                {exercise.id === "order-queue"
                  ? `${totalWorkerCap} jobs/s`
                  : `${currentFrame?.incomingRate ?? activePhase?.rate ?? 0}/s`}
              </div>
            </div>
          </div>

          {pressureNode && (
            <div className="rounded-md border border-rule-strong bg-sheet p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-amber-700">
                  Most pressure
                </span>
                {pressureSnap && (
                  <span className="font-mono text-[10.5px] font-semibold text-ink">
                    {pressureSnap.utilizationPct}% util
                  </span>
                )}
              </div>
              <div className="mt-1 font-display text-sm font-semibold text-ink">
                {pressureNode.label}
              </div>
              <p className="mt-1 text-[11.5px] text-ink-muted">
                {pressureSnap
                  ? pressureSnap.queueDepth !== undefined
                    ? `${pressureSnap.queueDepth} jobs waiting in queue.`
                    : `Handling ${pressureSnap.load} of ${pressureSnap.capacity}/s capacity.`
                  : exercise.id === "order-queue"
                    ? "Starter pool (120 jobs/s) falls behind the 150 jobs/s burst."
                    : exercise.id === "url-shortener"
                      ? "Primary DB (240 req/s) will saturate during the 520 req/s spike."
                      : "Idempotency is OFF, so retried webhooks double-update orders."}
              </p>
              <button
                type="button"
                onClick={() => setSelectedNodeId(pressureNode.id)}
                className="mt-2.5 w-full rounded border border-cobalt bg-cobalt-tint px-2.5 py-1.5 text-xs font-medium text-cobalt transition hover:bg-cobalt hover:text-white"
              >
                Inspect {pressureNode.label} →
              </button>
            </div>
          )}

          {simResult && simResult.sampleTraces.length > 0 && (
            <div className="rounded-md border border-rule bg-paper/60 p-2.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
                Inspect a request
              </div>
              <div className="mt-1.5 space-y-1.5">
                {simResult.sampleTraces.map((trace) => (
                  <button
                    key={trace.id}
                    type="button"
                    onClick={() => handleInspectTrace(trace)}
                    className="flex w-full items-center justify-between rounded border border-rule bg-sheet px-2.5 py-1.5 text-left text-xs transition hover:border-cobalt"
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
      <div className="space-y-3.5">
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

        {selectedNode.kind === "queue" ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-rule bg-paper/70 p-2">
              <div className="font-mono text-[9.5px] text-ink-subtle">
                Queue depth
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                {currentFrame ? currentFrame.queueDepth : 0}
              </div>
            </div>
            <div className="rounded-md border border-rule bg-paper/70 p-2">
              <div className="font-mono text-[9.5px] text-ink-subtle">
                Oldest job age
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                {currentFrame ? `${currentFrame.oldestJobAgeSec}s` : "0s"}
              </div>
            </div>
            <div className="col-span-2 rounded-md border border-rule bg-sheet px-2.5 py-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-ink-muted">Arrival vs completion</span>
                <span className="font-mono font-medium text-ink">
                  {currentFrame
                    ? `${currentFrame.incomingRate}/s in · ${currentFrame.processedRate}/s out`
                    : `${activePhase?.rate ?? 80}/s in · ready`}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md border border-rule bg-paper/70 p-2">
              <div className="font-mono text-[9.5px] text-ink-subtle">
                Current load
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                {snap ? `${snap.load}/s` : "—"}
              </div>
            </div>
            <div className="rounded-md border border-rule bg-paper/70 p-2">
              <div className="font-mono text-[9.5px] text-ink-subtle">
                Capacity
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                {snap
                  ? `${snap.capacity}/s`
                  : selectedNode.kind === "worker"
                    ? `${(selectedNode.config.workers ?? 2) * (selectedNode.config.perWorkerRate ?? 60)}/s`
                    : `${selectedNode.config.capacityRps ?? "—"}/s`}
              </div>
            </div>
          </div>
        )}

        {snap && (
          <div className="rounded-md border border-rule bg-sheet p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-muted">Utilization</span>
              <span className="font-mono font-semibold text-ink">
                {snap.utilizationPct}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-paper">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, snap.utilizationPct)}%`,
                  backgroundColor: palette.bar,
                }}
              />
            </div>
          </div>
        )}

        <div className="space-y-3 rounded-md border border-rule bg-sheet p-2.5">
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
                  <span>Processing rate</span>
                  <span className="font-mono font-semibold text-cobalt">
                    {selectedNode.config.perWorkerRate ?? 60} jobs/s
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={120}
                  step={5}
                  value={selectedNode.config.perWorkerRate ?? 60}
                  onChange={(e) =>
                    updateSelectedConfig({
                      perWorkerRate: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full accent-cobalt"
                />
              </label>

              <div className="rounded bg-paper/75 px-2 py-1.5 font-mono text-[11px] text-ink-muted">
                Pool total:{" "}
                <strong className="text-ink">
                  {(selectedNode.config.workers ?? 2) *
                    (selectedNode.config.perWorkerRate ?? 60)}{" "}
                  jobs/s
                </strong>
              </div>
            </>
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

          {selectedNode.kind === "queue" && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Max buffer</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.maxQueueDepth ?? 1500} jobs
                </span>
              </div>
              <input
                type="range"
                min={300}
                max={4000}
                step={100}
                value={selectedNode.config.maxQueueDepth ?? 1500}
                onChange={(e) =>
                  updateSelectedConfig({
                    maxQueueDepth: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {(selectedNode.kind === "database" ||
            selectedNode.kind === "replica") && (
            <label className="block">
              <div className="flex items-center justify-between text-xs text-ink">
                <span>Throughput cap</span>
                <span className="font-mono font-semibold text-cobalt">
                  {selectedNode.config.capacityRps ?? 240}/s
                </span>
              </div>
              <input
                type="range"
                min={120}
                max={600}
                step={20}
                value={selectedNode.config.capacityRps ?? 240}
                onChange={(e) =>
                  updateSelectedConfig({ capacityRps: Number(e.target.value) })
                }
                className="mt-1 w-full accent-cobalt"
              />
            </label>
          )}

          {selectedNode.config.idempotencyEnabled !== undefined && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-2">
              <div>
                <div className="text-xs font-medium text-ink">
                  Idempotency key check
                </div>
                <div className="text-[10.5px] text-ink-subtle">
                  Ignore repeated webhooks
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={selectedNode.config.idempotencyEnabled}
                onClick={() =>
                  updateSelectedConfig({
                    idempotencyEnabled: !selectedNode.config.idempotencyEnabled,
                  })
                }
                className={`rounded-full px-2.5 py-1 font-mono text-[10.5px] font-semibold transition ${
                  selectedNode.config.idempotencyEnabled
                    ? "bg-cobalt text-white"
                    : "border border-rule-strong bg-sheet text-ink-muted"
                }`}
              >
                {selectedNode.config.idempotencyEnabled ? "ON" : "OFF"}
              </button>
            </div>
          )}

          {(selectedNode.kind === "cache" ||
            selectedNode.kind === "replica" ||
            selectedNode.kind === "worker" ||
            selectedNode.kind === "idempotency") && (
            <div className="flex items-center justify-between gap-2 rounded border border-rule bg-paper/70 px-2.5 py-1.5">
              <span className="text-xs font-medium text-ink">Node state</span>
              <button
                type="button"
                onClick={() =>
                  updateSelectedConfig({
                    offline: !selectedNode.config.offline,
                  })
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
            <ul className="mt-1.5 space-y-1.5">
              {nodeEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="rounded border border-rule bg-sheet px-2 py-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">{ev.title}</span>
                    <span className="font-mono text-[10px] text-ink-subtle">
                      t={ev.second}s
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-ink-muted">
              {currentFrame
                ? `Steady at ${snap?.load ?? 0}/s (${snap?.utilizationPct ?? 0}% utilization).`
                : "Press Run or Step to record live activity."}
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
              ["traces", `Request traces (${simResult?.sampleTraces.length ?? 0})`],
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
          {exercise.id === "order-queue" ? (
            <>
              <span className="text-ink-muted">
                Queue:{" "}
                <strong
                  className={
                    (currentFrame?.queueDepth ?? 0) > 0
                      ? "text-amber-700"
                      : "text-ink"
                  }
                >
                  {currentFrame?.queueDepth ?? 0}
                </strong>
              </span>
              <span className="text-ink-muted">
                Oldest:{" "}
                <strong className="text-ink">
                  {currentFrame ? `${currentFrame.oldestJobAgeSec}s` : "0s"}
                </strong>
              </span>
              <span className="text-ink-muted">
                Workers:{" "}
                <strong className="text-ink">
                  {currentFrame ? `${currentFrame.workerUtilizationPct}%` : "—"}
                </strong>
              </span>
            </>
          ) : exercise.id === "url-shortener" ? (
            <>
              <span className="text-ink-muted">
                p95:{" "}
                <strong className="text-ink">
                  {currentFrame ? `${currentFrame.p95LatencyMs} ms` : "—"}
                </strong>
              </span>
              <span className="text-ink-muted">
                Dropped:{" "}
                <strong
                  className={
                    (currentFrame?.droppedTotal ?? 0) > 0
                      ? "text-red-600"
                      : "text-ink"
                  }
                >
                  {currentFrame?.droppedTotal ?? 0}
                </strong>
              </span>
            </>
          ) : (
            <span className="text-ink-muted">
              Duplicate paid:{" "}
              <strong
                className={
                  (currentFrame?.duplicatePaidTotal ?? 0) > 0
                    ? "text-red-600"
                    : "text-ink"
                }
              >
                {currentFrame?.duplicatePaidTotal ?? 0}
              </strong>
            </span>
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
                    record burst, backlog, and recovery events.
                  </p>
                ) : (
                  simResult.events.map((ev) => {
                    const isActive = currentSecond === ev.second;
                    return (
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
                          isActive
                            ? "border-cobalt bg-cobalt-tint/70"
                            : "border-transparent bg-sheet hover:border-rule-strong"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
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
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-ink-subtle">
                          t={ev.second}s
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {analysisTab === "traces" && (
          <div className="space-y-2">
            {!simResult ? (
              <p className="text-xs text-ink-muted">
                Run the simulation to inspect sample request and job traces from
                arrival to completion.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {simResult.sampleTraces.map((trace) => {
                  const isSelected = selectedTraceId === trace.id;
                  return (
                    <button
                      key={trace.id}
                      type="button"
                      onClick={() => handleInspectTrace(trace)}
                      className={`flex flex-col justify-between rounded-md border p-2.5 text-left transition ${
                        isSelected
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
                        Open in Inspector →
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {analysisTab === "results" && (
          <div className="space-y-2.5">
            {!simResult ? (
              <p className="text-xs text-ink-muted">
                Click <strong>Submit design</strong> in the top bar to evaluate
                your architecture against every target.
              </p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_270px]">
                <div className="space-y-2">
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${
                      simResult.allPassed
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      {simResult.allPassed
                        ? "All targets passed on this simulated run."
                        : "Some targets missed — adjust the design and rerun."}
                    </span>
                    <button
                      type="button"
                      onClick={handleRun}
                      className="rounded bg-cobalt px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-cobalt/90"
                    >
                      Rerun workload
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
                        {ev.relevantEventId && (
                          <button
                            type="button"
                            onClick={() => handleJumpToEvent(ev.relevantEventId)}
                            className="mt-1.5 font-mono text-[10.5px] font-medium text-cobalt hover:underline"
                          >
                            Inspect on timeline →
                          </button>
                        )}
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
                    placeholder="Why did you choose this capacity or component layout?"
                    className="mt-1.5 w-full rounded border border-rule bg-sheet px-2 py-1.5 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
                  />
                  {designNote.trim() && (
                    <p className="mt-1.5 text-[11px] text-ink-muted">
                      <span className="font-mono text-[10px] text-cobalt">
                        Note:
                      </span>{" "}
                      {designNote}
                    </p>
                  )}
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
            ← Practice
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
            <span className="font-semibold text-ink">
              t={currentSecond}s
            </span>
            <span>/ {exercise.durationSec - 1}s</span>
            <span className="text-rule-strong">|</span>
            <span className="text-cobalt">{activePhase?.label}</span>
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
            title="Advance simulation by 1 second"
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

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[288px_minmax(0,1fr)_296px]">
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
                  id="practice-grid-v2"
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
                  id="prac-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#7D766B" />
                </marker>
                <marker
                  id="prac-arrow-cobalt"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#1B4DFF" />
                </marker>
              </defs>

              <rect
                x={-400}
                y={-400}
                width={1700}
                height={1200}
                fill="url(#practice-grid-v2)"
              />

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
                const activeStroke = isSelected || isHighlighted || isRunning;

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
                      stroke={activeStroke ? "#1B4DFF" : "#8C857B"}
                      strokeWidth={isSelected || isHighlighted ? 2.2 : 1.5}
                      markerEnd={
                        activeStroke
                          ? "url(#prac-arrow-cobalt)"
                          : "url(#prac-arrow)"
                      }
                    />
                    <rect
                      x={geom.labelX - 44}
                      y={geom.labelY - 8.5}
                      width={88}
                      height={17}
                      rx={4}
                      fill="#FCFBF8"
                      stroke={isSelected ? "#1B4DFF" : "#E5DFD5"}
                      strokeWidth={0.8}
                    />
                    <text
                      x={geom.labelX}
                      y={geom.labelY + 3}
                      textAnchor="middle"
                      fontSize="9.2"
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
                      r={4.8}
                      fill={pulse.color}
                      stroke="#FCFBF8"
                      strokeWidth={1.2}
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
                const queueBars =
                  node.kind === "queue"
                    ? Math.min(10, Math.ceil(queueDepth / 60))
                    : 0;
                const workerCount =
                  node.kind === "worker" ? node.config.workers ?? 2 : 0;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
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
                        rx={12}
                        fill="none"
                        stroke={isConnectSource ? "#0F766E" : "#1B4DFF"}
                        strokeWidth={2}
                        strokeDasharray={isEventHit ? "4 3" : undefined}
                      />
                    )}

                    <rect
                      width={node.width}
                      height={node.height}
                      rx={9}
                      fill={node.config.offline ? "#EFECE6" : "#FCFBF8"}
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
                        isSelected || status === "overloaded" ? 1.8 : 1.2
                      }
                    />

                    <circle
                      cx={node.width - 13}
                      cy={14}
                      r={4}
                      fill={colors.dot}
                    />

                    <text
                      x={12}
                      y={16}
                      fontSize="8.5"
                      fontFamily="var(--font-mono), monospace"
                      fill="#787168"
                      letterSpacing="0.08em"
                    >
                      {node.role}
                    </text>

                    <text
                      x={12}
                      y={34}
                      fontSize="12.5"
                      fontWeight="600"
                      fill="#1B1A17"
                    >
                      {node.label}
                    </text>

                    <text
                      x={12}
                      y={50}
                      fontSize="10"
                      fontFamily="var(--font-mono), monospace"
                      fill="#5C574F"
                    >
                      {node.kind === "queue"
                        ? `Depth: ${queueDepth} · ${currentFrame?.oldestJobAgeSec ?? 0}s`
                        : node.kind === "worker"
                          ? `${workerCount}w · ${workerCount * (node.config.perWorkerRate ?? 60)}/s${snap ? ` · ${snap.utilizationPct}%` : ""}`
                          : node.kind === "cache"
                            ? `Hit ${node.config.cacheHitPct ?? 85}%${snap?.status === "offline" ? " · DOWN" : ""}`
                            : node.config.idempotencyEnabled !== undefined
                              ? node.config.idempotencyEnabled
                                ? "Idempotency: ON"
                                : "Idempotency: OFF"
                              : snap
                                ? `${snap.load} / ${snap.capacity}/s`
                                : `Cap ${node.config.capacityRps ?? "—"}/s`}
                    </text>

                    {node.kind === "queue" ? (
                      <g transform={`translate(12, ${node.height - 15})`}>
                        {Array.from({ length: 10 }, (_, idx) => (
                          <rect
                            key={idx}
                            x={idx * ((node.width - 24) / 10)}
                            y={0}
                            width={(node.width - 24) / 10 - 2.5}
                            height={7}
                            rx={1.5}
                            fill={
                              idx < queueBars
                                ? queueBars >= 8
                                  ? "#DC2626"
                                  : "#D97706"
                                : "#ECE7DE"
                            }
                          />
                        ))}
                      </g>
                    ) : node.kind === "worker" ? (
                      <g transform={`translate(12, ${node.height - 14})`}>
                        {Array.from({ length: Math.min(8, workerCount) }, (_, idx) => (
                          <circle
                            key={idx}
                            cx={idx * 13 + 4}
                            cy={3}
                            r={3.5}
                            fill={
                              node.config.offline
                                ? "#9C948A"
                                : (snap?.utilizationPct ?? 0) > 0
                                  ? colors.bar
                                  : "#CFC8BC"
                            }
                          />
                        ))}
                      </g>
                    ) : (
                      <>
                        <rect
                          x={12}
                          y={node.height - 12}
                          width={node.width - 24}
                          height={5}
                          rx={2.5}
                          fill="#ECE7DE"
                        />
                        <rect
                          x={12}
                          y={node.height - 12}
                          width={
                            ((node.width - 24) *
                              Math.min(100, snap?.utilizationPct ?? 0)) /
                            100
                          }
                          height={5}
                          rx={2.5}
                          fill={colors.bar}
                        />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>

            {simResult && simResult.sampleTraces[0] && (
              <button
                type="button"
                onClick={() => handleInspectTrace(simResult.sampleTraces[0])}
                className="absolute top-2.5 right-3 inline-flex items-center gap-1.5 rounded-full border border-cobalt/35 bg-sheet/95 px-2.5 py-1 font-mono text-[10.5px] font-medium text-cobalt shadow-xs backdrop-blur transition hover:bg-cobalt hover:text-white"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                Inspect {simResult.sampleTraces[0].subjectId}
              </button>
            )}

            <div className="pointer-events-none absolute bottom-2.5 left-3 hidden items-center gap-3 rounded border border-rule bg-sheet/90 px-2.5 py-1 font-mono text-[10px] text-ink-muted backdrop-blur sm:flex">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-cobalt" />
                Flow
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Queued / slow
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-600" />
                Overload / fail
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                Healthy / hit
              </span>
            </div>

            <div className="absolute right-3 bottom-2.5 flex items-center gap-1 rounded border border-rule bg-sheet/95 p-0.5 font-mono text-[10.5px] backdrop-blur">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                className="rounded px-1.5 py-0.5 text-ink-muted hover:bg-paper hover:text-ink"
                aria-label="Zoom out"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="rounded px-1.5 py-0.5 text-ink hover:bg-paper"
                aria-label="Fit architecture to view"
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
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
                    t={currentSecond}s · Queue {currentFrame?.queueDepth ?? 0}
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
