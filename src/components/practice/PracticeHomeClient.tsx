"use client";

import Link from "next/link";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { PRACTICE_EXERCISES } from "@/data/practice-exercises";

export function PracticeHomeClient() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-rule bg-paper/95">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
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
            <span className="hidden font-mono text-[11px] tracking-[0.08em] text-cobalt uppercase sm:inline">
              System Design Practice
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/systems"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink-muted hover:border-cobalt hover:text-cobalt"
            >
              System Lab
            </Link>
            <Link
              href="/boards"
              className="inline-flex h-9 items-center rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink hover:border-cobalt hover:text-cobalt"
            >
              My Boards
            </Link>
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1320px] px-4 pt-8 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-10">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
            Hands-on architecture exercises
          </p>
          <h1 className="mt-2 font-display text-[2.05rem] leading-[1.06] font-semibold tracking-[-0.03em] text-ink sm:text-[2.75rem]">
            System Design Practice
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            Read a brief, modify the starter architecture, run a reproducible
            simulated workload, inspect what happened on the timeline, and
            iterate until your design meets every target.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {PRACTICE_EXERCISES.map((ex, idx) => (
            <article
              key={ex.id}
              className="flex flex-col justify-between rounded-md border border-rule-strong bg-sheet p-5 shadow-[0_1px_2px_rgba(27,26,23,0.04),0_12px_26px_-22px_rgba(27,26,23,0.16)] sm:p-6"
            >
              <div>
                <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                  <span className="font-medium text-cobalt uppercase">
                    0{idx + 1} · {ex.category}
                  </span>
                  <span className="text-ink-subtle">{ex.durationSec}s run</span>
                </div>

                <h2 className="mt-2.5 font-display text-xl font-semibold leading-snug tracking-[-0.02em] text-ink">
                  {ex.title}
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {ex.summary}
                </p>

                <div className="mt-4 space-y-1.5 border-t border-rule pt-3.5">
                  <p className="font-mono text-[10px] tracking-[0.08em] text-ink-subtle uppercase">
                    Targets
                  </p>
                  {ex.targets.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-start gap-2 text-xs text-ink"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt"
                      />
                      <span>{t.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-2">
                <Link
                  href={`/practice/${ex.id}`}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-sm bg-ink px-4 text-xs font-medium text-sheet transition-colors hover:bg-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  <span>Start exercise</span>
                  <span aria-hidden="true" className="font-mono">
                    →
                  </span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
