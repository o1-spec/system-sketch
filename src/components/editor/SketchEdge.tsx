"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  useEdges,
  type EdgeProps,
} from "@xyflow/react";
import type { SketchEdge as SketchEdgeType } from "@/types/editor";

function SketchEdgeComponent({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
}: EdgeProps<SketchEdgeType>) {
  // Detect whether a reverse edge exists between the same pair of nodes
  // so bidirectional arrows separate cleanly without overlapping.
  const edges = useEdges<SketchEdgeType>();
  const hasReverseEdge = edges.some(
    (e) => e.id !== id && e.source === target && e.target === source
  );

  const explicitOffset = data?.parallelOffset;
  let offset = explicitOffset ?? 0;
  if (explicitOffset === undefined && hasReverseEdge) {
    offset = source < target ? -16 : 16;
  }

  const isMostlyHorizontal =
    Math.abs(targetX - sourceX) >= Math.abs(targetY - sourceY);

  const adjSourceX = isMostlyHorizontal ? sourceX : sourceX + offset;
  const adjSourceY = isMostlyHorizontal ? sourceY + offset : sourceY;
  const adjTargetX = isMostlyHorizontal ? targetX : targetX + offset;
  const adjTargetY = isMostlyHorizontal ? targetY + offset : targetY;

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX: adjSourceX,
    sourceY: adjSourceY,
    sourcePosition,
    targetX: adjTargetX,
    targetY: adjTargetY,
    targetPosition,
    borderRadius: 8,
    offset: 24,
  });

  const label = data?.label?.trim();

  return (
    <>
      {/* Wider invisible hit target for easy clicking/selection */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={18}
        className="react-flow__edge-interaction"
      />

      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke: selected ? "#1b4dff" : "#6b655a",
          strokeWidth: selected ? 2.1 : 1.5,
          transition: "stroke 140ms ease, stroke-width 140ms ease",
        }}
      />

      {label ? (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
            className="nodrag nopan"
          >
            <div
              className={`max-w-[190px] truncate rounded-[3px] border px-2 py-0.5 font-mono text-[10.5px] leading-tight shadow-[0_1px_2px_rgba(27,26,23,0.06)] transition-colors ${
                selected
                  ? "border-cobalt bg-cobalt-tint font-medium text-cobalt"
                  : "border-rule-strong bg-sheet/95 text-ink-muted hover:border-ink-subtle hover:text-ink"
              }`}
              title={label}
            >
              {label}
            </div>
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export const SketchEdge = memo(SketchEdgeComponent);
