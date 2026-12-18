"use client";

import { useMemo } from "react";
import {
  computeCameraForRect,
  getSelectionBounds,
} from "@/lib/whiteboard-geometry";
import type { WhiteboardElement } from "@/types/whiteboard";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  useWhiteboardIdPrefix,
} from "@/components/whiteboard/WhiteboardElementsLayer";

interface BoardThumbnailProps {
  elements: WhiteboardElement[];
  width?: number;
  height?: number;
  emptyLabel?: string;
}

export function BoardThumbnail({
  elements,
  width = 340,
  height = 196,
  emptyLabel = "Blank sheet",
}: BoardThumbnailProps) {
  const idPrefix = useWhiteboardIdPrefix();

  const camera = useMemo(() => {
    const bounds = getSelectionBounds(elements);
    if (!bounds) return null;
    return computeCameraForRect(bounds, width, height, 20, 1.15, 0.14);
  }, [elements, width, height]);

  return (
    <div className="relative aspect-[340/196] w-full overflow-hidden bg-sheet">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-full w-full select-none"
        aria-hidden="true"
      >
        <WhiteboardDefs idPrefix={idPrefix} />

        <rect x="0" y="0" width={width} height={height} fill="#FCFBF8" />

        {camera ? (
          <g
            transform={`translate(${camera.x}, ${camera.y}) scale(${camera.zoom})`}
          >
            <rect
              x="-2400"
              y="-2400"
              width="6000"
              height="6000"
              fill={`url(#${idPrefix}-grid-major)`}
            />
            <WhiteboardElementsLayer elements={elements} idPrefix={idPrefix} />
          </g>
        ) : (
          <g>
            <rect
              x="0"
              y="0"
              width={width}
              height={height}
              fill={`url(#${idPrefix}-grid-major)`}
            />
            <text
              x={width / 2}
              y={height / 2 + 4}
              textAnchor="middle"
              fill="#7E786C"
              fontSize="11"
              letterSpacing="0.08em"
              className="font-mono uppercase"
            >
              {emptyLabel}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
