import { createId } from "@/lib/whiteboard-geometry";
import type { PortableBoardSnapshot } from "@/lib/snapshot-codec";
import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";
import { isCanvasBackground } from "@/lib/canvas-background";

const LEGACY_SINGLE_BOARD_KEY = "system-sketch:whiteboard:v1";
const BOARDS_INDEX_KEY = "system-sketch:boards:index:v1";
const BOARD_RECORD_PREFIX = "system-sketch:board:v1:";
const LEGACY_MIGRATED_ID = "board-legacy-migrated";

export interface BoardMeta {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  elementCount: number;
  stepCount: number;
}

export interface StoredBoardRecord {
  version: 1;
  id: string;
  title: string;
  canvasBackground?: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  createdAt: string;
  updatedAt: string;
}

export interface BoardListEntry extends BoardMeta {
  canvasBackground: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
}

function boardKey(id: string): string {
  return `${BOARD_RECORD_PREFIX}${id}`;
}

function deepCloneElements(elements: WhiteboardElement[]): WhiteboardElement[] {
  return elements.map((el) => {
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
  });
}

function deepCloneSteps(steps: GuidedStep[]): GuidedStep[] {
  return steps.map((s) => ({
    ...s,
    focus: { ...s.focus },
  }));
}

function readIndex(): BoardMeta[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BOARDS_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BoardMeta =>
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.title === "string"
    );
  } catch {
    return [];
  }
}

function writeIndex(index: BoardMeta[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BOARDS_INDEX_KEY, JSON.stringify(index));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getBoard(id: string): StoredBoardRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(boardKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBoardRecord>;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.id === "string" &&
      Array.isArray(parsed.elements) &&
      Array.isArray(parsed.steps)
    ) {
      return {
        version: 1,
        id: parsed.id,
        title:
          typeof parsed.title === "string" && parsed.title.trim()
            ? parsed.title
            : "Untitled Board",
        canvasBackground: isCanvasBackground(parsed.canvasBackground)
          ? parsed.canvasBackground
          : "paper",
        elements: parsed.elements,
        steps: parsed.steps,
        createdAt:
          typeof parsed.createdAt === "string"
            ? parsed.createdAt
            : new Date().toISOString(),
        updatedAt:
          typeof parsed.updatedAt === "string"
            ? parsed.updatedAt
            : new Date().toISOString(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveBoard(record: StoredBoardRecord): void {
  if (typeof window === "undefined") return;
  const now = record.updatedAt || new Date().toISOString();
  const normalized: StoredBoardRecord = {
    ...record,
    version: 1,
    title: record.title.trim() || "Untitled Board",
    canvasBackground: isCanvasBackground(record.canvasBackground)
      ? record.canvasBackground
      : "paper",
    updatedAt: now,
  };

  try {
    window.localStorage.setItem(boardKey(normalized.id), JSON.stringify(normalized));
  } catch {
    // Ignore quota errors
  }

  const index = readIndex();
  const meta: BoardMeta = {
    id: normalized.id,
    title: normalized.title,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    elementCount: normalized.elements.length,
    stepCount: normalized.steps.length,
  };

  const existingIdx = index.findIndex((b) => b.id === normalized.id);
  if (existingIdx >= 0) {
    index[existingIdx] = meta;
  } else {
    index.unshift(meta);
  }
  writeIndex(index);
}

export function migrateLegacyBoardIfNeeded(): void {
  if (typeof window === "undefined") return;
  try {
    const legacyRaw = window.localStorage.getItem(LEGACY_SINGLE_BOARD_KEY);
    if (!legacyRaw) return;

    const index = readIndex();
    if (
      index.some((b) => b.id === LEGACY_MIGRATED_ID) ||
      window.localStorage.getItem(boardKey(LEGACY_MIGRATED_ID)) !== null
    ) {
      return;
    }

    const parsed = JSON.parse(legacyRaw) as {
      version?: number;
      elements?: WhiteboardElement[];
      steps?: GuidedStep[];
      updatedAt?: string;
    };

    if (
      !parsed ||
      !Array.isArray(parsed.elements) ||
      !Array.isArray(parsed.steps)
    ) {
      return;
    }

    if (parsed.elements.length === 0 && parsed.steps.length === 0) {
      return;
    }

    const timestamp =
      typeof parsed.updatedAt === "string"
        ? parsed.updatedAt
        : new Date().toISOString();

    const migrated: StoredBoardRecord = {
      version: 1,
      id: LEGACY_MIGRATED_ID,
      title: "Saved Board",
      elements: deepCloneElements(parsed.elements),
      steps: deepCloneSteps(parsed.steps),
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    saveBoard(migrated);
  } catch {
    // Ignore corrupt legacy data
  }
}

export function listBoards(): BoardListEntry[] {
  migrateLegacyBoardIfNeeded();
  const index = readIndex();
  const entries: BoardListEntry[] = [];

  for (const meta of index) {
    const full = getBoard(meta.id);
    if (!full) continue;
    entries.push({
      ...meta,
      title: full.title,
      canvasBackground: full.canvasBackground ?? "paper",
      updatedAt: full.updatedAt,
      createdAt: full.createdAt,
      elementCount: full.elements.length,
      stepCount: full.steps.length,
      elements: full.elements,
      steps: full.steps,
    });
  }

  entries.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return entries;
}

export function createBoard(options: {
  title?: string;
  elements?: WhiteboardElement[];
  steps?: GuidedStep[];
  canvasBackground?: CanvasBackground;
}): StoredBoardRecord {
  const now = new Date().toISOString();
  const record: StoredBoardRecord = {
    version: 1,
    id: createId("board"),
    title: options.title?.trim() || "Untitled Board",
    canvasBackground: options.canvasBackground ?? "paper",
    elements: deepCloneElements(options.elements ?? []),
    steps: deepCloneSteps(options.steps ?? []),
    createdAt: now,
    updatedAt: now,
  };
  saveBoard(record);
  return record;
}

export function importBoardFromSnapshot(
  snapshot: PortableBoardSnapshot,
  title: string
): StoredBoardRecord {
  return createBoard({
    title: title.trim() || "Imported Board",
    canvasBackground: snapshot.canvasBackground ?? "paper",
    elements: snapshot.elements,
    steps: snapshot.steps,
  });
}

export function renameBoard(id: string, nextTitle: string): StoredBoardRecord | null {
  const existing = getBoard(id);
  if (!existing) return null;
  const updated: StoredBoardRecord = {
    ...existing,
    title: nextTitle.trim() || "Untitled Board",
    updatedAt: new Date().toISOString(),
  };
  saveBoard(updated);
  return updated;
}

export function duplicateBoard(id: string): StoredBoardRecord | null {
  const existing = getBoard(id);
  if (!existing) return null;
  return createBoard({
    title: `${existing.title} (Copy)`,
    canvasBackground: existing.canvasBackground ?? "paper",
    elements: existing.elements,
    steps: existing.steps,
  });
}

export function deleteBoard(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(boardKey(id));
  } catch {
    // Ignore
  }
  const nextIndex = readIndex().filter((b) => b.id !== id);
  writeIndex(nextIndex);
}

export function formatRelativeTime(isoDate: string): string {
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return "Recently";
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "Yesterday";
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(isoDate).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function toSafeFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${slug || "system-sketch-board"}.systemsketch`;
}
