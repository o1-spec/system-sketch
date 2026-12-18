"use client";

import { useEffect, useId, useRef, useState } from "react";
import { animate, AnimatePresence, motion } from "motion/react";
import type {
  DiagramEdge,
  DiagramNode,
  SystemDiagram,
  WalkthroughRoute,
  WalkthroughStep,
} from "@/types/walkthrough";
import type { StepPhase } from "./useWalkthroughPlayback";

interface DiagramCanvasProps {
  diagram: SystemDiagram;
  activeRoute: WalkthroughRoute;
  activeStep: WalkthroughStep;
  stepIndex: number;
  phase: StepPhase;
  pulseKey: number;
  travelDurationSec: number;
  prefersReducedMotion: boolean;
}

interface PulseDotProps {
  pathD: string;
  pulseKey: number;
  duration: number;
  visible: boolean;
}

/**
 * Animates a single cobalt pulse along an SVG path using SVGPathElement.getPointAtLength,
 * ensuring identical coordinate precision across browsers and responsive viewBox scaling.
 */
function PulseDot({ pathD, pulseKey, duration, visible }: PulseDotProps) {
  const pathRef = useRef<SVGPathElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!visible || pulseKey === 0) return;

    const pathEl = pathRef.current;
    if (!pathEl) return;

    const totalLength = pathEl.getTotalLength();
    if (!totalLength) return;

    const controls = animate(0, 1, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        const pt = pathEl.getPointAtLength(latest * totalLength);
        setPos({ x: pt.x, y: pt.y });
      },
      onComplete: () => {
        setPos(null);
      },
    });

    return () => {
      controls.stop();
    };
  }, [pathD, pulseKey, duration, visible]);

  return (
    <g aria-hidden="true">
      <path ref={pathRef} d={pathD} fill="none" stroke="none" />
      {visible && pos && (
        <g transform={`translate(${pos.x}, ${pos.y})`}>
          <circle r="9.5" fill="var(--cobalt)" fillOpacity="0.18" />
          <circle r="4.25" fill="var(--cobalt)" />
          <circle r="1.5" fill="#FFFFFF" />
        </g>
      )}
    </g>
  );
}

function NodeKindIcon({
  kind,
  x,
  y,
  active,
}: {
  kind: DiagramNode["kind"];
  x: number;
  y: number;
  active: boolean;
}) {
  const stroke = active ? "var(--cobalt)" : "var(--ink-subtle)";

  if (kind === "database") {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={stroke} strokeWidth="1.2" fill="none">
        <ellipse cx="6" cy="3.5" rx="5" ry="2" />
        <path d="M 1 3.5 L 1 10.5 C 1 11.6 3.2 12.5 6 12.5 C 8.8 12.5 11 11.6 11 10.5 L 11 3.5" />
        <path d="M 1 7 C 1 8.1 3.2 9 6 9 C 8.8 9 11 8.1 11 7" />
      </g>
    );
  }

  if (kind === "client") {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={stroke} strokeWidth="1.2" fill="none">
        <rect x="2" y="1" width="8" height="12" rx="1.5" />
        <line x1="4.5" y1="10.5" x2="7.5" y2="10.5" />
      </g>
    );
  }

  if (kind === "external") {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={stroke} strokeWidth="1.2" fill="none">
        <rect x="1.5" y="2" width="9" height="9" rx="1.5" strokeDasharray="2 1.5" />
        <path d="M 5.5 7.5 L 9 4 M 6.5 4 L 9 4 L 9 6.5" />
      </g>
    );
  }

  // service
  return (
    <g transform={`translate(${x}, ${y})`} stroke={stroke} strokeWidth="1.2" fill="none">
      <rect x="1.5" y="2" width="9" height="9" rx="1.5" />
      <line x1="4" y1="5" x2="8" y2="5" />
      <line x1="4" y1="8" x2="7" y2="8" />
    </g>
  );
}

interface DiagramSvgProps {
  variant: "desktop" | "mobile";
  diagram: SystemDiagram;
  activeRoute: WalkthroughRoute;
  activeStep: WalkthroughStep;
  stepIndex: number;
  phase: StepPhase;
  pulseKey: number;
  travelDurationSec: number;
  prefersReducedMotion: boolean;
}

