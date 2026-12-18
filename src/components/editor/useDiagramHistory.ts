"use client";

import { useCallback, useState } from "react";
import type { DiagramSnapshot } from "@/types/editor";

const MAX_HISTORY = 60;

interface HistoryState {
  past: DiagramSnapshot[];
  present: DiagramSnapshot;
  future: DiagramSnapshot[];
}

function cloneSnapshot(snapshot: DiagramSnapshot): DiagramSnapshot {
  return {
    nodes: snapshot.nodes.map((node) => ({
      ...node,
      position: { ...node.position },
      data: { ...node.data },
    })),
    edges: snapshot.edges.map((edge) => ({
      ...edge,
      data: edge.data ? { ...edge.data } : { label: "" },
    })),
  };
}

export function useDiagramHistory(initial: DiagramSnapshot) {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: cloneSnapshot(initial),
    future: [],
  }));

  const commit = useCallback(
    (updater: (current: DiagramSnapshot) => DiagramSnapshot) => {
      setHistory((prev) => {
        const next = cloneSnapshot(updater(prev.present));
        return {
          past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneSnapshot(prev.present)],
          present: next,
          future: [],
        };
      });
    },
    []
  );

  const commitWithBase = useCallback(
    (base: DiagramSnapshot, next: DiagramSnapshot) => {
      setHistory((prev) => ({
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneSnapshot(base)],
        present: cloneSnapshot(next),
        future: [],
      }));
    },
    []
  );

  const setLive = useCallback(
    (updater: (current: DiagramSnapshot) => DiagramSnapshot) => {
      setHistory((prev) => ({
        ...prev,
        present: updater(prev.present),
      }));
    },
    []
  );

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: cloneSnapshot(previous),
        future: [cloneSnapshot(prev.present), ...prev.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), cloneSnapshot(prev.present)],
        present: cloneSnapshot(next),
        future: prev.future.slice(1),
      };
    });
  }, []);

  const reset = useCallback((snapshot: DiagramSnapshot) => {
    setHistory({
      past: [],
      present: cloneSnapshot(snapshot),
      future: [],
    });
  }, []);

  return {
    snapshot: history.present,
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
