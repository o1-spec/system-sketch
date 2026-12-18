"use client";

import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

interface ToastBannerProps {
  message: string | null;
  onDismiss: () => void;
  durationMs?: number;
}

export function ToastBanner({
  message,
  onDismiss,
  durationMs = 3200,
}: ToastBannerProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss, durationMs]);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] flex justify-center px-3 sm:px-4"
      aria-live="polite"
      aria-atomic="true"
    >
      <AnimatePresence>
        {message && (
          <motion.div
            role="status"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 6 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
            className="pointer-events-auto flex max-w-[calc(100vw-1.5rem)] items-center gap-3 rounded-sm border border-ink/20 bg-ink px-4 py-2.5 text-xs font-medium text-sheet shadow-[0_12px_30px_-14px_rgba(27,26,23,0.4)] sm:max-w-md"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-cobalt-border"
            />
            <span>{message}</span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="ml-1 cursor-pointer rounded-xs px-1 font-mono text-xs text-sheet/75 hover:text-sheet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-border"
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
