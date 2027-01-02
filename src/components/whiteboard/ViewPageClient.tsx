"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { createUserJourneySampleBoard } from "@/data/sample-whiteboard";
import {
  decodeSnapshotFromHash,
  parseSnapshotFile,
  SNAPSHOT_FORMAT,
  SNAPSHOT_VERSION,
  type PortableBoardSnapshot,
  type SnapshotErrorReason,
} from "@/lib/snapshot-codec";
import { BoardReader } from "./BoardReader";

type ViewState =
  | { status: "loading" }
  | {
      status: "ready";
      snapshot: PortableBoardSnapshot;
      sourceLabel: string;
      autoStartWalkthrough: boolean;
      initialStepIndex: number;
    }
  | { status: "error"; reason: SnapshotErrorReason; message: string };

const ERROR_HEADINGS: Record<SnapshotErrorReason, string> = {
  missing: "No board snapshot in this link",
  malformed: "This snapshot link couldn’t be opened",
  oversized: "This board snapshot is too large",
  unsupported: "This snapshot format isn’t supported",
};

export function ViewPageClient() {
  const [state, setState] = useState<ViewState>({ status: "loading" });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFromLocation = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const rawStep = params.get("step");
    const parsedStep = rawStep ? Number.parseInt(rawStep, 10) : NaN;
    const hasStepParam = Number.isFinite(parsedStep) && parsedStep >= 1;
    const initialStepIndex = hasStepParam ? parsedStep - 1 : 0;

    const hash = window.location.hash;
    if (hash && hash.length > 1) {
      const result = decodeSnapshotFromHash(hash);
      if (result.ok) {
        setState({
          status: "ready",
          snapshot: result.snapshot,
          sourceLabel: "Shared snapshot link",
          autoStartWalkthrough: hasStepParam,
          initialStepIndex,
        });
      } else {
        setState({
          status: "error",
          reason: result.reason,
          message: result.message,
        });
      }
      return;
    }

    if (params.get("sample") === "workshop") {
      const sample = createUserJourneySampleBoard();
      setState({
        status: "ready",
        snapshot: {
          format: SNAPSHOT_FORMAT,
          version: SNAPSHOT_VERSION,
          elements: sample.elements,
          steps: sample.steps,
        },
        sourceLabel: "Workshop Plan · Interactive Sample",
        autoStartWalkthrough: true,
        initialStepIndex,
      });
      return;
    }

    setState({
      status: "error",
      reason: "missing",
      message:
        "No board snapshot was found in this link. Open a .systemsketch file or try the interactive sample walkthrough.",
    });
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      loadFromLocation();
    });
    window.addEventListener("hashchange", loadFromLocation);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", loadFromLocation);
    };
  }, [loadFromLocation]);

  const handleOpenFileClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;

      try {
        const text = await file.text();
        const result = parseSnapshotFile(text);
        if (result.ok) {
          setState({
            status: "ready",
            snapshot: result.snapshot,
            sourceLabel: file.name,
            autoStartWalkthrough: false,
            initialStepIndex: 0,
          });
        } else {
          setState({
            status: "error",
            reason: result.reason,
            message: result.message,
          });
        }
      } catch {
        setState({
          status: "error",
          reason: "malformed",
          message: "Could not read the selected file.",
        });
      }
    },
    []
  );

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".systemsketch,.json,application/json"
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Open a .systemsketch board file"
      />

      {state.status === "loading" && (
        <div className="flex h-dvh w-full items-center justify-center bg-paper text-ink">
          <p className="font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
            Opening snapshot…
          </p>
        </div>
      )}

      {state.status === "ready" && (
        <BoardReader
          key={`${state.sourceLabel}-${state.snapshot.elements.length}-${state.snapshot.steps.length}-${state.autoStartWalkthrough}-${state.initialStepIndex}`}
          elements={state.snapshot.elements}
          steps={state.snapshot.steps}
          canvasBackground={state.snapshot.canvasBackground}
          mode="view"
          syncStepUrl
          initialWalkthroughActive={state.autoStartWalkthrough}
          initialStepIndex={state.initialStepIndex}
          sourceLabel={state.sourceLabel}
          onRequestOpenFile={handleOpenFileClick}
        />
      )}

      {state.status === "error" && (
        <div className="flex min-h-dvh w-full flex-col bg-paper text-ink">
          <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-6 sm:px-8">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
                <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.5" fill="#EEF3FF" />
                <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
              </svg>
              <span className="font-display text-base font-semibold tracking-[-0.02em]">
                System Sketch
              </span>
            </Link>

            <Link
              href="/boards"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
            >
              My Boards
            </Link>
          </header>

          <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-5 pb-16">
            <div className="w-full rounded-md border border-rule-strong bg-sheet p-6 shadow-[0_1px_2px_rgba(27,26,23,0.04),0_14px_32px_-20px_rgba(27,26,23,0.14)] sm:p-7">
              <p className="font-mono text-[10.5px] font-medium tracking-[0.12em] text-cobalt uppercase">
                Reader · {state.reason}
              </p>
              <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] text-ink">
                {ERROR_HEADINGS[state.reason]}
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                {state.message}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenFileClick}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-sm bg-cobalt px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  <span>Open .systemsketch file</span>
                </button>

                <Link
                  href="/boards"
                  className="inline-flex h-10 items-center rounded-sm border border-rule-strong bg-paper px-4 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  My Boards
                </Link>
              </div>

              <p className="mt-5 border-t border-rule pt-4 font-mono text-[11px] leading-relaxed text-ink-subtle">
                Have a shared board file? Select any{" "}
                <span className="text-ink">.systemsketch</span> file from your
                device to view it here in read-only mode.
              </p>
            </div>
          </main>
        </div>
      )}
    </>
  );
}
