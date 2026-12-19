"use client";

import { useRef } from "react";
import type {
  PracticeExercise,
  PracticeSimulationResult,
} from "@/types/practice";

interface PracticeTimelineChartProps {
  exercise: PracticeExercise;
  simResult: PracticeSimulationResult | null;
  currentSecond: number;
  onSeek: (second: number) => void;
}

const CHART_W = 640;
const CHART_H = 156;
const PAD_L = 38;
const PAD_R = 42;
const PAD_T = 22;
const PAD_B = 22;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

function getPhaseRate(exercise: PracticeExercise, second: number): number {
  const phase = exercise.phases.find(
    (p) => second >= p.startSec && second <= p.endSec
  );
  return phase ? phase.rate : exercise.phases[0]?.rate ?? 0;
}

export function PracticeTimelineChart({
  exercise,
  simResult,
  currentSecond,
  onSeek,
}: PracticeTimelineChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const totalSecs = Math.max(2, exercise.durationSec);
  const maxIndex = totalSecs - 1;
  const xForSec = (sec: number) => PAD_L + (sec / maxIndex) * PLOT_W;

  const frames = simResult?.frames ?? [];
  const arrivalSeries = Array.from({ length: totalSecs }, (_, sec) =>
    frames[sec] ? frames[sec].incomingRate : getPhaseRate(exercise, sec)
  );
  const processedSeries = frames.map((f) => f.processedRate);

  const secondarySeries =
    exercise.id === "order-queue"
      ? frames.map((f) => f.queueDepth)
      : exercise.id === "url-shortener"
        ? frames.map((f) => f.p95LatencyMs)
        : frames.map((f) => f.duplicatePaidTotal);

  const secondaryLabel =
    exercise.id === "order-queue"
      ? "Queue depth"
      : exercise.id === "url-shortener"
        ? "p95 ms"
        : "Duplicates";

  const maxRate = Math.max(
    100,
    ...arrivalSeries,
    ...(processedSeries.length ? processedSeries : [0])
  );
  const rateTop = Math.ceil(maxRate / 50) * 50;

  const maxSecondary = Math.max(
    exercise.id === "order-queue" ? 100 : exercise.id === "url-shortener" ? 100 : 10,
    ...(secondarySeries.length ? secondarySeries : [0])
  );
  const secTop =
    exercise.id === "payment-checkout"
      ? Math.ceil(maxSecondary / 20) * 20
      : Math.ceil(maxSecondary / 100) * 100;

  const yForRate = (val: number) =>
    PAD_T + PLOT_H - (Math.min(val, rateTop) / rateTop) * PLOT_H;

  const yForSec = (val: number) =>
    PAD_T + PLOT_H - (Math.min(val, secTop) / secTop) * PLOT_H;

  const toPolyline = (values: number[], yFn: (v: number) => number) =>
    values.map((v, i) => `${xForSec(i).toFixed(1)},${yFn(v).toFixed(1)}`).join(" ");

  const secondaryAreaPath =
    secondarySeries.length > 1
      ? `M ${xForSec(0).toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} ` +
        secondarySeries
          .map((v, i) => `L ${xForSec(i).toFixed(1)} ${yForSec(v).toFixed(1)}`)
          .join(" ") +
        ` L ${xForSec(secondarySeries.length - 1).toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} Z`
      : "";

  const burstPhase = exercise.phases[1];
  const burstStart = simResult?.summaryMetrics.burstStartSec ?? burstPhase?.startSec ?? 10;
  const burstEnd = simResult?.summaryMetrics.burstEndSec ?? burstPhase?.endSec ?? 29;
  const recoveredSec = simResult?.summaryMetrics.recoveredSec ?? null;

  function seekFromPointer(clientX: number) {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / rect.width) * CHART_W;
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    const targetSec = Math.round(ratio * maxIndex);
    onSeek(targetSec);
  }

  const playheadX = xForSec(Math.min(currentSecond, maxIndex));

  return (
    <div className="flex h-full flex-col">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 bg-ink" />
            Arrival
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 bg-cobalt" />
            Completion
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-xs"
              style={{
                backgroundColor:
                  exercise.id === "payment-checkout" ? "#DC2626" : "#D97706",
              }}
            />
            {secondaryLabel}
          </span>
        </div>
        <span className="font-mono text-[10px] text-ink-subtle">
          Click or drag chart to seek
        </span>
      </div>

      <div className="relative flex-1 rounded-md border border-rule bg-paper/55">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="h-full w-full cursor-ew-resize touch-none select-none"
          onPointerDown={(e) => {
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekFromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            seekFromPointer(e.clientX);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
        >
          <rect
            x={xForSec(burstStart)}
            y={PAD_T}
            width={Math.max(4, xForSec(burstEnd) - xForSec(burstStart))}
            height={PLOT_H}
            fill="#D97706"
            opacity={0.07}
          />

          {[0, 0.5, 1].map((frac) => {
            const y = PAD_T + PLOT_H * (1 - frac);
            const leftVal = Math.round(rateTop * frac);
            const rightVal = Math.round(secTop * frac);
            return (
              <g key={frac}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={PAD_L + PLOT_W}
                  y2={y}
                  stroke="#E5DFD5"
                  strokeWidth={0.8}
                />
                <text
                  x={PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="8.5"
                  fontFamily="var(--font-mono), monospace"
                  fill="#787168"
                >
                  {leftVal}
                </text>
                <text
                  x={PAD_L + PLOT_W + 6}
                  y={y + 3}
                  textAnchor="start"
                  fontSize="8.5"
                  fontFamily="var(--font-mono), monospace"
                  fill={exercise.id === "payment-checkout" ? "#B91C1C" : "#B45309"}
                >
                  {rightVal}
                </text>
              </g>
            );
          })}

          <line
            x1={xForSec(burstStart)}
            y1={PAD_T}
            x2={xForSec(burstStart)}
            y2={PAD_T + PLOT_H}
            stroke="#D97706"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <text
            x={xForSec(burstStart) + 3}
            y={PAD_T - 6}
            fontSize="8.5"
            fontFamily="var(--font-mono), monospace"
            fill="#B45309"
          >
            {exercise.id === "order-queue"
              ? "Burst start"
              : exercise.id === "url-shortener"
                ? "Spike"
                : "Retries"}
          </text>

          <line
            x1={xForSec(burstEnd)}
            y1={PAD_T}
            x2={xForSec(burstEnd)}
            y2={PAD_T + PLOT_H}
            stroke="#8C857B"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <text
            x={xForSec(burstEnd) + 3}
            y={PAD_T - 6}
            fontSize="8.5"
            fontFamily="var(--font-mono), monospace"
            fill="#5C574F"
          >
            {exercise.id === "order-queue" ? "Burst end" : "End"}
          </text>

          {exercise.id === "order-queue" &&
            recoveredSec !== null &&
            recoveredSec > burstEnd &&
            recoveredSec <= maxIndex && (
              <g>
                <line
                  x1={xForSec(recoveredSec)}
                  y1={PAD_T}
                  x2={xForSec(recoveredSec)}
                  y2={PAD_T + PLOT_H}
                  stroke="#0F766E"
                  strokeWidth={1.1}
                  strokeDasharray="3 2"
                />
                <text
                  x={Math.min(xForSec(recoveredSec) + 3, CHART_W - 72)}
                  y={PAD_T + 10}
                  fontSize="8.5"
                  fontFamily="var(--font-mono), monospace"
                  fill="#0F766E"
                >
                  Cleared
                </text>
              </g>
            )}

          {secondaryAreaPath && (
            <path
              d={secondaryAreaPath}
              fill={exercise.id === "payment-checkout" ? "#DC2626" : "#D97706"}
              opacity={0.14}
            />
          )}

          {secondarySeries.length > 1 && (
            <polyline
              fill="none"
              stroke={exercise.id === "payment-checkout" ? "#DC2626" : "#D97706"}
              strokeWidth={1.8}
              points={toPolyline(secondarySeries, yForSec)}
            />
          )}

          <polyline
            fill="none"
            stroke="#1B1A17"
            strokeWidth={1.6}
            strokeDasharray={frames.length === 0 ? "4 3" : undefined}
            points={toPolyline(arrivalSeries, yForRate)}
          />

          {processedSeries.length > 1 && (
            <polyline
              fill="none"
              stroke="#1B4DFF"
              strokeWidth={2}
              points={toPolyline(processedSeries, yForRate)}
            />
          )}

          <line
            x1={playheadX}
            y1={PAD_T - 2}
            x2={playheadX}
            y2={PAD_T + PLOT_H + 2}
            stroke="#1B4DFF"
            strokeWidth={1.6}
          />
          <circle
            cx={playheadX}
            cy={PAD_T - 2}
            r={3.5}
            fill="#1B4DFF"
          />

          {[0, Math.round(maxIndex * 0.25), Math.round(maxIndex * 0.5), Math.round(maxIndex * 0.75), maxIndex].map(
            (tick) => (
              <text
                key={tick}
                x={xForSec(tick)}
                y={CHART_H - 6}
                textAnchor="middle"
                fontSize="8.5"
                fontFamily="var(--font-mono), monospace"
                fill="#787168"
              >
                {tick}s
              </text>
            )
          )}
        </svg>
      </div>
    </div>
  );
}
