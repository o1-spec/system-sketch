"use client";

import { useEffect, useMemo, useState } from "react";
import { createId } from "@/lib/whiteboard-geometry";
import type {
  ElementFillColor,
  ElementStrokeColor,
  ElementStrokeStyle,
  WhiteboardElement,
} from "@/types/whiteboard";
import {
  createPersonalStencil,
  readPersonalStencils,
  writePersonalStencils,
  type PersonalStencil,
} from "@/lib/personal-stencil-library";

export interface ArchitectureStencil {
  id: string;
  name: string;
  category: "Traffic" | "Compute" | "Data" | "Messaging" | "External";
  shape: "rectangle" | "diamond" | "ellipse";
  label: string;
  width: number;
  height: number;
  stroke: ElementStrokeColor;
  fill: ElementFillColor;
  strokeStyle?: ElementStrokeStyle;
}

export interface ArchitecturePattern {
  id: string;
  name: string;
  category: string;
  description: string;
  nodeCount: number;
  build: (centerX: number, centerY: number) => WhiteboardElement[];
}

const STENCILS: ArchitectureStencil[] = [
  {
    id: "load-balancer",
    name: "Load Balancer",
    category: "Traffic",
    shape: "rectangle",
    label: "Load Balancer\nL7 / TLS",
    width: 156,
    height: 74,
    stroke: "cobalt",
    fill: "cobalt-tint",
  },
  {
    id: "api-gateway",
    name: "API Gateway",
    category: "Traffic",
    shape: "rectangle",
    label: "API Gateway\nAuth + Rate Limit",
    width: 164,
    height: 74,
    stroke: "cobalt",
    fill: "cobalt-tint",
  },
  {
    id: "cdn-edge",
    name: "CDN / Edge",
    category: "Traffic",
    shape: "ellipse",
    label: "CDN Edge",
    width: 144,
    height: 72,
    stroke: "muted",
    fill: "paper",
  },
  {
    id: "api-service",
    name: "API Service",
    category: "Compute",
    shape: "rectangle",
    label: "API Service\nStateless",
    width: 156,
    height: 76,
    stroke: "ink",
    fill: "sheet",
  },
  {
    id: "worker-pool",
    name: "Worker Pool",
    category: "Compute",
    shape: "rectangle",
    label: "Worker Pool\nAsync Jobs",
    width: 156,
    height: 76,
    stroke: "ink",
    fill: "paper",
  },
  {
    id: "router-decision",
    name: "Decision / Router",
    category: "Compute",
    shape: "diamond",
    label: "Cache Hit?",
    width: 132,
    height: 92,
    stroke: "amber",
    fill: "amber-tint",
  },
  {
    id: "redis-cache",
    name: "Redis Cache",
    category: "Data",
    shape: "rectangle",
    label: "Redis Cache\nTTL / Hot Keys",
    width: 156,
    height: 74,
    stroke: "amber",
    fill: "amber-tint",
  },
  {
    id: "primary-db",
    name: "Primary DB",
    category: "Data",
    shape: "rectangle",
    label: "Primary DB\nPostgreSQL",
    width: 156,
    height: 76,
    stroke: "emerald",
    fill: "emerald-tint",
  },
  {
    id: "read-replica",
    name: "Read Replica",
    category: "Data",
    shape: "rectangle",
    label: "Read Replica\nAsync Repl.",
    width: 156,
    height: 76,
    stroke: "emerald",
    fill: "emerald-tint",
    strokeStyle: "dashed",
  },
  {
    id: "object-store",
    name: "Object Storage",
    category: "Data",
    shape: "rectangle",
    label: "Object Store\nS3 / Blob",
    width: 156,
    height: 74,
    stroke: "emerald",
    fill: "sheet",
  },
  {
    id: "message-queue",
    name: "Queue / Kafka",
    category: "Messaging",
    shape: "rectangle",
    label: "Durable Queue\nKafka / SQS",
    width: 160,
    height: 72,
    stroke: "cobalt",
    fill: "paper",
  },
  {
    id: "external-provider",
    name: "External Provider",
    category: "External",
    shape: "rectangle",
    label: "External API\nWebhooks",
    width: 158,
    height: 74,
    stroke: "coral",
    fill: "coral-tint",
    strokeStyle: "dashed",
  },
];

