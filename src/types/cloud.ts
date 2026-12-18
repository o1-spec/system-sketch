import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

export interface CloudBoardRecord {
  id: string;
  ownerId: string;
  title: string;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  revision: number;
  sourceLocalId: string | null;
  publicSlug: string | null;
  publishedRevision: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublishedBoardSnapshot {
  slug: string;
  title: string;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  publishedRevision: number;
  publishedAt: string;
  updatedAt: string;
}

export interface SaveConflictPayload {
  error: "conflict";
  serverRevision: number;
  serverUpdatedAt: string;
}

export interface CloudAuthUser {
  id: string;
  email: string | null;
}
