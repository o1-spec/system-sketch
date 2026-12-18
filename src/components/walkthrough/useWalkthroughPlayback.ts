"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WalkthroughRoute, WalkthroughStep } from "@/types/walkthrough";

export type StepPhase = "traveling" | "arrived";

const TRAVEL_DURATION_MS = 680;
const READ_DURATION_MS = 3500;
const REDUCED_MOTION_READ_MS = 3800;

export interface WalkthroughPlaybackState {
  activeRoute: WalkthroughRoute;
  activeRouteId: string;
  stepIndex: number;
  displayedStepIndex: number;
  activeStep: WalkthroughStep;
  displayedStep: WalkthroughStep;
  isPlaying: boolean;
  phase: StepPhase;
  pulseKey: number;
  totalSteps: number;
  canPrev: boolean;
  canNext: boolean;
  travelDurationSec: number;
  selectRoute: (routeId: string) => void;
  togglePlay: () => void;
  startPlayback: () => void;
  pausePlayback: () => void;
  nextStep: () => void;
  prevStep: () => void;
  restart: () => void;
  goToStep: (index: number) => void;
}

export function useWalkthroughPlayback(
  routes: WalkthroughRoute[],
  prefersReducedMotion: boolean
): WalkthroughPlaybackState {
  const [activeRouteId, setActiveRouteId] = useState<string>(routes[0].id);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [displayedStepIndex, setDisplayedStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [phase, setPhase] = useState<StepPhase>("arrived");
  const [pulseKey, setPulseKey] = useState<number>(0);
  const hasPlayedOnceRef = useRef<boolean>(false);

  const activeRoute =
    routes.find((route) => route.id === activeRouteId) ?? routes[0];
  const totalSteps = activeRoute.steps.length;
  const safeStepIndex = Math.min(stepIndex, totalSteps - 1);
  const effectivePhase: StepPhase = prefersReducedMotion ? "arrived" : phase;
  const safeDisplayedIndex = prefersReducedMotion
    ? safeStepIndex
    : Math.min(displayedStepIndex, totalSteps - 1);
  const activeStep = activeRoute.steps[safeStepIndex];
  const displayedStep = activeRoute.steps[safeDisplayedIndex];

  const triggerStepTransition = useCallback(
    (targetIndex: number) => {
      setStepIndex(targetIndex);
      if (prefersReducedMotion) {
        setDisplayedStepIndex(targetIndex);
        setPhase("arrived");
      } else {
        setPhase("traveling");
        setPulseKey((k) => k + 1);
      }
    },
    [prefersReducedMotion]
  );

  // Transition from traveling -> arrived once the pulse reaches its destination
  useEffect(() => {
    if (effectivePhase !== "traveling") return;

    const timer = window.setTimeout(() => {
      setDisplayedStepIndex(safeStepIndex);
      setPhase("arrived");
    }, TRAVEL_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [effectivePhase, safeStepIndex, pulseKey]);

  // Auto-advance to the next step after giving the reader time to read
  useEffect(() => {
    if (!isPlaying || effectivePhase !== "arrived") return;

    const readDuration = prefersReducedMotion
      ? REDUCED_MOTION_READ_MS
      : READ_DURATION_MS;

    const timer = window.setTimeout(() => {
      if (safeStepIndex < totalSteps - 1) {
        triggerStepTransition(safeStepIndex + 1);
      } else {
        setIsPlaying(false);
      }
    }, readDuration);

    return () => window.clearTimeout(timer);
  }, [
    isPlaying,
    effectivePhase,
    safeStepIndex,
    totalSteps,
    prefersReducedMotion,
    triggerStepTransition,
  ]);

  const selectRoute = useCallback((routeId: string) => {
    setActiveRouteId(routeId);
    setStepIndex(0);
    setDisplayedStepIndex(0);
    setIsPlaying(false);
    setPhase("arrived");
    setPulseKey(0);
    hasPlayedOnceRef.current = false;
  }, []);

  const startPlayback = useCallback(() => {
    setIsPlaying(true);

    if (safeStepIndex >= totalSteps - 1) {
      // Restart from step 1 if already at the end
      hasPlayedOnceRef.current = true;
      setDisplayedStepIndex(0);
      triggerStepTransition(0);
      return;
    }

    if (safeStepIndex === 0 && !hasPlayedOnceRef.current) {
      // First time starting playback: animate step 1 immediately
      hasPlayedOnceRef.current = true;
      triggerStepTransition(0);
      return;
    }

    // Resuming mid-route: advance immediately to the next step for crisp response
    hasPlayedOnceRef.current = true;
    triggerStepTransition(safeStepIndex + 1);
  }, [safeStepIndex, totalSteps, triggerStepTransition]);

  const pausePlayback = useCallback(() => {
    setIsPlaying(false);
    if (phase === "traveling") {
      setDisplayedStepIndex(safeStepIndex);
      setPhase("arrived");
    }
  }, [phase, safeStepIndex]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pausePlayback();
    } else {
      startPlayback();
    }
  }, [isPlaying, pausePlayback, startPlayback]);

  const nextStep = useCallback(() => {
    if (safeStepIndex >= totalSteps - 1) return;
    hasPlayedOnceRef.current = true;
    triggerStepTransition(safeStepIndex + 1);
  }, [safeStepIndex, totalSteps, triggerStepTransition]);

  const prevStep = useCallback(() => {
    if (safeStepIndex <= 0) return;
    hasPlayedOnceRef.current = true;
    triggerStepTransition(safeStepIndex - 1);
  }, [safeStepIndex, triggerStepTransition]);

  const restart = useCallback(() => {
    hasPlayedOnceRef.current = false;
    setDisplayedStepIndex(0);
    if (isPlaying) {
      hasPlayedOnceRef.current = true;
      triggerStepTransition(0);
    } else {
      setStepIndex(0);
      setPhase("arrived");
      setPulseKey(0);
    }
  }, [isPlaying, triggerStepTransition]);

  const goToStep = useCallback(
    (index: number) => {
      if (index < 0 || index >= totalSteps) return;
      hasPlayedOnceRef.current = true;
      triggerStepTransition(index);
    },
    [totalSteps, triggerStepTransition]
  );

  return {
    activeRoute,
    activeRouteId: activeRoute.id,
    stepIndex: safeStepIndex,
    displayedStepIndex: safeDisplayedIndex,
    activeStep,
    displayedStep,
    isPlaying,
    phase: effectivePhase,
    pulseKey,
    totalSteps,
    canPrev: safeStepIndex > 0,
    canNext: safeStepIndex < totalSteps - 1,
    travelDurationSec: TRAVEL_DURATION_MS / 1000,
    selectRoute,
    togglePlay,
    startPlayback,
    pausePlayback,
    nextStep,
    prevStep,
    restart,
    goToStep,
  };
}