function DiagramSvg({
  variant,
  diagram,
  activeRoute,
  activeStep,
  stepIndex,
  phase,
  pulseKey,
  travelDurationSec,
  prefersReducedMotion,
}: DiagramSvgProps) {
  const uid = useId().replace(/:/g, "");
  const isDesktop = variant === "desktop";
  const viewBox = isDesktop ? diagram.desktopViewBox : diagram.mobileViewBox;

  const visitedEdgeIds = new Set(
    activeRoute.steps.slice(0, stepIndex).map((s) => s.edgeId)
  );

  const activeEdge: DiagramEdge | undefined = diagram.edges.find(
    (e) => e.id === activeStep.edgeId
  );

  const receivingHighlighted = phase === "arrived" || prefersReducedMotion;

  const gridMinorId = `grid-minor-${variant}-${uid}`;
  const gridMajorId = `grid-major-${variant}-${uid}`;
  const arrowMutedId = `arrow-muted-${variant}-${uid}`;
  const arrowVisitedId = `arrow-visited-${variant}-${uid}`;
  const arrowActiveId = `arrow-active-${variant}-${uid}`;

  const activePathD = activeEdge
    ? isDesktop
      ? activeEdge.desktopPath
      : activeEdge.mobilePath
    : "";

  const activeLabelPos = activeEdge
    ? isDesktop
      ? activeEdge.desktopLabelPos
      : activeEdge.mobileLabelPos
    : { x: 0, y: 0 };

  const labelWidth = Math.max(activeStep.requestLabel.length * 6.8 + 18, 92);

  return (
    <svg
      viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
      className="block h-auto w-full select-none"
      role="img"
      aria-label={`${diagram.title} — ${activeRoute.name}, step ${stepIndex + 1} of ${activeRoute.steps.length}: ${activeStep.caption}`}
    >
      <defs>
        <pattern
          id={gridMinorId}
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
          id={gridMajorId}
          width="96"
          height="96"
          patternUnits="userSpaceOnUse"
        >
          <rect width="96" height="96" fill={`url(#${gridMinorId})`} />
          <path
            d="M 96 0 L 0 0 0 96"
            fill="none"
            stroke="#1B1A17"
            strokeOpacity="0.085"
            strokeWidth="0.85"
          />
        </pattern>

        <marker
          id={arrowMutedId}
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
            stroke="#B6AFA1"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>

        <marker
          id={arrowVisitedId}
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
            stroke="#6F8EFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>

        <marker
          id={arrowActiveId}
          viewBox="0 0 10 10"
          refX="8.2"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path
            d="M 1.5 1.6 L 8.5 5 L 1.5 8.4"
            fill="none"
            stroke="var(--cobalt)"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>
      </defs>

      {/* Drafting sheet background & grid */}
      <rect
        x="0"
        y="0"
        width={viewBox.width}
        height={viewBox.height}
        fill="var(--sheet)"
      />
      <rect
        x="0"
        y="0"
        width={viewBox.width}
        height={viewBox.height}
        fill={`url(#${gridMajorId})`}
      />

      {/* Subtle architectural corner registration marks */}
      <g stroke="#1B1A17" strokeOpacity="0.2" strokeWidth="1" fill="none">
        <path d="M 12 20 L 12 12 L 20 12" />
        <path
          d={`M ${viewBox.width - 20} 12 L ${viewBox.width - 12} 12 L ${viewBox.width - 12} 20`}
        />
        <path
          d={`M 12 ${viewBox.height - 20} L 12 ${viewBox.height - 12} L 20 ${viewBox.height - 12}`}
        />
        <path
          d={`M ${viewBox.width - 20} ${viewBox.height - 12} L ${viewBox.width - 12} ${viewBox.height - 12} L ${viewBox.width - 12} ${viewBox.height - 20}`}
        />
      </g>

      {/* Sheet notation */}
      {isDesktop && (
        <text
          x="26"
          y="30"
          fill="var(--ink-subtle)"
          fontSize="10"
          letterSpacing="0.08em"
          className="font-mono"
        >
          {diagram.sheetCode}
        </text>
      )}

      {/* Base layer: all system connectors remain visible */}
      <g>
        {diagram.edges.map((edge) => {
          const d = isDesktop ? edge.desktopPath : edge.mobilePath;
          const isVisited =
            visitedEdgeIds.has(edge.id) && edge.id !== activeStep.edgeId;

          return (
            <path
              key={edge.id}
              d={d}
              fill="none"
              stroke={isVisited ? "#8FA8FF" : "#C4BDB0"}
              strokeWidth={isVisited ? 1.5 : 1.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              markerEnd={
                isVisited
                  ? `url(#${arrowVisitedId})`
                  : `url(#${arrowMutedId})`
              }
            />
          );
        })}
      </g>

      {/* Active route layer: brief crossfade when switching routes */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.g
          key={activeRoute.id}
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
        >
          {/* Active connector trace in vivid cobalt */}
          {activeEdge && (
            <g>
              <motion.path
                key={`${activeRoute.id}-${activeStep.id}-${pulseKey}`}
                d={activePathD}
                fill="none"
                stroke="var(--cobalt)"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                markerEnd={`url(#${arrowActiveId})`}
                initial={
                  prefersReducedMotion || pulseKey === 0
                    ? { pathLength: 1 }
                    : { pathLength: 0 }
                }
                animate={{ pathLength: 1 }}
                transition={
                  prefersReducedMotion || pulseKey === 0
                    ? { duration: 0 }
                    : { duration: travelDurationSec, ease: [0.22, 1, 0.36, 1] }
                }
              />

              {/* Single small cobalt pulse traveling along the active connector */}
              {!prefersReducedMotion && (
                <PulseDot
                  pathD={activePathD}
                  pulseKey={pulseKey}
                  duration={travelDurationSec}
                  visible={phase === "traveling"}
                />
              )}
            </g>
          )}

          {/* System components (nodes) */}
          {diagram.nodes.map((node) => {
            const box = isDesktop ? node.desktop : node.mobile;
            const isSource = activeStep.from === node.id;
            const isTarget = activeStep.to === node.id;
            const isHighlightedTarget = isTarget && receivingHighlighted;
            const isExternal = node.kind === "external";

            const fill = isHighlightedTarget
              ? "var(--cobalt-tint)"
              : "var(--sheet)";
            const stroke = isHighlightedTarget
              ? "var(--cobalt)"
              : isSource
                ? "#4D6EE0"
                : "#C8C1B4";
            const strokeWidth = isHighlightedTarget ? 1.85 : isSource ? 1.45 : 1.15;

            return (
              <g key={node.id}>
                {/* Subtle outer focus halo when receiving node is highlighted */}
                {isHighlightedTarget && (
                  <rect
                    x={box.x - 3.5}
                    y={box.y - 3.5}
                    width={box.width + 7}
                    height={box.height + 7}
                    rx="7"
                    fill="none"
                    stroke="var(--cobalt)"
                    strokeOpacity="0.22"
                    strokeWidth="2"
                  />
                )}

                {/* Main architectural node block */}
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  rx="4"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={isExternal && !isHighlightedTarget ? "4 3" : undefined}
                />

                {/* Top technical header rule inside node */}
                <line
                  x1={box.x}
                  y1={box.y + (isDesktop ? 24 : 20)}
                  x2={box.x + box.width}
                  y2={box.y + (isDesktop ? 24 : 20)}
                  stroke={isHighlightedTarget ? "var(--cobalt-border)" : "#E7E2D8"}
                  strokeWidth="0.9"
                />

                {/* Component icon */}
                <NodeKindIcon
                  kind={node.kind}
                  x={box.x + 10}
                  y={box.y + (isDesktop ? 5.5 : 3.5)}
                  active={isHighlightedTarget || isSource}
                />

                {/* Role annotation in IBM Plex Mono */}
                <text
                  x={box.x + 26}
                  y={box.y + (isDesktop ? 15.5 : 13.5)}
                  fill={
                    isHighlightedTarget
                      ? "var(--cobalt)"
                      : isSource
                        ? "#3B57BF"
                        : "var(--ink-subtle)"
                  }
                  fontSize={isDesktop ? "9.5" : "8.5"}
                  letterSpacing="0.06em"
                  className="font-mono"
                >
                  {node.role}
                </text>

                {/* Active status dot in top-right corner of node */}
                {(isHighlightedTarget || isSource) && (
                  <circle
                    cx={box.x + box.width - 11}
                    cy={box.y + (isDesktop ? 12 : 10)}
                    r={isHighlightedTarget ? "3.2" : "2.4"}
                    fill={isHighlightedTarget ? "var(--cobalt)" : "#6F8EFF"}
                  />
                )}

                {/* Component label */}
                <text
                  x={box.x + box.width / 2}
                  y={box.y + (isDesktop ? 54 : 43)}
                  textAnchor="middle"
                  fill={isHighlightedTarget ? "#102882" : "var(--ink)"}
                  fontSize={isDesktop ? "14" : "12.5"}
                  fontWeight={isHighlightedTarget ? "600" : "500"}
                  className="font-sans"
                >
                  {node.label}
                </text>
              </g>
            );
          })}

          {/* Active request pill label in IBM Plex Mono */}
          {activeEdge && (
            <g
              transform={`translate(${activeLabelPos.x - labelWidth / 2}, ${activeLabelPos.y - 11})`}
            >
              <rect
                width={labelWidth}
                height="22"
                rx="3"
                fill="var(--sheet)"
                stroke="var(--cobalt)"
                strokeWidth="1.15"
              />
              <text
                x={labelWidth / 2}
                y="14.2"
                textAnchor="middle"
                fill="var(--cobalt)"
                fontSize="10"
                fontWeight="500"
                className="font-mono"
              >
                {activeStep.requestLabel}
              </text>
            </g>
          )}
        </motion.g>
      </AnimatePresence>
    </svg>
  );
}

export function DiagramCanvas(props: DiagramCanvasProps) {
  return (
    <div className="relative w-full overflow-hidden bg-sheet">
      <div className="hidden md:block">
        <DiagramSvg {...props} variant="desktop" />
      </div>
      <div className="block md:hidden">
        <DiagramSvg {...props} variant="mobile" />
      </div>
    </div>
  );
}
