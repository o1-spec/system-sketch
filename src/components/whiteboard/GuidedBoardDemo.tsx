"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { computeCameraForRect } from "@/lib/whiteboard-geometry";
import type { Camera, GuidedStep, WhiteboardElement } from "@/types/whiteboard";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  useWhiteboardIdPrefix,
} from "./WhiteboardElementsLayer";

export interface GuidedBoardDemoHandle {
  focusDemo: () => void;
}

interface GuidedBoardDemoProps {
  elements: WhiteboardElement[];
  steps: GuidedStep[];
}

export const GuidedBoardDemo = forwardRef<
  GuidedBoardDemoHandle,
  GuidedBoardDemoProps
>(function GuidedBoardDemo({ elements, steps }, ref) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const idPrefix = useWhiteboardIdPrefix();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [viewport, setViewport] = useState({ width: 820, height: 460 });

  const activeStep = steps[Math.min(stepIndex, steps.length - 1)];

  const targetCamera = useMemo(
    () =>
      computeCameraForRect(
        activeStep.focus,
        viewport.width,
        viewport.height,
        viewport.width < 520 ? 28 : 48,
        1.55,
        0.35
      ),
    [activeStep.focus, viewport.width, viewport.height]
  );

  const [camera, setCamera] = useState<Camera>(targetCamera);
  const cameraRef = useRef<Camera>(targetCamera);

  useEffect(() => {
    const el = canvasBoxRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const from = cameraRef.current;
    const to = targetCamera;

    if (prefersReducedMotion) {
      cameraRef.current = to;
      const frame = window.requestAnimationFrame(() => setCamera(to));
      return () => window.cancelAnimationFrame(frame);
    }

    const controls = animate(0, 1, {
      duration: 0.55,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (t) => {
        const next: Camera = {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
          zoom: from.zoom + (to.zoom - from.zoom) * t,
        };
        cameraRef.current = next;
        setCamera(next);
      },
    });

    return () => controls.stop();
  }, [targetCamera, prefersReducedMotion]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleNext = useCallback(() => {
    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  }, [steps.length]);

  useImperativeHandle(
    ref,
    () => ({
      focusDemo: () => {
        if (containerRef.current) {
          containerRef.current.scrollIntoView({
            behavior: prefersReducedMotion ? "auto" : "smooth",
            block: "center",
          });
        }
        setStepIndex((current) => (current + 1) % steps.length);
      },
    }),
    [prefersReducedMotion, steps.length]
  );

  const touchStartXRef = useRef<number | null>(null);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length === 1) {
      touchStartXRef.current = event.touches[0].clientX;
    }
  }, []);

  const handleTouchEnd = useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      const startX = touchStartXRef.current;
      touchStartXRef.current = null;
      if (startX === null || event.changedTouches.length === 0) return;
      const dx = event.changedTouches[0].clientX - startX;
      if (Math.abs(dx) < 42) return;
      if (dx < 0) handleNext();
      else handlePrev();
    },
    [handleNext, handlePrev]
  );

  const canPrev = stepIndex > 0;
  const canNext = stepIndex < steps.length - 1;
  const stepBadge = `0${stepIndex + 1}`;

  return (
    <section
      ref={containerRef}
      id="walkthrough-demo"
      aria-label="Interactive whiteboard walkthrough demo"
      className="w-full overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.04),0_14px_34px_-22px_rgba(27,26,23,0.14)]"
    >

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/85 px-3.5 py-2 sm:px-5 sm:py-2.5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Walkthrough steps"
        >
          <span className="mr-1 hidden font-mono text-[10px] tracking-[0.12em] text-ink-subtle uppercase sm:inline">
            Guided View
          </span>
          {steps.map((step, idx) => {
            const active = idx === stepIndex;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStepIndex(idx)}
                className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
                  active
                    ? "border border-cobalt/35 bg-cobalt-tint text-cobalt"
                    : "border border-transparent text-ink-muted hover:border-rule-strong hover:bg-sheet hover:text-ink"
                }`}
              >
                <span className="font-mono text-[10px] opacity-70">
                  0{idx + 1}
                </span>
                <span className="hidden sm:inline">{step.title}</span>
              </button>
            );
          })}
        </div>

        <span className="font-mono text-[10.5px] tracking-[0.08em] text-ink-subtle uppercase">
          {stepBadge} / 0{steps.length}
        </span>
      </div>

      <div
        ref={canvasBoxRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative h-[270px] w-full overflow-hidden bg-sheet sm:h-[400px] lg:h-[460px]"
      >
        <svg
          width={viewport.width}
          height={viewport.height}
          viewBox={`0 0 ${viewport.width} ${viewport.height}`}
          className="block h-full w-full select-none"
          role="img"
          aria-label={`Whiteboard step ${stepIndex + 1} of ${steps.length}: ${activeStep.title}. ${activeStep.caption}`}
        >
          <WhiteboardDefs idPrefix={idPrefix} />

          <rect
            x="0"
            y="0"
            width={viewport.width}
            height={viewport.height}
            fill="#FCFBF8"
          />
          <rect
            x="0"
            y="0"
            width={viewport.width}
            height={viewport.height}
            filter={`url(#${idPrefix}-paper-grain)`}
            opacity="0.04"
          />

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

            <WhiteboardElementsLayer
              elements={elements}
              idPrefix={idPrefix}
              activeFocusRect={activeStep.focus}
              activeStepBadge={stepBadge}
            />
          </g>
        </svg>
      </div>

      <div className="border-t border-rule bg-paper/80 px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
          <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeStep.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -3 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
              >
                <p className="font-mono text-[11px] font-medium tracking-[0.06em] text-cobalt uppercase">
                  Step {stepIndex + 1} of {steps.length} · {activeStep.title}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-ink sm:text-[15px]">
                  {activeStep.caption}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div
            className="flex shrink-0 items-center gap-2 self-start sm:self-end"
            role="group"
            aria-label="Walkthrough step navigation"
          >
            <button
              type="button"
              onClick={handlePrev}
              disabled={!canPrev}
              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-rule-strong sm:h-9 sm:flex-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span aria-hidden="true">←</span>
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              disabled={!canNext}
              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm bg-ink px-4 text-xs font-medium text-sheet transition-colors hover:bg-cobalt disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-ink sm:h-9 sm:flex-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span>Next</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
});
