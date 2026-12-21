"use client";

import { useEffect, useMemo, useState } from "react";
import { createId } from "@/lib/whiteboard-geometry";
import type {
  ElementFillColor,
  ElementStrokeColor,
  ElementStrokeStyle,
  WhiteboardElement,
} from "@/types/whiteboard";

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
  onClose: () => void;
  onInsertStencil: (stencil: ArchitectureStencil) => void;
}

export function ArchitectureStencilsDialog({
  open,
  onClose,
  onInsertStencil,
}: ArchitectureStencilsDialogProps) {
  const [query, setQuery] = useState("");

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STENCILS;
    return STENCILS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.label.toLowerCase().includes(q)
    );
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Insert architecture component"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-2xl">
        <div className="flex items-center justify-between border-b border-rule px-4 py-3">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">
              Architecture blocks
            </h2>
            <p className="text-[11px] text-ink-soft">
              Click any block to drop an editable component onto the board.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 cursor-pointer items-center rounded-sm border border-rule bg-paper px-2.5 text-xs text-ink-muted hover:border-ink hover:text-ink"
          >
            Close
          </button>
        </div>

        <div className="border-b border-rule px-4 py-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter components (e.g. Redis, Queue, DB)..."
            autoFocus
            className="h-8 w-full rounded-sm border border-rule-strong bg-paper px-2.5 text-xs text-ink placeholder:text-ink-soft focus:border-cobalt focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 overflow-y-auto p-4 sm:grid-cols-3">
          {filtered.map((stencil) => (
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
              <span className="text-xs font-medium text-ink">{stencil.name}</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full py-6 text-center text-xs text-ink-soft">
              No matching components.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
