"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { STARTER_BOARDS, type StarterBoardTemplate } from "@/data/starter-boards";
import {
  createBoard,
  deleteBoard,
  duplicateBoard,
  formatRelativeTime,
  importBoardFromSnapshot,
  listBoards,
  renameBoard,
  type BoardListEntry,
} from "@/lib/boards-storage";
import { parseSnapshotFile } from "@/lib/snapshot-codec";
import { BoardThumbnail } from "./BoardThumbnail";

export function MyBoardsClient() {
  const router = useRouter();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [boards, setBoards] = useState<BoardListEntry[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteBoard, setConfirmDeleteBoard] =
    useState<BoardListEntry | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshBoards = useCallback(() => {
    setBoards(listBoards());
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      refreshBoards();
      setIsLoaded(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [refreshBoards]);

  // Close delete confirmation on Escape
  useEffect(() => {
    if (!confirmDeleteBoard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmDeleteBoard(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDeleteBoard]);

  const handleNewBlankBoard = useCallback(() => {
    const created = createBoard({ title: "Untitled Board" });
    router.push(`/editor/${created.id}`);
  }, [router]);

  const handleCreateFromStarter = useCallback(
    (template: StarterBoardTemplate) => {
      const created = createBoard({
        title: template.title,
        elements: template.elements,
        steps: template.steps,
      });
      router.push(`/editor/${created.id}`);
    },
    [router]
  );

  const handleStartRename = useCallback((board: BoardListEntry) => {
    setRenamingId(board.id);
    setRenameDraft(board.title);
  }, []);

  const handleCommitRename = useCallback(
    (id: string) => {
      renameBoard(id, renameDraft);
      setRenamingId(null);
      refreshBoards();
    },
    [renameDraft, refreshBoards]
  );

  const handleDuplicate = useCallback(
    (id: string) => {
      duplicateBoard(id);
      refreshBoards();
    },
    [refreshBoards]
  );

  const handleConfirmDelete = useCallback(() => {
    if (!confirmDeleteBoard) return;
    deleteBoard(confirmDeleteBoard.id);
    setConfirmDeleteBoard(null);
    refreshBoards();
  }, [confirmDeleteBoard, refreshBoards]);

  const handleImportClick = useCallback(() => {
    setImportError(null);
    fileInputRef.current?.click();
  }, []);

  const handleFileImport = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;

      try {
        const text = await file.text();
        const parsed = parseSnapshotFile(text);
        if (!parsed.ok) {
          setImportError(parsed.message);
          return;
        }

        const baseName = file.name
          .replace(/\.(systemsketch|json)$/i, "")
          .replace(/[-_]+/g, " ")
          .trim();
        const title = baseName
          ? baseName.charAt(0).toUpperCase() + baseName.slice(1)
          : "Imported Board";

        const created = importBoardFromSnapshot(parsed.snapshot, title);
        router.push(`/editor/${created.id}`);
      } catch {
        setImportError("Could not read the selected .systemsketch file.");
      }
    },
    [router]
  );

  return (
    <div className="min-h-screen bg-paper text-ink">
      <input
        ref={fileInputRef}
        type="file"
        accept=".systemsketch,.json,application/json"
        onChange={handleFileImport}
        className="sr-only"
        aria-label="Import a .systemsketch file as a new board"
      />

      {/* Top desk header */}
      <header className="border-b border-rule bg-paper/95">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cobalt"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
                <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.5" fill="#EEF3FF" />
                <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
              </svg>
              <span className="font-display text-[17px] font-semibold tracking-[-0.02em]">
                System Sketch
              </span>
            </Link>

            <span aria-hidden="true" className="hidden h-4 w-px bg-rule-strong sm:inline-block" />
            <span className="hidden font-mono text-[11px] tracking-[0.08em] text-ink-subtle uppercase sm:inline">
              My Boards
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleImportClick}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span>Import file</span>
            </button>

            <button
              type="button"
              onClick={handleNewBlankBoard}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-sm bg-cobalt px-4 text-sm font-medium text-white shadow-[0_1px_2px_rgba(27,77,255,0.22)] transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span aria-hidden="true">+</span>
              <span>New board</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1320px] px-5 pt-8 pb-20 sm:px-8">
        {importError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-3 rounded-sm border border-cobalt/40 bg-cobalt-tint px-4 py-3 text-xs text-ink"
          >
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="cursor-pointer font-mono text-[11px] text-cobalt underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Starter boards shelf */}
        <section aria-labelledby="starters-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h1
              id="starters-heading"
              className="font-mono text-[11px] font-medium tracking-[0.12em] text-ink-subtle uppercase"
            >
              Start a fresh sheet
            </h1>
            <span className="hidden font-mono text-[10.5px] text-ink-subtle sm:inline">
              Each template opens as a new editable board
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Blank canvas starter */}
            <button
              type="button"
              onClick={handleNewBlankBoard}
              className="group flex cursor-pointer flex-col overflow-hidden rounded-md border border-dashed border-rule-strong bg-sheet text-left transition-colors hover:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <BoardThumbnail elements={[]} emptyLabel="+ Blank canvas" />
              <div className="flex flex-1 flex-col justify-between border-t border-rule bg-paper/55 px-3.5 py-3">
                <div>
                  <p className="font-display text-[15px] font-semibold text-ink group-hover:text-cobalt">
                    Blank canvas
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-ink-muted">
                    Open drafting sheet with shapes, freehand ink, and Guided View.
                  </p>
                </div>
              </div>
            </button>

            {/* Three starter templates */}
            {STARTER_BOARDS.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => handleCreateFromStarter(template)}
                className="group flex cursor-pointer flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet text-left shadow-[0_1px_2px_rgba(27,26,23,0.03)] transition-colors hover:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <BoardThumbnail elements={template.elements} />
                <div className="flex flex-1 flex-col justify-between border-t border-rule bg-paper/55 px-3.5 py-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display text-[15px] font-semibold text-ink group-hover:text-cobalt">
                        {template.title}
                      </p>
                      <span className="shrink-0 rounded-xs border border-rule bg-sheet px-1.5 py-0.5 font-mono text-[9.5px] text-ink-subtle">
                        {template.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-snug text-ink-muted">
                      {template.description}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* User's saved boards desk */}
        <section
          aria-labelledby="your-boards-heading"
          className="mt-12 border-t border-rule pt-9"
        >
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="your-boards-heading"
              className="font-display text-2xl font-semibold tracking-[-0.025em] text-ink"
            >
              My Boards
            </h2>
            <p className="font-mono text-[11px] text-ink-subtle">
              {isLoaded
                ? `${boards.length} ${boards.length === 1 ? "board" : "boards"} saved on this device`
                : "Loading boards…"}
            </p>
          </div>

          {isLoaded && boards.length === 0 ? (
            <div className="rounded-md border border-dashed border-rule-strong bg-sheet/80 px-6 py-12 text-center">
              <p className="font-display text-lg font-medium text-ink">
                Your desk is clear.
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
                Create a blank board, try one of the starter sheets above, or
                import an exported{" "}
                <span className="font-mono text-xs text-ink">.systemsketch</span>{" "}
                file.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleNewBlankBoard}
                  className="inline-flex h-10 cursor-pointer items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
                >
                  + New board
                </button>
                <button
                  type="button"
                  onClick={handleImportClick}
                  className="inline-flex h-10 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-4 text-sm font-medium text-ink hover:border-ink"
                >
                  Import .systemsketch
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {boards.map((board) => {
                const isRenaming = renamingId === board.id;

                return (
                  <motion.article
                    key={board.id}
                    initial={prefersReducedMotion ? false : { opacity: 0.92, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                    className="group relative flex flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.04),0_10px_24px_-20px_rgba(27,26,23,0.16)] transition-colors hover:border-ink-subtle focus-within:border-cobalt"
                  >
                    {/* Clickable canvas preview opens the board */}
                    <Link
                      href={`/editor/${board.id}`}
                      className="block focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
                      aria-label={`Open ${board.title}`}
                    >
                      <BoardThumbnail elements={board.elements} />
                    </Link>

                    {/* Title, timestamp, and fixed-height action bar (no layout shift) */}
                    <div className="flex flex-col gap-2 border-t border-rule bg-paper/70 px-4 py-3">
                      <div className="min-h-[26px]">
                        {isRenaming ? (
                          <input
                            type="text"
                            autoFocus
                            aria-label="Board title"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => handleCommitRename(board.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                handleCommitRename(board.id);
                              } else if (e.key === "Escape") {
                                setRenamingId(null);
                              }
                            }}
                            className="h-7 w-full rounded-xs border border-cobalt bg-sheet px-2 font-display text-[15px] font-semibold text-ink focus-visible:outline-none"
                          />
                        ) : (
                          <Link
                            href={`/editor/${board.id}`}
                            className="block truncate font-display text-[15px] font-semibold text-ink hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                            title={board.title}
                          >
                            {board.title}
                          </Link>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate font-mono text-[10.5px] text-ink-subtle">
                          Edited {formatRelativeTime(board.updatedAt)}
                          {board.stepCount > 0
                            ? ` · ${board.stepCount} ${board.stepCount === 1 ? "step" : "steps"}`
                            : ""}
                        </p>

                        {/* Actions revealed comfortably on hover or keyboard focus without shifting layout */}
                        <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => handleStartRename(board)}
                            className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(board.id)}
                            className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBoard(board)}
                            className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-ink hover:text-sheet focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Delete confirmation dialog */}
      {confirmDeleteBoard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4 backdrop-blur-[1px]"
          role="presentation"
          onClick={() => setConfirmDeleteBoard(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-board-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-md border border-rule-strong bg-paper p-5 shadow-[0_18px_48px_-16px_rgba(27,26,23,0.28)]"
          >
            <p className="font-mono text-[10.5px] tracking-[0.12em] text-ink-subtle uppercase">
              Confirm deletion
            </p>
            <h2
              id="delete-board-title"
              className="mt-1.5 font-display text-lg font-semibold text-ink"
            >
              Delete “{confirmDeleteBoard.title}”?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              This permanently removes the board and its walkthrough steps from
              this device.
            </p>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBoard(null)}
                className="inline-flex h-9 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink hover:border-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="inline-flex h-9 cursor-pointer items-center rounded-sm bg-ink px-4 text-xs font-medium text-sheet hover:bg-cobalt"
              >
                Delete board
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
