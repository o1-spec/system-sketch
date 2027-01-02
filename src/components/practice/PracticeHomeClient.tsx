"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ALL_CURRICULUM_CHALLENGES } from "@/data/curriculum-index";
import { PRACTICE_EXERCISES } from "@/data/practice-exercises";
import { readCurriculumSummary } from "@/lib/curriculum-engine";
import type { CurriculumChallenge, CurriculumTier } from "@/types/curriculum";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

type TierFilter = "all" | CurriculumTier | "simulators";
type StatusFilter = "all" | "not_started" | "in_progress" | "completed" | "flagship";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "flagship", label: "Flagship only" },
];

interface CurriculumSummaryEntry {
  started: boolean;
  completedCount: number;
  currentChapter: number;
}

const TIER_META: Record<
  CurriculumTier,
  { label: string; range: string; subtitle: string }
> = {
  foundations: {
    label: "Foundations",
    range: "01 – 06",
    subtitle:
      "Caching, rate limiting, async queues, prefix indexing, and provider throttling.",
  },
  core: {
    label: "Core Interviews",
    range: "07 – 16",
    subtitle:
      "Product and infrastructure systems including Chat, Payments, and Authentication.",
  },
  advanced: {
    label: "Advanced Deep Dives",
    range: "17 – 24",
    subtitle:
      "Distributed systems under skew, failover, CRDT collaboration, ledgers, and streaming AI.",
  },
};

