"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CollaborateSection } from "./CollaborateSection";
import { toSafeFilename } from "@/lib/boards-storage";
import {
  downloadBoardFile,
  encodeSnapshotToFragment,
} from "@/lib/snapshot-codec";
import type { CanvasBackground, GuidedStep, WhiteboardElement } from "@/types/whiteboard";

export interface CloudPublishProps {
  boardId: string;
  publicSlug: string | null;
  publishedRevision: number | null;
  currentRevision: number;
  hasPendingLocalEdits: boolean;
  onPublish: () => Promise<{ ok: boolean; error?: string }>;
  onUnpublish: () => Promise<{ ok: boolean; error?: string }>;
}

interface ShareBoardDialogProps {
  open: boolean;
  boardTitle?: string;
  localBoardId?: string;
  isSignedIn?: boolean;
  authConfigured?: boolean;
  cloudPublish?: CloudPublishProps;
  onPrepareGuestPublish?: () => void;
  onImportLocalAndPublish?: () => Promise<void>;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  canvasBackground: CanvasBackground;
  onToast?: (message: string) => void;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ShareBoardDialog({
  open,
  boardTitle,
  localBoardId,
  isSignedIn = false,
  authConfigured = false,
  cloudPublish,
  onPrepareGuestPublish,
  onImportLocalAndPublish,
  elements,
  steps,
  canvasBackground,
  onToast,
  onClose,
}: ShareBoardDialogProps) {
  const [copiedSnapshot, setCopiedSnapshot] = useState(false);
  const [copiedPublic, setCopiedPublic] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [unpublishConfirmOpen, setUnpublishConfirmOpen] = useState(false);
  const [unpublishBusy, setUnpublishBusy] = useState(false);
  const [unpublishError, setUnpublishError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [importingToCloud, setImportingToCloud] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const encoded = useMemo(() => {
    if (!open) return null;
    return encodeSnapshotToFragment(elements, steps, canvasBackground);
  }, [open, elements, steps, canvasBackground]);

  const snapshotUrl = useMemo(() => {
    if (!encoded || typeof window === "undefined") return "";
    return `${window.location.origin}/view${encoded.fragment}`;
  }, [encoded]);

  const publicSlug = cloudPublish?.publicSlug ?? null;
  const publicUrl =
    publicSlug && typeof window !== "undefined"
      ? `${window.location.origin}/p/${publicSlug}`
      : "";

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const frame = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (unpublishConfirmOpen) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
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
  }, [open, unpublishConfirmOpen, onClose]);

