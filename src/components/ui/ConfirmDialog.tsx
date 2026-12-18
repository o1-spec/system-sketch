"use client";

import { useEffect, useId, useRef } from "react";

interface ConfirmDialogProps {
  open: boolean;
  eyebrow?: string;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  loading?: boolean;
  loadingLabel?: string;
  error?: string | null;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConfirmDialog({
  open,
  eyebrow = "Confirm action",
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  loading = false,
  loadingLabel = "Working…",
  error = null,
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Manage focus on open/close, Escape dismiss, and Tab focus trapping
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const frame = window.requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (loading) return;
        event.preventDefault();
        onCancel();
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[55] flex items-end justify-center bg-ink/30 p-3 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="presentation"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-md border border-rule-strong bg-paper p-5 shadow-[0_18px_48px_-16px_rgba(27,26,23,0.3)] sm:p-6"
      >
        <p className="font-mono text-[10.5px] tracking-[0.12em] text-ink-subtle uppercase">
          {eyebrow}
        </p>
        <h2
          id={titleId}
          className="mt-1.5 font-display text-lg font-semibold leading-snug text-ink"
        >
          {title}
        </h2>
        <p
          id={descId}
          className="mt-2 text-sm leading-relaxed text-ink-muted"
        >
          {description}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-3.5 rounded-xs border border-ink/25 bg-sheet px-3 py-2 text-xs leading-relaxed text-ink"
          >
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet px-4 text-xs font-medium text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void onConfirm()}
            className={`inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm px-4 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
              destructive
                ? "bg-ink text-sheet hover:bg-cobalt"
                : "bg-cobalt text-white hover:bg-cobalt-deep"
            }`}
          >
            {loading ? loadingLabel : error ? `Retry · ${confirmLabel}` : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
