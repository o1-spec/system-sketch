"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { BoardCheckpoint } from "@/lib/board-comments-checkpoints";

interface BoardCheckpointsDrawerProps {
  open: boolean;
  onClose: () => void;
  checkpoints: BoardCheckpoint[];
  busy?: boolean;
  error?: string | null;
  onSaveCheckpoint: (name: string) => Promise<void>;
  onRestoreCheckpoint: (checkpoint: BoardCheckpoint) => void;
  onRestoreAsCopy: (checkpoint: BoardCheckpoint) => Promise<void>;
  onDeleteCheckpoint: (checkpointId: string) => Promise<void>;
}

const PRESET_NAMES = [
  "Baseline",
  "After sharding",
  "Mock interview attempt",
];

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function BoardCheckpointsDrawer({
  open,
  onClose,
  checkpoints,
  busy = false,
  error,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onRestoreAsCopy,
  onDeleteCheckpoint,
}: BoardCheckpointsDrawerProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [name, setName] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await onSaveCheckpoint(trimmed);
    setName("");
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="checkpoints-drawer"
          initial={prefersReducedMotion ? { opacity: 0 } : { x: 320, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { x: 320, opacity: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.2,
            ease: [0.22, 1, 0.36, 1],
          }}
          aria-label="Board checkpoints and history"
          className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[332px] flex-col border-l border-rule-strong bg-paper/98 text-ink shadow-[-12px_0_32px_-16px_rgba(27,26,23,0.22)] backdrop-blur-sm"
        >
          <div className="flex items-center justify-between border-b border-rule px-4 py-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-ink">
                Checkpoints &amp; History
              </h2>
              <p className="font-mono text-[10px] text-ink-subtle">
                {checkpoints.length} saved{" "}
                {checkpoints.length === 1 ? "version" : "versions"}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close checkpoints"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-ink-subtle hover:bg-sheet hover:text-ink"
            >
              ×
            </button>
          </div>

          <div className="border-b border-rule bg-sheet/65 p-3">
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
              <label
                htmlFor="checkpoint-name-input"
                className="block font-mono text-[10px] uppercase tracking-[0.06em] text-ink-subtle"
              >
                Save current board as checkpoint
              </label>
              <div className="flex gap-1.5">
                <input
                  id="checkpoint-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Baseline, After sharding…"
                  className="h-8 min-w-0 flex-1 rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !name.trim()}
                  className="shrink-0 cursor-pointer rounded-sm bg-cobalt px-3 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep disabled:opacity-45"
                >
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {PRESET_NAMES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setName(preset)}
                    className="cursor-pointer rounded-xs border border-rule bg-paper px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted hover:border-cobalt hover:text-cobalt"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </form>
            {error && (
              <p className="mt-2 font-mono text-[10.5px] text-[#DC2626]">
                {error}
              </p>
            )}
          </div>

          <div className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto p-3">
            {checkpoints.length === 0 ? (
              <p className="py-8 text-center font-mono text-[11px] leading-relaxed text-ink-subtle">
                No named checkpoints yet. Save a baseline before trying a major
                architecture change.
              </p>
            ) : (
              checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="rounded-md border border-rule-strong bg-sheet p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-semibold text-ink">
                        {cp.name}
                      </h3>
                      <p className="mt-0.5 font-mono text-[10px] text-ink-subtle">
                        {formatTime(cp.createdAt)} · {cp.createdByName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteCheckpoint(cp.id)}
                      aria-label={`Delete checkpoint ${cp.name}`}
                      className="cursor-pointer font-mono text-[10px] text-ink-subtle hover:text-[#DC2626]"
                    >
                      ×
                    </button>
                  </div>

                  <p className="mt-1.5 font-mono text-[10px] text-ink-muted">
                    {cp.elements.length} objects · {cp.steps.length} steps
                  </p>

                  <div className="mt-2.5 flex items-center gap-1.5 border-t border-rule/70 pt-2">
                    <button
                      type="button"
                      onClick={() => onRestoreCheckpoint(cp)}
                      className="flex-1 cursor-pointer rounded-xs border border-rule-strong bg-paper py-1 font-mono text-[10.5px] font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRestoreAsCopy(cp)}
                      className="flex-1 cursor-pointer rounded-xs border border-cobalt/35 bg-cobalt-tint py-1 font-mono text-[10.5px] font-medium text-cobalt transition-colors hover:bg-cobalt hover:text-white disabled:opacity-45"
                    >
                      Restore as copy
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
