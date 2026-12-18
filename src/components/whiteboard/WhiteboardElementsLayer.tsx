"use client";

import { useId } from "react";
import {
  pointsToSmoothPath,
  resolveArrowEndpoints,
} from "@/lib/whiteboard-geometry";
import type {
  ElementStrokeColor,
  Rect,
  WhiteboardElement,
} from "@/types/whiteboard";

export function strokeToken(color: ElementStrokeColor): string {
  switch (color) {
    case "cobalt":
      return "#1B4DFF";
    case "muted":
      return "#7E786C";
    case "ink":
    default:
      return "#1B1A17";
  }
}

export function fillToken(
  fill?: "sheet" | "paper" | "cobalt-tint" | "none"
): string {
  switch (fill) {
    case "paper":
      return "#F7F4EE";
    case "cobalt-tint":
      return "#EEF3FF";
    case "none":
      return "none";
    case "sheet":
    default:
      return "#FCFBF8";
  }
}

interface WhiteboardDefsProps {
  idPrefix: string;
}

export function WhiteboardDefs({ idPrefix }: WhiteboardDefsProps) {
  return (
    <defs>
      {/* Subtle warm drafting paper grain */}
      <filter id={`${idPrefix}-paper-grain`} x="0%" y="0%" width="100%" height="100%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.8"
          numOctaves="2"
          stitchTiles="stitch"
          result="noise"
        />
        <feColorMatrix
          type="saturate"
          values="0"
          in="noise"
          result="monoNoise"
        />
      </filter>

      {/* World-space architectural drafting grid */}
      <pattern
        id={`${idPrefix}-grid-minor`}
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
        id={`${idPrefix}-grid-major`}
        width="96"
        height="96"
        patternUnits="userSpaceOnUse"
      >
        <rect width="96" height="96" fill={`url(#${idPrefix}-grid-minor)`} />
        <path
          d="M 96 0 L 0 0 0 96"
          fill="none"
          stroke="#1B1A17"
          strokeOpacity="0.085"
          strokeWidth="0.9"
        />
      </pattern>

      {/* Arrowhead markers per stroke token */}
      {(["ink", "cobalt", "muted"] as const).map((color) => (
        <marker
          key={color}
          id={`${idPrefix}-arrow-${color}`}
          viewBox="0 0 10 10"
          refX="8.2"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path
            d="M 1.5 1.8 L 8.5 5 L 1.5 8.2"
            fill="none"
            stroke={strokeToken(color)}
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>
      ))}
    </defs>
  );
}

interface WhiteboardElementsLayerProps {
  elements: WhiteboardElement[];
  idPrefix: string;
  selectedIds?: Set<string>;
  snapTargetId?: string | null;
  activeFocusRect?: Rect | null;
  activeStepBadge?: string;
}

