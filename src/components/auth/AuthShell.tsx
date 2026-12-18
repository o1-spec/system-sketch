import Link from "next/link";
import type { ReactNode } from "react";

interface AuthShellProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function AuthShell({
  eyebrow,
  title,
  subtitle,
  children,
}: AuthShellProps) {
  return (
    <div className="flex min-h-dvh w-full flex-col bg-paper text-ink">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-8 sm:py-6">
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
          <span className="font-display text-base font-semibold tracking-[-0.02em]">
            System Sketch
          </span>
        </Link>

        <Link
          href="/boards"
          className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
        >
          Continue as guest
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-start justify-center px-4 pt-2 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:items-center sm:px-5 sm:pt-0 sm:pb-16">
        <div className="w-full rounded-md border border-rule-strong bg-sheet p-5 shadow-[0_1px_2px_rgba(27,26,23,0.04),0_16px_38px_-22px_rgba(27,26,23,0.16)] sm:p-7">
          <p className="font-mono text-[10.5px] font-medium tracking-[0.12em] text-cobalt uppercase">
            {eyebrow}
          </p>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] text-ink">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {subtitle}
            </p>
          )}

          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
