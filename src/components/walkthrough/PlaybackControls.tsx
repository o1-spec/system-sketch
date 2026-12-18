"use client";

import { AnimatePresence, motion } from "motion/react";
import type { DiagramNode, WalkthroughStep } from "@/types/walkthrough";

interface PlaybackControlsProps {
  nodes: DiagramNode[];
  displayedStep: WalkthroughStep;
  displayedStepIndex: number;
  stepIndex: number;
  totalSteps: number;
  isPlaying: boolean;
  canPrev: boolean;
  canNext: boolean;
  prefersReducedMotion: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRestart: () => void;
  onGoToStep: (index: number) => void;
}

export function PlaybackControls({
  nodes,
  displayedStep,
  displayedStepIndex,
  stepIndex,
  totalSteps,
  isPlaying,
  canPrev,
  canNext,
  prefersReducedMotion,
  onTogglePlay,
  onPrev,
  onNext,
  onRestart,
  onGoToStep,
}: PlaybackControlsProps) {
  const fromNode = nodes.find((n) => n.id === displayedStep.from);
  const toNode = nodes.find((n) => n.id === displayedStep.to);

  const stepLabel = `${String(displayedStepIndex + 1).padStart(2, "0")} / ${String(
    totalSteps
  ).padStart(2, "0")}`;

  return (
    <div className="border-t border-rule bg-paper/75 px-4 py-4 sm:px-5 sm:py-4">
      {/* Step progress segments */}
      <div
        className="mb-3.5 flex items-center gap-1.5"
        role="group"
        aria-label="Walkthrough steps"
      >
        {Array.from({ length: totalSteps }).map((_, idx) => {
          const isCurrent = idx === stepIndex;
          const isDone = idx < stepIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onGoToStep(idx)}
              aria-label={`Go to step ${idx + 1} of ${totalSteps}`}
              aria-current={isCurrent ? "step" : undefined}
              className="group relative h-4 flex-1 cursor-pointer rounded-xs py-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span
                className={`block h-[3px] w-full rounded-full transition-colors duration-200 ${
                  isCurrent
                    ? "bg-cobalt"
                    : isDone
                      ? "bg-cobalt/40 group-hover:bg-cobalt/65"
                      : "bg-rule-strong group-hover:bg-ink-subtle/60"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Caption & transport controls row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        {/* Anchored caption block */}
        <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tracking-wide text-ink-subtle">
            <span className="font-medium text-cobalt">{stepLabel}</span>
            <span aria-hidden="true" className="text-rule-strong">
              /
            </span>
            <span className="text-ink-muted">
              {fromNode?.label ?? displayedStep.from}{" "}
              <span aria-hidden="true" className="text-cobalt">
                →
              </span>{" "}
              {toNode?.label ?? displayedStep.to}
            </span>
            <span className="rounded-xs border border-rule bg-sheet px-1.5 py-0.5 text-[10px] text-ink-muted">
              {displayedStep.requestLabel}
            </span>
          </div>

          <div className="min-h-[3rem] sm:min-h-[2.75rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={displayedStep.id}
                initial={
                  prefersReducedMotion ? false : { opacity: 0, y: 3 }
                }
                animate={{ opacity: 1, y: 0 }}
                exit={
                  prefersReducedMotion ? undefined : { opacity: 0, y: -3 }
                }
                transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                className="text-sm leading-relaxed text-ink sm:text-[15px]"
              >
                {displayedStep.caption}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {/* Playback transport controls */}
        <div
          className="flex shrink-0 items-center gap-1.5 self-start sm:self-end"
          role="group"
          aria-label="Walkthrough playback controls"
        >
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause walkthrough" : "Play walkthrough"}
            aria-pressed={isPlaying}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm bg-ink px-3.5 text-xs font-medium text-sheet transition-colors hover:bg-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            {isPlaying ? (
              <>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="2" y="1.5" width="2.8" height="9" rx="0.6" />
                  <rect x="7.2" y="1.5" width="2.8" height="9" rx="0.6" />
                </svg>
                <span>Pause</span>
              </>
            ) : (
              <>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M2.5 1.75L10.25 6L2.5 10.25V1.75Z" />
                </svg>
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onPrev}
            disabled={!canPrev}
            aria-label="Previous step"
            title="Previous step"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule-strong disabled:hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8.75 3.25L5 7L8.75 10.75" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!canNext}
            aria-label="Next step"
            title="Next step"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule-strong disabled:hover:bg-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5.25 3.25L9 7L5.25 10.75" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart walkthrough"
            title="Restart walkthrough"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet text-ink transition-colors hover:border-ink hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3.25 6.5A3.75 3.75 0 1 1 4.4 9.2" />
              <path d="M3.25 3.5V6.5H6.25" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
