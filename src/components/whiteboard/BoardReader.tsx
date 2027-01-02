"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import Link from "next/link";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  computeCameraForRect,
  getElementBounds,
  getSelectionBounds,
} from "@/lib/whiteboard-geometry";
import {
  findScenarioAffectedElements,
  WALKTHROUGH_FAILURE_SCENARIOS,
} from "@/lib/walkthrough-failure-scenarios";
import type {
  CanvasBackground,
  Camera,
  GuidedStep,
  Point,
  Rect,
  WhiteboardElement,
} from "@/types/whiteboard";
import { getCanvasBackgroundColor } from "@/lib/canvas-background";
import {
  readStoredDarkTheme,
  THEME_CHANGE_EVENT,
} from "@/components/ui/ThemeToggle";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  useWhiteboardIdPrefix,
} from "./WhiteboardElementsLayer";

interface BoardReaderProps {
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  canvasBackground?: CanvasBackground;
  mode: "view" | "preview";
  initialWalkthroughActive?: boolean;
  initialStepIndex?: number;
  syncStepUrl?: boolean;
  sourceLabel?: string;
  backHref?: string;
  backLabel?: string;
  onDuplicateToEditor?: () => void;
  onExitPreview?: () => void;
  onRequestOpenFile?: () => void;
}

