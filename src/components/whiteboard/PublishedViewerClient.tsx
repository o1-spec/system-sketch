"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PublishedBoardSnapshot } from "@/types/cloud";
import { BoardReader } from "./BoardReader";

type FetchState =
  | { status: "loading" }
  | { status: "ready"; snapshot: PublishedBoardSnapshot }
  | { status: "unavailable"; message: string };

export function PublishedViewerClient({ slug }: { slug: string }) {
  const [state, setState] = useState<FetchState>({ status: "loading" });
  const [initialStepFromUrl, setInitialStepFromUrl] = useState<number | null>(
    null
  );

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const raw = new URLSearchParams(window.location.search).get("step");
      const parsed = raw ? Number.parseInt(raw, 10) : NaN;
      if (Number.isFinite(parsed) && parsed >= 1) {
        setInitialStepFromUrl(parsed - 1);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(
          `/api/published/${encodeURIComponent(slug)}`,
          { cache: "no-store" }
        );
        if (cancelled) return;

        if (!res.ok) {
          const payload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          setState({
            status: "unavailable",
            message:
              payload?.error ||
              "This board is not published or is no longer available.",
          });
          return;
        }

        const data = (await res.json()) as {
          snapshot: PublishedBoardSnapshot;
        };
        setState({ status: "ready", snapshot: data.snapshot });
      } catch {
        if (!cancelled) {
          setState({
            status: "unavailable",
            message: "Could not load this published board right now.",
          });
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (state.status === "loading") {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-paper text-ink">
        <p className="font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
          Opening published board…
        </p>
      </div>
    );
  }

  if (state.status === "unavailable") {
    return (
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
            Open whiteboard
          </Link>
        </header>

        <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-5 pb-16">
          <div className="w-full rounded-md border border-rule-strong bg-sheet p-6 shadow-[0_1px_2px_rgba(27,26,23,0.04),0_14px_32px_-20px_rgba(27,26,23,0.14)] sm:p-7">
            <p className="font-mono text-[10.5px] font-medium tracking-[0.12em] text-cobalt uppercase">
              Published snapshot · unavailable
            </p>
            <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] text-ink">
              This board isn’t available
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
              {state.message}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <Link
                href="/boards"
                className="inline-flex h-10 items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
              >
                Open whiteboard
              </Link>
              <Link
                href="/"
                className="inline-flex h-10 items-center rounded-sm border border-rule-strong bg-paper px-4 text-sm font-medium text-ink hover:border-ink"
              >
                Back to home
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <BoardReader
      key={`${slug}-${initialStepFromUrl ?? "full"}`}
      elements={state.snapshot.elements}
      steps={state.snapshot.steps}
      canvasBackground={state.snapshot.canvasBackground}
      mode="view"
      syncStepUrl
      initialWalkthroughActive={
        initialStepFromUrl !== null && state.snapshot.steps.length > 0
      }
      initialStepIndex={initialStepFromUrl ?? 0}
      sourceLabel={state.snapshot.title}
    />
  );
}
