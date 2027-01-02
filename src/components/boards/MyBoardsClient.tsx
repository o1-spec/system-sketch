"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { STARTER_BOARDS, type StarterBoardTemplate } from "@/data/starter-boards";
import {
  createBoard,
  deleteBoard,
  duplicateBoard,
  formatRelativeTime,
  getBoard,
  importBoardFromSnapshot,
  listBoards,
  renameBoard,
  type BoardListEntry,
} from "@/lib/boards-storage";
import {
  ACCOUNT_PROFILE_UPDATED_EVENT,
  cleanupLegacyAuthStorage,
  type AccountProfile,
} from "@/lib/auth-user";
import { parseSnapshotFile } from "@/lib/snapshot-codec";
import type { CloudAuthUser, CloudBoardRecord } from "@/types/cloud";
import { BoardThumbnail } from "./BoardThumbnail";

type DeleteTarget =
  | { kind: "local"; id: string; title: string }
  | { kind: "cloud"; id: string; title: string };

export function MyBoardsClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resumePublishLocalId = searchParams.get("resumePublish");
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [authUser, setAuthUser] = useState<CloudAuthUser | null>(null);

  const [localBoards, setLocalBoards] = useState<BoardListEntry[]>([]);
  const [cloudBoards, setCloudBoards] = useState<CloudBoardRecord[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [importingLocalId, setImportingLocalId] = useState<string | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [resumingPublish, setResumingPublish] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const resumedOnceRef = useRef(false);

  const refreshLocalBoards = useCallback(() => {
    setLocalBoards(listBoards());
  }, []);

  const refreshCloudBoards = useCallback(async () => {
    setCloudLoading(true);
    try {
      const res = await fetch("/api/boards", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { boards: CloudBoardRecord[] };
        setCloudBoards(data.boards);
      }
    } catch {
      setBannerError("Could not refresh your account boards right now.");
    } finally {
      setCloudLoading(false);
    }
  }, []);

  useEffect(() => {
    cleanupLegacyAuthStorage();
    const frame = window.requestAnimationFrame(() => {
      refreshLocalBoards();
      setIsLoaded(true);
    });

    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { user?: AccountProfile | null }) => {
        if (!active) return;
        if (data.user) {
          setAuthUser({ id: data.user.id, email: data.user.email });
          void refreshCloudBoards();
        } else {
          setAuthUser(null);
        }
      })
      .catch(() => {});

    const onProfileUpdated = (event: Event) => {
      const detail = (event as CustomEvent<AccountProfile | null>).detail;
      if (detail) {
        setAuthUser({ id: detail.id, email: detail.email });
        void refreshCloudBoards();
      } else {
        setAuthUser(null);
        setCloudBoards([]);
      }
    };

    window.addEventListener(ACCOUNT_PROFILE_UPDATED_EVENT, onProfileUpdated);
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
      window.removeEventListener(
        ACCOUNT_PROFILE_UPDATED_EVENT,
        onProfileUpdated
      );
    };
  }, [refreshLocalBoards, refreshCloudBoards]);

  useEffect(() => {
    if (
      !resumePublishLocalId ||
      !authUser ||
      !isLoaded ||
      resumedOnceRef.current
    ) {
      return;
    }

    const localRecord = getBoard(resumePublishLocalId);
    if (!localRecord) return;

    resumedOnceRef.current = true;
    const frame = window.requestAnimationFrame(() => setResumingPublish(true));

    fetch("/api/boards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: localRecord.title,
        elements: localRecord.elements,
        steps: localRecord.steps,
        sourceLocalId: localRecord.id,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to save guest board to account.");
        const { board } = (await res.json()) as { board: CloudBoardRecord };
        router.replace(`/editor/cloud/${board.id}?openPublish=1`);
      })
      .catch(() => {
        setBannerError(
          "Signed in! We couldn't import your guest board automatically—click Import to account below."
        );
        setResumingPublish(false);
      });

    return () => window.cancelAnimationFrame(frame);
  }, [resumePublishLocalId, authUser, isLoaded, router]);

  const importedByLocalId = useMemo(() => {
    const map = new Map<string, CloudBoardRecord>();
    for (const cb of cloudBoards) {
      if (cb.sourceLocalId) {
        map.set(cb.sourceLocalId, cb);
      }
    }
    return map;
  }, [cloudBoards]);

  const handleSignedOutCleanup = useCallback(() => {
    setAuthUser(null);
    setCloudBoards([]);
  }, []);

  const createCloudOrLocal = useCallback(
    async (payload: {
      title: string;
      elements?: BoardListEntry["elements"];
      steps?: BoardListEntry["steps"];
    }) => {
      setBannerError(null);
      let currentUser: CloudAuthUser | null = null;
      try {
        const authRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (!authRes.ok) {
          throw new Error("Could not verify the current account session.");
        }
        const authData = (await authRes.json()) as {
          user?: AccountProfile | null;
        };
        currentUser = authData.user
          ? { id: authData.user.id, email: authData.user.email }
          : null;
        setAuthUser(currentUser);
      } catch {
        setBannerError(
          "Could not verify your sign-in status. Nothing was created—please try again."
        );
        return;
      }

      if (currentUser) {
        try {
          const res = await fetch("/api/boards", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: payload.title,
              elements: payload.elements ?? [],
              steps: payload.steps ?? [],
            }),
          });
          if (!res.ok) {
            setBannerError("Could not create cloud board. Please try again.");
            return;
          }
          const { board } = (await res.json()) as { board: CloudBoardRecord };
          router.push(`/editor/cloud/${board.id}`);
          return;
        } catch {
          setBannerError("Network error creating cloud board.");
          return;
        }
      }

      const created = createBoard(payload);
      router.push(`/editor/${created.id}`);
    },
    [router]
  );

  const handleNewBlankBoard = useCallback(() => {
    void createCloudOrLocal({ title: "Untitled Board" });
  }, [createCloudOrLocal]);

  const handleCreateFromStarter = useCallback(
    (template: StarterBoardTemplate) => {
      void createCloudOrLocal({
        title: template.title,
        elements: template.elements,
        steps: template.steps,
      });
    },
    [createCloudOrLocal]
  );

  const handleImportLocalToAccount = useCallback(
    async (localBoard: BoardListEntry) => {
      if (!authUser) return;
      setBannerError(null);
      setImportingLocalId(localBoard.id);
      try {
        const res = await fetch("/api/boards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: localBoard.title,
            elements: localBoard.elements,
            steps: localBoard.steps,
            sourceLocalId: localBoard.id,
          }),
        });
        if (!res.ok) {
          setBannerError("Could not import local board to your account.");
          return;
        }
        await refreshCloudBoards();
        setToastMessage(`Imported “${localBoard.title}” to your account`);
      } catch {
        setBannerError("Network error while importing local board.");
      } finally {
        setImportingLocalId(null);
      }
    },
    [authUser, refreshCloudBoards]
  );

  const handleCommitRename = useCallback(
    async (kind: "local" | "cloud", id: string) => {
      const nextTitle = renameDraft.trim() || "Untitled Board";
      setRenamingKey(null);
      if (kind === "local") {
        renameBoard(id, nextTitle);
        refreshLocalBoards();
        return;
      }

      const targetBoard = cloudBoards.find((b) => b.id === id);
      try {
        const res = await fetch(`/api/boards/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: nextTitle,
            ...(typeof targetBoard?.revision === "number"
              ? { expectedRevision: targetBoard.revision }
              : {}),
          }),
        });
        if (res.ok) {
          await refreshCloudBoards();
        } else if (res.status === 409) {
          await refreshCloudBoards();
          setBannerError(
            "This board was updated in another tab. We refreshed the latest version—please retry renaming."
          );
        } else {
          setBannerError("Could not rename cloud board.");
        }
      } catch {
        setBannerError("Could not rename cloud board.");
      }
    },
    [renameDraft, cloudBoards, refreshLocalBoards, refreshCloudBoards]
  );

  const handleDuplicate = useCallback(
    async (kind: "local" | "cloud", id: string) => {
      setBannerError(null);
      if (kind === "local") {
        duplicateBoard(id);
        refreshLocalBoards();
        setToastMessage("Board duplicated");
        return;
      }
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(id)}/duplicate`,
          { method: "POST" }
        );
        if (res.ok) {
          await refreshCloudBoards();
          setToastMessage("Board duplicated");
        } else {
          setBannerError("Could not duplicate cloud board.");
        }
      } catch {
        setBannerError("Network error duplicating board.");
      }
    },
    [refreshLocalBoards, refreshCloudBoards]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleteError(null);
    setDeleting(true);

    try {
      if (target.kind === "local") {
        deleteBoard(target.id);
        refreshLocalBoards();
        setDeleteTarget(null);
        setToastMessage(`Deleted “${target.title}”`);
        return;
      }

      const res = await fetch(`/api/boards/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setDeleteError(
          data.error || "Could not delete this board. Please try again."
        );
        return;
      }
      await refreshCloudBoards();
      setDeleteTarget(null);
      setToastMessage(`Deleted “${target.title}”`);
    } catch {
      setDeleteError("Network error while deleting board. Please retry.");
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleting, refreshLocalBoards, refreshCloudBoards]);

  const handleImportClick = useCallback(() => {
    setBannerError(null);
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
          setBannerError(parsed.message);
          return;
        }

        const baseName = file.name
          .replace(/\.(systemsketch|json)$/i, "")
          .replace(/[-_]+/g, " ")
          .trim();
        const title = baseName
          ? baseName.charAt(0).toUpperCase() + baseName.slice(1)
          : "Imported Board";

        if (authUser) {
          await createCloudOrLocal({
            title,
            elements: parsed.snapshot.elements,
            steps: parsed.snapshot.steps,
          });
        } else {
          const created = importBoardFromSnapshot(parsed.snapshot, title);
          router.push(`/editor/${created.id}`);
        }
      } catch {
        setBannerError("Could not read the selected .systemsketch file.");
      }
    },
    [authUser, createCloudOrLocal, router]
  );

  const handleBackupRestoreChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      setBannerError(null);
      setRestoringBackup(true);
      try {
        const text = await file.text();
        const res = await fetch("/api/boards/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: text,
        });
        const data = (await res.json().catch(() => ({}))) as {
          restoredCount?: number;
          error?: string;
        };
        if (!res.ok) {
          setBannerError(data.error || "Could not restore backup file.");
          return;
        }
        await refreshCloudBoards();
        setToastMessage(
          `Restored ${data.restoredCount ?? 1} ${
            data.restoredCount === 1 ? "board" : "boards"
          } as new copies`
        );
      } catch {
        setBannerError("Network error while restoring backup.");
      } finally {
        setRestoringBackup(false);
      }
    },
    [refreshCloudBoards]
  );

  if (resumingPublish) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-paper text-ink">
        <p className="font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
          Saving your guest board to your account…
        </p>
      </div>
    );
  }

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
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,.systemsketch-backup.json,application/json"
        onChange={handleBackupRestoreChange}
        className="sr-only"
        aria-label="Restore a cloud board backup file"
      />

      <header className="border-b border-rule bg-paper/95">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-2.5 px-4 py-3.5 sm:px-8 sm:py-4">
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

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/gallery"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              Gallery
            </Link>

            <Link
              href="/practice"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              Practice
            </Link>

            <Link
              href="/systems"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              System Lab
            </Link>

            <button
              type="button"
              onClick={handleImportClick}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span>Import file</span>
            </button>

            <button
              type="button"
              onClick={handleNewBlankBoard}
              className="ss-action inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm bg-cobalt px-3.5 text-xs font-medium text-white shadow-[0_1px_2px_rgba(27,77,255,0.22)] hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span aria-hidden="true">+</span>
              <span>New board</span>
            </button>

            <ThemeToggle />
            <AccountMenu onSignedOut={handleSignedOutCleanup} />
          </div>
        </div>
      </header>

      <main className="ss-page-enter mx-auto w-full max-w-[1320px] px-4 pt-6 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-8 sm:pb-20">
        {bannerError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-3 rounded-sm border border-cobalt/40 bg-cobalt-tint px-4 py-3 text-xs text-ink"
          >
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="cursor-pointer font-mono text-[11px] text-cobalt underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <section aria-labelledby="starters-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h1
              id="starters-heading"
              className="font-mono text-[11px] font-medium tracking-[0.12em] text-ink-subtle uppercase"
            >
              Start a fresh sheet
            </h1>
            <span className="hidden font-mono text-[10.5px] text-ink-subtle sm:inline">
              {authUser
                ? "New boards save automatically to your account"
                : "Each template opens as a new editable board"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

        {authUser && (
          <section
            aria-labelledby="cloud-boards-heading"
            className="mt-12 border-t border-rule pt-9"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-3">
                <h2
                  id="cloud-boards-heading"
                  className="font-display text-2xl font-semibold tracking-[-0.025em] text-ink"
                >
                  Account Boards
                </h2>
                <p className="font-mono text-[11px] text-ink-subtle">
                  {cloudLoading
                    ? "Syncing…"
                    : `${cloudBoards.length} ${cloudBoards.length === 1 ? "board" : "boards"} synced`}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {cloudBoards.length > 0 && (
                  <a
                    href="/api/boards/backup"
                    download="system-sketch-cloud-backup.systemsketch-backup.json"
                    className="inline-flex h-8 items-center rounded-sm border border-rule-strong bg-sheet px-2.5 font-mono text-[11px] text-ink-muted hover:border-ink hover:text-ink"
                  >
                    Backup all
                  </a>
                )}
                <button
                  type="button"
                  disabled={restoringBackup}
                  onClick={() => backupInputRef.current?.click()}
                  className="inline-flex h-8 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-2.5 font-mono text-[11px] text-ink-muted hover:border-ink hover:text-ink disabled:opacity-50"
                >
                  {restoringBackup ? "Restoring…" : "Restore backup"}
                </button>
              </div>
            </div>

            {!cloudLoading && cloudBoards.length === 0 ? (
              <div className="rounded-md border border-dashed border-rule-strong bg-sheet/80 px-6 py-10 text-center">
                <p className="font-display text-lg font-medium text-ink">
                  No cloud boards yet.
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
                  Create a new board above or import one of your local boards
                  below to sync across devices and publish walkthroughs.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {cloudBoards.map((board) => {
                  const key = `cloud:${board.id}`;
                  const isRenaming = renamingKey === key;
                  const isPublished =
                    Boolean(board.publicSlug) && board.publishedRevision !== null;
                  const hasUnpublished =
                    isPublished &&
                    board.revision > (board.publishedRevision ?? 0);

                  return (
                    <motion.article
                      key={board.id}
                      initial={prefersReducedMotion ? false : { opacity: 0.92, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                      className="group relative flex flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.04),0_10px_24px_-20px_rgba(27,26,23,0.16)] transition-colors hover:border-ink-subtle focus-within:border-cobalt"
                    >
                      <Link
                        href={`/editor/cloud/${board.id}`}
                        className="block focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
                        aria-label={`Open ${board.title}`}
                      >
                        <BoardThumbnail elements={board.elements} />
                      </Link>

                      <div className="flex flex-col gap-2 border-t border-rule bg-paper/70 px-4 py-3">
                        <div className="flex min-h-[26px] items-center justify-between gap-2">
                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label="Board title"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => void handleCommitRename("cloud", board.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  void handleCommitRename("cloud", board.id);
                                } else if (e.key === "Escape") {
                                  setRenamingKey(null);
                                }
                              }}
                              className="h-8 w-full rounded-xs border border-cobalt bg-sheet px-2 font-display text-base font-semibold text-ink focus-visible:outline-none sm:h-7 sm:text-[15px]"
                            />
                          ) : (
                            <Link
                              href={`/editor/cloud/${board.id}`}
                              className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold text-ink hover:text-cobalt"
                              title={board.title}
                            >
                              {board.title}
                            </Link>
                          )}

                          {board.accessRole && board.accessRole !== "owner" && (
                            <span className="shrink-0 rounded-xs border border-cobalt/30 bg-cobalt-tint px-1.5 py-0.5 font-mono text-[9.5px] capitalize text-cobalt">
                              Shared · {board.accessRole}
                            </span>
                          )}

                          {isPublished && (
                            <span
                              className={`shrink-0 rounded-xs px-1.5 py-0.5 font-mono text-[9.5px] ${
                                hasUnpublished
                                  ? "border border-cobalt/35 bg-cobalt-tint text-cobalt"
                                  : "border border-rule bg-sheet text-ink-muted"
                              }`}
                            >
                              {hasUnpublished ? "Unpublished edits" : "Published"}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate font-mono text-[10.5px] text-ink-subtle">
                            Edited {formatRelativeTime(board.updatedAt)}
                            {board.steps.length > 0
                              ? ` · ${board.steps.length} ${board.steps.length === 1 ? "step" : "steps"}`
                              : ""}
                          </p>

                          <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingKey(key);
                                setRenameDraft(board.title);
                              }}
                              className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDuplicate("cloud", board.id)}
                              className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink"
                            >
                              Duplicate
                            </button>
                            {(!board.accessRole || board.accessRole === "owner") && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: "cloud",
                                    id: board.id,
                                    title: board.title,
                                  })
                                }
                                className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-ink hover:text-sheet"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {(!authUser || localBoards.length > 0) && (
          <section
            aria-labelledby="local-boards-heading"
            className="mt-12 border-t border-rule pt-9"
          >
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2
                  id="local-boards-heading"
                  className="font-display text-2xl font-semibold tracking-[-0.025em] text-ink"
                >
                  {authUser ? "Local boards on this device" : "My Boards"}
                </h2>
                {authUser && (
                  <p className="mt-1 text-xs text-ink-muted">
                    Import any local board into your account. Your local copy
                    stays preserved on this device.
                  </p>
                )}
              </div>
              <p className="font-mono text-[11px] text-ink-subtle">
                {isLoaded
                  ? `${localBoards.length} ${localBoards.length === 1 ? "board" : "boards"} saved on this device`
                  : "Loading boards…"}
              </p>
            </div>

            {isLoaded && localBoards.length === 0 ? (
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
                {localBoards.map((board) => {
                  const key = `local:${board.id}`;
                  const isRenaming = renamingKey === key;
                  const importedCloud = importedByLocalId.get(board.id);

                  return (
                    <motion.article
                      key={board.id}
                      initial={prefersReducedMotion ? false : { opacity: 0.92, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                      className="group relative flex flex-col overflow-hidden rounded-md border border-rule-strong bg-sheet shadow-[0_1px_2px_rgba(27,26,23,0.04),0_10px_24px_-20px_rgba(27,26,23,0.16)] transition-colors hover:border-ink-subtle focus-within:border-cobalt"
                    >
                      <Link
                        href={`/editor/${board.id}`}
                        className="block focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
                        aria-label={`Open ${board.title}`}
                      >
                        <BoardThumbnail elements={board.elements} />
                      </Link>

                      <div className="flex flex-col gap-2 border-t border-rule bg-paper/70 px-4 py-3">
                        <div className="flex min-h-[26px] items-center justify-between gap-2">
                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label="Board title"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => void handleCommitRename("local", board.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  void handleCommitRename("local", board.id);
                                } else if (e.key === "Escape") {
                                  setRenamingKey(null);
                                }
                              }}
                              className="h-8 w-full rounded-xs border border-cobalt bg-sheet px-2 font-display text-base font-semibold text-ink focus-visible:outline-none sm:h-7 sm:text-[15px]"
                            />
                          ) : (
                            <Link
                              href={`/editor/${board.id}`}
                              className="min-w-0 flex-1 truncate font-display text-[15px] font-semibold text-ink hover:text-cobalt"
                              title={board.title}
                            >
                              {board.title}
                            </Link>
                          )}

                          {authUser && importedCloud && (
                            <Link
                              href={`/editor/cloud/${importedCloud.id}`}
                              className="shrink-0 rounded-xs border border-cobalt/35 bg-cobalt-tint px-1.5 py-0.5 font-mono text-[9.5px] text-cobalt hover:bg-cobalt hover:text-white"
                            >
                              Imported ↗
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

                          <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
                            {authUser && (
                              <button
                                type="button"
                                disabled={importingLocalId === board.id}
                                onClick={() => void handleImportLocalToAccount(board)}
                                className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-cobalt hover:bg-cobalt-tint disabled:opacity-40"
                              >
                                {importingLocalId === board.id
                                  ? "Importing…"
                                  : importedCloud
                                    ? "Re-open cloud"
                                    : "Import"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingKey(key);
                                setRenameDraft(board.title);
                              }}
                              className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDuplicate("local", board.id)}
                              className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink"
                            >
                              Duplicate
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "local",
                                  id: board.id,
                                  title: board.title,
                                })
                              }
                              className="cursor-pointer rounded-xs px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:bg-ink hover:text-sheet"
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
        )}
      </main>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        eyebrow="Confirm deletion"
        title={deleteTarget ? `Delete “${deleteTarget.title}”?` : "Delete board?"}
        description={
          deleteTarget?.kind === "cloud"
            ? "This permanently deletes this cloud board, its walkthrough steps, and any published snapshot."
            : "This permanently removes this board and its walkthrough steps from this device."
        }
        confirmLabel="Delete board"
        cancelLabel="Cancel"
        loading={deleting}
        loadingLabel="Deleting…"
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteError(null);
          setDeleteTarget(null);
        }}
      />

      <ToastBanner
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
      />
    </div>
  );
}