export function BoardReader({
  elements,
  steps,
  canvasBackground = "paper",
  mode,
  initialWalkthroughActive = false,
  initialStepIndex = 0,
  syncStepUrl = false,
  sourceLabel,
  backHref,
  backLabel,
  onDuplicateToEditor,
  onExitPreview,
  onRequestOpenFile,
}: BoardReaderProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const idPrefix = useWhiteboardIdPrefix();

  const [walkthroughActive, setWalkthroughActive] = useState(
    initialWalkthroughActive && steps.length > 0
  );
  const [stepIndex, setStepIndex] = useState(() =>
    steps.length > 0 ? Math.min(Math.max(initialStepIndex, 0), steps.length - 1) : 0
  );
  const [copiedStepLink, setCopiedStepLink] = useState(false);
  const [scenarioTriggeredStepId, setScenarioTriggeredStepId] = useState<
    string | null
  >(null);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    // Hydrate reader theme from stored/system preference after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDarkMode(readStoredDarkTheme());
    const onThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<{ dark?: boolean }>).detail;
      setDarkMode(
        typeof detail?.dark === "boolean" ? detail.dark : readStoredDarkTheme()
      );
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1000, height: 640 });
  const [camera, setCamera] = useState<Camera>({ x: 60, y: 60, zoom: 1 });
  const cameraRef = useRef<Camera>(camera);
  const cameraAnimRef = useRef<{ stop: () => void } | null>(null);
  const panStateRef = useRef<{ startClient: Point; startCamera: Camera } | null>(
    null
  );
  const activePointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStartRef = useRef<{
    distance: number;
    midpoint: Point;
    startCamera: Camera;
  } | null>(null);
  const hasInitializedCameraRef = useRef(false);

  const fullBoardBounds = useMemo(
    () => getSelectionBounds(elements),
    [elements]
  );

  const safeStepIndex =
    steps.length > 0 ? Math.min(Math.max(stepIndex, 0), steps.length - 1) : 0;
  const activeStep =
    walkthroughActive && steps.length > 0 ? steps[safeStepIndex] : null;
  const activeScenario = activeStep?.failureScenarioId
    ? WALKTHROUGH_FAILURE_SCENARIOS[activeStep.failureScenarioId]
    : null;
  const isScenarioActive = Boolean(
    activeStep && activeScenario && scenarioTriggeredStepId === activeStep.id
  );
  const affectedScenarioElements = useMemo(() => {
    if (!isScenarioActive || !activeScenario) return [];
    return findScenarioAffectedElements(activeScenario.id, elements);
  }, [isScenarioActive, activeScenario, elements]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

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

  const animateCameraTo = useCallback(
    (target: Camera, immediate = false) => {
      cameraAnimRef.current?.stop();
      if (immediate || prefersReducedMotion) {
        cameraRef.current = target;
        setCamera(target);
        return;
      }

      const from = cameraRef.current;
      const controls = animate(0, 1, {
        duration: 0.5,
        ease: [0.22, 1, 0.36, 1],
        onUpdate: (t) => {
          const next: Camera = {
            x: from.x + (target.x - from.x) * t,
            y: from.y + (target.y - from.y) * t,
            zoom: from.zoom + (target.zoom - from.zoom) * t,
          };
          cameraRef.current = next;
          setCamera(next);
        },
      });
      cameraAnimRef.current = controls;
    },
    [prefersReducedMotion]
  );

  const computeAndMoveToRect = useCallback(
    (rect: Rect, immediate = false) => {
      const padding = viewport.width < 560 ? 28 : 56;
      const next = computeCameraForRect(
        rect,
        viewport.width,
        viewport.height,
        padding,
        1.7,
        0.2
      );
      animateCameraTo(next, immediate);
    },
    [animateCameraTo, viewport.width, viewport.height]
  );

  const handleFitBoard = useCallback(
    (immediate = false) => {
      if (fullBoardBounds) {
        computeAndMoveToRect(fullBoardBounds, immediate);
      } else {
        animateCameraTo({ x: 60, y: 60, zoom: 1 }, immediate);
      }
    },
    [fullBoardBounds, computeAndMoveToRect, animateCameraTo]
  );

  useEffect(() => {
    const immediate = !hasInitializedCameraRef.current;
    const frame = window.requestAnimationFrame(() => {
      if (activeStep) {
        computeAndMoveToRect(activeStep.focus, immediate);
      } else if (!hasInitializedCameraRef.current) {
        handleFitBoard(true);
      }
      hasInitializedCameraRef.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeStep, computeAndMoveToRect, handleFitBoard]);

  useEffect(() => {
    if (!syncStepUrl || mode !== "view") return;
    const url = new URL(window.location.href);
    if (walkthroughActive && steps.length > 0) {
      url.searchParams.set("step", String(safeStepIndex + 1));
    } else {
      url.searchParams.delete("step");
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [syncStepUrl, mode, walkthroughActive, safeStepIndex, steps.length]);

  const handleCopyStepLink = useCallback(async () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("step", String(safeStepIndex + 1));
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedStepLink(true);
      window.setTimeout(() => setCopiedStepLink(false), 2000);
    } catch {
      return;
    }
  }, [safeStepIndex]);

  const handleStartWalkthrough = useCallback(() => {
    if (steps.length === 0) return;
    setStepIndex(0);
    setWalkthroughActive(true);
  }, [steps.length]);

  const handleExitWalkthrough = useCallback(() => {
    setWalkthroughActive(false);
    window.requestAnimationFrame(() => {
      handleFitBoard(false);
    });
  }, [handleFitBoard]);

  const handlePrevStep = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleNextStep = useCallback(() => {
    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  }, [steps.length]);

  const handleZoomBy = useCallback(
    (factor: number) => {
      const cam = cameraRef.current;
      const nextZoom = Math.min(2.6, Math.max(0.2, cam.zoom * factor));
      const cx = viewport.width / 2;
      const cy = viewport.height / 2;
      const worldX = (cx - cam.x) / cam.zoom;
      const worldY = (cy - cam.y) / cam.zoom;
      animateCameraTo({
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
        zoom: nextZoom,
      });
    },
    [animateCameraTo, viewport.width, viewport.height]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        (event.target.tagName === "INPUT" ||
          event.target.tagName === "TEXTAREA" ||
          event.target.isContentEditable)
      ) {
        return;
      }

      if (walkthroughActive) {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          handleNextStep();
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          handlePrevStep();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          handleExitWalkthrough();
          return;
        }
      } else if (event.key === "Escape" && mode === "preview" && onExitPreview) {
        event.preventDefault();
        onExitPreview();
        return;
      }

      if (event.key === "0" || event.key.toLowerCase() === "f") {
        if (!event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          handleFitBoard(false);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    walkthroughActive,
    handleNextStep,
    handlePrevStep,
    handleExitWalkthrough,
    handleFitBoard,
    mode,
    onExitPreview,
  ]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      cameraAnimRef.current?.stop();
      event.currentTarget.setPointerCapture(event.pointerId);
      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        pinchStartRef.current = {
          distance: Math.max(dist, 1),
          midpoint: mid,
          startCamera: { ...cameraRef.current },
        };
        panStateRef.current = null;
        return;
      }

      panStateRef.current = {
        startClient: { x: event.clientX, y: event.clientY },
        startCamera: { ...cameraRef.current },
      };
    },
    []
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (activePointersRef.current.has(event.pointerId)) {
        activePointersRef.current.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });
      }

      if (activePointersRef.current.size === 2 && pinchStartRef.current) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const rect = canvasBoxRef.current?.getBoundingClientRect();
        if (!rect) return;

        const { distance: startDist, midpoint: startMid, startCamera } =
          pinchStartRef.current;
        const scale = dist / startDist;
        const nextZoom = Math.min(2.6, Math.max(0.2, startCamera.zoom * scale));

        const startRelX = startMid.x - rect.left;
        const startRelY = startMid.y - rect.top;
        const curRelX = mid.x - rect.left;
        const curRelY = mid.y - rect.top;

        const worldX = (startRelX - startCamera.x) / startCamera.zoom;
        const worldY = (startRelY - startCamera.y) / startCamera.zoom;

        const next: Camera = {
          x: curRelX - worldX * nextZoom,
          y: curRelY - worldY * nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = next;
        setCamera(next);
        return;
      }

      const pan = panStateRef.current;
      if (!pan) return;
      const next: Camera = {
        x: pan.startCamera.x + (event.clientX - pan.startClient.x),
        y: pan.startCamera.y + (event.clientY - pan.startClient.y),
        zoom: pan.startCamera.zoom,
      };
      cameraRef.current = next;
      setCamera(next);
    },
    []
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      activePointersRef.current.delete(event.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
      if (activePointersRef.current.size === 0) {
        panStateRef.current = null;
      }
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    },
    []
  );

  const handleWheel = useCallback((event: ReactWheelEvent<SVGSVGElement>) => {
    cameraAnimRef.current?.stop();
    const cam = cameraRef.current;

    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const rect = canvasBoxRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const zoomFactor = Math.exp(-event.deltaY * 0.0025);
      const nextZoom = Math.min(2.6, Math.max(0.2, cam.zoom * zoomFactor));
      const worldX = (mouseX - cam.x) / cam.zoom;
      const worldY = (mouseY - cam.y) / cam.zoom;
      const next: Camera = {
        x: mouseX - worldX * nextZoom,
        y: mouseY - worldY * nextZoom,
        zoom: nextZoom,
      };
      cameraRef.current = next;
      setCamera(next);
    } else {
      const next: Camera = {
        x: cam.x - event.deltaX,
        y: cam.y - event.deltaY,
        zoom: cam.zoom,
      };
      cameraRef.current = next;
      setCamera(next);
    }
  }, []);

  const canPrev = safeStepIndex > 0;
  const canNext = safeStepIndex < steps.length - 1;
  const stepBadge = activeStep ? `0${safeStepIndex + 1}` : undefined;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-paper text-ink">

      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper/95 px-3 py-1.5 sm:px-5 sm:py-2">
        <div className="flex items-center gap-2.5">
          {mode === "view" ? (
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.6" />
                <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.6" fill="#EEF3FF" />
                <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
              </svg>
              <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">
                System Sketch
              </span>
            </Link>
          ) : (
            <div className="inline-flex items-center gap-2 text-ink">
              <span className="inline-block h-2 w-2 rounded-full bg-cobalt" aria-hidden="true" />
              <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">
                Reader Preview
              </span>
            </div>
          )}

          <span
            aria-hidden="true"
            className="hidden h-4 w-px bg-rule-strong sm:inline-block"
          />

          <span className="hidden font-mono text-[10.5px] tracking-[0.06em] text-ink-subtle uppercase sm:inline">
            {sourceLabel ??
              (mode === "preview"
                ? "Viewing as recipient"
                : "Read-only snapshot")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {steps.length > 0 && !walkthroughActive && (
            <button
              type="button"
              onClick={handleStartWalkthrough}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm bg-cobalt px-3 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <path d="M2.5 1.75L10.25 6L2.5 10.25V1.75Z" />
              </svg>
              <span>Start walkthrough</span>
              <span className="hidden font-mono text-[10px] opacity-85 sm:inline">
                ({steps.length})
              </span>
            </button>
          )}

          {walkthroughActive && (
            <button
              type="button"
              onClick={handleExitWalkthrough}
              className="inline-flex h-8 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              Exit walkthrough
            </button>
          )}

          {mode === "view" && onRequestOpenFile && !walkthroughActive && (
            <button
              type="button"
              onClick={onRequestOpenFile}
              className="inline-flex h-8 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-ink hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              Open file
            </button>
          )}

          {mode === "view" && onDuplicateToEditor && (
            <button
              type="button"
              onClick={onDuplicateToEditor}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm bg-ink px-3 text-xs font-medium text-sheet transition-colors hover:bg-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span>Duplicate &amp; edit</span>
            </button>
          )}

          {mode === "view" && backHref && (
            <Link
              href={backHref}
              className="hidden h-8 items-center rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt sm:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              ← {backLabel ?? "Back"}
            </Link>
          )}

          {mode === "view" && !walkthroughActive && !backHref && (
            <Link
              href="/boards"
              className="hidden h-8 items-center rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt sm:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              My Boards
            </Link>
          )}

          {mode === "preview" && onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm bg-ink px-3 text-xs font-medium text-sheet transition-colors hover:bg-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span>Back to editor</span>
            </button>
          )}
        </div>
      </header>

      <div
        ref={canvasBoxRef}
        className="relative min-h-0 flex-1 overflow-hidden bg-sheet"
      >
        <svg
          width={viewport.width}
          height={viewport.height}
          viewBox={`0 0 ${viewport.width} ${viewport.height}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className="block h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
          role="img"
          aria-label={
            activeStep
              ? `Walkthrough step ${safeStepIndex + 1} of ${steps.length}: ${activeStep.title}`
              : `Shared whiteboard with ${elements.length} objects`
          }
        >
          <WhiteboardDefs idPrefix={idPrefix} />

          <rect
            x="0"
            y="0"
            width={viewport.width}
            height={viewport.height}
            fill={getCanvasBackgroundColor(canvasBackground, darkMode)}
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
              x="-4000"
              y="-4000"
              width="10000"
              height="10000"
              fill={`url(#${idPrefix}-grid-major)`}
            />

            <WhiteboardElementsLayer
              elements={elements}
              idPrefix={idPrefix}
              activeFocusRect={activeStep?.focus ?? null}
              activeStepBadge={stepBadge}
            />

            {isScenarioActive && activeScenario && (
              <g pointerEvents="none" aria-hidden="true">
                {affectedScenarioElements.map((el) => {
                  const b = getElementBounds(el, elements);
                  return (
                    <g key={`fail-halo-${el.id}`}>
                      <rect
                        x={b.x - 6}
                        y={b.y - 6}
                        width={b.width + 12}
                        height={b.height + 12}
                        rx="7"
                        fill="#DC2626"
                        fillOpacity="0.1"
                        stroke="#DC2626"
                        strokeWidth="2"
                        strokeDasharray="6 3"
                      />
                      <g transform={`translate(${b.x + b.width - 54}, ${b.y - 12})`}>
                        <rect width="58" height="16" rx="3" fill="#DC2626" />
                        <text
                          x="29"
                          y="11"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="8.5"
                          fontWeight="700"
                          className="font-mono select-none"
                        >
                          {activeScenario.badgeText}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        </svg>

        {elements.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <p className="rounded-sm border border-rule-strong bg-paper/90 px-3.5 py-2 font-mono text-xs text-ink-subtle">
              This board snapshot is blank.
            </p>
          </div>
        )}

        <div
          className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-10 flex items-center gap-1 rounded-sm border border-rule-strong bg-paper/95 p-1 shadow-[0_1px_2px_rgba(27,26,23,0.06)]"
          role="group"
          aria-label="Board zoom controls"
        >
          <button
            type="button"
            onClick={() => handleZoomBy(1 / 1.2)}
            aria-label="Zoom out"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet sm:h-7 sm:w-7 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
          >
            −
          </button>
          <span className="min-w-[38px] text-center font-mono text-[10.5px] text-ink-muted">
            {Math.round(camera.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomBy(1.2)}
            aria-label="Zoom in"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xs text-ink hover:bg-sheet sm:h-7 sm:w-7 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
          >
            +
          </button>
          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-rule-strong" />
          <button
            type="button"
            onClick={() => handleFitBoard(false)}
            aria-label="Fit board to screen"
            className="inline-flex h-8 cursor-pointer items-center px-2 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink sm:h-7 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
          >
            Fit
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {activeStep && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 12 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            className="z-20 shrink-0 border-t border-rule-strong bg-paper px-3.5 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5"
          >
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
              <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
                <div className="mb-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tracking-[0.06em] uppercase">
                  <span className="font-medium text-cobalt">
                    {safeStepIndex + 1} of {steps.length}
                  </span>
                  <span aria-hidden="true" className="text-rule-strong">
                    /
                  </span>
                  <span className="truncate font-medium text-ink">{activeStep.title}</span>
                  {mode === "view" && (
                    <button
                      type="button"
                      onClick={() => void handleCopyStepLink()}
                      title="Copy direct link to this step"
                      className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-xs border border-rule-strong bg-sheet px-1.5 py-0.5 font-mono text-[9.5px] font-medium tracking-normal text-ink-muted normal-case transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
                    >
                      {copiedStepLink ? "Copied step link ✓" : "Copy step link"}
                    </button>
                  )}
                  {activeScenario && (
                    <button
                      type="button"
                      onClick={() =>
                        setScenarioTriggeredStepId(
                          isScenarioActive ? null : activeStep.id
                        )
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-xs border px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-normal normal-case transition-colors ${
                        isScenarioActive
                          ? "border-[#DC2626] bg-[#DC2626] text-white"
                          : "border-[#DC2626]/45 bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#DC2626] hover:text-white"
                      }`}
                    >
                      {isScenarioActive
                        ? activeScenario.resetLabel
                        : `⚡ ${activeScenario.triggerLabel}`}
                    </button>
                  )}
                </div>

                {activeStep.caption ? (
                  <p className="max-h-20 overflow-y-auto text-sm leading-snug text-ink-muted sm:max-h-28 sm:leading-relaxed sm:text-[15px]">
                    {isScenarioActive && activeScenario
                      ? activeScenario.explanation
                      : activeStep.caption}
                  </p>
                ) : (
                  <p className="text-sm text-ink-subtle italic">
                    Walkthrough focus area
                  </p>
                )}

                {activeScenario && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {(isScenarioActive
                      ? activeScenario.failureMetrics
                      : activeScenario.normalMetrics
                    ).map((m) => (
                      <span
                        key={m.label}
                        className={`inline-flex items-center gap-1 rounded-xs border px-2 py-0.5 font-mono text-[10px] ${
                          "alert" in m && m.alert
                            ? "border-[#DC2626]/40 bg-[#FEF2F2] text-[#B91C1C]"
                            : "border-rule bg-sheet text-ink-muted"
                        }`}
                      >
                        <span className="opacity-75">{m.label}:</span>
                        <strong className="font-semibold">{m.value}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div
                className="flex shrink-0 items-center justify-between gap-2 sm:justify-end"
                role="group"
                aria-label="Walkthrough playback navigation"
              >
                <button
                  type="button"
                  onClick={handleExitWalkthrough}
                  className="inline-flex min-h-[40px] cursor-pointer items-center rounded-sm border border-rule bg-sheet px-2.5 text-xs font-medium text-ink-muted hover:border-ink hover:text-ink sm:hidden"
                >
                  Full board
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    disabled={!canPrev}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    <span aria-hidden="true">←</span>
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextStep}
                    disabled={!canNext}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-sm bg-ink px-4 text-xs font-medium text-sheet transition-colors hover:bg-cobalt disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    <span>Next</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
