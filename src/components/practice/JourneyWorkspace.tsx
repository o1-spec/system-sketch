"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import type {
  JourneyChapterNumber,
  JourneyDefinition,
  JourneyEdge,
  JourneyNode,
  JourneyOptionComponent,
  JourneyProgressState,
} from "@/types/journey";
import { PRACTICE_JOURNEYS } from "@/data/practice-journeys";
import {
  createInitialJourneyState,
  loadJourneyProgress,
  saveJourneyProgress,
} from "@/lib/journey-storage";
import {
  buildPlayableTraces,
  evaluateHappyPath,
  evaluateWorkloadEstimates,
  exportJourneyMarkdown,
  exportJourneyToWhiteboard,
  runJourneyFailureSimulation,
} from "@/lib/journey-engine";
import { createBoard } from "@/lib/boards-storage";

type MobileTab = "board" | "chapters" | "task";

function computeEdgeGeom(
  from: JourneyNode,
  to: JourneyNode,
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
    y1 = fy + (hasReverse ? dir * 11 : 0);
    x2 = dir > 0 ? to.x : to.x + to.width;
    y2 = ty + (hasReverse ? dir * 11 : 0);
  } else {
    const dir = dy >= 0 ? 1 : -1;
    x1 = fx + (hasReverse ? dir * 13 : 0);
    y1 = dir > 0 ? from.y + from.height : from.y;
    x2 = tx + (hasReverse ? dir * 13 : 0);
    y2 = dir > 0 ? to.y : to.y + to.height;
  }

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  if (hasReverse) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    const cx = mx + nx * 24;
    const cy = my + ny * 24;
    return {
      path: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      labelX: 0.25 * x1 + 0.5 * cx + 0.25 * x2,
      labelY: 0.25 * y1 + 0.5 * cy + 0.25 * y2,
    };
  }

  return {
    path: `M ${x1} ${y1} L ${x2} ${y2}`,
    labelX: mx,
    labelY: my + (Math.abs(dx) >= Math.abs(dy) ? -10 : 0),
  };
}

