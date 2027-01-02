import type { CloudBoardRecord, PublishedBoardSnapshot } from "@/types/cloud";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";
import { isCanvasBackground } from "@/lib/canvas-background";

export interface BoardDbRow {
  id: string;
  owner_id: string;
  title: string;
  canvas_background?: unknown;
  elements: unknown;
  steps: unknown;
  revision: number;
  source_local_id: string | null;
  public_slug: string | null;
  published_revision: number | null;
  published_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface PublishedBoardDbRow {
  slug: string;
  title: string;
  canvas_background?: unknown;
  elements: unknown;
  steps: unknown;
  published_revision: number;
  published_at: string | Date;
  updated_at: string | Date;
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export function mapBoardRow(row: BoardDbRow): CloudBoardRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title || "Untitled Board",
    canvasBackground: isCanvasBackground(row.canvas_background)
      ? row.canvas_background
      : "paper",
    elements: Array.isArray(row.elements)
      ? (row.elements as WhiteboardElement[])
      : [],
    steps: Array.isArray(row.steps) ? (row.steps as GuidedStep[]) : [],
    revision: Number(row.revision) || 1,
    sourceLocalId: row.source_local_id ?? null,
    publicSlug: row.public_slug ?? null,
    publishedRevision:
      row.published_revision !== null && row.published_revision !== undefined
        ? Number(row.published_revision)
        : null,
    publishedAt: row.published_at ? toIso(row.published_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapPublishedRow(row: PublishedBoardDbRow): PublishedBoardSnapshot {
  return {
    slug: row.slug,
    title: row.title || "Untitled Board",
    canvasBackground: isCanvasBackground(row.canvas_background)
      ? row.canvas_background
      : "paper",
    elements: Array.isArray(row.elements)
      ? (row.elements as WhiteboardElement[])
      : [],
    steps: Array.isArray(row.steps) ? (row.steps as GuidedStep[]) : [],
    publishedRevision: Number(row.published_revision) || 1,
    publishedAt: toIso(row.published_at),
    updatedAt: toIso(row.updated_at),
  };
}