export function WhiteboardElementsLayer({
  elements,
  idPrefix,
  selectedIds,
  snapTargetId,
  activeFocusRect,
  activeStepBadge,
}: WhiteboardElementsLayerProps) {
  return (
    <g>
      {elements.map((el) => {
        const isSelected = selectedIds?.has(el.id) ?? false;
        const isSnapTarget = snapTargetId === el.id;
        const baseStroke = strokeToken(el.stroke);
        const stroke = isSelected || isSnapTarget ? "#1B4DFF" : baseStroke;

        if (el.type === "rectangle") {
          const lines = (el.label ?? "").split("\n").filter(Boolean);
          return (
            <g key={el.id}>
              {isSnapTarget && (
                <rect
                  x={el.x - 5}
                  y={el.y - 5}
                  width={el.width + 10}
                  height={el.height + 10}
                  rx="7"
                  fill="#1B4DFF"
                  fillOpacity="0.07"
                  stroke="#1B4DFF"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}
              <rect
                x={el.x}
                y={el.y}
                width={el.width}
                height={el.height}
                rx="4"
                fill={fillToken(el.fill)}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.45}
                strokeDasharray={el.dashed ? "5 4" : undefined}
              />
              {lines.length > 0 && (
                <text
                  x={el.x + el.width / 2}
                  y={
                    el.y +
                    (el.height > 120 ? 32 : el.height / 2 + 5 - (lines.length - 1) * 9)
                  }
                  textAnchor="middle"
                  fill="#1B1A17"
                  fontSize="14"
                  fontWeight="500"
                  className="font-sans select-none"
                >
                  {lines.map((line, idx) => (
                    <tspan
                      key={idx}
                      x={el.x + el.width / 2}
                      dy={idx === 0 ? 0 : 18}
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "ellipse") {
          const cx = el.x + el.width / 2;
          const cy = el.y + el.height / 2;
          const lines = (el.label ?? "").split("\n").filter(Boolean);
          return (
            <g key={el.id}>
              {isSnapTarget && (
                <ellipse
                  cx={cx}
                  cy={cy}
                  rx={el.width / 2 + 5}
                  ry={el.height / 2 + 5}
                  fill="#1B4DFF"
                  fillOpacity="0.07"
                  stroke="#1B4DFF"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}
              <ellipse
                cx={cx}
                cy={cy}
                rx={Math.max(el.width / 2, 1)}
                ry={Math.max(el.height / 2, 1)}
                fill={fillToken(el.fill)}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.45}
              />
              {lines.length > 0 && (
                <text
                  x={cx}
                  y={cy + 5 - (lines.length - 1) * 9}
                  textAnchor="middle"
                  fill={el.stroke === "cobalt" ? "#102882" : "#1B1A17"}
                  fontSize="14"
                  fontWeight="500"
                  className="font-sans select-none"
                >
                  {lines.map((line, idx) => (
                    <tspan key={idx} x={cx} dy={idx === 0 ? 0 : 18}>
                      {line}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "text") {
          const lines = (el.text || "Text").split("\n");
          const fontSize = el.fontSize ?? 15;
          const lineHeight = fontSize * 1.38;
          const variantClass =
            el.variant === "mono"
              ? "font-mono"
              : el.variant === "note"
                ? "font-sans italic"
                : "font-sans";
          return (
            <g key={el.id}>
              <text
                x={el.x}
                y={el.y + fontSize}
                fill={stroke}
                fontSize={fontSize}
                fontWeight={el.variant === "mono" ? "500" : "400"}
                className={`${variantClass} select-none`}
              >
                {lines.map((line, idx) => (
                  <tspan key={idx} x={el.x} dy={idx === 0 ? 0 : lineHeight}>
                    {line || " "}
                  </tspan>
                ))}
              </text>
            </g>
          );
        }

        if (el.type === "freehand") {
          const d = pointsToSmoothPath(el.points);
          return (
            <g key={el.id}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={el.strokeWidth ?? 2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          );
        }

        // Arrow
        const { start, end } = resolveArrowEndpoints(el, elements);
        const markerColor = isSelected ? "cobalt" : el.stroke;
        const midX = (start.x + end.x) / 2;
        const midY = (start.y + end.y) / 2;
        const label = el.label?.trim();
        const labelWidth = label ? Math.max(label.length * 6.6 + 16, 62) : 0;

        return (
          <g key={el.id}>
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke={stroke}
              strokeWidth={isSelected ? 2.2 : 1.65}
              strokeLinecap="round"
              markerEnd={`url(#${idPrefix}-arrow-${markerColor})`}
            />
            {label && (
              <g transform={`translate(${midX - labelWidth / 2}, ${midY - 11})`}>
                <rect
                  width={labelWidth}
                  height="22"
                  rx="3"
                  fill="#FCFBF8"
                  stroke={stroke}
                  strokeWidth={isSelected ? 1.3 : 1}
                />
                <text
                  x={labelWidth / 2}
                  y="14.5"
                  textAnchor="middle"
                  fill={stroke}
                  fontSize="10.5"
                  fontWeight="500"
                  className="font-mono select-none"
                >
                  {label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Guided View / Preview active focus frame */}
      {activeFocusRect && (
        <g aria-hidden="true">
          <rect
            x={activeFocusRect.x}
            y={activeFocusRect.y}
            width={activeFocusRect.width}
            height={activeFocusRect.height}
            rx="6"
            fill="#1B4DFF"
            fillOpacity="0.035"
            stroke="#1B4DFF"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          {activeStepBadge && (
            <g transform={`translate(${activeFocusRect.x + 8}, ${activeFocusRect.y - 10})`}>
              <rect
                width="34"
                height="18"
                rx="3"
                fill="#1B4DFF"
              />
              <text
                x="17"
                y="12.5"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontWeight="500"
                className="font-mono select-none"
              >
                {activeStepBadge}
              </text>
            </g>
          )}
        </g>
      )}
    </g>
  );
}

export function useWhiteboardIdPrefix(): string {
  return useId().replace(/:/g, "");
}
