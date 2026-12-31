"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { SYSTEM_PRESETS, type SimNode, type SimPreset } from "@/data/system-presets";
import { createBoard } from "@/lib/boards-storage";
import type { WhiteboardElement } from "@/types/whiteboard";

type PacketTone = "cobalt" | "hit" | "amber" | "error";

interface LivePacket {
  id: number;
  edgeId: string;
  progress: number;
  speed: number;
  tone: PacketTone;
  x: number;
  y: number;
}

interface NodeRipple {
  id: number;
  nodeId: string;
  tone: PacketTone;
  progress: number;
}

function toneColor(tone: PacketTone): string {
  switch (tone) {
    case "hit":
      return "#0F766E";
    case "amber":
      return "#D97706";
    case "error":
      return "#DC2626";
    case "cobalt":
    default:
      return "#1B4DFF";
  }
}

function computeNodeLoads(
  preset: SimPreset,
  rps: number,
  cacheHitPct: number,
  workers: number,
  offlineNodes: Set<string>
): {
  loads: Record<string, number>;
  caps: Record<string, number>;
  p95Ms: number;
  errorPct: number;
  queueGrowthPerSec: number;
} {
  const loads: Record<string, number> = {};
  const caps: Record<string, number> = {};
  for (const n of preset.nodes) {
    loads[n.id] = 0;
    caps[n.id] = n.id === "workers" ? n.capacityRps * workers : n.capacityRps;
  }

  let errorPct = 0;
  let p95Ms = 24;
  let queueGrowthPerSec = 0;

  if (preset.id === "url-shortener") {
    loads["clients"] = rps;
    loads["gateway"] = rps;
    if (offlineNodes.has("gateway")) {
      return { loads, caps, p95Ms: 0, errorPct: 100, queueGrowthPerSec: 0 };
    }
    loads["link-svc"] = rps;
    if (offlineNodes.has("link-svc")) {
      return { loads, caps, p95Ms: 0, errorPct: 100, queueGrowthPerSec: 0 };
    }
    const effectiveHit = offlineNodes.has("redis") ? 0 : cacheHitPct / 100;
    loads["redis"] = offlineNodes.has("redis") ? 0 : Math.round(rps * effectiveHit);
    loads["primary-db"] = Math.round(rps * (1 - effectiveHit));

    const dbRatio = loads["primary-db"] / Math.max(caps["primary-db"], 1);
    const svcRatio = loads["link-svc"] / Math.max(caps["link-svc"], 1);
    const gwRatio = loads["gateway"] / Math.max(caps["gateway"], 1);

    if (offlineNodes.has("primary-db")) {
      errorPct = Math.round((1 - effectiveHit) * 100);
    } else if (dbRatio > 1) {
      errorPct = Math.min(95, Math.round(((dbRatio - 1) / dbRatio) * (1 - effectiveHit) * 100));
    }
    if (svcRatio > 1) errorPct = Math.max(errorPct, Math.round(((svcRatio - 1) / svcRatio) * 100));
    if (gwRatio > 1) errorPct = Math.max(errorPct, Math.round(((gwRatio - 1) / gwRatio) * 100));

    const dbLatency = offlineNodes.has("primary-db")
      ? 240
      : 36 * (1 + Math.max(0, dbRatio - 0.55) * 4.5);
    p95Ms = Math.round(18 + (1 - effectiveHit) * dbLatency + Math.max(0, svcRatio - 0.7) * 90);
  } else if (preset.id === "order-pipeline") {
    loads["checkout"] = rps;
    loads["order-api"] = rps;
    if (offlineNodes.has("order-api")) {
      return { loads, caps, p95Ms: 0, errorPct: 100, queueGrowthPerSec: 0 };
    }
    loads["queue"] = rps;
    if (offlineNodes.has("queue")) {
      return { loads, caps, p95Ms: 0, errorPct: 100, queueGrowthPerSec: 0 };
    }
    const workerCap = offlineNodes.has("workers") ? 0 : caps["workers"];
    const processed = Math.min(rps, workerCap);
    loads["workers"] = processed;
    loads["orders-db"] = processed;
    loads["notify"] = processed;

    queueGrowthPerSec = rps - workerCap;
    const apiRatio = rps / caps["order-api"];
    if (apiRatio > 1) {
      errorPct = Math.round(((apiRatio - 1) / apiRatio) * 100);
    }
    if (offlineNodes.has("orders-db") && processed > 0) {
      errorPct = Math.max(errorPct, 65);
    }
    p95Ms = Math.round(
      26 +
        Math.max(0, apiRatio - 0.6) * 110 +
        (queueGrowthPerSec > 0 ? Math.min(480, queueGrowthPerSec * 0.9) : 0)
    );
  } else {
    loads["app"] = rps;
    loads["pay-svc"] = rps;
    if (offlineNodes.has("pay-svc")) {
      return { loads, caps, p95Ms: 0, errorPct: 100, queueGrowthPerSec: 0 };
    }
    loads["pay-db"] = rps;
    loads["psp"] = rps;
    const pspUp = !offlineNodes.has("psp");
    const dbUp = !offlineNodes.has("pay-db");
    loads["ord-svc"] = pspUp && dbUp ? rps : 0;

    if (!pspUp || !dbUp) {
      errorPct = 100;
    } else {
      const pspRatio = rps / caps["psp"];
      const svcRatio = rps / caps["pay-svc"];
      const maxRatio = Math.max(pspRatio, svcRatio);
      if (maxRatio > 1) {
        errorPct = Math.min(95, Math.round(((maxRatio - 1) / maxRatio) * 100));
      }
      if (offlineNodes.has("ord-svc")) {
        errorPct = Math.max(errorPct, 35);
      }
      p95Ms = Math.round(92 + Math.max(0, maxRatio - 0.6) * 220);
    }
  }

  return { loads, caps, p95Ms, errorPct, queueGrowthPerSec };
}

