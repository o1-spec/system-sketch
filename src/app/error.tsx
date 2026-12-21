"use client";

import Link from "next/link";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: ErrorPageProps) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 py-16 text-ink">
      <div className="w-full max-w-md rounded-md border border-rule-strong bg-sheet p-7 shadow-[0_12px_32px_-20px_rgba(27,26,23,0.18)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-cobalt" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-cobalt">
            Something went wrong
          </span>
        </div>
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          We hit an unexpected snag.
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
          Your saved boards are safe. Try reloading this view, or head back to My Boards.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-[10.5px] text-ink-soft">
            Ref: {error.digest}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 cursor-pointer items-center rounded-sm bg-cobalt px-4 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            Try again
          </button>
          <Link
            href="/boards"
            className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-paper px-3.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
          >
            My Boards
          </Link>
          <Link
            href="/"
            className="inline-flex h-9 items-center px-2 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
          >
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
