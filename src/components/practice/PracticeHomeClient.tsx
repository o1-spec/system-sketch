"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ALL_CURRICULUM_CHALLENGES } from "@/data/curriculum-index";
import { PRACTICE_EXERCISES } from "@/data/practice-exercises";
import { readCurriculumSummary } from "@/lib/curriculum-engine";
import type { CurriculumChallenge, CurriculumTier } from "@/types/curriculum";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

type TierFilter = "all" | CurriculumTier | "simulators";

interface CurriculumSummaryEntry {
  started: boolean;
  completedCount: number;
  currentChapter: number;
}

const TIER_META: Record<
  CurriculumTier,
  { label: string; range: string; subtitle: string; badgeClass: string }
> = {
  foundations: {
    label: "Foundations",
    range: "01 – 06",
    subtitle:
      "Core building blocks: caching, rate limiting, async queues, prefix indexing, and provider throttling.",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  core: {
    label: "Core Interviews",
    range: "07 – 16",
    subtitle:
      "Classic product and infrastructure interviews including Flagship deep dives for Chat, Payments, and Auth.",
    badgeClass: "border-cobalt/25 bg-cobalt-tint text-cobalt",
  },
  advanced: {
    label: "Advanced Deep Dives",
    range: "17 – 24",
    subtitle:
      "Distributed systems under skew, failover, CRDT collaboration, double-entry ledgers, and streaming AI.",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
};

function CurriculumTopologyPreview({
  challenge,
}: {
  challenge: CurriculumChallenge;
}) {
  const gridId = `curr-grid-${challenge.id}`;
  return (
    <div className="h-[108px] overflow-hidden rounded-md border border-rule bg-paper/80">
      <svg
        viewBox="0 0 960 460"
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        role="img"
        aria-label={`${challenge.title} reference topology preview`}
      >
        <defs>
          <pattern
            id={gridId}
            width="32"
            height="32"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 32 0 L 0 0 0 32"
              fill="none"
              stroke="#E5DFD5"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="960" height="460" fill={`url(#${gridId})`} />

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
              fill={
                b.tone === "amber"
                  ? "#FFFBEB"
                  : b.tone === "teal"
                    ? "#F0FDF9"
                    : "#EEF3FF"
              }
              fillOpacity={0.35}
              stroke="#CFC8BC"
              strokeWidth={1.4}
              strokeDasharray="6 4"
            />
          ))}

        {challenge.referenceEdges.map((edge) => {
          const from = challenge.referenceNodes.find((n) => n.id === edge.from);
          const to = challenge.referenceNodes.find((n) => n.id === edge.to);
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
                  ? "#1B4DFF"
                  : edge.kind === "replication"
                    ? "#0F766E"
                    : "#57534E"
              }
              strokeWidth={2.4}
              strokeDasharray={edge.kind === "async" ? "6 4" : undefined}
              opacity={0.78}
            />
          );
        })}

        {challenge.referenceNodes.map((node) => (
          <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
            <rect
              width={node.width}
              height={node.height}
              rx={node.kind === "actor" || node.kind === "client" ? 16 : 9}
              fill={node.external ? "#EFECE6" : "#FCFBF8"}
              stroke={node.external ? "#BDB6AA" : "#CFC8BC"}
              strokeWidth={2}
            />
            <text
              x={12}
              y={42}
              fontSize="16"
              fontWeight="600"
              fill="#1B1A17"
            >
              {node.label.length > 16
                ? `${node.label.slice(0, 15)}…`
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
  const [search, setSearch] = useState("");
  const [summaries, setSummaries] = useState<
    Record<string, CurriculumSummaryEntry>
  >({});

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
      <header className="sticky top-0 z-20 border-b border-rule bg-sheet/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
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
                  stroke="#1B4DFF"
                  strokeWidth="1.5"
                  fill="#EEF3FF"
                />
                <path
                  d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25"
                  stroke="#1B4DFF"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
              </svg>
              <span>System Sketch</span>
            </Link>
            <span className="hidden h-4 w-px bg-rule sm:inline-block" />
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.1em] text-cobalt sm:inline">
              24-Challenge Curriculum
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
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-9">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-subtle">
              <span>7 Chapters Per Challenge</span>
              <span>·</span>
              <span>Guided &amp; 45m Timed Mock</span>
              <span>·</span>
              <span className="text-cobalt">
                {completedTotal}/24 completed
                {startedTotal > completedTotal
                  ? ` · ${startedTotal - completedTotal} in progress`
                  : ""}
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              System Design Practice Curriculum
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-muted">
              Start with a brief and a blank-actor canvas, ask clarifying questions, estimate scale, draw your own architecture, survive incidents, and defend trade-offs across 24 progressive challenges.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search 24 challenges, skills…"
              aria-label="Search curriculum challenges"
              className="h-9 w-full rounded-md border border-rule bg-sheet px-3 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:w-56 sm:text-xs"
            />
            <div
              role="tablist"
              aria-label="Filter curriculum by tier"
              className="flex flex-wrap items-center gap-1"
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
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                    tierFilter === key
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

        {tierFilter === "all" && query.length === 0 && (
          <section aria-label="Flagship interview journeys" className="mt-7">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-cobalt">
                Flagship Journeys · Recommended Starting Points
              </div>
              <span className="hidden font-mono text-[10.5px] text-ink-subtle sm:inline">
                Scope → Scale → Contracts → Baseline → Deep-Dive → Operate → Defend
              </span>
            </div>
            <div className="grid gap-3.5 md:grid-cols-3">
              {flagships.map((c) => {
                const prog = summaries[c.id];
                return (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between rounded-xl border border-rule-strong bg-sheet p-4 shadow-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded border border-cobalt/30 bg-cobalt-tint px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-cobalt">
                          #{String(c.number).padStart(2, "0")} Flagship
                        </span>
                        <span className="font-mono text-[10px] text-ink-subtle">
                          7 Chapters · 45m
                        </span>
                      </div>
                      <h2 className="mt-2 font-display text-base font-semibold text-ink">
                        {c.title}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {c.brief}
                      </p>
                      <div className="mt-3">
                        <CurriculumTopologyPreview challenge={c} />
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-rule pt-2.5">
                      <span className="font-mono text-[10px] text-ink-subtle">
                        {prog?.completedCount
                          ? `${prog.completedCount}/7 chapters done`
                          : c.skill}
                      </span>
                      <Link
                        href={`/practice/curriculum/${c.id}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-ink px-3 py-1.5 font-mono text-[11px] font-medium text-sheet transition hover:bg-cobalt"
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

        <div className="mt-8 space-y-8">
          {tiersToRender.map((tier) => {
            const tierChallenges = filtered.filter((c) => c.tier === tier);
            if (tierChallenges.length === 0) return null;
            const meta = TIER_META[tier];
            return (
              <section key={tier} aria-label={meta.label}>
                <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${meta.badgeClass}`}
                    >
                      {meta.range}
                    </span>
                    <h2 className="font-display text-lg font-semibold text-ink">
                      {meta.label}
                    </h2>
                  </div>
                  <p className="text-xs text-ink-muted">{meta.subtitle}</p>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {tierChallenges.map((c) => {
                    const prog = summaries[c.id];
                    return (
                      <div
                        key={c.id}
                        className="group flex flex-col justify-between rounded-lg border border-rule bg-sheet p-3.5 transition hover:border-cobalt hover:shadow-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-semibold text-cobalt">
                              #{String(c.number).padStart(2, "0")}
                              {c.flagship ? " · Flagship" : ""}
                            </span>
                            <span className="truncate font-mono text-[10px] text-ink-subtle">
                              {c.skill}
                            </span>
                          </div>

                          <Link href={`/practice/curriculum/${c.id}`}>
                            <h3 className="mt-1.5 font-display text-[15px] font-semibold leading-snug text-ink transition-colors group-hover:text-cobalt">
                              {c.title}
                            </h3>
                          </Link>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                            {c.brief}
                          </p>

                          <div className="mt-2.5">
                            <CurriculumTopologyPreview challenge={c} />
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-rule/70 pt-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-ink-subtle">
                              {prog?.completedCount
                                ? `${prog.completedCount}/7 done`
                                : "7 chapters"}
                            </span>
                            {c.simulatorExerciseId && (
                              <Link
                                href={`/practice/${c.simulatorExerciseId}`}
                                className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted hover:border-cobalt hover:text-cobalt"
                              >
                                Simulator ↗
                              </Link>
                            )}
                          </div>
                          <Link
                            href={`/practice/curriculum/${c.id}`}
                            className={`font-mono text-[11px] font-medium ${
                              prog?.completedCount === 7
                                ? "text-emerald-700"
                                : "text-cobalt hover:underline"
                            }`}
                          >
                            {prog?.completedCount === 7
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
            <div className="rounded-lg border border-dashed border-rule-strong bg-sheet p-8 text-center text-sm text-ink-muted">
              No challenges match &ldquo;{search}&rdquo;. Try clearing your search or switching tier filters.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
