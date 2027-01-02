"use client";

import { useCallback, useState } from "react";
import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";

const MAX_HISTORY = 80;

export interface BoardState {
  canvasBackground: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
}

interface HistoryStack {
  past: BoardState[];
  present: BoardState;
  future: BoardState[];
}

function cloneBoardState(state: BoardState): BoardState {
  return {
    canvasBackground: state.canvasBackground,
    elements: state.elements.map((el) => {
      if (el.type === "freehand") {
        return { ...el, points: el.points.map((p) => ({ ...p })) };
      }
      if (el.type === "arrow") {
        return {
          ...el,
          start: { ...el.start },
          end: { ...el.end },
          startBinding: el.startBinding ? { ...el.startBinding } : null,
          endBinding: el.endBinding ? { ...el.endBinding } : null,
        };
      }
      return { ...el };
    }),
    steps: state.steps.map((s) => ({ ...s, focus: { ...s.focus } })),
  };
}

export function useWhiteboardHistory(initial: BoardState) {
  const [history, setHistory] = useState<HistoryStack>(() => ({
    past: [],
    present: cloneBoardState(initial),
    future: [],
  }));

  const commit = useCallback((updater: (current: BoardState) => BoardState) => {
    setHistory((prev) => {
      const next = cloneBoardState(updater(prev.present));
      return {
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneBoardState(prev.present)],
        present: next,
        future: [],
      };
    });
  }, []);

  const commitWithBase = useCallback((base: BoardState, next: BoardState) => {
    setHistory((prev) => ({
      past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneBoardState(base)],
      present: cloneBoardState(next),
      future: [],
    }));
  }, []);

  const setLive = useCallback((updater: (current: BoardState) => BoardState) => {
    setHistory((prev) => ({
      ...prev,
      present: updater(prev.present),
    }));
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: cloneBoardState(previous),
        future: [cloneBoardState(prev.present), ...prev.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneBoardState(prev.present)],
        present: cloneBoardState(next),
        future: prev.future.slice(1),
      };
    });
  }, []);

  const reset = useCallback((next: BoardState) => {
    setHistory({
      past: [],
      present: cloneBoardState(next),
      future: [],
    });
  }, []);

  return {
    board: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    commit,
    commitWithBase,
    setLive,
    undo,
    redo,
    reset,
  };
}