const PATTERNS: ArchitecturePattern[] = [
  {
    id: "cache-aside",
    name: "Cache-Aside + Singleflight",
    category: "Caching",
    description:
      "Read cache first, coalesce concurrent hot-key misses, and refill Redis from Primary DB.",
    nodeCount: 4,
    build: (cx, cy) => {
      const ox = Math.round(cx - 250);
      const oy = Math.round(cy - 115);
      const frameId = createId("frame");
      const svcId = createId("rect");
      const redisId = createId("rect");
      const coalId = createId("rect");
      const dbId = createId("rect");
      return [
        {
          id: frameId,
          type: "frame",
          x: ox,
          y: oy,
          width: 500,
          height: 230,
          name: "Cache-Aside Pattern",
          stroke: "cobalt",
          strokeStyle: "dashed",
        },
        {
          id: svcId,
          type: "rectangle",
          x: ox + 22,
          y: oy + 76,
          width: 138,
          height: 72,
          label: "API Service\nRead Path",
          stroke: "ink",
          fill: "sheet",
        },
        {
          id: redisId,
          type: "rectangle",
          x: ox + 324,
          y: oy + 26,
          width: 152,
          height: 68,
          label: "Redis Cache\nFast Hit",
          stroke: "emerald",
          fill: "emerald-tint",
        },
        {
          id: coalId,
          type: "rectangle",
          x: ox + 178,
          y: oy + 144,
          width: 132,
          height: 66,
          label: "Singleflight\nCoalescer",
          stroke: "cobalt",
          fill: "cobalt-tint",
        },
        {
          id: dbId,
          type: "rectangle",
          x: ox + 324,
          y: oy + 140,
          width: 152,
          height: 70,
          label: "Primary DB\n1 Read / Miss",
          stroke: "amber",
          fill: "amber-tint",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 160, y: oy + 96 },
          end: { x: ox + 324, y: oy + 60 },
          startBinding: { elementId: svcId, rx: 1, ry: 0.3 },
          endBinding: { elementId: redisId, rx: 0, ry: 0.5 },
          label: "GET key",
          stroke: "emerald",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 160, y: oy + 132 },
          end: { x: ox + 178, y: oy + 174 },
          startBinding: { elementId: svcId, rx: 1, ry: 0.75 },
          endBinding: { elementId: coalId, rx: 0, ry: 0.5 },
          label: "Miss",
          stroke: "amber",
          dashed: true,
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 310, y: oy + 176 },
          end: { x: ox + 324, y: oy + 176 },
          startBinding: { elementId: coalId, rx: 1, ry: 0.5 },
          endBinding: { elementId: dbId, rx: 0, ry: 0.5 },
          stroke: "amber",
        },
      ];
    },
  },
  {
    id: "transactional-outbox",
    name: "Transactional Outbox",
    category: "Reliability",
    description:
      "Write domain state and outbox event in one DB transaction, then relay asynchronously to the broker.",
    nodeCount: 4,
    build: (cx, cy) => {
      const ox = Math.round(cx - 280);
      const oy = Math.round(cy - 80);
      const frameId = createId("frame");
      const svcId = createId("rect");
      const dbId = createId("rect");
      const relayId = createId("rect");
      const busId = createId("rect");
      return [
        {
          id: frameId,
          type: "frame",
          x: ox,
          y: oy,
          width: 560,
          height: 162,
          name: "Transactional Outbox",
          stroke: "emerald",
          strokeStyle: "dashed",
        },
        {
          id: svcId,
          type: "rectangle",
          x: ox + 18,
          y: oy + 46,
          width: 118,
          height: 70,
          label: "Service\nAtomic Tx",
          stroke: "ink",
          fill: "sheet",
        },
        {
          id: dbId,
          type: "rectangle",
          x: ox + 162,
          y: oy + 46,
          width: 126,
          height: 70,
          label: "DB + Outbox\nSame Tx",
          stroke: "emerald",
          fill: "emerald-tint",
        },
        {
          id: relayId,
          type: "rectangle",
          x: ox + 314,
          y: oy + 46,
          width: 106,
          height: 70,
          label: "Outbox\nRelay",
          stroke: "cobalt",
          fill: "cobalt-tint",
        },
        {
          id: busId,
          type: "rectangle",
          x: ox + 444,
          y: oy + 46,
          width: 98,
          height: 70,
          label: "Event Bus\nKafka",
          stroke: "cobalt",
          fill: "paper",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 136, y: oy + 81 },
          end: { x: ox + 162, y: oy + 81 },
          startBinding: { elementId: svcId, rx: 1, ry: 0.5 },
          endBinding: { elementId: dbId, rx: 0, ry: 0.5 },
          stroke: "emerald",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 288, y: oy + 81 },
          end: { x: ox + 314, y: oy + 81 },
          startBinding: { elementId: dbId, rx: 1, ry: 0.5 },
          endBinding: { elementId: relayId, rx: 0, ry: 0.5 },
          stroke: "cobalt",
          dashed: true,
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 420, y: oy + 81 },
          end: { x: ox + 444, y: oy + 81 },
          startBinding: { elementId: relayId, rx: 1, ry: 0.5 },
          endBinding: { elementId: busId, rx: 0, ry: 0.5 },
          stroke: "cobalt",
        },
      ];
    },
  },
  {
    id: "retry-queue-dlq",
    name: "Retry Queue + DLQ",
    category: "Messaging",
    description:
      "Absorb spikes in a durable queue, retry transient failures with backoff, and isolate poison pills in a DLQ.",
    nodeCount: 4,
    build: (cx, cy) => {
      const ox = Math.round(cx - 260);
      const oy = Math.round(cy - 110);
      const frameId = createId("frame");
      const prodId = createId("rect");
      const qId = createId("rect");
      const workerId = createId("rect");
      const dlqId = createId("rect");
      return [
        {
          id: frameId,
          type: "frame",
          x: ox,
          y: oy,
          width: 520,
          height: 222,
          name: "Async Queue + DLQ",
          stroke: "cobalt",
          strokeStyle: "dashed",
        },
        {
          id: prodId,
          type: "rectangle",
          x: ox + 20,
          y: oy + 34,
          width: 126,
          height: 68,
          label: "Producer API\n202 Accepted",
          stroke: "ink",
          fill: "sheet",
        },
        {
          id: qId,
          type: "rectangle",
          x: ox + 194,
          y: oy + 34,
          width: 132,
          height: 68,
          label: "Durable Queue\nBackoff Retry",
          stroke: "cobalt",
          fill: "cobalt-tint",
        },
        {
          id: workerId,
          type: "rectangle",
          x: ox + 374,
          y: oy + 34,
          width: 126,
          height: 68,
          label: "Worker Pool\nIdempotent",
          stroke: "ink",
          fill: "paper",
        },
        {
          id: dlqId,
          type: "rectangle",
          x: ox + 356,
          y: oy + 140,
          width: 144,
          height: 62,
          label: "Dead-Letter Queue\nAfter 3 retries",
          stroke: "coral",
          fill: "coral-tint",
          dashed: true,
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 146, y: oy + 68 },
          end: { x: ox + 194, y: oy + 68 },
          startBinding: { elementId: prodId, rx: 1, ry: 0.5 },
          endBinding: { elementId: qId, rx: 0, ry: 0.5 },
          label: "Enqueue",
          stroke: "cobalt",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 326, y: oy + 68 },
          end: { x: ox + 374, y: oy + 68 },
          startBinding: { elementId: qId, rx: 1, ry: 0.5 },
          endBinding: { elementId: workerId, rx: 0, ry: 0.5 },
          label: "Consume",
          stroke: "cobalt",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 437, y: oy + 102 },
          end: { x: ox + 437, y: oy + 140 },
          startBinding: { elementId: workerId, rx: 0.5, ry: 1 },
          endBinding: { elementId: dlqId, rx: 0.5, ry: 0 },
          label: "Poison pill",
          stroke: "coral",
          dashed: true,
        },
      ];
    },
  },
  {
    id: "primary-replica",
    name: "Primary + Read Replica",
    category: "Data",
    description:
      "Split writes to Primary DB and fan out heavy read queries to an async Read Replica.",
    nodeCount: 3,
    build: (cx, cy) => {
      const ox = Math.round(cx - 230);
      const oy = Math.round(cy - 110);
      const frameId = createId("frame");
      const routerId = createId("rect");
      const primaryId = createId("rect");
      const replicaId = createId("rect");
      return [
        {
          id: frameId,
          type: "frame",
          x: ox,
          y: oy,
          width: 460,
          height: 218,
          name: "Read / Write Split",
          stroke: "emerald",
          strokeStyle: "dashed",
        },
        {
          id: routerId,
          type: "rectangle",
          x: ox + 22,
          y: oy + 76,
          width: 146,
          height: 70,
          label: "Data Access Layer\nRW Router",
          stroke: "cobalt",
          fill: "cobalt-tint",
        },
        {
          id: primaryId,
          type: "rectangle",
          x: ox + 276,
          y: oy + 26,
          width: 162,
          height: 68,
          label: "Primary DB\nWrites + Strong Reads",
          stroke: "emerald",
          fill: "emerald-tint",
        },
        {
          id: replicaId,
          type: "rectangle",
          x: ox + 276,
          y: oy + 128,
          width: 162,
          height: 68,
          label: "Read Replica\nEventual Reads",
          stroke: "emerald",
          fill: "sheet",
          dashed: true,
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 168, y: oy + 96 },
          end: { x: ox + 276, y: oy + 60 },
          startBinding: { elementId: routerId, rx: 1, ry: 0.3 },
          endBinding: { elementId: primaryId, rx: 0, ry: 0.5 },
          label: "Writes",
          stroke: "cobalt",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 168, y: oy + 128 },
          end: { x: ox + 276, y: oy + 162 },
          startBinding: { elementId: routerId, rx: 1, ry: 0.75 },
          endBinding: { elementId: replicaId, rx: 0, ry: 0.5 },
          label: "Reads",
          stroke: "emerald",
        },
        {
          id: createId("arrow"),
          type: "arrow",
          start: { x: ox + 357, y: oy + 94 },
          end: { x: ox + 357, y: oy + 128 },
          startBinding: { elementId: primaryId, rx: 0.5, ry: 1 },
          endBinding: { elementId: replicaId, rx: 0.5, ry: 0 },
          label: "WAL sync",
          stroke: "amber",
          dashed: true,
        },
      ];
    },
  },
];

