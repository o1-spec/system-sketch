"use client";

import { useId } from "react";
import {
  buildSketchyDiamondPath,
  buildSketchyEllipsePath,
  buildSketchyRectPath,
  buildSketchySegment,
  computeArrowPath,
  pointsToSmoothPath,
  resolveArrowEndpoints,
} from "@/lib/whiteboard-geometry";
import type {
  ElementFillColor,
  ElementStrokeColor,
  ElementStrokeStyle,
  Rect,
  WhiteboardElement,
} from "@/types/whiteboard";

const ALL_STROKES: ElementStrokeColor[] = [
  "ink",
  "cobalt",
  "emerald",
  "amber",
  "coral",
  "muted",
];

export function strokeToken(
  color: ElementStrokeColor,
  darkMode = false
): string {
  switch (color) {
    case "cobalt":
      return darkMode ? "#6C93FF" : "#1B4DFF";
    case "emerald":
      return darkMode ? "#34D399" : "#0F766E";
    case "amber":
      return darkMode ? "#FBBF24" : "#D97706";
    case "coral":
      return darkMode ? "#F87171" : "#DC2626";
    case "muted":
      return darkMode ? "#A8A29E" : "#7E786C";
    case "ink":
    default:
      return darkMode ? "#F5F2EB" : "#1B1A17";
  }
}

export function fillToken(
  fill?: ElementFillColor,
  darkMode = false
): string {
  switch (fill) {
    case "paper":
      return darkMode ? "#1E1D1A" : "#F7F4EE";
    case "cobalt-tint":
      return darkMode ? "#1C2642" : "#EEF3FF";
    case "emerald-tint":
      return darkMode ? "#132E28" : "#ECFDF5";
    case "amber-tint":
      return darkMode ? "#332613" : "#FFFBEB";
    case "coral-tint":
      return darkMode ? "#351A1A" : "#FEF2F2";
    case "none":
      return "none";
    case "sheet":
    default:
      return darkMode ? "#262521" : "#FCFBF8";
  }
}

function dashArrayFor(
  style?: ElementStrokeStyle,
  legacyDashed?: boolean
): string | undefined {
  if (style === "dashed" || (!style && legacyDashed)) return "6 4";
  if (style === "dotted") return "2 4";
  return undefined;
}

interface WhiteboardDefsProps {
  idPrefix: string;
  darkMode?: boolean;
}

