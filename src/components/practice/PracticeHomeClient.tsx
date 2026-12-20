"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PRACTICE_EXERCISES } from "@/data/practice-exercises";
import { PRACTICE_JOURNEYS } from "@/data/practice-journeys";
import { readJourneySummaryProgress } from "@/lib/journey-storage";
import type {
  PracticeDomainFilter,
  PracticeExercise,
  PracticeExerciseId,
} from "@/types/practice";
import { AccountMenu } from "@/components/auth/AccountMenu";

type FilterValue = "all" | PracticeDomainFilter;

interface PracticeProgressEntry {
  started?: boolean;
  passed?: boolean;
}

const PROGRESS_KEY = "ss_practice_progress_v1";

function readPracticeProgress(): Record<string, PracticeProgressEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PracticeProgressEntry>;
  } catch {
    return {};
  }
}

function TopologyMiniPreview({
  exercise,
  compact = false,
}: {
  exercise: PracticeExercise;
  compact?: boolean;
}) {
  const gridId = `lib-grid-${exercise.id}`;
  return (
    <div
      className={`overflow-hidden rounded-md border border-rule bg-paper/80 ${
        compact ? "h-[112px]" : ""
      }`}
    >
      <svg
        viewBox="0 0 820 370"
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        role="img"
        aria-label={`${exercise.title} starter topology preview`}
      >
        <defs>
          <pattern
            id={gridId}
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 28 0 L 0 0 0 28"
              fill="none"
              stroke="#E5DFD5"
              strokeWidth="0.9"
            />
          </pattern>
        </defs>
        <rect width="820" height="370" fill={`url(#${gridId})`} />

        {exercise.boundaries.map((b) => (
          <rect
            key={b.id}
            x={b.x}
            y={b.y}
            width={b.width}
            height={b.height}
            rx={10}
            fill={b.tone === "amber" ? "#FFFBEB" : b.tone === "teal" ? "#F0FDF9" : "#EEF3FF"}
            fillOpacity={0.35}
            stroke="#CFC8BC"
            strokeWidth={1.2}
            strokeDasharray="6 4"
          />
        ))}

        {exercise.starterEdges.map((edge) => {
          const from = exercise.starterNodes.find((n) => n.id === edge.from);
          const to = exercise.starterNodes.find((n) => n.id === edge.to);
          if (!from || !to) return null;
          const x1 = from.x + from.width / 2;
          const y1 = from.y + from.height / 2;
          const x2 = to.x + to.width / 2;
          const y2 = to.y + to.height / 2;
          const stroke =
            edge.flowGroup === "webhook"
              ? "#D97706"
              : edge.flowGroup === "confirm"
                ? "#0F766E"
                : "#1B4DFF";
          return (
            <line
              key={edge.id}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={stroke}
              strokeWidth={compact ? 2.6 : 2.1}
              strokeDasharray={edge.kind === "async" ? "6 4" : undefined}
              opacity={0.8}
            />
          );
        })}

        {exercise.starterNodes.map((node) => (
          <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
            <rect
              width={node.width}
              height={node.height}
              rx={9}
              fill={node.config.offline ? "#EFECE6" : "#FCFBF8"}
              stroke={node.config.offline ? "#BDB6AA" : "#CFC8BC"}
              strokeWidth={compact ? 2 : 1.6}
            />
            {!compact && (
              <text
                x={12}
                y={22}
                fontSize="10"
                fontFamily="var(--font-mono), monospace"
                fill="#787168"
              >
                {node.role}
              </text>
            )}
            <text
              x={12}
              y={compact ? 42 : 46}
              fontSize={compact ? "16" : "14"}
              fontWeight="600"
              fill="#1B1A17"
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function difficultyBadgeClass(difficulty: PracticeExercise["difficulty"]) {
  if (difficulty === "Advanced") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  if (difficulty === "Intermediate") {
    return "border-cobalt/25 bg-cobalt-tint text-cobalt";
  }
  return "border-emerald-200 bg-emerald-50 text-emerald-800";
}

export function PracticeHomeClient() {
  const [filter, setFilter] = useState<FilterValue>("all");
  const [search, setSearch] = useState("");
  const [progress, setProgress] = useState<Record<string, PracticeProgressEntry>>({});
  const [journeyProg, setJourneyProg] = useState<
    Record<string, { started: boolean; completedCount: number; currentChapter: number }>
  >({});

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setProgress(readPracticeProgress());
      const jp: Record<
        string,
        { started: boolean; completedCount: number; currentChapter: number }
      > = {};
      for (const j of PRACTICE_JOURNEYS) {
        jp[j.id] = readJourneySummaryProgress(j.id);
      }
      setJourneyProg(jp);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const featuredList = PRACTICE_EXERCISES.filter((e) => e.featured);
  const query = search.trim().toLowerCase();
  const showFeatured = filter === "all" && query.length === 0;

  const catalog = PRACTICE_EXERCISES.filter((e) => {
    if (showFeatured && e.featured) return false;
    if (filter !== "all" && e.domain !== filter) return false;
    if (query) {
      return (
        e.title.toLowerCase().includes(query) ||
        e.summary.toLowerCase().includes(query) ||
        e.skill.toLowerCase().includes(query) ||
        e.sourceLabel.toLowerCase().includes(query)
      );
    }
    return true;
  });

  const passedCount = PRACTICE_EXERCISES.filter(
    (e) => progress[e.id]?.passed
  ).length;

  function actionLabel(id: PracticeExerciseId) {
    const p = progress[id];
    if (p?.passed) return "Review";
    if (p?.started) return "Resume";
    return "Start";
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-rule bg-sheet/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 font-display text-base font-semibold tracking-tight text-ink"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
                <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.5" fill="#EEF3FF" />
                <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
              </svg>
              <span>System Sketch</span>
            </Link>
            <span className="hidden h-4 w-px bg-rule sm:inline-block" />
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.1em] text-cobalt sm:inline">
              12-Challenge Library
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/systems"
              className="rounded-sm border border-rule bg-paper px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:border-rule-strong hover:text-ink"
            >
              System Lab
            </Link>
            <Link
              href="/boards"
              className="rounded-sm border border-rule bg-paper px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:border-rule-strong hover:text-ink"
            >
              My Boards
            </Link>
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-9">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-subtle">
              <span>Architecture · Trace · Run</span>
              <span>·</span>
              <span className="text-cobalt">
                {passedCount}/{PRACTICE_EXERCISES.length} completed
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              System Design Practice
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-muted">
              Twelve original engineering challenges grounded in real architecture write-ups. Inspect service boundaries, trace individual requests, and replay workloads to verify your fixes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search challenges, skills…"
              aria-label="Search challenges"
              className="h-9 w-full rounded-md border border-rule bg-sheet px-3 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:w-56 sm:text-xs"
            />
            <div
              role="tablist"
              aria-label="Filter challenges by domain"
              className="flex flex-wrap items-center gap-1"
            >
              {(
                [
                  ["all", `All (${PRACTICE_EXERCISES.length})`],
                  ["traffic", "Traffic"],
                  ["data", "Data"],
                  ["reliability", "Reliability"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                    filter === key
                      ? "border-cobalt bg-cobalt text-white"
                      : "border-rule bg-sheet text-ink-muted hover:border-rule-strong hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showFeatured && (
          <section aria-label="Guided 6-chapter journeys" className="mt-6">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-cobalt">
                Guided Design Journeys · 6 Chapters
              </div>
              <span className="hidden font-mono text-[10.5px] text-ink-subtle sm:inline">
                Clarify → Estimate → API → Happy Path → Failures → Operate
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {PRACTICE_JOURNEYS.map((j) => {
                const jp = journeyProg[j.id];
                return (
                  <Link
                    key={j.id}
                    href={`/practice/journey/${j.id}`}
                    className="group flex flex-col justify-between rounded-lg border border-rule-strong bg-sheet p-4 transition hover:border-cobalt hover:shadow-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded border border-cobalt/30 bg-cobalt-tint px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-cobalt">
                          6 Chapters
                        </span>
                        <span className="font-mono text-[10px] text-ink-subtle">
                          ~{j.estimatedMinutes} min
                        </span>
                      </div>
                      <h2 className="mt-2 font-display text-base font-semibold text-ink transition-colors group-hover:text-cobalt">
                        {j.title}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {j.brief}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-rule pt-2.5">
                      <span className="font-mono text-[10px] text-ink-subtle">
                        {jp?.completedCount
                          ? `${jp.completedCount}/6 verified`
                          : j.domain}
                      </span>
                      <span className="font-mono text-[11px] font-medium text-cobalt group-hover:underline">
                        {jp?.completedCount === 6
                          ? "Completed · Review →"
                          : jp?.started
                            ? `Resume Ch. ${jp.currentChapter} →`
                            : "Start journey →"}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {showFeatured && (
          <section
            aria-label="Featured reference challenges"
            className="mt-6 grid gap-4 lg:grid-cols-2"
          >
            {featuredList.map((ex) => {
              const p = progress[ex.id];
              return (
                <div
                  key={ex.id}
                  className="flex flex-col justify-between rounded-xl border border-rule-strong bg-sheet p-4 shadow-[0_1px_2px_rgba(27,26,23,0.04),0_12px_26px_-22px_rgba(27,26,23,0.16)] sm:p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-cobalt/30 bg-cobalt-tint px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.08em] text-cobalt">
                          Featured
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium ${difficultyBadgeClass(
                            ex.difficulty
                          )}`}
                        >
                          {ex.difficulty}
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] text-ink-subtle">
                        {ex.skill} · {ex.durationSec}s
                      </span>
                    </div>

                    <h2 className="mt-2 font-display text-lg font-semibold tracking-tight text-ink sm:text-xl">
                      {ex.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {ex.summary}
                    </p>

                    <div className="mt-3">
                      <TopologyMiniPreview exercise={ex} />
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-rule pt-3">
                    <span className="truncate font-mono text-[10px] text-ink-subtle">
                      {ex.sourceLabel}
                    </span>
                    <Link
                      href={`/practice/${ex.id}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-ink px-3.5 py-1.5 text-xs font-medium text-sheet transition hover:bg-cobalt"
                    >
                      <span>{p?.passed ? "Passed · Review" : `${actionLabel(ex.id)} challenge`}</span>
                      <span aria-hidden="true" className="font-mono">
                        →
                      </span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <section
          aria-label="All practice challenges"
          className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {catalog.map((ex) => {
            const p = progress[ex.id];
            return (
              <Link
                key={ex.id}
                href={`/practice/${ex.id}`}
                className="group flex flex-col justify-between rounded-lg border border-rule bg-sheet p-3.5 transition hover:border-cobalt hover:shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium ${difficultyBadgeClass(
                        ex.difficulty
                      )}`}
                    >
                      {ex.difficulty}
                    </span>
                    <span className="truncate font-mono text-[10px] text-ink-subtle">
                      {ex.skill}
                    </span>
                  </div>

                  <h3 className="mt-2 font-display text-[15px] font-semibold leading-snug text-ink transition-colors group-hover:text-cobalt">
                    {ex.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                    {ex.summary}
                  </p>

                  <div className="mt-2.5">
                    <TopologyMiniPreview exercise={ex} compact />
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-rule/70 pt-2">
                  <span className="font-mono text-[10px] text-ink-subtle">
                    {ex.durationSec}s · {ex.targets.length} targets
                  </span>
                  <span
                    className={`font-mono text-[11px] font-medium ${
                      p?.passed
                        ? "text-emerald-700"
                        : "text-cobalt group-hover:underline"
                    }`}
                  >
                    {p?.passed ? "Passed ✓" : `${actionLabel(ex.id)} →`}
                  </span>
                </div>
              </Link>
            );
          })}

          {catalog.length === 0 && (
            <div className="col-span-full rounded-lg border border-dashed border-rule-strong bg-sheet p-8 text-center text-sm text-ink-muted">
              No challenges match &ldquo;{search}&rdquo;. Try clearing your search or switching domain filters.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
