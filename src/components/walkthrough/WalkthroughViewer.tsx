"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { useReducedMotion } from "motion/react";
import type { SystemDiagram } from "@/types/walkthrough";
import { DiagramCanvas } from "./DiagramCanvas";
import { PlaybackControls } from "./PlaybackControls";
import { useWalkthroughPlayback } from "./useWalkthroughPlayback";

export interface WalkthroughViewerHandle {
  playAndReveal: () => void;
}

interface WalkthroughViewerProps {
  diagram: SystemDiagram;
}

export const WalkthroughViewer = forwardRef<
  WalkthroughViewerHandle,
  WalkthroughViewerProps
>(function WalkthroughViewer({ diagram }, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = Boolean(useReducedMotion());

  const playback = useWalkthroughPlayback(diagram.routes, prefersReducedMotion);

  useImperativeHandle(
    ref,
    () => ({
      playAndReveal: () => {
        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const inView =
            rect.top >= 16 && rect.bottom <= window.innerHeight - 16;
          if (!inView) {
            containerRef.current.scrollIntoView({
              behavior: prefersReducedMotion ? "auto" : "smooth",
              block: "center",
            });
          }
        }
        playback.startPlayback();
      },
    }),
    [playback, prefersReducedMotion]
  );

  return (
    <section
      ref={containerRef}
      id="walkthrough-demo"
      aria-label={`${diagram.title} interactive walkthrough`}
      className="w-full overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.04),0_12px_32px_-20px_rgba(27,26,23,0.12)]"
    >
      {/* Top drafting toolbar: route switcher + status indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper/80 px-4 py-2.5 sm:px-5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Walkthrough routes"
        >
          <span className="mr-1.5 hidden font-mono text-[10px] uppercase tracking-[0.12em] text-ink-subtle sm:inline">
            Route
          </span>
          {diagram.routes.map((route, idx) => {
            const isSelected = route.id === playback.activeRouteId;
            return (
              <button
                key={route.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => playback.selectRoute(route.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                  isSelected
                    ? "border border-cobalt/35 bg-cobalt-tint text-cobalt"
                    : "border border-transparent text-ink-muted hover:border-rule-strong hover:bg-sheet hover:text-ink"
                }`}
              >
                <span className="font-mono text-[10px] opacity-70">
                  0{idx + 1}
                </span>
                <span>{route.name}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-subtle">
          <span
            aria-hidden="true"
            className={`inline-block h-1.5 w-1.5 rounded-full ${
              playback.isPlaying ? "bg-cobalt" : "bg-rule-strong"
            }`}
          />
          <span>{playback.isPlaying ? "Playing" : "Paused"}</span>
        </div>
      </div>

      {/* Architecture diagram canvas */}
      <DiagramCanvas
        diagram={diagram}
        activeRoute={playback.activeRoute}
        activeStep={playback.activeStep}
        stepIndex={playback.stepIndex}
        phase={playback.phase}
        pulseKey={playback.pulseKey}
        travelDurationSec={playback.travelDurationSec}
        prefersReducedMotion={prefersReducedMotion}
      />

      {/* Anchored caption & playback controls */}
      <PlaybackControls
        nodes={diagram.nodes}
        displayedStep={playback.displayedStep}
        displayedStepIndex={playback.displayedStepIndex}
        stepIndex={playback.stepIndex}
        totalSteps={playback.totalSteps}
        isPlaying={playback.isPlaying}
        canPrev={playback.canPrev}
        canNext={playback.canNext}
        prefersReducedMotion={prefersReducedMotion}
        onTogglePlay={playback.togglePlay}
        onPrev={playback.prevStep}
        onNext={playback.nextStep}
        onRestart={playback.restart}
        onGoToStep={playback.goToStep}
      />
    </section>
  );
});