export function buildStencilElement(
  stencil: ArchitectureStencil,
  centerX: number,
  centerY: number
): WhiteboardElement {
  const x = Math.round(centerX - stencil.width / 2);
  const y = Math.round(centerY - stencil.height / 2);
  if (stencil.shape === "diamond") {
    return {
      id: createId("diamond"),
      type: "diamond",
      x,
      y,
      width: stencil.width,
      height: stencil.height,
      label: stencil.label,
      stroke: stencil.stroke,
      fill: stencil.fill,
      strokeStyle: stencil.strokeStyle,
    };
  }
  if (stencil.shape === "ellipse") {
    return {
      id: createId("ellipse"),
      type: "ellipse",
      x,
      y,
      width: stencil.width,
      height: stencil.height,
      label: stencil.label,
      stroke: stencil.stroke,
      fill: stencil.fill,
      strokeStyle: stencil.strokeStyle,
    };
  }
  return {
    id: createId("rect"),
    type: "rectangle",
    x,
    y,
    width: stencil.width,
    height: stencil.height,
    label: stencil.label,
    stroke: stencil.stroke,
    fill: stencil.fill,
    strokeStyle: stencil.strokeStyle,
    dashed: stencil.strokeStyle === "dashed",
  };
}

interface ArchitectureStencilsDialogProps {
  open: boolean;
  pinned: boolean;
  onClose: () => void;
  onPinnedChange: (pinned: boolean) => void;
  onInsertStencil: (stencil: ArchitectureStencil) => void;
  onInsertPattern: (pattern: ArchitecturePattern) => void;
  onInsertPersonalStencil: (stencil: PersonalStencil) => void;
  selectedElements: WhiteboardElement[];
}

