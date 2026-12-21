"use client";

import { useEffect, useState } from "react";

export interface TourStep {
  id: string;
  targetSelector: string;
  placement: "left" | "bottom" | "top";
  title: string;
  body: string;
}

interface CurriculumTourTooltipProps {
  steps: TourStep[];
  activeStepIndex: number | null;
  onStepChange: (nextIndex: number) => void;
  onDismiss: () => void;
}

interface MeasuredBox {
  top: number;
  left: number;
  width: number;
  height: number;
  vw: number;
  vh: number;
}

export function CurriculumTourTooltip({
  steps,
  activeStepIndex,
  onStepChange,
  onDismiss,
}: CurriculumTourTooltipProps) {
  const [box, setBox] = useState<MeasuredBox | null>(null);

  const step =
    activeStepIndex !== null ? (steps[activeStepIndex] ?? null) : null;

  useEffect(() => {
    if (!step) return;

    function measure() {
      if (!step) return;
      const el = document.querySelector(step.targetSelector);
      if (!el) {
        setBox(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setBox(null);
        return;
      }
      setBox({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
      });
    }

    const raf = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  useEffect(() => {
    if (activeStepIndex === null) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onDismiss();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeStepIndex, onDismiss]);

  if (!step || activeStepIndex === null || !box) return null;

  const cardWidth = 280;
  const cardEstHeight = 148;
  const gap = 14;
  const margin = 12;

  let top = box.top + box.height + gap;
  let left = box.left + box.width / 2 - cardWidth / 2;
  let caretSide: "top" | "bottom" | "right" = "top";

  if (step.placement === "left" && box.left >= cardWidth + gap + margin) {
    left = box.left - cardWidth - gap;
    top = Math.min(
      Math.max(margin, box.top + 36),
      box.vh - cardEstHeight - margin
    );
    caretSide = "right";
  } else if (step.placement === "top" && box.top >= cardEstHeight + gap + margin) {
    top = box.top - cardEstHeight - gap;
    left = Math.min(
      Math.max(margin, box.left + 24),
      box.vw - cardWidth - margin
    );
    caretSide = "bottom";
  } else {
    top = Math.min(
      box.top + box.height + gap,
      box.vh - cardEstHeight - margin
    );
    left = Math.min(
      Math.max(margin, box.left + box.width - cardWidth),
      box.vw - cardWidth - margin
    );
    caretSide = "top";
  }

  const isFirst = activeStepIndex === 0;
  const isLast = activeStepIndex === steps.length - 1;

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-40 rounded-md ring-2 ring-cobalt ring-offset-2 ring-offset-paper transition-all duration-200 motion-reduce:transition-none"
        style={{
          top: Math.max(2, box.top - 2),
          left: Math.max(2, box.left - 2),
          width: Math.min(box.vw - 4, box.width + 4),
          height: Math.min(box.vh - 4, box.height + 4),
        }}
      />

      <div
        role="dialog"
        aria-label={`Walkthrough step ${activeStepIndex + 1} of ${steps.length}: ${step.title}`}
        className="fixed z-50 w-[280px] rounded-lg border border-cobalt/40 bg-sheet p-3.5 text-ink shadow-[0_12px_32px_-12px_rgba(27,26,23,0.28)] transition-all duration-200 motion-reduce:transition-none"
        style={{ top, left }}
      >
        {caretSide === "right" && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 top-5 h-3 w-3 rotate-45 border-r border-t border-cobalt/40 bg-sheet"
          />
        )}
        {caretSide === "bottom" && (
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-8 h-3 w-3 rotate-45 border-b border-r border-cobalt/40 bg-sheet"
          />
        )}
        {caretSide === "top" && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 right-8 h-3 w-3 rotate-45 border-l border-t border-cobalt/40 bg-sheet"
          />
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-cobalt">
            Step {activeStepIndex + 1} of {steps.length}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="font-mono text-[10.5px] text-ink-subtle hover:text-ink"
          >
            Skip
          </button>
        </div>

        <h2 className="mt-1 font-display text-sm font-semibold text-ink">
          {step.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {step.body}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-rule pt-2.5">
          <button
            type="button"
            onClick={() => onStepChange(activeStepIndex - 1)}
            disabled={isFirst}
            className="rounded border border-rule bg-paper px-2.5 py-1 font-mono text-[10.5px] text-ink-muted hover:text-ink disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onDismiss();
              } else {
                onStepChange(activeStepIndex + 1);
              }
            }}
            className="rounded bg-cobalt px-3 py-1 font-mono text-[10.5px] font-medium text-white hover:bg-ink"
          >
            {isLast ? "Got it" : "Next →"}
          </button>
        </div>
      </div>
    </>
  );
}