  const copyText = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const input = document.createElement("input");
      input.value = text;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
  }, []);

  const handleCopySnapshotLink = useCallback(async () => {
    if (!snapshotUrl) return;
    await copyText(snapshotUrl);
    setCopiedSnapshot(true);
    onToast?.("Snapshot link copied");
    window.setTimeout(() => setCopiedSnapshot(false), 2400);
  }, [snapshotUrl, copyText, onToast]);

  const handleCopyPublicLink = useCallback(async () => {
    if (!publicUrl) return;
    await copyText(publicUrl);
    setCopiedPublic(true);
    onToast?.("Public link copied");
    window.setTimeout(() => setCopiedPublic(false), 2400);
  }, [publicUrl, copyText, onToast]);

  const handlePublishClick = useCallback(async () => {
    if (!cloudPublish || publishBusy) return;
    const wasPublished = Boolean(
      cloudPublish.publicSlug && cloudPublish.publishedRevision !== null
    );
    setPublishError(null);
    setPublishBusy(true);
    const res = await cloudPublish.onPublish();
    setPublishBusy(false);
    if (!res.ok) {
      setPublishError(res.error ?? "Could not publish board right now.");
    } else {
      onToast?.(wasPublished ? "Published changes updated" : "Board published");
    }
  }, [cloudPublish, publishBusy, onToast]);

  const handleConfirmUnpublish = useCallback(async () => {
    if (!cloudPublish || unpublishBusy) return;
    setUnpublishError(null);
    setUnpublishBusy(true);
    const res = await cloudPublish.onUnpublish();
    setUnpublishBusy(false);
    if (!res.ok) {
      setUnpublishError(res.error ?? "Could not unpublish board right now.");
    } else {
      setUnpublishConfirmOpen(false);
      onToast?.("Board unpublished");
    }
  }, [cloudPublish, unpublishBusy, onToast]);

  const handleImportAndPublish = useCallback(async () => {
    if (!onImportLocalAndPublish) return;
    setPublishError(null);
    setImportingToCloud(true);
    try {
      await onImportLocalAndPublish();
    } catch {
      setPublishError("Could not save board to your account.");
    } finally {
      setImportingToCloud(false);
    }
  }, [onImportLocalAndPublish]);

  const handleDownload = useCallback(() => {
    downloadBoardFile(
      elements,
      steps,
      boardTitle ? toSafeFilename(boardTitle) : undefined,
      canvasBackground
    );
  }, [elements, steps, boardTitle, canvasBackground]);

  if (!open || !encoded) return null;

  const isPublished = Boolean(
    cloudPublish?.publicSlug && cloudPublish?.publishedRevision !== null
  );
  const hasUnpublishedChanges = Boolean(
    cloudPublish &&
      isPublished &&
      (cloudPublish.hasPendingLocalEdits ||
        cloudPublish.currentRevision > (cloudPublish.publishedRevision ?? 0))
  );

  const resumeNext = localBoardId
    ? `/boards?resumePublish=${encodeURIComponent(localBoardId)}`
    : "/boards";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/25 p-2.5 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-md border border-rule-strong bg-paper p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_18px_48px_-16px_rgba(27,26,23,0.28)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10.5px] font-medium tracking-[0.12em] text-cobalt uppercase">
              Publish &amp; Share
            </p>
            <h2
              id="share-dialog-title"
              className="mt-1 truncate font-display text-xl font-semibold tracking-[-0.02em] text-ink"
            >
              {boardTitle || "Share this board"}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close publish and share dialog"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            ×
          </button>
        </div>

        {cloudPublish && (
          <CollaborateSection
            boardId={cloudPublish.boardId}
            onToast={onToast}
          />
        )}

        <p className="mt-1.5 font-mono text-[11px] text-ink-subtle">
          {elements.length} {elements.length === 1 ? "object" : "objects"} ·{" "}
          {steps.length} walkthrough {steps.length === 1 ? "step" : "steps"}
        </p>

        {elements.length === 0 && (
          <div className="mt-3 rounded-xs border border-rule bg-sheet px-3 py-2 text-xs text-ink-muted">
            This board is currently blank. Add drawings or notes first, or
            publish/export it as-is.
          </div>
        )}

        <div className="mt-4 rounded-sm border border-rule-strong bg-sheet p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-semibold text-ink">
              Publish to a stable link
            </span>
            {isPublished && (
              <span
                className={`rounded-xs px-1.5 py-0.5 font-mono text-[10px] ${
                  hasUnpublishedChanges
                    ? "border border-cobalt/40 bg-cobalt-tint text-cobalt"
                    : "border border-rule bg-paper text-ink-muted"
                }`}
              >
                {hasUnpublishedChanges ? "Unpublished changes" : "Published"}
              </span>
            )}
          </div>

          {publishError && (
            <div
              role="alert"
              className="mt-2.5 rounded-xs border border-ink/25 bg-paper px-2.5 py-2 text-xs text-ink"
            >
              {publishError}
            </div>
          )}

          {cloudPublish ? (
            <div className="mt-3 space-y-3">
              {isPublished ? (
                <>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Anyone with this link can view the published snapshot
                    without signing in. Later edits stay private until you
                    publish changes.
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyPublicLink}
                      className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-paper px-3 text-xs font-medium text-ink hover:border-ink"
                    >
                      {copiedPublic ? "Copied link" : "Copy link"}
                    </button>

                    <a
                      href={`/p/${cloudPublish.publicSlug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-paper px-3 text-xs font-medium text-ink hover:border-ink"
                    >
                      Open ↗
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
                    <button
                      type="button"
                      onClick={handlePublishClick}
                      disabled={publishBusy || unpublishBusy}
                      className="inline-flex h-9 cursor-pointer items-center rounded-sm bg-cobalt px-3.5 text-xs font-medium text-white hover:bg-cobalt-deep disabled:opacity-50"
                    >
                      {publishBusy
                        ? "Publishing…"
                        : hasUnpublishedChanges
                          ? "Publish changes"
                          : "Republish snapshot"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setUnpublishError(null);
                        setUnpublishConfirmOpen(true);
                      }}
                      disabled={publishBusy || unpublishBusy}
                      className="inline-flex h-9 cursor-pointer items-center rounded-sm px-2.5 text-xs font-medium text-ink-muted hover:bg-ink hover:text-sheet disabled:opacity-50"
                    >
                      Unpublish
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Save a read-only snapshot at a stable public link. Anyone
                    with the link can view it, and you can publish updates
                    without changing the URL.
                  </p>

                  <button
                    type="button"
                    onClick={handlePublishClick}
                    disabled={publishBusy}
                    className="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-sm bg-cobalt px-4 text-xs font-medium text-white hover:bg-cobalt-deep disabled:opacity-50"
                  >
                    {publishBusy ? "Publishing…" : "Publish"}
                  </button>
                </>
              )}
            </div>
          ) : isSignedIn && onImportLocalAndPublish ? (
            <div className="mt-3 space-y-3">
              <p className="text-xs leading-relaxed text-ink-muted">
                This board is currently stored only on this device. Save a copy
                to your account to publish a stable public link.
              </p>
              <button
                type="button"
                onClick={handleImportAndPublish}
                disabled={importingToCloud}
                className="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-sm bg-cobalt px-4 text-xs font-medium text-white hover:bg-cobalt-deep disabled:opacity-50"
              >
                {importingToCloud
                  ? "Saving to account…"
                  : "Save to account & publish"}
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <p className="text-xs leading-relaxed text-ink-muted">
                Create an account or sign in to publish a stable link you can
                update anytime. Your current board is saved and will reopen
                right here after sign-in.
              </p>
              {authConfigured ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/auth/sign-up?next=${encodeURIComponent(resumeNext)}`}
                    onClick={() => onPrepareGuestPublish?.()}
                    className="inline-flex h-9 flex-1 items-center justify-center rounded-sm bg-cobalt px-3.5 text-xs font-medium text-white hover:bg-cobalt-deep"
                  >
                    Create account to publish
                  </Link>
                  <Link
                    href={`/auth/sign-in?next=${encodeURIComponent(resumeNext)}`}
                    onClick={() => onPrepareGuestPublish?.()}
                    className="inline-flex h-9 items-center justify-center rounded-sm border border-rule-strong bg-paper px-3 text-xs font-medium text-ink hover:border-ink"
                  >
                    Sign in
                  </Link>
                </div>
              ) : (
                <p className="rounded-xs border border-rule bg-paper p-2.5 font-mono text-[10.5px] text-ink-subtle">
                  Configure DATABASE_URL and AUTH_JWT_SECRET to enable cloud
                  accounts and publishing. Browser snapshots below work offline.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 space-y-3 border-t border-rule pt-4">
          <p className="font-mono text-[10px] tracking-[0.1em] text-ink-subtle uppercase">
            Offline &amp; portable snapshot
          </p>

          {encoded.withinLimit ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopySnapshotLink}
                className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink hover:border-ink"
              >
                {copiedSnapshot ? "Copied snapshot link" : "Copy snapshot link"}
              </button>
              <a
                href={`/view${encoded.fragment}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink hover:border-ink"
              >
                Open ↗
              </a>
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              Board is too large for an inline URL snapshot (
              {encoded.length.toLocaleString()} chars). Use Download snapshot
              below.
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink">Download snapshot</p>
              <p className="font-mono text-[10px] text-ink-subtle">
                .systemsketch file · opens at /view or imports to My Boards
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink hover:border-ink"
            >
              Download snapshot
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={unpublishConfirmOpen}
        eyebrow="Confirm unpublish"
        title="Unpublish this board?"
        description="The public link will stop working immediately for anyone who opens it, while your private draft stays safe in your account."
        confirmLabel="Unpublish board"
        cancelLabel="Cancel"
        loading={unpublishBusy}
        loadingLabel="Unpublishing…"
        error={unpublishError}
        onConfirm={handleConfirmUnpublish}
        onCancel={() => {
          setUnpublishError(null);
          setUnpublishConfirmOpen(false);
        }}
      />
    </div>
  );
}
