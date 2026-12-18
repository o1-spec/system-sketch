"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toSafeFilename } from "@/lib/boards-storage";
import {
  downloadBoardFile,
  encodeSnapshotToFragment,
} from "@/lib/snapshot-codec";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

interface ShareBoardDialogProps {
  open: boolean;
  boardTitle?: string;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  onClose: () => void;
}

export function ShareBoardDialog({
  open,
  boardTitle,
  elements,
  steps,
  onClose,
}: ShareBoardDialogProps) {
  const [copied, setCopied] = useState(false);

  const encoded = useMemo(() => {
    if (!open) return null;
    return encodeSnapshotToFragment(elements, steps);
  }, [open, elements, steps]);

  const shareUrl = useMemo(() => {
    if (!encoded || typeof window === "undefined") return "";
    return `${window.location.origin}/view${encoded.fragment}`;
  }, [encoded]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleCopyLink = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback copy via temporary input
      const input = document.createElement("input");
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  }, [shareUrl]);

  const handleDownload = useCallback(() => {
    downloadBoardFile(
      elements,
      steps,
      boardTitle ? toSafeFilename(boardTitle) : undefined
    );
  }, [elements, steps, boardTitle]);

  if (!open || !encoded) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 backdrop-blur-[1px]"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-md border border-rule-strong bg-paper p-5 shadow-[0_18px_48px_-16px_rgba(27,26,23,0.28)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] font-medium tracking-[0.12em] text-cobalt uppercase">
              Share read-only snapshot
            </p>
            <h2
              id="share-dialog-title"
              className="mt-1 font-display text-xl font-semibold tracking-[-0.02em] text-ink"
            >
              Send this board
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            ×
          </button>
        </div>

        <p className="mt-2 font-mono text-[11px] text-ink-subtle">
          {elements.length} {elements.length === 1 ? "object" : "objects"} ·{" "}
          {steps.length} walkthrough {steps.length === 1 ? "step" : "steps"}
        </p>

        {encoded.withinLimit ? (
          <div className="mt-4 space-y-3 rounded-sm border border-rule-strong bg-sheet p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-sm bg-cobalt px-4 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <span>{copied ? "Copied snapshot link" : "Copy snapshot link"}</span>
              </button>

              <a
                href={`/view${encoded.fragment}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-paper px-3 text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                Open ↗
              </a>
            </div>

            <p className="text-xs leading-relaxed text-ink-muted">
              Anyone with this link can view this snapshot. Edits you make after
              copying are included only in a new link.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2 rounded-sm border border-cobalt/35 bg-cobalt-tint/60 p-4">
            <p className="text-xs font-medium text-ink">
              This board is too large for a practical URL link (
              {encoded.length.toLocaleString()} chars).
            </p>
            <p className="text-xs leading-relaxed text-ink-muted">
              Download it as a portable{" "}
              <span className="font-mono text-ink">.systemsketch</span> file
              instead. Recipients can open it directly from{" "}
              <span className="font-mono text-ink">/view</span>.
            </p>
          </div>
        )}

        {/* File export always available (primary when too large for link, secondary otherwise) */}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-rule pt-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink">Portable file</p>
            <p className="font-mono text-[10.5px] text-ink-subtle">
              .systemsketch · opens at /view
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownload}
            className={`inline-flex h-9 shrink-0 cursor-pointer items-center rounded-sm px-3.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
              encoded.withinLimit
                ? "border border-rule-strong bg-sheet text-ink hover:border-ink"
                : "bg-cobalt text-white hover:bg-cobalt-deep"
            }`}
          >
            Download board
          </button>
        </div>
      </div>
    </div>
  );
}
