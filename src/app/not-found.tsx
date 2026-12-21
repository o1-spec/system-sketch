import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 py-16 text-ink">
      <div className="w-full max-w-md rounded-md border border-rule-strong bg-sheet p-7 shadow-[0_12px_32px_-20px_rgba(27,26,23,0.18)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-cobalt" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-cobalt">
            404 · Page not found
          </span>
        </div>
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          This board or page isn’t on the desk.
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
          The link may have been moved, unpublished, or typed with an extra character.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Link
            href="/boards"
            className="inline-flex h-9 items-center rounded-sm bg-cobalt px-4 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            Open My Boards
          </Link>
          <Link
            href="/practice"
            className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-paper px-3.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            System Design Practice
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