function getNextEdgeHops(
  presetId: SimPreset["id"],
  edgeId: string,
  cacheHitPct: number,
  offlineNodes: Set<string>
): { edgeId: string; tone: PacketTone }[] {
  if (presetId === "url-shortener") {
    if (edgeId === "e-c-gw") {
      return offlineNodes.has("gateway")
        ? []
        : [{ edgeId: "e-gw-svc", tone: "cobalt" }];
    }
    if (edgeId === "e-gw-svc") {
      if (offlineNodes.has("link-svc")) return [];
      const hitChance = offlineNodes.has("redis") ? 0 : cacheHitPct / 100;
      if (Math.random() < hitChance) {
        return [{ edgeId: "e-svc-redis", tone: "hit" }];
      }
      return [
        {
          edgeId: "e-svc-db",
          tone: offlineNodes.has("primary-db") ? "error" : "amber",
        },
      ];
    }
    return [];
  }

  if (presetId === "order-pipeline") {
    if (edgeId === "e-co-api") {
      return offlineNodes.has("order-api")
        ? []
        : [{ edgeId: "e-api-q", tone: "cobalt" }];
    }
    if (edgeId === "e-api-q") {
      if (offlineNodes.has("queue") || offlineNodes.has("workers")) return [];
      return [{ edgeId: "e-q-w", tone: "cobalt" }];
    }
    if (edgeId === "e-q-w") {
      if (offlineNodes.has("workers")) return [];
      return [
        {
          edgeId: "e-w-db",
          tone: offlineNodes.has("orders-db") ? "error" : "cobalt",
        },
        {
          edgeId: "e-w-mail",
          tone: offlineNodes.has("notify") ? "amber" : "hit",
        },
      ];
    }
    return [];
  }

  if (edgeId === "e-app-pay") {
    if (offlineNodes.has("pay-svc")) return [];
    return [
      {
        edgeId: "e-pay-db",
        tone: offlineNodes.has("pay-db") ? "error" : "cobalt",
      },
      {
        edgeId: "e-pay-psp",
        tone: offlineNodes.has("psp") ? "error" : "cobalt",
      },
    ];
  }
  if (edgeId === "e-pay-psp") {
    if (offlineNodes.has("psp")) return [];
    return [{ edgeId: "e-psp-pay", tone: "hit" }];
  }
  if (edgeId === "e-psp-pay") {
    if (offlineNodes.has("pay-svc")) return [];
    return [
      {
        edgeId: "e-pay-ord",
        tone: offlineNodes.has("ord-svc") ? "error" : "hit",
      },
      { edgeId: "e-pay-app", tone: "cobalt" },
    ];
  }
  return [];
}

