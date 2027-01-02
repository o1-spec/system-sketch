import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";

const PENDING_PREFIX = "system-sketch:cloud-pending:v1:";

export interface PendingCloudEdit {
  boardId: string;
  baseRevision: number;
  title: string;
  canvasBackground: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  savedAt: string;
}

export function writePendingCloudEdit(edit: PendingCloudEdit): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${PENDING_PREFIX}${edit.boardId}`,
      JSON.stringify(edit)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function readPendingCloudEdit(boardId: string): PendingCloudEdit | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${PENDING_PREFIX}${boardId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCloudEdit>;
    if (
      parsed &&
      parsed.boardId === boardId &&
      typeof parsed.baseRevision === "number" &&
      typeof parsed.title === "string" &&
      Array.isArray(parsed.elements) &&
      Array.isArray(parsed.steps)
    ) {
      return parsed as PendingCloudEdit;
    }
  } catch {
    return null;
  }
  return null;
}

export function clearPendingCloudEdit(boardId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${PENDING_PREFIX}${boardId}`);
  } catch {
    // Ignore
  }
}