export function JourneyWorkspace({
  journey,
}: {
  journey: JourneyDefinition;
}) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [state, setState] = useState<JourneyProgressState>(() =>
    createInitialJourneyState(journey)
  );
  const [hydrated, setHydrated] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("task");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectKind, setConnectKind] = useState<"sync" | "async">("sync");
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    tone: "ok" | "warn";
    text: string;
  } | null>(null);
  const [copiedPkg, setCopiedPkg] = useState(false);

  const [activeTraceIdx, setActiveTraceIdx] = useState(0);
  const [traceStepIdx, setTraceStepIdx] = useState<number | null>(null);
  const [isPlayingTrace, setIsPlayingTrace] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    document.title = `${journey.shortTitle} Journey — System Sketch`;
    const raf = window.requestAnimationFrame(() => {
      setState(loadJourneyProgress(journey));
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [journey]);

  useEffect(() => {
    if (!hydrated) return;
    saveJourneyProgress(state);
  }, [hydrated, state]);

  const traces = buildPlayableTraces(journey, state.nodes, state.edges);
  const currentTrace = traces[activeTraceIdx] ?? traces[0];
  const currentTraceStep =
    traceStepIdx !== null ? currentTrace?.steps[traceStepIdx] ?? null : null;

  useEffect(() => {
    if (!isPlayingTrace || !currentTrace || currentTrace.steps.length === 0) {
      return;
    }
    const timer = window.setInterval(
      () => {
        setTraceStepIdx((prev) => {
          const next = prev === null ? 0 : prev + 1;
          if (next >= currentTrace.steps.length) {
            setIsPlayingTrace(false);
            return currentTrace.steps.length - 1;
          }
          return next;
        });
      },
      prefersReducedMotion ? 1600 : 1400
    );
    return () => window.clearInterval(timer);
  }, [isPlayingTrace, currentTrace, prefersReducedMotion]);

  const chapterMeta =
    journey.chapters.find((c) => c.number === state.currentChapter) ??
    journey.chapters[0];
  const isChapterComplete = state.completedChapters.includes(
    state.currentChapter
  );
  const isReferenceRevealed = state.revealedReferenceChapters.includes(
    state.currentChapter
  );

  function markChapterOutcome(chapter: JourneyChapterNumber, passed: boolean) {
    setState((prev) => {
      const completed = passed
        ? Array.from(new Set([...prev.completedChapters, chapter]))
        : prev.completedChapters;
      const revealed = Array.from(
        new Set([...prev.revealedReferenceChapters, chapter])
      );
      return {
        ...prev,
        completedChapters: completed,
        revealedReferenceChapters: revealed,
      };
    });
  }

  function goToChapter(num: JourneyChapterNumber) {
    setState((prev) => ({ ...prev, currentChapter: num }));
    setFeedbackMsg(null);
    setHelpOpen(false);
    setAdvancedOpen(false);
  }

  function handleAddComponent(comp: JourneyOptionComponent) {
    if (state.nodes.some((n) => n.id === comp.id)) {
      setSelectedNodeId(comp.id);
      return;
    }
    const newNode: JourneyNode = {
      id: comp.id,
      label: comp.label,
      role: comp.role,
      kind: comp.kind,
      owner: comp.owner,
      x: comp.defaultX,
      y: comp.defaultY,
      width: 150,
      height: 68,
      idempotencyEnabled: comp.kind === "api" || comp.kind === "worker" ? false : undefined,
      retryLimit: comp.kind === "worker" ? 3 : undefined,
    };

    const autoEdges: JourneyEdge[] = [];
    if (comp.id === "webhook-queue") {
      autoEdges.push({
        id: "je-psp-q",
        from: "psp",
        to: "webhook-queue",
        label: "Enqueue webhook",
        kind: "async",
        flow: "confirm",
      });
    } else if (comp.id === "webhook-worker") {
      if (state.nodes.some((n) => n.id === "webhook-queue")) {
        autoEdges.push({
          id: "je-q-w",
          from: "webhook-queue",
          to: "webhook-worker",
          label: "Consume + retry",
          kind: "async",
          flow: "confirm",
        });
      }
      if (state.nodes.some((n) => n.id === "order-svc")) {
        autoEdges.push({
          id: "je-w-ord",
          from: "webhook-worker",
          to: "order-svc",
          label: "Mark paid",
          kind: "sync",
          flow: "confirm",
        });
      }
    } else if (comp.id === "idemp-store" && state.nodes.some((n) => n.id === "payment-svc")) {
      autoEdges.push({
        id: "je-pay-idemp",
        from: "payment-svc",
        to: "idemp-store",
        label: "Check event_id",
        kind: "sync",
        flow: "confirm",
      });
    } else if (comp.id === "reconciler") {
      if (state.nodes.some((n) => n.id === "payment-db")) {
        autoEdges.push({
          id: "je-rec-db",
          from: "reconciler",
          to: "payment-db",
          label: "Scan pending",
          kind: "sync",
          flow: "recovery",
        });
      }
      if (state.nodes.some((n) => n.id === "order-svc")) {
        autoEdges.push({
          id: "je-rec-ord",
          from: "reconciler",
          to: "order-svc",
          label: "Repair paid",
          kind: "sync",
          flow: "recovery",
        });
      }
    } else if (comp.id === "outbox") {
      if (state.nodes.some((n) => n.id === "payment-db")) {
        autoEdges.push({
          id: "je-db-out",
          from: "payment-db",
          to: "outbox",
          label: "Atomic outbox",
          kind: "async",
          flow: "recovery",
        });
      }
      if (state.nodes.some((n) => n.id === "order-svc")) {
        autoEdges.push({
          id: "je-out-ord",
          from: "outbox",
          to: "order-svc",
          label: "Relay paid",
          kind: "async",
          flow: "confirm",
        });
      }
    }

    setState((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
      edges: [
        ...prev.edges,
        ...autoEdges.filter(
          (ae) => !prev.edges.some((e) => e.from === ae.from && e.to === ae.to)
        ),
      ],
    }));
    setSelectedNodeId(comp.id);
  }

  function handleAutoWireHappyPath() {
    const needed = journey.paletteComponents.filter(
      (c) => c.chapterUnlocked === 4
    );
    setState((prev) => {
      const nextNodes = [...prev.nodes];
      for (const comp of needed) {
        if (!nextNodes.some((n) => n.id === comp.id)) {
          nextNodes.push({
            id: comp.id,
            label: comp.label,
            role: comp.role,
            kind: comp.kind,
            owner: comp.owner,
            x: comp.defaultX,
            y: comp.defaultY,
            width: 150,
            height: 68,
            idempotencyEnabled: comp.kind === "api" ? false : undefined,
          });
        }
      }
      const happyEdges: JourneyEdge[] = [
        { id: "hp-1", from: "customer-app", to: "payment-svc", label: "POST /checkout", kind: "sync", flow: "checkout" },
        { id: "hp-2", from: "payment-svc", to: "payment-db", label: "Save pending", kind: "sync", flow: "checkout" },
        { id: "hp-3", from: "payment-svc", to: "psp", label: "Create session", kind: "sync", flow: "checkout" },
        { id: "hp-4", from: "psp", to: "payment-svc", label: "Webhook event", kind: "async", flow: "confirm" },
        { id: "hp-5", from: "payment-svc", to: "order-svc", label: "Mark paid", kind: "sync", flow: "confirm" },
      ];
      const nextEdges = [...prev.edges];
      for (const he of happyEdges) {
        if (!nextEdges.some((e) => e.from === he.from && e.to === he.to)) {
          nextEdges.push(he);
        }
      }
      return { ...prev, nodes: nextNodes, edges: nextEdges };
    });
  }

  function handleNodeClick(node: JourneyNode) {
    setSelectedEdgeId(null);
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
      const exists = state.edges.some(
        (e) => e.from === connectFromId && e.to === node.id
      );
      if (!exists) {
        const isAsync =
          connectKind === "async" ||
          node.kind === "queue" ||
          node.kind === "outbox" ||
          connectFromId === "psp";
        const label =
          node.kind === "database"
            ? "Save state"
            : node.kind === "queue"
              ? "Enqueue event"
              : node.kind === "service"
                ? "Mark paid"
                : node.kind === "external"
                  ? "Create session"
                  : connectFromId === "psp"
                    ? "Webhook event"
                    : "Request";
        setState((prev) => ({
          ...prev,
          edges: [
            ...prev.edges,
            {
              id: `je-${Date.now()}`,
              from: connectFromId,
              to: node.id,
              label,
              kind: isAsync ? "async" : "sync",
              flow: isAsync ? "confirm" : "checkout",
            },
          ],
        }));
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
    node: JourneyNode
  ) {
    if (connectMode || !svgRef.current) return;
    event.stopPropagation();
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / rect.width) * 820;
    const svgY = ((event.clientY - rect.top) / rect.height) * 360;
    dragRef.current = {
      nodeId: node.id,
      offsetX: svgX - node.x,
      offsetY: svgY - node.y,
    };
    setSelectedNodeId(node.id);
  }

  function handleSvgPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (!dragRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((event.clientX - rect.left) / rect.width) * 820;
    const svgY = ((event.clientY - rect.top) / rect.height) * 360;
    const { nodeId, offsetX, offsetY } = dragRef.current;
    setState((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              x: Math.round(Math.max(10, Math.min(820 - n.width - 10, svgX - offsetX))),
              y: Math.round(Math.max(10, Math.min(360 - n.height - 10, svgY - offsetY))),
            }
          : n
      ),
    }));
  }

  function handleDeleteSelected() {
    if (selectedEdgeId) {
      setState((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
      return;
    }
    const target = state.nodes.find((n) => n.id === selectedNodeId);
    if (target && !target.locked) {
      setState((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== target.id),
        edges: prev.edges.filter(
          (e) => e.from !== target.id && e.to !== target.id
        ),
      }));
      setSelectedNodeId(null);
    }
  }

  function handleCheckChapter1() {
    const allAnswered = journey.clarifyQuestions.every(
      (q) => Boolean(state.clarifyAnswers[q.id])
    );
    if (!allAnswered) {
      setFeedbackMsg({
        tone: "warn",
        text: "Answer all three clarification questions before submitting Chapter 1.",
      });
      return;
    }
    const allRecommended = journey.clarifyQuestions.every((q) => {
      const rec = q.options.find((o) => o.recommended)?.id;
      return state.clarifyAnswers[q.id] === rec;
    });
    markChapterOutcome(1, allRecommended);
    setFeedbackMsg({
      tone: allRecommended ? "ok" : "warn",
      text: allRecommended
        ? "Great clarity! Your requirements, assumptions, and scope are saved alongside the board."
        : "One or more answers rely on client redirects or unverified confirmation—check the revealed Reference note below and adjust.",
    });
  }

  function handleCheckChapter2() {
    const res = evaluateWorkloadEstimates(journey, state);
    setState((prev) => ({ ...prev, estimatesChecked: true }));
    markChapterOutcome(2, res.passed);
    setFeedbackMsg({
      tone: res.passed ? "ok" : "warn",
      text: res.feedback,
    });
  }

  function handleCheckChapter3() {
    if (!state.doubleAttemptChoice) {
      setFeedbackMsg({
        tone: "warn",
        text: "Choose how your design handles two payment attempts for the same order.",
      });
      return;
    }
    const rec = journey.doubleAttemptQuestion.options.find((o) => o.recommended)?.id;
    const passed = state.doubleAttemptChoice === rec;
    markChapterOutcome(3, passed);
    setFeedbackMsg({
      tone: passed ? "ok" : "warn",
      text: passed
        ? "Solid API & data model! Enforcing an idempotency key and single paid transition prevents double charges."
        : "Allowing duplicate charges or overwriting rows loses auditability—review the reference note below.",
    });
  }

  function handleCheckChapter4() {
    const res = evaluateHappyPath(state.nodes, state.edges);
    markChapterOutcome(4, res.passed);
    setFeedbackMsg({
      tone: res.passed ? "ok" : "warn",
      text: res.passed
        ? "Happy path verified! Both Checkout Initiation and Payment Confirmation are now playable traces above the board."
        : res.missing[0] ?? "Complete all happy-path connections first.",
    });
  }

  function handleRunChapter5() {
    if (!state.failurePrediction.trim()) {
      setFeedbackMsg({
        tone: "warn",
        text: "Write a brief 1-sentence prediction of what your current design will do before running the simulation.",
      });
      return;
    }
    const report = runJourneyFailureSimulation(journey, state);
    setState((prev) => ({ ...prev, lastSimulation: report }));
    markChapterOutcome(5, report.passedAll);
    setFeedbackMsg({
      tone: report.passedAll ? "ok" : "warn",
      text: report.evidenceSummary,
    });
  }

  function handleCheckChapter6() {
    const criticalSelected = journey.alertOptions.filter(
      (a) => a.critical && state.selectedAlerts.includes(a.id)
    ).length;
    const hasPlans =
      state.stuckDetectionPlan.trim().length > 5 &&
      state.retryPolicyPlan.trim().length > 5 &&
      state.recoveryVerifyPlan.trim().length > 5;
    const simPassed = state.lastSimulation?.passedAll ?? false;
    const passed = criticalSelected >= 2 && hasPlans && simPassed;

    setState((prev) => ({ ...prev, recoveryChecked: true }));
    markChapterOutcome(6, passed);
    setFeedbackMsg({
      tone: passed ? "ok" : "warn",
      text: passed
        ? "Recovery scenario verified! Your complete Design Package is ready to export."
        : !simPassed
          ? "Make sure your Chapter 5 failure simulation passes before finalizing operations."
          : "Select at least 2 critical alerts and fill in your detection, retry, and recovery verification notes.",
    });
  }

  function handleDownloadPackage() {
    const md = exportJourneyMarkdown(journey, state);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${journey.id}-design-package.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCopyPackage() {
    const md = exportJourneyMarkdown(journey, state);
    navigator.clipboard.writeText(md).then(() => {
      setCopiedPkg(true);
      window.setTimeout(() => setCopiedPkg(false), 1800);
    }).catch(() => {});
  }

  function handleOpenInWhiteboard() {
    const { elements, steps } = exportJourneyToWhiteboard(journey, state);
    const created = createBoard({
      title: `${journey.title} — Design`,
      elements,
      steps,
    });
    router.push(`/editor/${created.id}`);
  }

  const selectedNode = state.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const unlockedPalette = journey.paletteComponents.filter(
    (c) =>
      c.chapterUnlocked <= state.currentChapter &&
      !state.nodes.some((n) => n.id === c.id)
  );

  const renderChapterOutline = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-cobalt">
          6-Chapter Journey
        </div>
        <h2 className="mt-0.5 font-display text-sm font-semibold text-ink">
          {journey.title}
        </h2>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-paper">
          <div
            className="h-full rounded-full bg-cobalt transition-all"
            style={{
              width: `${Math.round((state.completedChapters.length / 6) * 100)}%`,
            }}
          />
        </div>
        <div className="mt-1 font-mono text-[10px] text-ink-subtle">
          {state.completedChapters.length} / 6 chapters verified
        </div>

        <ol className="mt-4 space-y-1">
          {journey.chapters.map((ch) => {
            const active = ch.number === state.currentChapter;
            const done = state.completedChapters.includes(ch.number);
            return (
              <li key={ch.number}>
                <button
                  type="button"
                  onClick={() => {
                    goToChapter(ch.number);
                    setMobileTab("task");
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "border-cobalt bg-cobalt-tint/70 font-semibold text-cobalt"
                      : "border-transparent text-ink-muted hover:border-rule hover:bg-paper hover:text-ink"
                  }`}
                >
                  <span className="truncate">
                    <span className="mr-1.5 font-mono text-[10px]">
                      0{ch.number}
                    </span>
                    {ch.title}
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[10px] ${
                      done ? "text-emerald-700" : "text-ink-subtle"
                    }`}
                  >
                    {done ? "✓" : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-4 space-y-2 border-t border-rule pt-3">
        <button
          type="button"
          onClick={handleDownloadPackage}
          className="w-full rounded-md border border-rule-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink transition hover:border-cobalt hover:text-cobalt"
        >
          Export Design Package (.md)
        </button>
        <button
          type="button"
          onClick={handleOpenInWhiteboard}
          className="w-full rounded-md border border-rule bg-sheet px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:border-ink hover:text-ink"
        >
          Open in Whiteboard →
        </button>
      </div>
    </div>
  );

  const renderTaskPanel = () => (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-cobalt">
            Chapter 0{chapterMeta.number} of 06
          </span>
          {isChapterComplete && (
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-700">
              Verified ✓
            </span>
          )}
        </div>
        <h2 className="mt-1 font-display text-base font-semibold text-ink">
          {chapterMeta.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {chapterMeta.taskSummary}
        </p>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          className={`rounded-md border px-3 py-2 text-xs leading-relaxed ${
            feedbackMsg.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {feedbackMsg.text}
        </div>
      )}

      {state.currentChapter === 1 && (
        <div className="space-y-3.5">
          <div className="rounded-md border border-rule bg-paper/70 p-2.5 text-xs leading-relaxed text-ink">
            {journey.businessContext}
          </div>

          {journey.clarifyQuestions.map((q) => (
            <div key={q.id} className="space-y-1.5">
              <div className="text-xs font-medium text-ink">{q.prompt}</div>
              {q.options.map((opt) => (
                <label
                  key={opt.id}
                  className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-xs transition ${
                    state.clarifyAnswers[q.id] === opt.id
                      ? "border-cobalt bg-cobalt-tint/50 text-ink"
                      : "border-rule bg-sheet text-ink-muted hover:border-rule-strong"
                  }`}
                >
                  <input
                    type="radio"
                    name={q.id}
                    checked={state.clarifyAnswers[q.id] === opt.id}
                    onChange={() =>
                      setState((prev) => ({
                        ...prev,
                        clarifyAnswers: { ...prev.clarifyAnswers, [q.id]: opt.id },
                      }))
                    }
                    className="mt-0.5 accent-cobalt"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          ))}

          <div className="space-y-2">
            <label className="block">
              <span className="font-mono text-[10px] uppercase text-ink-subtle">
                Requirements
              </span>
              <textarea
                rows={2}
                value={state.requirementsNote}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, requirementsNote: e.target.value }))
                }
                className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
              />
            </label>
            <label className="block">
              <span className="font-mono text-[10px] uppercase text-ink-subtle">
                Assumptions & Scope
              </span>
              <textarea
                rows={2}
                value={state.assumptionsNote}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, assumptionsNote: e.target.value }))
                }
                className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={handleCheckChapter1}
            className="w-full rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition hover:bg-cobalt/90"
          >
            Check & save Chapter 1
          </button>
        </div>
      )}

      {state.currentChapter === 2 && (
        <div className="space-y-3.5">
          <div className="rounded-md border border-rule bg-paper/75 p-3 font-mono text-[11px] text-ink">
            <div>Sample volume: {journey.workload.ordersPerHour.toLocaleString()} / hour</div>
            <div>Peak multiplier: {journey.workload.peakMultiplier}×</div>
            <div>Async / webhook retry rate: +{journey.workload.retryRatePct}%</div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              {journey.workload.normalLabel}
            </span>
            <input
              type="number"
              inputMode="decimal"
              value={state.estNormalRps}
              onChange={(e) =>
                setState((prev) => ({ ...prev, estNormalRps: e.target.value }))
              }
              placeholder={`e.g. ${journey.workload.expectedNormalRps}`}
              className="mt-1 h-9 w-full rounded border border-rule bg-sheet px-2.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              {journey.workload.peakLabel}
            </span>
            <input
              type="number"
              inputMode="decimal"
              value={state.estPeakRps}
              onChange={(e) =>
                setState((prev) => ({ ...prev, estPeakRps: e.target.value }))
              }
              placeholder={`e.g. ${journey.workload.expectedPeakRps}`}
              className="mt-1 h-9 w-full rounded border border-rule bg-sheet px-2.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              {journey.workload.asyncLabel}
            </span>
            <input
              type="number"
              inputMode="decimal"
              value={state.estPeakWebhooks}
              onChange={(e) =>
                setState((prev) => ({ ...prev, estPeakWebhooks: e.target.value }))
              }
              placeholder={`e.g. ${journey.workload.expectedPeakWebhooks}`}
              className="mt-1 h-9 w-full rounded border border-rule bg-sheet px-2.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <button
            type="button"
            onClick={handleCheckChapter2}
            className="w-full rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition hover:bg-cobalt/90"
          >
            Check estimates & carry forward
          </button>
        </div>
      )}

      {state.currentChapter === 3 && (
        <div className="space-y-3">
          <label className="block">
            <span className="font-mono text-[10px] uppercase text-ink-subtle">
              Checkout / Primary Endpoint
            </span>
            <textarea
              rows={3}
              value={state.apiInitiate}
              onChange={(e) =>
                setState((prev) => ({ ...prev, apiInitiate: e.target.value }))
              }
              className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 font-mono text-[11px] text-ink focus:border-cobalt focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="font-mono text-[10px] uppercase text-ink-subtle">
              Status & Webhook Contracts
            </span>
            <textarea
              rows={3}
              value={state.apiWebhook}
              onChange={(e) =>
                setState((prev) => ({ ...prev, apiWebhook: e.target.value }))
              }
              className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 font-mono text-[11px] text-ink focus:border-cobalt focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="font-mono text-[10px] uppercase text-ink-subtle">
              Attempt States & Allowed Transitions
            </span>
            <textarea
              rows={2}
              value={state.stateModelNote}
              onChange={(e) =>
                setState((prev) => ({ ...prev, stateModelNote: e.target.value }))
              }
              className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 font-mono text-[11px] text-ink focus:border-cobalt focus:outline-none"
            />
          </label>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-ink">
              {journey.doubleAttemptQuestion.prompt}
            </div>
            {journey.doubleAttemptQuestion.options.map((opt) => (
              <label
                key={opt.id}
                className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-xs ${
                  state.doubleAttemptChoice === opt.id
                    ? "border-cobalt bg-cobalt-tint/50 text-ink"
                    : "border-rule bg-sheet text-ink-muted"
                }`}
              >
                <input
                  type="radio"
                  name="double-attempt"
                  checked={state.doubleAttemptChoice === opt.id}
                  onChange={() =>
                    setState((prev) => ({ ...prev, doubleAttemptChoice: opt.id }))
                  }
                  className="mt-0.5 accent-cobalt"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCheckChapter3}
            className="w-full rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition hover:bg-cobalt/90"
          >
            Check API & state model
          </button>
        </div>
      )}

      {state.currentChapter === 4 && (
        <div className="space-y-3.5">
          <div className="rounded-md border border-rule bg-paper/70 p-2.5 text-xs text-ink-muted">
            Add the core service, database, and downstream service to the canvas, then wire both the synchronous initiation path and asynchronous confirmation path.
          </div>

          <button
            type="button"
            onClick={handleAutoWireHappyPath}
            className="w-full rounded-md border border-cobalt bg-cobalt-tint px-3 py-2 text-xs font-medium text-cobalt transition hover:bg-cobalt hover:text-white"
          >
            Place & wire starter happy path on board
          </button>

          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase text-ink-subtle">
              Happy-path checklist
            </div>
            {(() => {
              const check = evaluateHappyPath(state.nodes, state.edges);
              return check.passed ? (
                <div className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs text-emerald-800">
                  All happy-path nodes and both flows are connected.
                </div>
              ) : (
                <ul className="space-y-1 text-xs text-ink-muted">
                  {check.missing.map((m) => (
                    <li key={m} className="flex items-start gap-1.5">
                      <span className="font-mono text-amber-600">•</span>
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>

          <button
            type="button"
            onClick={handleCheckChapter4}
            className="w-full rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition hover:bg-cobalt/90"
          >
            Verify happy path & save traces
          </button>
        </div>
      )}

      {state.currentChapter === 5 && (
        <div className="space-y-3">
          <div className="rounded-md border border-rule bg-paper/70 p-2.5 text-xs">
            <div className="font-mono text-[10px] uppercase text-ink-subtle">
              Scripted incidents ({state.estPeakWebhooks || journey.workload.expectedPeakWebhooks} peak events/s)
            </div>
            <ul className="mt-1.5 space-y-1 text-ink-muted">
              <li>1. Delayed webhook arrives 4s after customer closes app</li>
              <li>2. Provider delivers duplicate webhook events</li>
              <li>3. Downstream Order Service suffers a 5s outage</li>
            </ul>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              1. Predict: What will your current design do?
            </span>
            <textarea
              rows={2}
              value={state.failurePrediction}
              onChange={(e) =>
                setState((prev) => ({ ...prev, failurePrediction: e.target.value }))
              }
              placeholder="e.g. Without deduplication, retries will mark orders paid twice; during the outage, webhooks will fail..."
              className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              2. Explain your chosen resilience components
            </span>
            <textarea
              rows={2}
              value={state.failureDesignRationale}
              onChange={(e) =>
                setState((prev) => ({ ...prev, failureDesignRationale: e.target.value }))
              }
              placeholder="Why did you choose a Queue + Worker, Idempotency Store, Reconciliation Job, or Outbox?"
              className="mt-1 w-full rounded border border-rule bg-sheet px-2.5 py-1.5 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <button
            type="button"
            onClick={handleRunChapter5}
            className="w-full rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition hover:bg-cobalt/90"
          >
            Run failure simulation
          </button>

          {state.lastSimulation && (
            <div className="space-y-2 rounded-md border border-rule bg-paper/60 p-2.5">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="uppercase text-ink-subtle">Evidence (Simulated)</span>
                <span className="text-cobalt">
                  {state.lastSimulation.designPatternDetected}
                </span>
              </div>
              {state.lastSimulation.incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="rounded border border-rule bg-sheet p-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">{inc.title}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                        inc.passed
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {inc.passed ? "Pass" : "Fail"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-ink-muted">{inc.outcome}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {state.currentChapter === 6 && (
        <div className="space-y-3">
          <label className="block">
            <span className="text-xs font-medium text-ink">
              How will you detect orders stuck in pending?
            </span>
            <input
              type="text"
              value={state.stuckDetectionPlan}
              onChange={(e) =>
                setState((prev) => ({ ...prev, stuckDetectionPlan: e.target.value }))
              }
              placeholder="e.g. Alert when pending age > 5m + reconciliation counter"
              className="mt-1 h-9 w-full rounded border border-rule bg-sheet px-2.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              What will you retry (and with what policy)?
            </span>
            <input
              type="text"
              value={state.retryPolicyPlan}
              onChange={(e) =>
                setState((prev) => ({ ...prev, retryPolicyPlan: e.target.value }))
              }
              placeholder="e.g. Retry 5xx/timeouts with exponential backoff + jitter"
              className="mt-1 h-9 w-full rounded border border-rule bg-sheet px-2.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-ink">
              How will you verify full recovery?
            </span>
            <input
              type="text"
              value={state.recoveryVerifyPlan}
              onChange={(e) =>
                setState((prev) => ({ ...prev, recoveryVerifyPlan: e.target.value }))
              }
              placeholder="e.g. Pending = 0, duplicate paid = 0, ledger matches PSP"
              className="mt-1 h-9 w-full rounded border border-rule bg-sheet px-2.5 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </label>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-ink">
              Select operational alerts
            </div>
            {journey.alertOptions.map((a) => {
              const checked = state.selectedAlerts.includes(a.id);
              return (
                <label
                  key={a.id}
                  className="flex cursor-pointer items-center gap-2 rounded border border-rule bg-sheet px-2.5 py-1.5 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setState((prev) => ({
                        ...prev,
                        selectedAlerts: checked
                          ? prev.selectedAlerts.filter((id) => id !== a.id)
                          : [...prev.selectedAlerts, a.id],
                      }))
                    }
                    className="accent-cobalt"
                  />
                  <span className="text-ink">{a.label}</span>
                </label>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCheckChapter6}
            className="w-full rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition hover:bg-cobalt/90"
          >
            Run recovery check & review design
          </button>

          {state.recoveryChecked && (
            <div className="space-y-2 rounded-md border border-rule-strong bg-paper/75 p-3 text-xs">
              <div className="font-mono text-[10px] uppercase text-cobalt">
                Design Review Summary
              </div>
              <p className="text-ink-muted">
                <strong>Pattern:</strong>{" "}
                {state.lastSimulation?.designPatternDetected ?? "Not simulated yet"}
              </p>
              <p className="text-ink-muted">
                <strong>Chapters verified:</strong>{" "}
                {state.completedChapters.length} / 6
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadPackage}
                  className="rounded bg-ink px-2.5 py-1.5 text-[11px] font-medium text-sheet hover:bg-cobalt"
                >
                  Download Package (.md)
                </button>
                <button
                  type="button"
                  onClick={handleCopyPackage}
                  className="rounded border border-rule-strong bg-sheet px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-cobalt"
                >
                  {copiedPkg ? "Copied ✓" : "Copy Markdown"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {isReferenceRevealed && (
        <div className="rounded-md border border-cobalt/30 bg-cobalt-tint/45 p-3 text-xs">
          <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-cobalt">
            Reference Design Note (Unlocked)
          </div>
          <p className="mt-1 leading-relaxed text-ink">
            {chapterMeta.referenceSummary}
          </p>
        </div>
      )}

      <div className="space-y-2 border-t border-rule pt-3">
        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded border border-rule bg-paper/70 px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <span>{helpOpen ? "Hide help & worked example" : "Need help? Definitions & worked example"}</span>
          <span className="font-mono text-[10px]">{helpOpen ? "−" : "+"}</span>
        </button>

        {helpOpen && (
          <div className="space-y-2 rounded border border-rule bg-paper/50 p-2.5 text-[11.5px] text-ink-muted">
            {chapterMeta.definitions.map((d) => (
              <div key={d.term}>
                <strong className="text-ink">{d.term}:</strong> {d.meaning}
              </div>
            ))}
            <div>
              <strong className="text-ink">Worked example:</strong>{" "}
              {chapterMeta.workedExample}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded border border-rule bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <span>Optional advanced follow-up</span>
          <span className="font-mono text-[10px]">{advancedOpen ? "−" : "+"}</span>
        </button>

        {advancedOpen && (
          <div className="space-y-1.5 rounded border border-rule bg-sheet p-2.5 text-xs">
            <p className="text-ink-muted">{chapterMeta.advancedFollowUp}</p>
            <textarea
              rows={2}
              value={state.advancedNotes[state.currentChapter] ?? ""}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  advancedNotes: {
                    ...prev.advancedNotes,
                    [prev.currentChapter]: e.target.value,
                  },
                }))
              }
              placeholder="Optional notes for your Design Package..."
              className="w-full rounded border border-rule bg-paper/60 px-2 py-1 text-base text-ink focus:border-cobalt focus:outline-none sm:text-xs"
            />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-rule pt-3">
        <button
          type="button"
          disabled={state.currentChapter === 1}
          onClick={() =>
            goToChapter(
              Math.max(1, state.currentChapter - 1) as JourneyChapterNumber
            )
          }
          className="rounded border border-rule bg-sheet px-3 py-1.5 text-xs font-medium text-ink disabled:opacity-40"
        >
          ← Previous
        </button>
        {state.currentChapter < 6 && (
          <button
            type="button"
            onClick={() =>
              goToChapter(
                Math.min(6, state.currentChapter + 1) as JourneyChapterNumber
              )
            }
            className="rounded bg-ink px-3.5 py-1.5 text-xs font-medium text-sheet hover:bg-cobalt"
          >
            Next chapter →
          </button>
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
            className="rounded border border-rule bg-paper px-2 py-1 text-xs font-medium text-ink-muted hover:border-rule-strong hover:text-ink"
          >
            ← Practice
          </Link>

          <label className="sr-only" htmlFor="journey-switcher">
            Switch guided journey
          </label>
          <select
            id="journey-switcher"
            value={journey.id}
            onChange={(e) => router.push(`/practice/journey/${e.target.value}`)}
            className="rounded border border-rule bg-paper px-2 py-1 font-display text-xs font-semibold text-ink focus:border-cobalt focus:outline-none sm:text-sm"
          >
            {PRACTICE_JOURNEYS.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>

          <span className="hidden font-mono text-[10.5px] text-ink-subtle md:inline">
            · Saved on this device
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadPackage}
            className="rounded border border-rule bg-paper px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-cobalt hover:text-cobalt"
          >
            Export (.md)
          </button>
          <button
            type="button"
            onClick={handleOpenInWhiteboard}
            className="hidden rounded bg-cobalt px-3 py-1.5 text-xs font-medium text-white transition hover:bg-cobalt/90 sm:inline-flex"
          >
            Open in Whiteboard
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[244px_minmax(0,1fr)_372px]">
        <aside className="hidden overflow-y-auto border-r border-rule bg-sheet/85 p-3.5 lg:block">
          {renderChapterOutline()}
        </aside>

        <div
          className={`flex min-h-0 min-w-0 flex-1 flex-col ${
            mobileTab === "board" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-sheet/90 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {traces.map((tr, idx) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => {
                    setActiveTraceIdx(idx);
                    setTraceStepIdx(0);
                    setIsPlayingTrace(false);
                  }}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                    activeTraceIdx === idx && traceStepIdx !== null
                      ? "bg-cobalt text-white"
                      : "border border-rule bg-paper text-ink-muted hover:text-ink"
                  }`}
                >
                  {tr.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  if (isPlayingTrace) {
                    setIsPlayingTrace(false);
                  } else {
                    setTraceStepIdx(0);
                    setIsPlayingTrace(true);
                  }
                }}
                className="rounded border border-cobalt/35 bg-cobalt-tint px-2 py-1 font-mono text-[10.5px] font-semibold text-cobalt hover:bg-cobalt hover:text-white"
              >
                {isPlayingTrace ? "Pause" : "Play trace"}
              </button>
            </div>

            {state.currentChapter >= 4 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setConnectKind((k) => (k === "sync" ? "async" : "sync"))
                  }
                  className="rounded border border-rule bg-paper px-2 py-1 font-mono text-[10px] text-ink-muted"
                >
                  {connectKind === "sync" ? "Sync" : "Async"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConnectMode((v) => !v);
                    setConnectFromId(null);
                  }}
                  className={`rounded px-2 py-1 font-mono text-[10.5px] font-medium ${
                    connectMode
                      ? "bg-cobalt text-white"
                      : "border border-rule bg-sheet text-ink hover:border-cobalt"
                  }`}
                >
                  {connectMode
                    ? connectFromId
                      ? "Click target…"
                      : "Click source…"
                    : "Connect"}
                </button>
                {(selectedEdgeId || (selectedNode && !selectedNode.locked)) && (
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700"
                  >
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>

          {state.currentChapter >= 4 && unlockedPalette.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-rule bg-paper/70 px-3 py-1.5">
              <span className="font-mono text-[10px] uppercase text-ink-subtle">
                Add to board:
              </span>
              {unlockedPalette.map((comp) => (
                <button
                  key={comp.id}
                  type="button"
                  onClick={() => handleAddComponent(comp)}
                  className="rounded border border-rule bg-sheet px-2 py-1 text-[11px] font-medium text-ink transition hover:border-cobalt hover:text-cobalt"
                  title={comp.description}
                >
                  <span className="mr-1 font-mono text-cobalt">+</span>
                  {comp.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 overflow-hidden bg-paper">
            <svg
              ref={svgRef}
              viewBox="0 0 820 360"
              className="h-full w-full touch-none select-none"
              onPointerMove={handleSvgPointerMove}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
            >
              <defs>
                <pattern
                  id="journey-grid"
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
                  id="j-arr-cobalt"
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
                  id="j-arr-amber"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#D97706" />
                </marker>
              </defs>

              <rect width="820" height="360" fill="url(#journey-grid)" />

              {journey.boundaries.map((b) => (
                <g key={b.id}>
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.width}
                    height={b.height}
                    rx={10}
                    fill={
                      b.tone === "cobalt"
                        ? "#EEF3FF"
                        : b.tone === "teal"
                          ? "#F0FDF9"
                          : b.tone === "amber"
                            ? "#FFFBEB"
                            : "#F3EFE7"
                    }
                    fillOpacity={0.35}
                    stroke="#CFC8BC"
                    strokeWidth={1}
                    strokeDasharray="6 4"
                  />
                  <text
                    x={b.x + 10}
                    y={b.y + 15}
                    fontSize="8.5"
                    fontFamily="var(--font-mono), monospace"
                    fontWeight="600"
                    fill="#6B655D"
                  >
                    {b.label.toUpperCase()}
                  </text>
                </g>
              ))}

              {state.edges.map((edge) => {
                const from = state.nodes.find((n) => n.id === edge.from);
                const to = state.nodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;
                const hasReverse = state.edges.some(
                  (e) => e.from === edge.to && e.to === edge.from
                );
                const geom = computeEdgeGeom(from, to, hasReverse);
                const isTraceHit = currentTraceStep?.edgeId === edge.id;
                const isSelected = selectedEdgeId === edge.id;
                const stroke =
                  edge.kind === "async" ? "#D97706" : "#1B4DFF";

                return (
                  <g
                    key={edge.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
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
                      strokeWidth={isTraceHit || isSelected ? 2.5 : 1.5}
                      strokeDasharray={edge.kind === "async" ? "5 3.5" : undefined}
                      markerEnd={
                        edge.kind === "async"
                          ? "url(#j-arr-amber)"
                          : "url(#j-arr-cobalt)"
                      }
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

              {state.nodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                const isTraceNode = currentTraceStep?.nodeId === node.id;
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
                    {(isSelected || isTraceNode || connectFromId === node.id) && (
                      <rect
                        x={-4}
                        y={-4}
                        width={node.width + 8}
                        height={node.height + 8}
                        rx={11}
                        fill="none"
                        stroke={isTraceNode ? "#0F766E" : "#1B4DFF"}
                        strokeWidth={2}
                      />
                    )}
                    <rect
                      width={node.width}
                      height={node.height}
                      rx={8}
                      fill={node.external ? "#F4F0E8" : "#FCFBF8"}
                      stroke={isSelected ? "#1B4DFF" : "#CFC8BC"}
                      strokeWidth={isSelected ? 1.8 : 1.2}
                      strokeDasharray={node.external ? "5 3" : undefined}
                    />
                    <text
                      x={10}
                      y={15}
                      fontSize="7.8"
                      fontFamily="var(--font-mono), monospace"
                      fill="#787168"
                    >
                      {node.role}
                    </text>
                    <text
                      x={10}
                      y={34}
                      fontSize="12"
                      fontWeight="600"
                      fill="#1B1A17"
                    >
                      {node.label}
                    </text>
                    <text
                      x={10}
                      y={52}
                      fontSize="8.8"
                      fontFamily="var(--font-mono), monospace"
                      fill={node.idempotencyEnabled ? "#0F766E" : "#787168"}
                    >
                      {node.idempotencyEnabled !== undefined
                        ? `Idempotent: ${node.idempotencyEnabled ? "ON" : "OFF"}`
                        : node.owner ?? ""}
                    </text>
                  </g>
                );
              })}
            </svg>

            {selectedNode && selectedNode.idempotencyEnabled !== undefined && (
              <div className="absolute right-3 bottom-3 flex items-center gap-2 rounded-md border border-rule-strong bg-sheet/95 px-3 py-1.5 text-xs shadow-xs backdrop-blur">
                <span className="font-medium text-ink">
                  {selectedNode.label} Idempotency:
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === selectedNode.id
                          ? { ...n, idempotencyEnabled: !n.idempotencyEnabled }
                          : n
                      ),
                    }))
                  }
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                    selectedNode.idempotencyEnabled
                      ? "bg-cobalt text-white"
                      : "border border-rule-strong bg-paper text-ink-muted"
                  }`}
                >
                  {selectedNode.idempotencyEnabled ? "ON" : "OFF"}
                </button>
              </div>
            )}
          </div>

          {currentTraceStep && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-sheet px-3.5 py-2 text-xs">
              <div>
                <span className="font-mono text-[10px] font-semibold text-cobalt">
                  {currentTrace.name} · Step {(traceStepIdx ?? 0) + 1}/{currentTrace.steps.length}:
                </span>{" "}
                <strong className="text-ink">{currentTraceStep.title}</strong>{" "}
                <span className="text-ink-muted">— {currentTraceStep.detail}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setTraceStepIdx((i) => Math.max(0, (i ?? 0) - 1))
                  }
                  className="rounded border border-rule bg-paper px-2 py-0.5 text-[11px]"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTraceStepIdx((i) =>
                      Math.min(currentTrace.steps.length - 1, (i ?? 0) + 1)
                    )
                  }
                  className="rounded border border-rule bg-paper px-2 py-0.5 text-[11px]"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlayingTrace(false);
                    setTraceStepIdx(null);
                  }}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] text-ink-subtle hover:text-ink"
                >
                  ×
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="hidden overflow-y-auto border-l border-rule bg-sheet/90 p-4 lg:block">
          {renderTaskPanel()}
        </aside>

        <div className="flex-1 overflow-y-auto bg-sheet p-4 pb-20 lg:hidden">
          {mobileTab === "chapters" && renderChapterOutline()}
          {mobileTab === "task" && renderTaskPanel()}
        </div>
      </div>

      <nav
        aria-label="Journey workspace panels"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-rule bg-sheet/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {(
          [
            ["chapters", "Chapters"],
            ["board", "Board"],
            ["task", "Task"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMobileTab(key)}
            className={`py-2.5 text-center text-xs font-medium ${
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