export function WhiteboardDefs({
  idPrefix,
  darkMode = false,
}: WhiteboardDefsProps) {
  const gridStroke = darkMode ? "#F5F2EB" : "#1B1A17";
  return (
    <defs>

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

      <pattern
        id={`${idPrefix}-grid-minor`}
        width="24"
        height="24"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M 24 0 L 0 0 0 24"
          fill="none"
          stroke={gridStroke}
          strokeOpacity={darkMode ? "0.06" : "0.05"}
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
          stroke={gridStroke}
          strokeOpacity={darkMode ? "0.1" : "0.085"}
          strokeWidth="0.9"
        />
      </pattern>

      {ALL_STROKES.map((color) => (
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
            stroke={strokeToken(color, darkMode)}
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
  editingElementId?: string | null;
  activeFocusRect?: Rect | null;
  activeStepBadge?: string;
  darkMode?: boolean;
}

export function WhiteboardElementsLayer({
  elements,
  idPrefix,
  selectedIds,
  snapTargetId,
  editingElementId,
  activeFocusRect,
  activeStepBadge,
  darkMode = false,
}: WhiteboardElementsLayerProps) {
  const textDefault = darkMode ? "#F5F2EB" : "#1B1A17";
  const labelBg = darkMode ? "#1E1D1A" : "#FCFBF8";
  return (
    <g>
      {elements.map((el) => {
        const isSelected = selectedIds?.has(el.id) ?? false;
        const isSnapTarget = snapTargetId === el.id;
        const baseStroke = strokeToken(el.stroke, darkMode);
        const stroke =
          isSelected || isSnapTarget
            ? darkMode
              ? "#6C93FF"
              : "#1B4DFF"
            : baseStroke;
        const opacity = el.opacity ?? 1;

        if (el.type === "frame") {
          const sw = el.strokeWidth ?? 1.25;
          const frameFill =
            el.fill && el.fill !== "sheet"
              ? fillToken(el.fill, darkMode)
              : darkMode
                ? "rgba(255,255,255,0.025)"
                : "rgba(27,26,23,0.02)";
          const title = el.name || "Frame";
          const tabWidth = Math.min(Math.max(title.length * 7.2 + 18, 68), el.width);
          return (
            <g key={el.id} opacity={opacity}>
              <rect
                x={el.x}
                y={el.y}
                width={el.width}
                height={el.height}
                rx="6"
                fill={frameFill}
                stroke={stroke}
                strokeWidth={isSelected ? Math.max(sw, 1.8) : sw}
                strokeDasharray={dashArrayFor(el.strokeStyle ?? "dashed")}
                strokeOpacity={isSelected ? 0.95 : 0.6}
              />
              {editingElementId !== el.id && (
                <g transform={`translate(${el.x}, ${el.y - 22})`}>
                  <rect
                    width={tabWidth}
                    height="20"
                    rx="3"
                    fill={labelBg}
                    stroke={stroke}
                    strokeOpacity={isSelected ? 0.95 : 0.45}
                    strokeWidth="1"
                  />
                  <text
                    x="9"
                    y="13.5"
                    fill={isSelected ? stroke : textDefault}
                    fontSize="11"
                    fontWeight="600"
                    className="font-mono select-none"
                  >
                    {title}
                  </text>
                </g>
              )}
            </g>
          );
        }

        if (el.type === "rectangle") {
          const lines = (el.label ?? "").split("\n").filter(Boolean);
          const sw = el.strokeWidth ?? 1.45;
          const isSketchy = el.roughness === 1;
          return (
            <g key={el.id} opacity={opacity}>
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
                rx={el.edgeStyle === "sharp" ? 0 : 4}
                fill={fillToken(el.fill, darkMode)}
                stroke={isSketchy ? "none" : stroke}
                strokeWidth={isSelected ? Math.max(sw, 2) : sw}
                strokeDasharray={dashArrayFor(el.strokeStyle, el.dashed)}
              />
              {isSketchy && (
                <path
                  d={buildSketchyRectPath(el.x, el.y, el.width, el.height, el.id)}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected ? Math.max(sw, 2) : sw}
                  strokeDasharray={dashArrayFor(el.strokeStyle, el.dashed)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {editingElementId !== el.id && lines.length > 0 && (
                <text
                  x={el.x + el.width / 2}
                  y={
                    el.y +
                    (el.height > 120 ? 32 : el.height / 2 + 5 - (lines.length - 1) * 9)
                  }
                  textAnchor="middle"
                  fill={textDefault}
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

        if (el.type === "diamond") {
          const cx = el.x + el.width / 2;
          const cy = el.y + el.height / 2;
          const pts = `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`;
          const lines = (el.label ?? "").split("\n").filter(Boolean);
          const sw = el.strokeWidth ?? 1.45;
          const isSketchy = el.roughness === 1;
          return (
            <g key={el.id} opacity={opacity}>
              {isSnapTarget && (
                <polygon
                  points={`${cx},${el.y - 6} ${el.x + el.width + 6},${cy} ${cx},${el.y + el.height + 6} ${el.x - 6},${cy}`}
                  fill="#1B4DFF"
                  fillOpacity="0.07"
                  stroke="#1B4DFF"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}
              <polygon
                points={pts}
                fill={fillToken(el.fill, darkMode)}
                stroke={isSketchy ? "none" : stroke}
                strokeWidth={isSelected ? Math.max(sw, 2) : sw}
                strokeLinejoin={el.edgeStyle === "sharp" ? "miter" : "round"}
                strokeDasharray={dashArrayFor(el.strokeStyle, el.dashed)}
              />
              {isSketchy && (
                <path
                  d={buildSketchyDiamondPath(el.x, el.y, el.width, el.height, el.id)}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected ? Math.max(sw, 2) : sw}
                  strokeDasharray={dashArrayFor(el.strokeStyle, el.dashed)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {editingElementId !== el.id && lines.length > 0 && (
                <text
                  x={cx}
                  y={cy + 5 - (lines.length - 1) * 9}
                  textAnchor="middle"
                  fill={textDefault}
                  fontSize="13.5"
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

        if (el.type === "ellipse") {
          const cx = el.x + el.width / 2;
          const cy = el.y + el.height / 2;
          const lines = (el.label ?? "").split("\n").filter(Boolean);
          const sw = el.strokeWidth ?? 1.45;
          const isSketchy = el.roughness === 1;
          return (
            <g key={el.id} opacity={opacity}>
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
                fill={fillToken(el.fill, darkMode)}
                stroke={isSketchy ? "none" : stroke}
                strokeWidth={isSelected ? Math.max(sw, 2) : sw}
                strokeDasharray={dashArrayFor(el.strokeStyle)}
              />
              {isSketchy && (
                <path
                  d={buildSketchyEllipsePath(
                    cx,
                    cy,
                    Math.max(el.width / 2, 1),
                    Math.max(el.height / 2, 1),
                    el.id
                  )}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected ? Math.max(sw, 2) : sw}
                  strokeDasharray={dashArrayFor(el.strokeStyle)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {editingElementId !== el.id && lines.length > 0 && (
                <text
                  x={cx}
                  y={cy + 5 - (lines.length - 1) * 9}
                  textAnchor="middle"
                  fill={textDefault}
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
          if (editingElementId === el.id) {
            return <g key={el.id} />;
          }
          const lines = (el.text || "").split("\n");
          const fontSize = el.fontSize ?? 15;
          const lineHeight = fontSize * 1.38;
          const variantClass =
            el.variant === "mono"
              ? "font-mono"
              : el.variant === "note"
                ? "font-sans italic"
                : "font-sans";
          return (
            <g key={el.id} opacity={opacity}>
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

        if (el.type === "image") {
          return (
            <g key={el.id} opacity={opacity}>
              <image
                href={el.src}
                x={el.x}
                y={el.y}
                width={el.width}
                height={el.height}
                preserveAspectRatio="xMidYMid meet"
              />
              {isSelected && (
                <rect
                  x={el.x}
                  y={el.y}
                  width={el.width}
                  height={el.height}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={2}
                />
              )}
            </g>
          );
        }

        if (el.type === "freehand") {
          const d = pointsToSmoothPath(el.points);
          return (
            <g key={el.id} opacity={opacity}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={el.strokeWidth ?? 2}
                strokeDasharray={dashArrayFor(el.strokeStyle)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          );
        }

        const { start, end } = resolveArrowEndpoints(el, elements);
        const { d: routedPath, labelPos } = computeArrowPath(el, start, end);
        const pathD =
          el.roughness === 1 && (el.routing ?? "straight") === "straight"
            ? buildSketchySegment(start, end, el.id, 1)
            : routedPath;
        const markerColor = isSelected ? "cobalt" : el.stroke;
        const label = el.label?.trim();
        const labelWidth = label ? Math.max(label.length * 6.6 + 16, 62) : 0;
        const sw = el.strokeWidth ?? 1.65;

        return (
          <g key={el.id} opacity={opacity}>
            <path
              d={pathD}
              fill="none"
              stroke={stroke}
              strokeWidth={isSelected ? Math.max(sw, 2.2) : sw}
              strokeDasharray={dashArrayFor(el.strokeStyle, el.dashed)}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={
                el.noArrowhead
                  ? undefined
                  : `url(#${idPrefix}-arrow-${markerColor})`
              }
            />
            {editingElementId !== el.id && label && (
              <g transform={`translate(${labelPos.x - labelWidth / 2}, ${labelPos.y - 11})`}>
                <rect
                  width={labelWidth}
                  height="22"
                  rx="3"
                  fill={labelBg}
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

      {activeFocusRect && (() => {
        const { x, y, width, height } = activeFocusRect;
        const c = Math.min(18, width * 0.2, height * 0.2);
        return (
          <g aria-hidden="true">
            <rect
              x={x}
              y={y}
              width={width}
              height={height}
              rx="6"
              fill="#1B4DFF"
              fillOpacity="0.035"
              stroke="#1B4DFF"
              strokeWidth="1.4"
              strokeDasharray="6 4"
            />

            <path
              d={`M ${x} ${y + c} L ${x} ${y} L ${x + c} ${y}`}
              fill="none"
              stroke="#1B4DFF"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={`M ${x + width - c} ${y} L ${x + width} ${y} L ${x + width} ${y + c}`}
              fill="none"
              stroke="#1B4DFF"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={`M ${x} ${y + height - c} L ${x} ${y + height} L ${x + c} ${y + height}`}
              fill="none"
              stroke="#1B4DFF"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={`M ${x + width - c} ${y + height} L ${x + width} ${y + height} L ${x + width} ${y + height - c}`}
              fill="none"
              stroke="#1B4DFF"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {activeStepBadge && (
              <g transform={`translate(${x + 10}, ${y - 10})`}>
                <rect
                  width={Math.max(activeStepBadge.length * 7 + 16, 36)}
                  height="19"
                  rx="3"
                  fill="#1B4DFF"
                />
                <text
                  x={Math.max(activeStepBadge.length * 7 + 16, 36) / 2}
                  y="13"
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
        );
      })()}
    </g>
  );
}

export function useWhiteboardIdPrefix(): string {
  return useId().replace(/:/g, "");
}
