import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";

export type BoardAccessRole = "owner" | "editor" | "viewer";

export interface BoardCollaborator {
  userId: string;
  email: string;
  displayName: string;
  role: "editor" | "viewer";
  createdAt: string;
}

export interface CloudBoardRecord {
  id: string;
  ownerId: string;
  title: string;
  canvasBackground: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  revision: number;
  sourceLocalId: string | null;
  publicSlug: string | null;
  publishedRevision: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  accessRole?: BoardAccessRole;
  collabInviteToken?: string | null;
  collabInviteRole?: "editor" | "viewer";
}

export interface PublishedBoardSnapshot {
  slug: string;
  title: string;
  canvasBackground: CanvasBackground;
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