export function ArchitectureStencilsDialog({
  open,
  pinned,
  onClose,
  onPinnedChange,
  onInsertStencil,
  onInsertPattern,
  onInsertPersonalStencil,
  selectedElements,
}: ArchitectureStencilsDialogProps) {
  const [tab, setTab] = useState<"blocks" | "patterns" | "personal">("blocks");
  const [query, setQuery] = useState("");
  const [personalStencils, setPersonalStencils] = useState<PersonalStencil[]>([]);
  const [personalName, setPersonalName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    // Personal library data is browser-local and only exists after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setPersonalStencils(readPersonalStencils());
  }, [open]);

  const handleSaveSelection = () => {
    const stencil = createPersonalStencil(personalName, selectedElements);
    if (!stencil) return;
    const next = [stencil, ...personalStencils].slice(0, 100);
    if (!writePersonalStencils(next)) {
      setSaveError("Could not save this block in browser storage.");
      return;
    }
    setPersonalStencils(next);
    setPersonalName("");
    setSaveError(null);
  };

  const handleRemovePersonalStencil = (id: string) => {
    const next = personalStencils.filter((stencil) => stencil.id !== id);
    if (writePersonalStencils(next)) setPersonalStencils(next);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const filteredStencils = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STENCILS;
    return STENCILS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.label.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredPatterns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PATTERNS;
    return PATTERNS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [query]);

  if (!open) return null;

  return (
    <div
      className={pinned
        ? "fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-[1px] md:pointer-events-none md:relative md:inset-auto md:h-full md:w-[320px] md:shrink-0 md:items-stretch md:justify-start md:bg-transparent md:p-0 md:backdrop-blur-none"
        : "fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-[1px]"}
      role="dialog"
      aria-modal={pinned ? undefined : true}
      aria-label="Insert architecture block or pattern"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={pinned
        ? "pointer-events-auto flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-2xl md:mt-0 md:h-full md:max-h-none md:w-full md:max-w-none md:rounded-none md:border-y-0 md:border-r-0"
        : "flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-2xl"}>
        <div className="flex items-center justify-between border-b border-rule px-4 py-3">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">
              Architecture library
            </h2>
            <p className="text-[11px] text-ink-soft">
              Insert a single component or a reusable multi-node pattern.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onPinnedChange(!pinned)}
            aria-pressed={pinned}
            title={pinned ? "Unpin library panel" : "Pin library panel"}
            className="hidden h-7 cursor-pointer items-center rounded-sm border border-rule bg-paper px-2 text-[11px] text-ink-muted hover:border-cobalt hover:text-cobalt md:inline-flex"
          >
            {pinned ? "Unpin" : "Pin panel"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 cursor-pointer items-center rounded-sm border border-rule bg-paper px-2.5 text-xs text-ink-muted hover:border-ink hover:text-ink"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2">
          <div className="flex items-center gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "blocks"}
              onClick={() => setTab("blocks")}
              className={`cursor-pointer rounded-sm px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                tab === "blocks"
                  ? "bg-cobalt text-white"
                  : "border border-rule bg-paper text-ink-muted hover:text-ink"
              }`}
            >
              Blocks ({STENCILS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "personal"}
              onClick={() => setTab("personal")}
              className={`cursor-pointer rounded-sm px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                tab === "personal"
                  ? "bg-cobalt text-white"
                  : "border border-rule bg-paper text-ink-muted hover:text-ink"
              }`}
            >
              Personal ({personalStencils.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "patterns"}
              onClick={() => setTab("patterns")}
              className={`cursor-pointer rounded-sm px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                tab === "patterns"
                  ? "bg-cobalt text-white"
                  : "border border-rule bg-paper text-ink-muted hover:text-ink"
              }`}
            >
              Patterns ({PATTERNS.length})
            </button>
          </div>

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === "blocks"
                ? "Filter blocks (Redis, Queue, DB)…"
                : tab === "patterns"
                  ? "Filter patterns (Outbox, DLQ, Cache)…"
                  : "Search personal blocks…"
            }
            autoFocus
            className="h-8 min-w-[180px] flex-1 rounded-sm border border-rule-strong bg-paper px-2.5 text-xs text-ink placeholder:text-ink-soft focus:border-cobalt focus:outline-none"
          />
        </div>

        {tab === "blocks" ? (
          <div className="grid grid-cols-2 gap-2 overflow-y-auto p-4 sm:grid-cols-3">
            {filteredStencils.map((stencil) => (
              <button
                key={stencil.id}
                type="button"
                onClick={() => {
                  onInsertStencil(stencil);
                  onClose();
                }}
                className="flex cursor-pointer flex-col items-start gap-1 rounded-sm border border-rule bg-paper/75 p-2.5 text-left transition-colors hover:border-cobalt hover:bg-cobalt-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <span className="font-mono text-[9.5px] uppercase tracking-wider text-ink-soft">
                  {stencil.category}
                </span>
                <span className="text-xs font-medium text-ink">
                  {stencil.name}
                </span>
              </button>
            ))}
            {filteredStencils.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-ink-soft">
                No matching blocks.
              </div>
            )}
          </div>
        ) : tab === "patterns" ? (
          <div className="grid grid-cols-1 gap-2.5 overflow-y-auto p-4 sm:grid-cols-2">
            {filteredPatterns.map((pattern) => (
              <button
                key={pattern.id}
                type="button"
                onClick={() => {
                  onInsertPattern(pattern);
                  onClose();
                }}
                className="flex cursor-pointer flex-col items-start justify-between gap-2 rounded-md border border-rule bg-paper/75 p-3 text-left transition-colors hover:border-cobalt hover:bg-cobalt-soft/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-cobalt">
                      {pattern.category}
                    </span>
                    <span className="font-mono text-[9.5px] text-ink-soft">
                      · {pattern.nodeCount} nodes
                    </span>
                  </div>
                  <div className="mt-1 font-display text-sm font-semibold text-ink">
                    {pattern.name}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {pattern.description}
                  </p>
                </div>
                <span className="font-mono text-[10px] font-medium text-cobalt">
                  Insert pattern →
                </span>
              </button>
            ))}
            {filteredPatterns.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-ink-soft">
                No matching patterns.
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
            <p className="text-xs leading-relaxed text-ink-muted">
              Personal blocks are saved in this browser and can be reused on your boards.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                value={personalName}
                onChange={(event) => setPersonalName(event.target.value)}
                maxLength={60}
                aria-label="Reusable block name"
                placeholder="Name this selection"
                className="min-w-0 flex-1 rounded-sm border border-rule-strong bg-paper px-2.5 py-2 text-xs text-ink focus:border-cobalt focus:outline-none"
              />
              <button
                type="button"
                disabled={!selectedElements.length || !personalName.trim()}
                onClick={handleSaveSelection}
                className="rounded-sm bg-cobalt px-3 text-xs font-medium text-white hover:bg-cobalt-deep disabled:cursor-not-allowed disabled:opacity-40"
              >
                Save
              </button>
            </div>
            <p className="mt-1 font-mono text-[10px] text-ink-subtle">
              {selectedElements.length ? `${selectedElements.length} selected object${selectedElements.length === 1 ? "" : "s"}` : "Select objects on the canvas first"}
            </p>
            {saveError && <p role="alert" className="mt-2 text-xs text-red-700">{saveError}</p>}
            <div className="mt-4 grid gap-2">
              {personalStencils.filter((item) => !query.trim() || item.name.toLowerCase().includes(query.trim().toLowerCase())).map((stencil) => (
                <div key={stencil.id} className="flex items-center gap-2 rounded-sm border border-rule bg-paper/75 p-2.5">
                  <button
                    type="button"
                    onClick={() => { onInsertPersonalStencil(stencil); onClose(); }}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left text-xs font-medium text-ink hover:text-cobalt"
                  >
                    {stencil.name} <span className="font-mono text-[10px] text-ink-subtle">· {stencil.elements.length} objects</span>
                  </button>
                  <button type="button" aria-label={`Remove ${stencil.name} from personal library`} onClick={() => handleRemovePersonalStencil(stencil.id)} className="cursor-pointer rounded-xs px-2 py-1 text-xs text-ink-subtle hover:bg-sheet hover:text-red-700">×</button>
                </div>
              ))}
              {personalStencils.length === 0 && <p className="py-5 text-center text-xs text-ink-subtle">Your personal library is empty.</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