function getEntryEdgeId(presetId: SimPreset["id"]): string {
  if (presetId === "url-shortener") return "e-c-gw";
  if (presetId === "order-pipeline") return "e-co-api";
  return "e-app-pay";
}

function convertPresetToWhiteboardElements(preset: SimPreset): WhiteboardElement[] {
  const shapes: WhiteboardElement[] = preset.nodes.map((n) => ({
    id: n.id,
    type: n.kind === "cache" || n.kind === "queue" ? "ellipse" : "rectangle",
    x: n.x,
    y: n.y,
    width: n.width,
    height: n.height,
    label: n.label,
    fill:
      n.kind === "cache" || n.kind === "queue"
        ? "cobalt-tint"
        : n.kind === "database"
          ? "paper"
          : "sheet",
    dashed: n.kind === "external",
    stroke: n.kind === "cache" || n.kind === "queue" ? "cobalt" : "ink",
  }));

  const arrows: WhiteboardElement[] = preset.edges.map((e) => {
    const fromNode = preset.nodes.find((n) => n.id === e.from);
    const toNode = preset.nodes.find((n) => n.id === e.to);
    return {
      id: e.id,
      type: "arrow",
      start: {
        x: fromNode ? fromNode.x + fromNode.width / 2 : 0,
        y: fromNode ? fromNode.y + fromNode.height / 2 : 0,
      },
      end: {
        x: toNode ? toNode.x + toNode.width / 2 : 100,
        y: toNode ? toNode.y + toNode.height / 2 : 100,
      },
      startBinding: { elementId: e.from, rx: 0.5, ry: 0.5 },
      endBinding: { elementId: e.to, rx: 0.5, ry: 0.5 },
      label: e.label,
      stroke: e.kind === "primary" ? "cobalt" : "ink",
    };
  });

  return [...shapes, ...arrows];
}

