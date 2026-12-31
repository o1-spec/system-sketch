"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  addBoardFolder,
  assignBoardToFolder,
  loadBoardFolders,
  type BoardFoldersState,
} from "@/lib/boards-folders";
import { createBoard, listBoards, type BoardListEntry } from "@/lib/boards-storage";

interface CloudBoardItem {
  id: string;
  title: string;
  updatedAt: string;
}

interface BoardSwitcherSidebarProps {
  open: boolean;
  currentBoardId: string;
  storageMode: "local" | "cloud";
  isSignedIn: boolean;
  onClose: () => void;
}

export function BoardSwitcherSidebar({
  open,
  currentBoardId,
  storageMode,
  isSignedIn,
  onClose,
}: BoardSwitcherSidebarProps) {
  const router = useRouter();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [localBoards, setLocalBoards] = useState<BoardListEntry[]>([]);
  const [cloudBoards, setCloudBoards] = useState<CloudBoardItem[]>([]);
  const [foldersState, setFoldersState] = useState<BoardFoldersState>({
    folders: ["System Design", "Drafts"],
    assignments: {},
  });
  const [activeFolder, setActiveFolder] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      setLocalBoards(listBoards());
      setFoldersState(loadBoardFolders());
    });

    let cancelled = false;
    if (isSignedIn) {
      fetch("/api/boards", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { boards?: CloudBoardItem[] } | null) => {
          if (!cancelled && Array.isArray(data?.boards)) {
            setCloudBoards(data.boards);
          }
        })
        .catch(() => {
          return;
        });
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [open, isSignedIn, currentBoardId]);

  const query = search.trim().toLowerCase();

  const allItems = [
    ...cloudBoards.map((b) => ({
      id: b.id,
      title: b.title,
      kind: "cloud" as const,
      href: `/editor/cloud/${b.id}`,
      updatedAt: b.updatedAt,
    })),
    ...localBoards.map((b) => ({
      id: b.id,
      title: b.title,
      kind: "local" as const,
      href: `/editor/${b.id}`,
      updatedAt: b.updatedAt,
    })),
  ].filter((item) => {
    if (activeFolder !== "all") {
      if (foldersState.assignments[item.id] !== activeFolder) return false;
    }
    if (query && !item.title.toLowerCase().includes(query)) return false;
    return true;
  });

  function handleCreateNewBoard() {
    const created = createBoard({ title: "Untitled Board" });
    if (activeFolder !== "all") {
      setFoldersState(assignBoardToFolder(created.id, activeFolder));
    }
    setLocalBoards(listBoards());
    router.push(`/editor/${created.id}`);
  }

  function handleAddFolder(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const next = addBoardFolder(trimmed);
    setFoldersState(next);
    setActiveFolder(trimmed);
    setNewFolderName("");
    setAddingFolder(false);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="board-switcher-sidebar"
          initial={prefersReducedMotion ? { opacity: 0 } : { x: -264, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { x: -264, opacity: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.22,
            ease: [0.22, 1, 0.36, 1],
          }}
          aria-label="Board switcher and folders"
          className="no-scrollbar absolute inset-y-0 left-0 z-20 flex w-[256px] flex-col overflow-y-auto border-r border-rule-strong bg-paper/96 text-ink shadow-[12px_0_32px_-16px_rgba(27,26,23,0.22)] backdrop-blur-sm"
        >
      <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-2.5">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
          Boards &amp; Folders
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCreateNewBoard}
            title="New board"
            className="cursor-pointer rounded-xs border border-rule-strong bg-sheet px-1.5 py-0.5 font-mono text-[10.5px] text-ink hover:border-cobalt hover:text-cobalt"
          >
            + New
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close boards sidebar"
            className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-xs text-ink-subtle hover:bg-sheet hover:text-ink"
          >
            ×
          </button>
        </div>
      </div>

      <div className="border-b border-rule p-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter boards…"
          aria-label="Filter boards"
          className="h-8 w-full rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none"
        />
      </div>

      <div className="border-b border-rule px-2.5 py-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-subtle">
            Folders
          </span>
          <button
            type="button"
            onClick={() => setAddingFolder((v) => !v)}
            className="cursor-pointer font-mono text-[10px] text-cobalt hover:underline"
          >
            {addingFolder ? "Cancel" : "+ Folder"}
          </button>
        </div>

        {addingFolder && (
          <form onSubmit={handleAddFolder} className="mt-1.5 flex gap-1">
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name"
              className="h-7 min-w-0 flex-1 rounded-xs border border-cobalt bg-sheet px-2 text-xs text-ink focus:outline-none"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xs bg-cobalt px-2 font-mono text-[10px] text-white"
            >
              Add
            </button>
          </form>
        )}

        <div className="mt-1.5 space-y-0.5">
          <button
            type="button"
            onClick={() => setActiveFolder("all")}
            className={`flex w-full cursor-pointer items-center justify-between rounded-xs px-2 py-1 text-left text-xs ${
              activeFolder === "all"
                ? "bg-cobalt-tint font-medium text-cobalt"
                : "text-ink-muted hover:bg-sheet hover:text-ink"
            }`}
          >
            <span>All boards</span>
            <span className="font-mono text-[10px]">
              {cloudBoards.length + localBoards.length}
            </span>
          </button>
          {foldersState.folders.map((folder) => {
            const count = Object.values(foldersState.assignments).filter(
              (f) => f === folder
            ).length;
            return (
              <button
                key={folder}
                type="button"
                onClick={() => setActiveFolder(folder)}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xs px-2 py-1 text-left text-xs ${
                  activeFolder === folder
                    ? "bg-cobalt-tint font-medium text-cobalt"
                    : "text-ink-muted hover:bg-sheet hover:text-ink"
                }`}
              >
                <span className="truncate">{folder}</span>
                <span className="font-mono text-[10px]">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 space-y-1 p-2">
        {allItems.length === 0 ? (
          <p className="px-2 py-4 text-center font-mono text-[11px] text-ink-subtle">
            No boards in this folder yet.
          </p>
        ) : (
          allItems.map((item) => {
            const isCurrent =
              item.id === currentBoardId && item.kind === storageMode;
            const assignedFolder = foldersState.assignments[item.id] ?? "";
            return (
              <div
                key={`${item.kind}-${item.id}`}
                className={`group rounded-sm border px-2 py-1.5 transition-colors ${
                  isCurrent
                    ? "border-cobalt bg-cobalt-tint/60"
                    : "border-transparent hover:border-rule hover:bg-sheet"
                }`}
              >
                <button
                  type="button"
                  onClick={() => router.push(item.href)}
                  className="flex w-full cursor-pointer items-center justify-between gap-1.5 text-left"
                >
                  <span
                    className={`truncate text-xs ${
                      isCurrent ? "font-semibold text-cobalt" : "font-medium text-ink"
                    }`}
                  >
                    {item.title}
                  </span>
                  <span className="shrink-0 font-mono text-[9px] uppercase text-ink-subtle">
                    {item.kind === "cloud" ? "Cloud" : "Local"}
                  </span>
                </button>
                <div className="mt-1 flex items-center justify-between gap-1">
                  <select
                    aria-label={`Assign folder for ${item.title}`}
                    value={assignedFolder}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setFoldersState(assignBoardToFolder(item.id, val));
                    }}
                    className="h-5 max-w-[140px] rounded-xs border border-rule bg-paper px-1 font-mono text-[9.5px] text-ink-subtle focus:border-cobalt focus:outline-none"
                  >
                    <option value="">No folder</option>
                    {foldersState.folders.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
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
