"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { motion, useReducedMotion } from "motion/react";
import { PALETTE_BY_KIND } from "@/data/editor-presets";
import type { ComponentKind, SketchNode as SketchNodeType } from "@/types/editor";
import { ComponentIcon } from "./ComponentIcon";

const HANDLE_BASE =
  "!h-2.5 !w-2.5 !rounded-full !border-[1.5px] !border-ink-subtle/75 !bg-sheet hover:!scale-125 hover:!border-cobalt hover:!bg-cobalt";

function getKindFrameClasses(kind: ComponentKind, selected: boolean): string {
  const border = selected
    ? "border-cobalt bg-cobalt-tint shadow-[0_0_0_3px_rgba(27,77,255,0.16)]"
    : "border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.05)] hover:border-ink-subtle";

  switch (kind) {
    case "client":
      return `${border} border-t-[3px] ${selected ? "border-t-cobalt" : "border-t-ink/80"}`;
    case "api-service":
      return `${border} border-l-[3px] ${selected ? "border-l-cobalt" : "border-l-ink/70"}`;
    case "database":
      return `${border} ${
        selected
          ? "shadow-[0_0_0_3px_rgba(27,77,255,0.16),0_4px_0_-1px_#EEF3FF,0_5px_0_-1px_#1B4DFF]"
          : "shadow-[0_3px_0_-1px_#FCFBF8,0_4px_0_-1px_#CBC3B4]"
      }`;
    case "queue":
      return `${border} border-x-[3px] ${selected ? "border-x-cobalt" : "border-x-ink-subtle/80"}`;
    case "worker":
      return `${border}`;
    case "external-service":
      return `${border} border-dashed`;
  }
}

function SketchNodeComponent({ data, selected }: NodeProps<SketchNodeType>) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const meta = PALETTE_BY_KIND[data.kind];

  const handleClass = selected
    ? `${HANDLE_BASE} !border-cobalt !opacity-100`
    : `${HANDLE_BASE} !opacity-70 group-hover:!opacity-100`;

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0.75, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{
        duration: prefersReducedMotion ? 0 : 0.18,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={`group relative min-w-[176px] max-w-[240px] rounded-[5px] border transition-colors ${getKindFrameClasses(
        data.kind,
        Boolean(selected)
      )}`}
    >
      {/* Connection handles on all 4 sides (ConnectionMode.Loose allows any-to-any) */}
      <Handle
        id="top"
        type="source"
        position={Position.Top}
        className={`${handleClass} !-top-[5px]`}
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className={`${handleClass} !-right-[5px]`}
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className={`${handleClass} !-bottom-[5px]`}
      />
      <Handle
        id="left"
        type="source"
        position={Position.Left}
        className={`${handleClass} !-left-[5px]`}
      />

      {/* Technical header bar */}
      <div
        className={`flex items-center justify-between gap-2 border-b px-3 py-1.5 ${
          selected ? "border-cobalt-border" : "border-rule"
        } ${
          data.kind === "worker" && !selected
            ? "bg-paper/70"
            : ""
        }`}
      >
        <div
          className={`flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.08em] uppercase ${
            selected ? "text-cobalt" : "text-ink-subtle"
          }`}
        >
          <ComponentIcon kind={data.kind} className="h-3 w-3 shrink-0" />
          <span>{meta.roleTag}</span>
        </div>

        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full transition-colors ${
            selected ? "bg-cobalt" : "bg-rule-strong group-hover:bg-ink-subtle"
          }`}
        />
      </div>

      {/* Component label */}
      <div className="px-3.5 py-3 text-center">
        <p
          className={`truncate font-sans text-[13.5px] leading-snug ${
            selected
              ? "font-semibold text-[#102882]"
              : "font-medium text-ink"
          }`}
          title={data.label}
        >
          {data.label || "Untitled"}
        </p>
      </div>
    </motion.div>
  );
}

export const SketchNode = memo(SketchNodeComponent);