export function SystemsLabClient() {
  const router = useRouter();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const uid = useId().replace(/:/g, "");

  const [presetId, setPresetId] = useState<SimPreset["id"]>("url-shortener");
  const preset = useMemo(
    () => SYSTEM_PRESETS.find((p) => p.id === presetId) ?? SYSTEM_PRESETS[0],
    [presetId]
  );

  const [isPlaying, setIsPlaying] = useState(true);
  const [rps, setRps] = useState(preset.defaultRps);
  const [cacheHitPct, setCacheHitPct] = useState(preset.defaultCacheHitPct);
  const [workers, setWorkers] = useState(preset.defaultWorkers);
  const [offlineNodes, setOfflineNodes] = useState<Set<string>>(() => new Set());
  const [queueDepth, setQueueDepth] = useState(0);
  const [packets, setPackets] = useState<LivePacket[]>([]);
  const [ripples, setRipples] = useState<NodeRipple[]>([]);

  const pathRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const packetsRef = useRef<LivePacket[]>([]);
  const ripplesRef = useRef<NodeRipple[]>([]);
  const nextIdRef = useRef(1);
  const spawnCarryRef = useRef(0);
  const stateRef = useRef({
    preset,
    isPlaying,
    rps,
    cacheHitPct,
    workers,
    offlineNodes,
  });

  useEffect(() => {
    stateRef.current = {
      preset,
      isPlaying,
      rps,
      cacheHitPct,
      workers,
      offlineNodes,
    };
  }, [preset, isPlaying, rps, cacheHitPct, workers, offlineNodes]);

  const metrics = useMemo(
    () => computeNodeLoads(preset, rps, cacheHitPct, workers, offlineNodes),
    [preset, rps, cacheHitPct, workers, offlineNodes]
  );

  const spawnPacketOnEdge = useCallback((edgeId: string, tone: PacketTone) => {
    const pathEl = pathRefs.current.get(edgeId);
    const pt = pathEl ? pathEl.getPointAtLength(0) : { x: 0, y: 0 };
    const pkt: LivePacket = {
      id: nextIdRef.current++,
      edgeId,
      progress: 0,
      speed: 0.72 + Math.random() * 0.28,
      tone,
      x: pt.x,
      y: pt.y,
    };
    packetsRef.current.push(pkt);
  }, []);

  const handleSelectPreset = useCallback((next: SimPreset) => {
    setPresetId(next.id);
    setRps(next.defaultRps);
    setCacheHitPct(next.defaultCacheHitPct);
    setWorkers(next.defaultWorkers);
    setOfflineNodes(new Set());
    setQueueDepth(0);
    packetsRef.current = [];
    ripplesRef.current = [];
    setPackets([]);
    setRipples([]);
  }, []);

  const handleToggleNode = useCallback((node: SimNode) => {
    if (node.canFail === false) return;
    setOfflineNodes((prev) => {
      const next = new Set(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });
  }, []);

  const handleBurst = useCallback(() => {
    const entry = getEntryEdgeId(stateRef.current.preset.id);
    for (let i = 0; i < 8; i++) {
      window.setTimeout(() => {
        spawnPacketOnEdge(entry, "cobalt");
      }, i * 55);
    }
  }, [spawnPacketOnEdge]);

  const handleReset = useCallback(() => {
    setRps(preset.defaultRps);
    setCacheHitPct(preset.defaultCacheHitPct);
    setWorkers(preset.defaultWorkers);
    setOfflineNodes(new Set());
    setQueueDepth(0);
  }, [preset]);

  const handleOpenInWhiteboard = useCallback(() => {
    const elements = convertPresetToWhiteboardElements(preset);
    const created = createBoard({
      title: preset.name,
      elements,
      steps: [],
    });
    router.push(`/editor/${created.id}`);
  }, [preset, router]);

  useEffect(() => {
    if (prefersReducedMotion) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const cur = stateRef.current;

      if (cur.isPlaying) {
        const ratePerSec = Math.max(0.8, Math.min(12, cur.rps / 65));
        spawnCarryRef.current += dt * ratePerSec;
        while (spawnCarryRef.current >= 1 && packetsRef.current.length < 72) {
          spawnCarryRef.current -= 1;
          spawnPacketOnEdge(getEntryEdgeId(cur.preset.id), "cobalt");
        }

        if (cur.preset.id === "order-pipeline") {
          const cap = cur.offlineNodes.has("workers")
            ? 0
            : 140 * cur.workers;
          const delta = ((cur.rps - cap) / 350) * dt * 28;
          setQueueDepth((q) => Math.max(0, Math.min(100, q + delta)));
        }

        const nextPackets: LivePacket[] = [];
        for (const pkt of packetsRef.current) {
          const nextProgress = pkt.progress + pkt.speed * dt;
          if (nextProgress >= 1) {
            const edge = cur.preset.edges.find((e) => e.id === pkt.edgeId);
            if (edge) {
              const targetOffline = cur.offlineNodes.has(edge.to);
              ripplesRef.current.push({
                id: nextIdRef.current++,
                nodeId: edge.to,
                tone: targetOffline ? "error" : pkt.tone,
                progress: 0,
              });
              const hops = getNextEdgeHops(
                cur.preset.id,
                edge.id,
                cur.cacheHitPct,
                cur.offlineNodes
              );
              for (const hop of hops) {
                if (nextPackets.length < 80) {
                  const pEl = pathRefs.current.get(hop.edgeId);
                  const pt = pEl ? pEl.getPointAtLength(0) : { x: 0, y: 0 };
                  nextPackets.push({
                    id: nextIdRef.current++,
                    edgeId: hop.edgeId,
                    progress: 0,
                    speed: 0.78 + Math.random() * 0.25,
                    tone: hop.tone,
                    x: pt.x,
                    y: pt.y,
                  });
                }
              }
            }
          } else {
            const pathEl = pathRefs.current.get(pkt.edgeId);
            if (pathEl) {
              const len = pathEl.getTotalLength();
              const pt = pathEl.getPointAtLength(nextProgress * len);
              nextPackets.push({
                ...pkt,
                progress: nextProgress,
                x: pt.x,
                y: pt.y,
              });
            }
          }
        }
        packetsRef.current = nextPackets;

        ripplesRef.current = ripplesRef.current
          .map((r) => ({ ...r, progress: r.progress + dt * 2.2 }))
          .filter((r) => r.progress < 1);

        setPackets([...packetsRef.current]);
        setRipples([...ripplesRef.current]);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [prefersReducedMotion, spawnPacketOnEdge]);

  const systemHealth =
    metrics.errorPct >= 25
      ? { label: "Degraded", cls: "text-[#DC2626]" }
      : metrics.errorPct > 0 || metrics.p95Ms > 180
        ? { label: "Under load", cls: "text-[#D97706]" }
        : { label: "Healthy", cls: "text-[#0F766E]" };

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-rule bg-paper/95">
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cobalt"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
                <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.5" fill="#EEF3FF" />
                <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
              </svg>
              <span className="font-display text-[17px] font-semibold tracking-[-0.02em]">
                System Sketch
              </span>
            </Link>

            <span aria-hidden="true" className="hidden h-4 w-px bg-rule-strong sm:inline-block" />
            <span className="hidden font-mono text-[11px] tracking-[0.08em] text-cobalt uppercase sm:inline">
              Interactive System Design Lab
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/practice"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt"
            >
              Practice
            </Link>
            <Link
              href="/boards"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
            >
              My Boards
            </Link>
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pt-6 pb-[max(3.5rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
              Live traffic &amp; fault simulator
            </p>
            <h1 className="mt-2 font-display text-[1.95rem] leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-[2.5rem]">
              Watch requests move through the system.
            </h1>
            <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ink-muted sm:text-[15px]">
              {preset.tagline}
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="System architecture presets"
          >
            {SYSTEM_PRESETS.map((p) => {
              const active = p.id === preset.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectPreset(p)}
                  className={`inline-flex min-h-[38px] cursor-pointer items-center rounded-sm border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                    active
                      ? "border-cobalt bg-cobalt-tint text-cobalt"
                      : "border-rule-strong bg-sheet text-ink-muted hover:border-ink hover:text-ink"
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>

        <section className="mt-6 overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.04),0_14px_34px_-22px_rgba(27,26,23,0.14)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper/85 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((v) => !v)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm bg-ink px-3.5 text-xs font-medium text-sheet transition-colors hover:bg-cobalt"
              >
                <span>{isPlaying ? "Pause flow" : "Resume flow"}</span>
              </button>

              <button
                type="button"
                onClick={handleBurst}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border border-cobalt/40 bg-cobalt-tint px-3 text-xs font-medium text-cobalt transition-colors hover:bg-cobalt hover:text-white"
              >
                <span>Send burst</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-9 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink-muted hover:border-ink hover:text-ink"
              >
                Reset
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="hidden font-mono text-[10.5px] text-ink-subtle md:inline">
                Click any service node to toggle an outage
              </span>
              <button
                type="button"
                onClick={handleOpenInWhiteboard}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
              >
                <span>Open in whiteboard</span>
                <span aria-hidden="true" className="font-mono text-[11px]">
                  →
                </span>
              </button>
            </div>
          </div>

          <div className="relative w-full overflow-x-auto bg-sheet">
            <svg
              viewBox="0 0 860 432"
              className="block h-auto w-full min-w-[640px] select-none"
              role="img"
              aria-label={`Interactive system diagram: ${preset.name}`}
            >
              <defs>
                <pattern
                  id={`sys-minor-${uid}`}
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="#1B1A17"
                    strokeOpacity="0.05"
                    strokeWidth="0.75"
                  />
                </pattern>
                <pattern
                  id={`sys-major-${uid}`}
                  width="96"
                  height="96"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="96" height="96" fill={`url(#sys-minor-${uid})`} />
                  <path
                    d="M 96 0 L 0 0 0 96"
                    fill="none"
                    stroke="#1B1A17"
                    strokeOpacity="0.085"
                    strokeWidth="0.9"
                  />
                </pattern>
                <marker
                  id={`sys-arrow-${uid}`}
                  viewBox="0 0 10 10"
                  refX="8.2"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path
                    d="M 1.5 1.8 L 8.5 5 L 1.5 8.2"
                    fill="none"
                    stroke="#8E877A"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </marker>
              </defs>

              <rect x="0" y="0" width="860" height="432" fill="#FCFBF8" />
              <rect x="0" y="0" width="860" height="432" fill={`url(#sys-major-${uid})`} />

              <g>
                {preset.edges.map((edge) => (
                  <g key={edge.id}>
                    <path
                      ref={(el) => {
                        if (el) pathRefs.current.set(edge.id, el);
                        else pathRefs.current.delete(edge.id);
                      }}
                      d={edge.path}
                      fill="none"
                      stroke={
                        edge.kind === "cache-hit"
                          ? "#0F766E"
                          : edge.kind === "cache-miss"
                            ? "#D97706"
                            : "#ABA395"
                      }
                      strokeOpacity={edge.kind === "primary" ? 0.85 : 0.7}
                      strokeWidth="1.65"
                      strokeDasharray={edge.kind === "async" ? "5 4" : undefined}
                      markerEnd={`url(#sys-arrow-${uid})`}
                    />
                    <text
                      x={edge.labelX}
                      y={edge.labelY}
                      textAnchor="middle"
                      fill="#555148"
                      fontSize="10"
                      className="font-mono"
                    >
                      {edge.label}
                    </text>
                  </g>
                ))}
              </g>

              {!prefersReducedMotion && (
                <g aria-hidden="true">
                  {packets.map((p) => {
                    const color = toneColor(p.tone);
                    return (
                      <g key={p.id} transform={`translate(${p.x}, ${p.y})`}>
                        <circle r="8.5" fill={color} fillOpacity="0.18" />
                        <circle r="4" fill={color} />
                        <circle r="1.4" fill="#FFFFFF" />
                      </g>
                    );
                  })}
                </g>
              )}

              <g>
                {preset.nodes.map((node) => {
                  const isOffline = offlineNodes.has(node.id);
                  const load = metrics.loads[node.id] ?? 0;
                  const cap = metrics.caps[node.id] ?? node.capacityRps;
                  const ratio = isOffline ? 1 : Math.min(1.25, load / Math.max(cap, 1));
                  const barPct =
                    node.kind === "queue"
                      ? Math.round(queueDepth)
                      : Math.min(100, Math.round(ratio * 100));

                  const statusColor = isOffline
                    ? "#DC2626"
                    : barPct >= 95
                      ? "#DC2626"
                      : barPct >= 70
                        ? "#D97706"
                        : node.kind === "cache"
                          ? "#0F766E"
                          : "#1B4DFF";

                  const nodeRipples = ripples.filter((r) => r.nodeId === node.id);
                  const clickable = node.canFail !== false;

                  return (
                    <g
                      key={node.id}
                      onClick={() => handleToggleNode(node)}
                      role={clickable ? "button" : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      aria-label={
                        clickable
                          ? `${node.label}: ${isOffline ? "offline" : "healthy"}. Click to toggle outage.`
                          : node.label
                      }
                      onKeyDown={(e) => {
                        if (clickable && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          handleToggleNode(node);
                        }
                      }}
                      className={clickable ? "cursor-pointer outline-none" : undefined}
                    >
                      {!prefersReducedMotion &&
                        nodeRipples.map((r) => (
                          <rect
                            key={r.id}
                            x={node.x - r.progress * 8}
                            y={node.y - r.progress * 8}
                            width={node.width + r.progress * 16}
                            height={node.height + r.progress * 16}
                            rx="7"
                            fill="none"
                            stroke={toneColor(r.tone)}
                            strokeOpacity={(1 - r.progress) * 0.45}
                            strokeWidth="2"
                            pointerEvents="none"
                          />
                        ))}

                      <rect
                        x={node.x}
                        y={node.y}
                        width={node.width}
                        height={node.height}
                        rx="5"
                        fill={
                          isOffline
                            ? "#FEF2F2"
                            : barPct >= 95
                              ? "#FFFBEB"
                              : "#FCFBF8"
                        }
                        stroke={isOffline ? "#DC2626" : statusColor}
                        strokeWidth={isOffline ? 2 : 1.5}
                        strokeDasharray={node.kind === "external" ? "5 3" : undefined}
                      />

                      <line
                        x1={node.x}
                        y1={node.y + 22}
                        x2={node.x + node.width}
                        y2={node.y + 22}
                        stroke="#E2DCD0"
                        strokeWidth="0.9"
                      />

                      <text
                        x={node.x + 10}
                        y={node.y + 14.5}
                        fill={statusColor}
                        fontSize="9"
                        letterSpacing="0.08em"
                        className="font-mono"
                      >
                        {isOffline
                          ? "OFFLINE"
                          : node.id === "workers"
                            ? `${workers} WORKERS`
                            : node.role}
                      </text>

                      <circle
                        cx={node.x + node.width - 11}
                        cy={node.y + 11}
                        r="3"
                        fill={statusColor}
                      />

                      <text
                        x={node.x + node.width / 2}
                        y={node.y + 44}
                        textAnchor="middle"
                        fill="#1B1A17"
                        fontSize="13.5"
                        fontWeight="600"
                        className="font-sans"
                      >
                        {node.label}
                      </text>

                      <text
                        x={node.x + node.width / 2}
                        y={node.y + 59}
                        textAnchor="middle"
                        fill="#555148"
                        fontSize="9.5"
                        className="font-mono"
                      >
                        {isOffline
                          ? "Click to restore"
                          : node.kind === "queue"
                            ? `Queue ${barPct}%`
                            : `${load} / ${cap} rps`}
                      </text>

                      <rect
                        x={node.x + 10}
                        y={node.y + node.height - 8}
                        width={node.width - 20}
                        height="3.5"
                        rx="2"
                        fill="#E8E3D9"
                      />
                      <rect
                        x={node.x + 10}
                        y={node.y + node.height - 8}
                        width={((node.width - 20) * Math.min(100, barPct)) / 100}
                        height="3.5"
                        rx="2"
                        fill={statusColor}
                      />
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          <div className="grid grid-cols-1 gap-5 border-t border-rule bg-paper/80 px-4 py-4 sm:px-5 lg:grid-cols-12 lg:items-center">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
              <label className="block">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                  <span className="text-ink-muted">Incoming traffic</span>
                  <span className="font-medium text-cobalt">{rps} req/s</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={preset.maxRps}
                  step={10}
                  value={rps}
                  onChange={(e) => setRps(Number(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-cobalt"
                />
              </label>

              {preset.hasCacheControl && (
                <label className="block">
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-ink-muted">Cache hit rate</span>
                    <span className="font-medium text-[#0F766E]">
                      {offlineNodes.has("redis") ? "0% (offline)" : `${cacheHitPct}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={98}
                    step={2}
                    disabled={offlineNodes.has("redis")}
                    value={cacheHitPct}
                    onChange={(e) => setCacheHitPct(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-[#0F766E] disabled:opacity-40"
                  />
                </label>
              )}

              {preset.hasWorkerControl && (
                <label className="block">
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-ink-muted">Worker replicas</span>
                    <span className="font-medium text-cobalt">
                      {offlineNodes.has("workers") ? "0 (offline)" : `${workers}×`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    disabled={offlineNodes.has("workers")}
                    value={workers}
                    onChange={(e) => setWorkers(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-cobalt disabled:opacity-40"
                  />
                </label>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 lg:col-span-6">
              <div className="rounded-sm border border-rule bg-sheet px-3 py-2">
                <p className="font-mono text-[9.5px] text-ink-subtle uppercase">
                  Status
                </p>
                <p className={`mt-0.5 font-mono text-xs font-semibold ${systemHealth.cls}`}>
                  {systemHealth.label}
                </p>
              </div>
              <div className="rounded-sm border border-rule bg-sheet px-3 py-2">
                <p className="font-mono text-[9.5px] text-ink-subtle uppercase">
                  Incoming
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-ink">
                  {rps} req/s
                </p>
              </div>
              <div className="rounded-sm border border-rule bg-sheet px-3 py-2">
                <p className="font-mono text-[9.5px] text-ink-subtle uppercase">
                  Successful
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-ink">
                  {Math.max(0, Math.round(rps * (1 - metrics.errorPct / 100)))} req/s
                </p>
              </div>
              <div className="rounded-sm border border-rule bg-sheet px-3 py-2">
                <p className="font-mono text-[9.5px] text-ink-subtle uppercase">
                  p95 Latency
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-ink">
                  {metrics.p95Ms > 0 ? `${metrics.p95Ms} ms` : "—"}
                </p>
              </div>
              <div className="rounded-sm border border-rule bg-sheet px-3 py-2">
                <p className="font-mono text-[9.5px] text-ink-subtle uppercase">
                  Error rate
                </p>
                <p
                  className={`mt-0.5 font-mono text-xs font-semibold ${
                    metrics.errorPct > 0 ? "text-[#DC2626]" : "text-ink"
                  }`}
                >
                  {metrics.errorPct}%
                </p>
                {metrics.errorPct > 0 && (
                  <p className="mt-0.5 font-mono text-[9.5px] text-ink-subtle">
                    {rps - Math.max(0, Math.round(rps * (1 - metrics.errorPct / 100)))} failed/s
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        <p className="mt-4 font-mono text-[11px] text-ink-subtle">
          Tip: {preset.tip}
        </p>
      </main>
    </div>
  );
}
