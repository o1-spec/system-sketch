"use client";

import { useEffect, useState } from "react";
import {
  copyBoardPngToClipboard,
  downloadBoardArchive,
  downloadBoardFile,
  downloadBoardPdf,
  downloadBoardPng,
  downloadBoardSvg,
} from "@/lib/whiteboard-export";
import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";
import { getCanvasBackgroundColor } from "@/lib/canvas-background";

interface ExportBoardDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  canvasBackground: CanvasBackground;
  darkMode: boolean;
  onToast: (message: string) => void;
}

export function ExportBoardDialog({
  open,
  onClose,
  title,
  elements,
  steps,
  canvasBackground,
  darkMode,
  onToast,
}: ExportBoardDialogProps) {
  const [selectedTarget, setSelectedTarget] = useState<"root" | "image">("root");
  const [useDarkBg, setUseDarkBg] = useState(darkMode);
  const [transparentBg, setTransparentBg] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      setSelectedTarget("root");
      setUseDarkBg(darkMode);
      setTransparentBg(false);
      setBusy(null);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, darkMode, onClose]);

  if (!open) return null;

  const handlePdf = async () => {
    setBusy("pdf");
    const ok = await downloadBoardPdf(
      elements,
      title,
      useDarkBg,
      getCanvasBackgroundColor(canvasBackground, useDarkBg)
    );
    setBusy(null);
    onToast(ok ? "Exported PDF" : "PDF export failed");
    if (ok) onClose();
  };

  const handleFile = () => {
    downloadBoardFile(title, elements, steps, canvasBackground);
    onToast("Exported .systemsketch file");
    onClose();
  };

  const handleArchive = () => {
    downloadBoardArchive(title, elements, steps, useDarkBg, canvasBackground);
    onToast("Exported board archive (.json)");
    onClose();
  };

  const handlePng = async () => {
    setBusy("png");
    const ok = await downloadBoardPng(
      elements,
      title,
      useDarkBg,
      2,
      transparentBg,
      getCanvasBackgroundColor(canvasBackground, useDarkBg)
    );
    setBusy(null);
    onToast(ok ? "Exported PNG (2×)" : "PNG export failed");
    if (ok) onClose();
  };

  const handleSvg = () => {
    downloadBoardSvg(
      elements,
      title,
      useDarkBg,
      transparentBg,
      getCanvasBackgroundColor(canvasBackground, useDarkBg)
    );
    onToast("Exported SVG");
    onClose();
  };

  const handleCopyPng = async () => {
    setBusy("copy");
    const ok = await copyBoardPngToClipboard(
      elements,
      useDarkBg,
      transparentBg,
      getCanvasBackgroundColor(canvasBackground, useDarkBg)
    );
    setBusy(null);
    onToast(
      ok
        ? "Copied PNG image to clipboard"
        : "Clipboard image copy not supported in this browser"
    );
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Choose an export target"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[440px] rounded-xl border border-rule-strong bg-sheet p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close export dialog"
          className="absolute top-4 left-4 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm text-ink-soft transition-colors hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
        >
          ×
        </button>

        <h2 className="text-center font-display text-lg font-semibold tracking-[-0.01em] text-ink">
          {selectedTarget === "image"
            ? "Export as image"
            : "Choose an export target"}
        </h2>

        {selectedTarget === "root" ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setSelectedTarget("image")}
              className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-rule bg-paper/75 px-3 py-4 text-ink transition-colors hover:border-cobalt hover:bg-cobalt-soft/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:opacity-50"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="text-ink transition-colors group-hover:text-cobalt"
              >
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <circle cx="8.5" cy="9.5" r="1.5" />
                <path d="M21 15l-4.5-4.5L7 20" />
              </svg>
              <span className="text-xs font-medium">Image</span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={handleFile}
              className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-rule bg-paper/75 px-3 py-4 text-ink transition-colors hover:border-cobalt hover:bg-cobalt-soft/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:opacity-50"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="text-ink transition-colors group-hover:text-cobalt"
              >
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5" />
              </svg>
              <span className="text-xs font-medium">File</span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handlePdf()}
              className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-rule bg-paper/75 px-3 py-4 text-ink transition-colors hover:border-cobalt hover:bg-cobalt-soft/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:opacity-50"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="text-ink transition-colors group-hover:text-cobalt"
              >
                <rect x="4" y="3" width="16" height="18" rx="2" />
                <path d="M8 8h8M8 12h4" />
                <rect x="8" y="15" width="8" height="3" rx="0.5" />
              </svg>
              <span className="text-xs font-medium">
                {busy === "pdf" ? "Saving…" : "PDF"}
              </span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={handleArchive}
              className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-rule bg-paper/75 px-3 py-4 text-ink transition-colors hover:border-cobalt hover:bg-cobalt-soft/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:opacity-50"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="text-ink transition-colors group-hover:text-cobalt"
              >
                <rect x="3" y="4" width="18" height="4" rx="1" />
                <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
                <path d="M10 12h4" />
              </svg>
              <span className="text-xs font-medium">Archive</span>
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rule bg-paper/70 px-3 py-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-ink-muted">
                <input
                  type="checkbox"
                  checked={useDarkBg}
                  onChange={(e) => setUseDarkBg(e.target.checked)}
                  className="accent-cobalt"
                />
                <span>Dark theme</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-ink-muted">
                <input
                  type="checkbox"
                  checked={transparentBg}
                  onChange={(e) => setTransparentBg(e.target.checked)}
                  className="accent-cobalt"
                />
                <span>Transparent bg</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handlePng()}
                className="cursor-pointer rounded-md bg-cobalt px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep disabled:opacity-50"
              >
                {busy === "png" ? "Saving…" : "PNG (2×)"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleSvg}
                className="cursor-pointer rounded-md border border-rule-strong bg-paper px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt disabled:opacity-50"
              >
                SVG
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleCopyPng()}
                className="cursor-pointer rounded-md border border-rule-strong bg-paper px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt disabled:opacity-50"
              >
                {busy === "copy" ? "Copying…" : "Copy PNG"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSelectedTarget("root")}
              className="w-full cursor-pointer py-1 text-center font-mono text-[11px] text-ink-soft hover:text-ink"
            >
              ← Back to export targets
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
