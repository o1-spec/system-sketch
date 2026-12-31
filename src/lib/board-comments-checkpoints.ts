import { createId } from "@/lib/whiteboard-geometry";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

export type CommentTargetType = "element" | "step";

export interface BoardCommentReply {
  id: string;
  parentId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface BoardCommentThread {
  id: string;
  targetType: CommentTargetType;
  targetId: string;
  authorName: string;
  body: string;
  resolved: boolean;
  createdAt: string;
  replies: BoardCommentReply[];
}

export interface BoardCheckpoint {
  id: string;
  name: string;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  createdByName: string;
  createdAt: string;
}

function commentsKey(boardId: string): string {
  return `ss_board_comments_v1_${boardId}`;
}

function checkpointsKey(boardId: string): string {
  return `ss_board_checkpoints_v1_${boardId}`;
}

export function loadLocalComments(boardId: string): BoardCommentThread[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(commentsKey(boardId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BoardCommentThread[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalComments(
  boardId: string,
  threads: BoardCommentThread[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(commentsKey(boardId), JSON.stringify(threads));
  } catch {
    return;
  }
}

export function createLocalCommentThread(
  boardId: string,
  input: {
    targetType: CommentTargetType;
    targetId: string;
    body: string;
    authorName?: string;
  }
): BoardCommentThread[] {
  const existing = loadLocalComments(boardId);
  const thread: BoardCommentThread = {
    id: createId("cmt"),
    targetType: input.targetType,
    targetId: input.targetId,
    authorName: input.authorName || "You",
    body: input.body.trim(),
    resolved: false,
    createdAt: new Date().toISOString(),
    replies: [],
  };
  const next = [...existing, thread];
  saveLocalComments(boardId, next);
  return next;
}

export function addLocalCommentReply(
  boardId: string,
  parentId: string,
  body: string,
  authorName?: string
): BoardCommentThread[] {
  const existing = loadLocalComments(boardId);
  const reply: BoardCommentReply = {
    id: createId("rep"),
    parentId,
    authorName: authorName || "You",
    body: body.trim(),
    createdAt: new Date().toISOString(),
  };
  const next = existing.map((t) =>
    t.id === parentId ? { ...t, replies: [...t.replies, reply] } : t
  );
  saveLocalComments(boardId, next);
  return next;
}

export function toggleLocalCommentResolved(
  boardId: string,
  threadId: string,
  resolved: boolean
): BoardCommentThread[] {
  const existing = loadLocalComments(boardId);
  const next = existing.map((t) =>
    t.id === threadId ? { ...t, resolved } : t
  );
  saveLocalComments(boardId, next);
  return next;
}

export function deleteLocalComment(
  boardId: string,
  commentId: string
): BoardCommentThread[] {
  const existing = loadLocalComments(boardId);
  const next = existing
    .filter((t) => t.id !== commentId)
    .map((t) => ({
      ...t,
      replies: t.replies.filter((r) => r.id !== commentId),
    }));
  saveLocalComments(boardId, next);
  return next;
}

export function loadLocalCheckpoints(boardId: string): BoardCheckpoint[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(checkpointsKey(boardId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BoardCheckpoint[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalCheckpoints(
  boardId: string,
  checkpoints: BoardCheckpoint[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      checkpointsKey(boardId),
      JSON.stringify(checkpoints.slice(0, 30))
    );
  } catch {
    return;
  }
}

export function createLocalCheckpoint(
  boardId: string,
  input: {
    name: string;
    elements: WhiteboardElement[];
    steps: GuidedStep[];
    createdByName?: string;
  }
): BoardCheckpoint[] {
  const existing = loadLocalCheckpoints(boardId);
  const cp: BoardCheckpoint = {
    id: createId("chk"),
    name: input.name.trim(),
    elements: JSON.parse(JSON.stringify(input.elements)) as WhiteboardElement[],
    steps: JSON.parse(JSON.stringify(input.steps)) as GuidedStep[],
    createdByName: input.createdByName || "You",
    createdAt: new Date().toISOString(),
  };
  const next = [cp, ...existing].slice(0, 30);
  saveLocalCheckpoints(boardId, next);
  return next;
}

export function deleteLocalCheckpoint(
  boardId: string,
  checkpointId: string
): BoardCheckpoint[] {
  const existing = loadLocalCheckpoints(boardId);
  const next = existing.filter((c) => c.id !== checkpointId);
  saveLocalCheckpoints(boardId, next);
  return next;
}
