"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type {
  BoardCommentThread,
  CommentTargetType,
} from "@/lib/board-comments-checkpoints";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

interface BoardCommentsDrawerProps {
  open: boolean;
  onClose: () => void;
  threads: BoardCommentThread[];
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  activeTarget: {
    targetType: CommentTargetType;
    targetId: string;
    label: string;
  } | null;
  busy?: boolean;
  error?: string | null;
  onCreateThread: (
    targetType: CommentTargetType,
    targetId: string,
    body: string
  ) => Promise<void>;
  onReply: (threadId: string, body: string) => Promise<void>;
  onToggleResolved: (threadId: string, resolved: boolean) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
  onFocusTarget: (targetType: CommentTargetType, targetId: string) => void;
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function describeTarget(
  targetType: CommentTargetType,
  targetId: string,
  elements: WhiteboardElement[],
  steps: GuidedStep[]
): string {
  if (targetType === "step") {
    const idx = steps.findIndex((s) => s.id === targetId);
    if (idx >= 0) return `Step ${idx + 1}: ${steps[idx].title}`;
    return "Walkthrough step";
  }
  const el = elements.find((e) => e.id === targetId);
  if (!el) return "Removed object";
  if (el.type === "frame") return `Frame: ${el.name || "Frame"}`;
  if (el.type === "text") return `Text: ${el.text.slice(0, 26) || "Note"}`;
  if (
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "ellipse" ||
    el.type === "arrow"
  ) {
    const lbl = el.label?.trim();
    return lbl ? lbl.split("\n")[0].slice(0, 28) : el.type;
  }
  return el.type;
}

export function BoardCommentsDrawer({
  open,
  onClose,
  threads,
  elements,
  steps,
  activeTarget,
  busy = false,
  error,
  onCreateThread,
  onReply,
  onToggleResolved,
  onDelete,
  onFocusTarget,
}: BoardCommentsDrawerProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [filter, setFilter] = useState<"open" | "resolved" | "all">("open");
  const [newBody, setNewBody] = useState("");
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");

  const openCount = threads.filter((t) => !t.resolved).length;
  const resolvedCount = threads.filter((t) => t.resolved).length;

  const visibleThreads = threads.filter((t) => {
    if (filter === "open") return !t.resolved;
    if (filter === "resolved") return t.resolved;
    return true;
  });

  const handleSubmitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTarget || !newBody.trim()) return;
    await onCreateThread(
      activeTarget.targetType,
      activeTarget.targetId,
      newBody.trim()
    );
    setNewBody("");
  };

  const handleSubmitReply = async (e: React.FormEvent, threadId: string) => {
    e.preventDefault();
    if (!replyDraft.trim()) return;
    await onReply(threadId, replyDraft.trim());
    setReplyDraft("");
    setReplyOpenId(null);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="comments-drawer"
          initial={prefersReducedMotion ? { opacity: 0 } : { x: 320, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { x: 320, opacity: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.2,
            ease: [0.22, 1, 0.36, 1],
          }}
          aria-label="Board comments"
          className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[332px] flex-col border-l border-rule-strong bg-paper/98 text-ink shadow-[-12px_0_32px_-16px_rgba(27,26,23,0.22)] backdrop-blur-sm"
        >
          <div className="flex items-center justify-between border-b border-rule px-4 py-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-ink">
                Comments
              </h2>
              <p className="font-mono text-[10px] text-ink-subtle">
                {openCount} open · {resolvedCount} resolved
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close comments"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-ink-subtle hover:bg-sheet hover:text-ink"
            >
              ×
            </button>
          </div>

          <div className="border-b border-rule bg-sheet/65 p-3">
            {activeTarget ? (
              <form onSubmit={(e) => void handleSubmitNew(e)} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[10px] font-medium text-cobalt">
                    Commenting on: {activeTarget.label}
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Ask a question or leave feedback (e.g. What happens if this worker retries?)"
                  className="w-full resize-none rounded-sm border border-rule-strong bg-sheet p-2 text-xs text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy || !newBody.trim()}
                    className="cursor-pointer rounded-sm bg-cobalt px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep disabled:opacity-45"
                  >
                    {busy ? "Posting…" : "Add comment"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs leading-relaxed text-ink-muted">
                Select any shape on the canvas or click{" "}
                <strong className="font-medium text-ink">Comment</strong> on a
                Guided View step to start a thread.
              </p>
            )}
            {error && (
              <p className="mt-2 font-mono text-[10.5px] text-[#DC2626]">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 border-b border-rule px-3 py-2">
            {(
              [
                ["open", `Open (${openCount})`],
                ["resolved", `Resolved (${resolvedCount})`],
                ["all", `All (${threads.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`cursor-pointer rounded-xs px-2 py-1 font-mono text-[10px] transition-colors ${
                  filter === key
                    ? "bg-cobalt-tint font-medium text-cobalt"
                    : "text-ink-muted hover:bg-sheet hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto p-3">
            {visibleThreads.length === 0 ? (
              <p className="py-8 text-center font-mono text-[11px] text-ink-subtle">
                No {filter === "all" ? "" : `${filter} `}comment threads yet.
              </p>
            ) : (
              visibleThreads.map((thread) => {
                const targetLabel = describeTarget(
                  thread.targetType,
                  thread.targetId,
                  elements,
                  steps
                );
                const isReplying = replyOpenId === thread.id;
                return (
                  <div
                    key={thread.id}
                    className={`rounded-md border p-3 ${
                      thread.resolved
                        ? "border-rule bg-paper/70 opacity-80"
                        : "border-rule-strong bg-sheet"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onFocusTarget(thread.targetType, thread.targetId)
                        }
                        className="truncate rounded-xs bg-cobalt-tint px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-cobalt hover:underline"
                      >
                        {thread.targetType === "step" ? "Step" : "Shape"} ·{" "}
                        {targetLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onToggleResolved(thread.id, !thread.resolved)
                        }
                        className="shrink-0 cursor-pointer font-mono text-[10px] text-ink-muted hover:text-cobalt"
                      >
                        {thread.resolved ? "Reopen" : "Resolve ✓"}
                      </button>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {thread.authorName}
                      </span>
                      <span className="font-mono text-[9.5px] text-ink-subtle">
                        {formatShortTime(thread.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-muted">
                      {thread.body}
                    </p>

                    {thread.replies.length > 0 && (
                      <div className="mt-2.5 space-y-2 border-l-2 border-rule pl-2.5">
                        {thread.replies.map((reply) => (
                          <div key={reply.id}>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[11px] font-semibold text-ink">
                                {reply.authorName}
                              </span>
                              <span className="font-mono text-[9px] text-ink-subtle">
                                {formatShortTime(reply.createdAt)}
                              </span>
                            </div>
                            <p className="mt-0.5 whitespace-pre-wrap text-[11.5px] leading-relaxed text-ink-muted">
                              {reply.body}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-rule/70 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReplyOpenId(isReplying ? null : thread.id);
                          setReplyDraft("");
                        }}
                        className="cursor-pointer font-mono text-[10px] text-cobalt hover:underline"
                      >
                        {isReplying ? "Cancel" : "Reply"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(thread.id)}
                        className="cursor-pointer font-mono text-[10px] text-ink-subtle hover:text-[#DC2626]"
                      >
                        Delete
                      </button>
                    </div>

                    {isReplying && (
                      <form
                        onSubmit={(e) => void handleSubmitReply(e, thread.id)}
                        className="mt-2 flex gap-1.5"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder="Write a reply…"
                          className="h-7 min-w-0 flex-1 rounded-xs border border-rule-strong bg-paper px-2 text-xs text-ink focus:border-cobalt focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={busy || !replyDraft.trim()}
                          className="cursor-pointer rounded-xs bg-ink px-2.5 font-mono text-[10px] text-sheet hover:bg-cobalt disabled:opacity-45"
                        >
                          Send
                        </button>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
