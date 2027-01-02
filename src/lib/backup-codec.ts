import {
  SNAPSHOT_FORMAT,
  SNAPSHOT_VERSION,
  validateSnapshot,
} from "@/lib/snapshot-codec";
import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";

export const BACKUP_FORMAT = "system-sketch-backup" as const;
export const BACKUP_VERSION = 1 as const;
const MAX_BACKUP_BOARDS = 200;
const MAX_BACKUP_BYTES = 15 * 1024 * 1024;

export interface BackupBoardEntry {
  title: string;
  canvasBackground?: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
}

export interface BoardBackupBundle {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  boards: BackupBoardEntry[];
}

export type BackupParseResult =
  | { ok: true; bundle: BoardBackupBundle }
  | { ok: false; message: string };

export function buildBackupBundle(boards: BackupBoardEntry[]): BoardBackupBundle {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    boards: boards.map((b) => ({
      title: b.title.trim() || "Untitled Board",
      canvasBackground: b.canvasBackground ?? "paper",
      elements: b.elements,
      steps: b.steps,
    })),
  };
}

export function parseBackupBundle(rawText: string): BackupParseResult {
  if (!rawText.trim()) {
    return { ok: false, message: "The selected backup file is empty." };
  }
  if (rawText.length > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      message: "This backup file exceeds the 15 MB browser restore limit.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      message: "Could not parse backup file. Make sure it is valid JSON.",
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, message: "Invalid System Sketch backup format." };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== BACKUP_FORMAT) {
    return {
      ok: false,
      message:
        "Unsupported backup format. Select a .systemsketch-backup.json file.",
    };
  }
  if (obj.version !== BACKUP_VERSION) {
    return {
      ok: false,
      message: `Backup version v${String(obj.version)} is not supported.`,
    };
  }
  if (!Array.isArray(obj.boards) || obj.boards.length === 0) {
    return { ok: false, message: "This backup contains no boards to restore." };
  }
  if (obj.boards.length > MAX_BACKUP_BOARDS) {
    return {
      ok: false,
      message: `Backup contains too many boards (max ${MAX_BACKUP_BOARDS}).`,
    };
  }

  const validated: BackupBoardEntry[] = [];
  for (let i = 0; i < obj.boards.length; i++) {
    const item = obj.boards[i];
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        message: `Board #${i + 1} in the backup is malformed.`,
      };
    }
    const b = item as Record<string, unknown>;
    const check = validateSnapshot({
      format: SNAPSHOT_FORMAT,
      version: SNAPSHOT_VERSION,
      canvasBackground: b.canvasBackground,
      elements: b.elements,
      steps: b.steps,
    });
    if (!check.ok) {
      return {
        ok: false,
        message: `Board #${i + 1} is invalid: ${check.message}`,
      };
    }
    validated.push({
      title:
        typeof b.title === "string" && b.title.trim()
          ? b.title.trim().slice(0, 140)
          : `Restored Board ${i + 1}`,
      canvasBackground: check.snapshot.canvasBackground ?? "paper",
      elements: check.snapshot.elements,
      steps: check.snapshot.steps,
    });
  }

  return {
    ok: true,
    bundle: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt:
        typeof obj.exportedAt === "string"
          ? obj.exportedAt
          : new Date().toISOString(),
      boards: validated,
    },
  };
}
