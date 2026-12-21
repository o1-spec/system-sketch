"use client";

import { useEffect } from "react";

interface ShortcutsHelpModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: {
  title: string;
  rows: { keys: string; label: string }[];
}[] = [
  {
    title: "Tools",
    rows: [
      { keys: "V", label: "Select" },
      { keys: "H / Space", label: "Pan canvas" },
      { keys: "R / D / O", label: "Rectangle / Diamond / Ellipse" },
      { keys: "A / L", label: "Arrow / Line" },
      { keys: "P / E", label: "Freehand draw / Eraser" },
      { keys: "T / F / K", label: "Text / Frame / Laser pointer" },
    ],
  },
  {
    title: "Editing",
    rows: [
      { keys: "⌘C / ⌘V", label: "Copy / Paste elements (or paste image)" },
      { keys: "⌥⌘C / ⌥⌘V", label: "Copy / Paste element style" },
      { keys: "⌘D", label: "Duplicate selection" },
      { keys: "⌘G / ⇧⌘G", label: "Group / Ungroup selection" },
      { keys: "⌘Z / ⇧⌘Z", label: "Undo / Redo" },
      { keys: "Delete", label: "Delete selection" },
    ],
  },
  {
    title: "Navigation & Power",
    rows: [
      { keys: "⌘K", label: "Command palette" },
      { keys: "⌘F", label: "Find text on canvas" },
      { keys: "?", label: "Toggle keyboard shortcuts" },
      { keys: "Double-click", label: "Edit shape, frame, arrow, or canvas text" },
      { keys: "⌘+ / ⌘-", label: "Zoom in / out" },
    ],
  },
];

export function ShortcutsHelpModal({
  open,
  onClose,
}: ShortcutsHelpModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-2xl">
        <div className="flex items-center justify-between border-b border-rule px-4 py-3">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">
              Keyboard shortcuts
            </h2>
            <p className="text-[11px] text-ink-soft">
              On Windows/Linux, use Ctrl in place of ⌘.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 items-center rounded-sm border border-rule bg-paper px-2.5 text-xs text-ink-muted hover:border-ink hover:text-ink"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div
              key={group.title}
              className="rounded-sm border border-rule bg-paper/60 p-3"
            >
              <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-soft">
                {group.title}
              </div>
              <div className="space-y-1.5">
                {group.rows.map((row) => (
                  <div
                    key={row.keys}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-ink-muted">{row.label}</span>
                    <kbd className="shrink-0 rounded-xs border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[10px] text-ink">
                      {row.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