function TopologyPreview({
  challenge,
  heightClass = "h-[132px]",
}: {
  challenge: CurriculumChallenge;
  heightClass?: string;
}) {
  const gridId = `curr-grid-${challenge.id}-${heightClass}`;
  const nodes = challenge.referenceNodes;
  const xs = nodes.flatMap((n) => [n.x, n.x + n.width]);
  const ys = nodes.flatMap((n) => [n.y, n.y + n.height]);
  const minX = (xs.length ? Math.min(...xs) : 0) - 36;
  const maxX = (xs.length ? Math.max(...xs) : 960) + 36;
  const minY = (ys.length ? Math.min(...ys) : 0) - 36;
  const maxY = (ys.length ? Math.max(...ys) : 460) + 36;
  const vbW = Math.max(maxX - minX, 320);
  const vbH = Math.max(maxY - minY, 180);

  return (
    <div className={`${heightClass} overflow-hidden rounded-md border border-rule bg-paper/75`}>
      <svg
        viewBox={`${minX} ${minY} ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        role="img"
        aria-label={`${challenge.title} reference topology preview`}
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
              stroke="var(--rule)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect x={minX} y={minY} width={vbW} height={vbH} fill={`url(#${gridId})`} />

        {challenge.boundaries
          .filter((b) => !b.deploymentOnly)
          .map((b) => (
            <rect
              key={b.id}
              x={b.x}
              y={b.y}
              width={b.width}
              height={b.height}
              rx={10}
              fill="var(--cobalt-tint)"
              fillOpacity={0.32}
              stroke="var(--rule-strong)"
              strokeWidth={1.6}
              strokeDasharray="6 4"
            />
          ))}

        {challenge.referenceEdges.map((edge) => {
          const from = nodes.find((n) => n.id === edge.from);
          const to = nodes.find((n) => n.id === edge.to);
          if (!from || !to) return null;
          return (
            <line
              key={edge.id}
              x1={from.x + from.width / 2}
              y1={from.y + from.height / 2}
              x2={to.x + to.width / 2}
              y2={to.y + to.height / 2}
              stroke={
                edge.kind === "async"
                  ? "var(--cobalt)"
                  : edge.kind === "replication"
                    ? "#0F766E"
                    : "var(--ink-subtle)"
              }
              strokeWidth={2.5}
              strokeDasharray={edge.kind === "async" ? "7 4" : undefined}
              opacity={0.85}
            />
          );
        })}

        {nodes.map((node) => (
          <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
            <rect
              width={node.width}
              height={node.height}
              rx={node.kind === "actor" || node.kind === "client" ? 16 : 8}
              fill={node.external ? "var(--paper)" : "var(--sheet)"}
              stroke="var(--rule-strong)"
              strokeWidth={2}
            />
            <text
              x={node.width / 2}
              y={node.height / 2 + 5}
              textAnchor="middle"
              fontSize="16"
              fontWeight="600"
              fill="var(--ink)"
            >
              {node.label.length > 15
                ? `${node.label.slice(0, 14)}…`
                : node.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function PracticeHomeClient() {
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const statusMenuRef = useRef<HTMLDivElement | null>(null);
  const [summaries, setSummaries] = useState<
    Record<string, CurriculumSummaryEntry>
  >({});

  useEffect(() => {
    if (!statusMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (
        statusMenuRef.current &&
        !statusMenuRef.current.contains(e.target as Node)
      ) {
        setStatusMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setStatusMenuOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [statusMenuOpen]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const next: Record<string, CurriculumSummaryEntry> = {};
      for (const c of ALL_CURRICULUM_CHALLENGES) {
        next[c.id] = readCurriculumSummary(c.id);
      }
      setSummaries(next);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const query = search.trim().toLowerCase();

  const filtered = ALL_CURRICULUM_CHALLENGES.filter((c) => {
    if (tierFilter === "simulators" && !c.simulatorExerciseId) return false;
    if (
      tierFilter !== "all" &&
      tierFilter !== "simulators" &&
      c.tier !== tierFilter
    ) {
      return false;
    }
    const prog = summaries[c.id];
    const doneCount = prog?.completedCount ?? 0;
    if (statusFilter === "flagship" && !c.flagship) return false;
    if (statusFilter === "completed" && doneCount < 7) return false;
    if (
      statusFilter === "in_progress" &&
      (!prog?.started || doneCount >= 7)
    ) {
      return false;
    }
    if (statusFilter === "not_started" && (prog?.started || doneCount > 0)) {
      return false;
    }
    if (query) {
      return (
        c.title.toLowerCase().includes(query) ||
        c.skill.toLowerCase().includes(query) ||
        c.brief.toLowerCase().includes(query) ||
        String(c.number).includes(query)
      );
    }
    return true;
  });

  const flagships = ALL_CURRICULUM_CHALLENGES.filter((c) => c.flagship);
  const completedTotal = ALL_CURRICULUM_CHALLENGES.filter(
    (c) => (summaries[c.id]?.completedCount ?? 0) >= 7
  ).length;
  const startedTotal = ALL_CURRICULUM_CHALLENGES.filter(
    (c) => summaries[c.id]?.started
  ).length;

  const tiersToRender: CurriculumTier[] =
    tierFilter === "foundations" ||
    tierFilter === "core" ||
    tierFilter === "advanced"
      ? [tierFilter]
      : ["foundations", "core", "advanced"];

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-rule bg-paper/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 font-display text-base font-semibold tracking-tight text-ink"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="2.25"
                  y="2.25"
                  width="7.5"
                  height="7.5"
                  rx="1.25"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <rect
                  x="14.25"
                  y="14.25"
                  width="7.5"
                  height="7.5"
                  rx="1.25"
                  stroke="var(--cobalt)"
                  strokeWidth="1.5"
                  fill="var(--cobalt-tint)"
                />
                <path
                  d="M9.75 6H15.5C16.88 6 18 7.11929 18 8.5V14.25"
                  stroke="var(--cobalt)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <circle cx="18" cy="14.25" r="1.75" fill="var(--cobalt)" />
              </svg>
              <span>System Sketch</span>
            </Link>
            <span className="hidden h-4 w-px bg-rule sm:inline-block" />
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.1em] text-cobalt sm:inline">
              Practice
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/about"
              className="hidden rounded-sm px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:text-cobalt sm:inline-flex"
            >
              About
            </Link>
            <Link
              href="/systems"
              className="rounded-sm border border-rule bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:border-rule-strong hover:text-ink"
            >
              System Lab
            </Link>
            <Link
              href="/boards"
              className="rounded-sm border border-rule bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:border-rule-strong hover:text-ink"
            >
              My Boards
            </Link>
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="ss-page-enter mx-auto max-w-6xl px-5 pt-10 pb-20 sm:px-8 sm:pt-12">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-cobalt">
              7 Chapters Per Challenge · Guided &amp; 45m Timed Mock
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-[2.25rem]">
              System Design Practice
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
              Clarify requirements, estimate scale, sketch your architecture,
              test failure scenarios, and defend trade-offs across 24
              progressive challenges.
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-1.5 rounded-md border border-rule bg-sheet px-4 py-3 md:items-end">
            <div className="font-mono text-[11px] font-medium text-ink">
              <span className="text-cobalt">{completedTotal}</span> / 24
              completed
              {startedTotal > completedTotal && (
                <span className="text-ink-subtle">
                  {" "}
                  · {startedTotal - completedTotal} active
                </span>
              )}
            </div>
            <div className="h-1.5 w-36 overflow-hidden rounded-full bg-paper">
              <div
                className="h-full rounded-full bg-cobalt transition-all"
                style={{
                  width: `${Math.round((completedTotal / 24) * 100)}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-y border-rule py-4 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter curriculum by tier"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto"
          >
            {(
              [
                ["all", "All (24)"],
                ["foundations", "Foundations (6)"],
                ["core", "Core (10)"],
                ["advanced", "Advanced (8)"],
                ["simulators", `With Simulator (${PRACTICE_EXERCISES.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tierFilter === key}
                onClick={() => setTierFilter(key)}
                className={`shrink-0 cursor-pointer rounded-sm px-3 py-1.5 text-xs font-medium transition ${
                  tierFilter === key
                    ? "bg-cobalt text-white"
                    : "border border-rule bg-sheet text-ink-muted hover:border-rule-strong hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div ref={statusMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={statusMenuOpen}
                onClick={() => setStatusMenuOpen((v) => !v)}
                className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-sm border px-3 text-xs font-medium transition ${
                  statusFilter !== "all"
                    ? "border-cobalt/50 bg-cobalt-tint text-cobalt"
                    : "border-rule-strong bg-sheet text-ink hover:border-ink/40"
                }`}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="shrink-0 opacity-75"
                >
                  <path d="M2.5 3.5H13.5L9.5 8.2V12.5L6.5 11V8.2L2.5 3.5Z" />
                </svg>
                <span>
                  {STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}
                </span>
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`shrink-0 opacity-70 transition-transform ${
                    statusMenuOpen ? "rotate-180" : ""
                  }`}
                >
                  <path d="M3 4.5L6 7.5L9 4.5" />
                </svg>
              </button>

              {statusMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Filter challenges by status"
                  className="absolute right-0 left-0 z-30 mt-1.5 min-w-[172px] rounded-md border border-rule-strong bg-sheet p-1 shadow-[0_12px_28px_-12px_rgba(27,26,23,0.22)] sm:left-auto"
                >
                  {STATUS_OPTIONS.map((opt) => {
                    const active = opt.value === statusFilter;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          setStatusFilter(opt.value);
                          setStatusMenuOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xs px-2.5 py-1.5 text-left text-xs transition ${
                          active
                            ? "bg-cobalt-tint font-medium text-cobalt"
                            : "text-ink hover:bg-paper"
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && (
                          <span aria-hidden="true" className="font-mono text-[11px]">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="relative w-full sm:w-56">
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-subtle"
              >
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5L13.5 13.5" />
              </svg>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search challenges…"
                aria-label="Search curriculum challenges"
                className="h-9 w-full rounded-sm border border-rule-strong bg-sheet pr-3 pl-8 text-sm text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
              />
            </div>

            {(statusFilter !== "all" ||
              tierFilter !== "all" ||
              query.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setTierFilter("all");
                  setStatusFilter("all");
                  setSearch("");
                }}
                className="h-9 cursor-pointer px-2 font-mono text-[11px] text-cobalt hover:underline"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {tierFilter === "all" && statusFilter === "all" && query.length === 0 && (
          <section aria-label="Flagship interview journeys" className="mt-10">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-cobalt">
                  Recommended Starting Points
                </p>
                <h2 className="mt-0.5 font-display text-xl font-semibold text-ink">
                  Flagship Journeys
                </h2>
              </div>
              <span className="hidden font-mono text-[11px] text-ink-subtle lg:inline">
                Scope → Scale → Contracts → Baseline → Deep-Dive → Operate → Defend
              </span>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {flagships.map((c) => {
                const prog = summaries[c.id];
                return (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between rounded-lg border border-rule-strong bg-sheet p-5 transition hover:border-cobalt"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-xs border border-cobalt/30 bg-cobalt-tint px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-cobalt">
                          #{String(c.number).padStart(2, "0")} Flagship
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-subtle">
                          7 chapters · 45m
                        </span>
                      </div>

                      <h3 className="mt-3 font-display text-lg font-semibold leading-snug text-ink">
                        {c.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {c.brief}
                      </p>

                      <div className="mt-4">
                        <TopologyPreview challenge={c} heightClass="h-[136px]" />
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-rule pt-3.5">
                      <span className="truncate font-mono text-[10.5px] text-ink-subtle">
                        {prog?.completedCount
                          ? `${prog.completedCount}/7 chapters done`
                          : c.skill}
                      </span>
                      <Link
                        href={`/practice/curriculum/${c.id}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-ink px-3.5 py-1.5 font-mono text-[11px] font-medium text-sheet transition hover:bg-cobalt"
                      >
                        {prog?.completedCount === 7
                          ? "Review ✓"
                          : prog?.started
                            ? `Resume Ch. ${prog.currentChapter} →`
                            : "Start →"}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="mt-14 space-y-14">
          {tiersToRender.map((tier) => {
            const tierChallenges = filtered.filter((c) => c.tier === tier);
            if (tierChallenges.length === 0) return null;
            const meta = TIER_META[tier];
            return (
              <section key={tier} aria-label={meta.label}>
                <div className="mb-5 flex flex-col gap-1.5 border-b border-rule pb-3 sm:flex-row sm:items-baseline sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-xs border border-rule-strong bg-sheet px-2 py-0.5 font-mono text-[10px] font-semibold text-cobalt">
                      {meta.range}
                    </span>
                    <h2 className="font-display text-xl font-semibold text-ink">
                      {meta.label}
                    </h2>
                  </div>
                  <p className="text-xs text-ink-muted">{meta.subtitle}</p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {tierChallenges.map((c) => {
                    const prog = summaries[c.id];
                    const done = prog?.completedCount ?? 0;
                    return (
                      <div
                        key={c.id}
                        className="group flex flex-col justify-between rounded-lg border border-rule bg-sheet p-5 transition hover:border-cobalt"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-cobalt">
                                #{String(c.number).padStart(2, "0")}
                              </span>
                              <span className="font-mono text-[10.5px] text-ink-subtle">
                                {c.skill}
                              </span>
                            </div>
                            {c.simulatorExerciseId && (
                              <Link
                                href={`/practice/${c.simulatorExerciseId}`}
                                className="shrink-0 rounded-xs border border-rule bg-paper px-2 py-0.5 font-mono text-[10px] text-ink-muted transition hover:border-cobalt hover:text-cobalt"
                              >
                                Simulator ↗
                              </Link>
                            )}
                          </div>

                          <Link
                            href={`/practice/curriculum/${c.id}`}
                            className="mt-2.5 block"
                          >
                            <h3 className="font-display text-[17px] font-semibold leading-snug text-ink transition-colors group-hover:text-cobalt">
                              {c.title}
                            </h3>
                          </Link>
                          <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                            {c.brief}
                          </p>

                          <Link
                            href={`/practice/curriculum/${c.id}`}
                            className="mt-4 block"
                          >
                            <TopologyPreview challenge={c} heightClass="h-[156px]" />
                          </Link>
                        </div>

                        <div className="mt-5 flex items-center justify-between gap-3 border-t border-rule/80 pt-3">
                          <div className="flex items-center gap-2.5">
                            <div
                              aria-hidden="true"
                              className="flex items-center gap-0.5"
                            >
                              {Array.from({ length: 7 }).map((_, i) => (
                                <span
                                  key={i}
                                  className={`h-1.5 w-3 rounded-[1px] ${
                                    i < done ? "bg-cobalt" : "bg-rule"
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="font-mono text-[10.5px] text-ink-subtle">
                              {done > 0 ? `${done}/7 done` : "7 chapters"}
                            </span>
                          </div>

                          <Link
                            href={`/practice/curriculum/${c.id}`}
                            className={`font-mono text-xs font-medium ${
                              done === 7
                                ? "text-emerald-600"
                                : "text-cobalt hover:underline"
                            }`}
                          >
                            {done === 7
                              ? "Completed ✓"
                              : prog?.started
                                ? `Resume Ch. ${prog.currentChapter} →`
                                : "Start →"}
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {filtered.length === 0 && (
            <div className="rounded-lg border border-dashed border-rule-strong bg-sheet p-10 text-center text-sm text-ink-muted">
              No challenges match &ldquo;{search}&rdquo;. Try clearing your
              search or switching tier filters.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
