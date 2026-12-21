"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export interface CommandPaletteItem {
  id: string;
  label: string;
  section: string;
  shortcut?: string;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
}

export function CommandPaletteModal({
  open,
  onClose,
  items,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      setQuery("");
      setActiveIndex(0);
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        (item.keywords ?? "").toLowerCase().includes(q)
    );
  }, [items, query]);

  const clampedIndex =
    filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/35 px-4 pt-[12vh] backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[68vh] w-full max-w-lg flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-2xl">
        <div className="flex items-center gap-2 border-b border-rule px-3.5 py-2.5">
          <span className="font-mono text-[11px] text-ink-soft">⌘K</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev + 1) % filtered.length
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0
                    ? 0
                    : (prev - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                const target = filtered[clampedIndex];
                if (target) {
                  onClose();
                  target.onSelect();
                }
              }
            }}
            placeholder="Search tools, actions, export, dark mode..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-soft focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs px-1.5 py-0.5 font-mono text-[10px] text-ink-soft hover:bg-paper hover:text-ink"
          >
            Esc
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-ink-soft">
              No matching commands.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onClose();
                    item.onSelect();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-sm px-3 py-2 text-left text-xs transition-colors ${
                    isActive
                      ? "bg-cobalt-soft text-cobalt"
                      : "text-ink hover:bg-paper"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ink-soft">
                      {item.section}
                    </span>
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  {item.shortcut && (
                    <kbd className="shrink-0 rounded-xs border border-rule bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
