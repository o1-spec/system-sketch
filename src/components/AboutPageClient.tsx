"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const SECTIONS = [
  { id: "whiteboard", num: "01", label: "Whiteboard" },
  { id: "guided-view", num: "02", label: "Guided View" },
  { id: "practice", num: "03", label: "Practice & Simulators" },
  { id: "export", num: "04", label: "Mermaid & Export" },
  { id: "cloud", num: "05", label: "Cloud & Sharing" },
  { id: "architecture", num: "06", label: "Under the Hood" },
];

const GUIDED_DEMO_STEPS = [
  {
    num: "01",
    title: "Frame the entry boundary",
    caption:
      "Select any group of nodes or draw a custom focus box. Readers immediately see where requests enter without getting lost in the full board.",
    box: { x: 18, y: 24, w: 128, h: 92 },
  },
  {
    num: "02",
    title: "Follow the async pipeline",
    caption:
      "Smooth camera moves glide from the API service to the durable queue and worker pool, keeping captions clear of the highlighted region.",
    box: { x: 158, y: 24, w: 162, h: 92 },
  },
  {
    num: "03",
    title: "Inspect state & recovery",
    caption:
      "Zoom into the primary store and reconciliation loop. Viewers can step with arrow keys or exit anytime to pan and explore the full sheet.",
    box: { x: 158, y: 124, w: 162, h: 74 },
  },
];

const WHITEBOARD_CAPABILITIES = [
  {
    group: "Drawing & Shapes",
    items: [
      "Rectangles, Diamonds, Ellipses, Arrows, Lines & Freehand pen",
      "Direct inline typing on the canvas (double-click anywhere)",
      "Named Frames (F) that group and move enclosed elements together",
      "Ephemeral fading Laser Pointer (K) for live explanations",
      "Precision Eraser (E) & clipboard Image Paste (⌘V)",
    ],
  },
  {
    group: "Layout & Precision",
    items: [
      "Direct, 90° Elbow, and Curved connectors that stay bound to shapes",
      "Magnetic smart snap guides when dragging (hold Alt to bypass)",
      "Align (Left/Center/Right/Top/Middle/Bottom) & Distribute",
      "Clean architectural vs. hand-drawn Sketchy style + Round/Sharp corners",
      "Multi-select, Group/Ungroup, Copy/Paste across boards & Style Copy",
    ],
  },
  {
    group: "Workspace & Navigation",
    items: [
      "Global Light & Dark Mode synced across every screen without flash",
      "Quick Board Switcher & custom Folders sidebar inside the editor",
      "Collapsible bird’s-eye Minimap with click-and-drag panning",
      "⌘K Command Palette, ⌘F Find on canvas, and ? Shortcuts cheat sheet",
      "Full Undo/Redo history, tool lock, pinch-zoom, and touch support",
    ],
  },
];

const PRACTICE_TIERS = [
  {
    tier: "Foundations",
    count: "8 Challenges",
    examples: "URL Shortener, Rate Limiter, Paste Service, Key-Value Store, Notification Queue",
    focus: "Caching, request coalescing, queue backlogs, idempotency, and load shedding.",
  },
  {
    tier: "Core Interviews",
    count: "8 Challenges",
    examples: "Payment Integration, Real-Time Chat, Authentication, Flash-Sale Inventory, File Pipeline",
    focus: "State transitions, webhook deduplication, transactional locks, and reconnect storms.",
  },
  {
    tier: "Advanced Deep Dives",
    count: "8 Challenges",
    examples: "Message Search Indexing, Ride Dispatch, Video Premiere Surge, Live Analytics Skew, DB Failover",
    focus: "Hot partitions, shard lag, replica promotion, geo-indexing, and cold-cache surges.",
  },
];

const EXPORT_TARGETS = [
  {
    title: "Image",
    formats: "PNG (2×) · SVG · Copy PNG",
    detail:
      "Crisp retina raster or scalable vector exports with optional dark theme and transparent backgrounds—or copy straight to clipboard.",
  },
  {
    title: "PDF",
    formats: "Direct .pdf download",
    detail:
      "Generates a clean, print-ready PDF sized to your diagram’s exact aspect ratio right in the browser with no print dialog.",
  },
  {
    title: "File",
    formats: "Portable .systemsketch",
    detail:
      "Save a self-contained editable snapshot of elements and Guided View steps to back up locally or reopen in any browser.",
  },
  {
    title: "Archive",
    formats: "Complete .json bundle",
    detail:
      "Bundles the editable board, Guided View steps, generated Mermaid code, and SVG markup in a single archival file.",
  },
];

const TECH_SPECS = [
  {
    label: "Framework",
    value: "Next.js 16 App Router · React 19 · TypeScript",
    note: "Server & client components with Turbopack builds and partial prerendering.",
  },
  {
    label: "Motion & UI",
    value: "Tailwind CSS v4 · Motion for React",
    note: "Semantic CSS custom properties for paper/dark palettes and prefers-reduced-motion support.",
  },
  {
    label: "Authentication",
    value: "App-owned JWTs in HttpOnly cookies",
    note: "bcryptjs password hashing, server-side session revocation, CSRF origin checks, and rate limiting.",
  },
  {
    label: "Storage & Sync",
    value: "LocalStorage + PostgreSQL (pg)",
    note: "Instant offline guest editing with optimistic revision-checked cloud sync and atomic publishing.",
  },
];

export function AboutPageClient() {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [activeGuidedIdx, setActiveGuidedIdx] = useState(0);
  const [sketchyPreview, setSketchyPreview] = useState(false);

  const activeGuided = GUIDED_DEMO_STEPS[activeGuidedIdx];

  const revealProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.18 },
        transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-rule bg-paper/92 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8 lg:px-10">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cobalt"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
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
                d="M9.75 6H15.5C16.8807 6 18 7.11929 18 8.5V14.25"
                stroke="var(--cobalt)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="18" cy="14.25" r="1.75" fill="var(--cobalt)" />
            </svg>
            <span className="font-display text-[17px] font-semibold tracking-[-0.02em] text-ink">
              System Sketch
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="flex flex-wrap items-center gap-2 sm:gap-3.5"
          >
            <Link
              href="/about"
              aria-current="page"
              className="inline-flex h-9 shrink-0 items-center rounded-sm bg-cobalt-tint px-2.5 text-xs font-medium text-cobalt"
            >
              About
            </Link>
            <Link
              href="/practice"
              className="inline-flex h-9 shrink-0 items-center rounded-sm px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-cobalt"
            >
              Practice
            </Link>
            <Link
              href="/systems"
              className="inline-flex h-9 shrink-0 items-center rounded-sm px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-cobalt"
            >
              System Design Lab
            </Link>
            <Link
              href="/boards"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
            >
              <span>Open whiteboard</span>
              <span aria-hidden="true" className="font-mono text-[11px]">
                →
              </span>
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pb-20 sm:px-8 lg:px-10">
        <section className="grid grid-cols-1 items-center gap-10 border-b border-rule pt-10 pb-12 lg:grid-cols-12 lg:gap-12 lg:pt-14 lg:pb-16">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <p className="font-mono text-[11px] font-medium tracking-[0.14em] text-cobalt uppercase">
              00 · About System Sketch
            </p>
            <h1 className="mt-3.5 font-display text-[2.2rem] leading-[1.06] font-semibold tracking-[-0.03em] text-ink sm:text-[3.1rem] lg:text-[3.35rem]">
              An architecture drawing table built to explain how systems work.
            </h1>
            <p className="mt-5 max-w-[54ch] text-base leading-relaxed text-ink-muted sm:text-[17px]">
              Static diagrams dump every box and arrow on screen at once. System
              Sketch pairs a tactile drafting whiteboard with step-by-step{" "}
              <strong className="font-medium text-ink">Guided Views</strong>,
              interactive{" "}
              <strong className="font-medium text-ink">
                System Design Practice
              </strong>
              , and live traffic simulators—so you can sketch, test, and walk
              others through complex systems one request at a time.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/boards"
                className="inline-flex h-11 items-center gap-2 rounded-sm bg-cobalt px-5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(27,77,255,0.22)] transition-colors hover:bg-cobalt-deep"
              >
                <span>Start sketching</span>
                <span aria-hidden="true" className="font-mono text-xs">
                  →
                </span>
              </Link>
              <Link
                href="/practice"
                className="inline-flex h-11 items-center gap-2 rounded-sm border border-rule-strong bg-sheet px-4 text-sm font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
              >
                <span>Explore 24 challenges</span>
              </Link>
            </div>
          </motion.div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.48,
              delay: prefersReducedMotion ? 0 : 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="lg:col-span-6"
          >
            <div className="relative overflow-hidden rounded-md border border-rule-strong bg-sheet p-5 shadow-[0_16px_40px_-24px_rgba(27,26,23,0.18)] sm:p-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-45"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, var(--rule) 1px, transparent 1px), linear-gradient(to bottom, var(--rule) 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                }}
              />
              <div className="relative">
                <div className="mb-4 flex items-center justify-between font-mono text-[10.5px] tracking-[0.08em] text-ink-subtle uppercase">
                  <span>Workflow schematic</span>
                  <span className="text-cobalt">4 connected surfaces</span>
                </div>

                <svg
                  viewBox="0 0 520 230"
                  className="h-auto w-full"
                  role="img"
                  aria-label="System Sketch workflow: Sketch on whiteboard, Frame Guided View, Simulate failures, Publish read-only walkthrough"
                >
                  <path
                    d="M 118 68 L 194 68"
                    stroke="var(--rule-strong)"
                    strokeWidth="1.6"
                    fill="none"
                  />
                  <path
                    d="M 326 68 L 402 68"
                    stroke="var(--rule-strong)"
                    strokeWidth="1.6"
                    fill="none"
                  />
                  <path
                    d="M 260 104 L 260 148"
                    stroke="var(--rule-strong)"
                    strokeWidth="1.6"
                    strokeDasharray="4 4"
                    fill="none"
                  />

                  <motion.path
                    d="M 118 68 L 194 68 M 326 68 L 402 68"
                    stroke="var(--cobalt)"
                    strokeWidth="2"
                    fill="none"
                    initial={prefersReducedMotion ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 1.1, ease: "easeInOut" }}
                  />

                  {!prefersReducedMotion && (
                    <motion.circle
                      r="4"
                      fill="var(--cobalt)"
                      animate={{
                        cx: [118, 194, 326, 402],
                        cy: [68, 68, 68, 68],
                        opacity: [0, 1, 1, 0],
                      }}
                      transition={{
                        duration: 3.2,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                    />
                  )}

                  <g transform="translate(12, 34)">
                    <rect
                      width="106"
                      height="68"
                      rx="5"
                      fill="var(--sheet)"
                      stroke="var(--ink)"
                      strokeWidth="1.5"
                    />
                    <text x="12" y="24" fill="var(--cobalt)" fontSize="9.5" className="font-mono">
                      01 SKETCH
                    </text>
                    <text x="12" y="44" fill="var(--ink)" fontSize="13" fontWeight="600" className="font-sans">
                      Whiteboard
                    </text>
                    <text x="12" y="58" fill="var(--ink-subtle)" fontSize="9.5" className="font-mono">
                      Frames · Arrows
                    </text>
                  </g>

                  <g transform="translate(194, 34)">
                    <rect
                      width="132"
                      height="68"
                      rx="5"
                      fill="var(--cobalt-tint)"
                      stroke="var(--cobalt)"
                      strokeWidth="1.6"
                    />
                    <text x="12" y="24" fill="var(--cobalt)" fontSize="9.5" className="font-mono">
                      02 WALKTHROUGH
                    </text>
                    <text x="12" y="44" fill="var(--ink)" fontSize="13" fontWeight="600" className="font-sans">
                      Guided View
                    </text>
                    <text x="12" y="58" fill="var(--ink-muted)" fontSize="9.5" className="font-mono">
                      Step-by-step shots
                    </text>
                  </g>

                  <g transform="translate(402, 34)">
                    <rect
                      width="106"
                      height="68"
                      rx="5"
                      fill="var(--sheet)"
                      stroke="var(--ink)"
                      strokeWidth="1.5"
                    />
                    <text x="12" y="24" fill="var(--cobalt)" fontSize="9.5" className="font-mono">
                      03 SHARE
                    </text>
                    <text x="12" y="44" fill="var(--ink)" fontSize="13" fontWeight="600" className="font-sans">
                      Publish
                    </text>
                    <text x="12" y="58" fill="var(--ink-subtle)" fontSize="9.5" className="font-mono">
                      /p/slug · PDF
                    </text>
                  </g>

                  <g transform="translate(148, 148)">
                    <rect
                      width="224"
                      height="64"
                      rx="5"
                      fill="var(--paper)"
                      stroke="var(--rule-strong)"
                      strokeWidth="1.4"
                      strokeDasharray="5 3"
                    />
                    <text x="14" y="23" fill="var(--cobalt)" fontSize="9.5" className="font-mono">
                      24 CHALLENGES · 12 SIMULATORS
                    </text>
                    <text x="14" y="42" fill="var(--ink)" fontSize="13" fontWeight="600" className="font-sans">
                      System Design Practice
                    </text>
                    <text x="14" y="56" fill="var(--ink-subtle)" fontSize="9.5" className="font-mono">
                      Synced directly with your Whiteboard
                    </text>
                  </g>
                </svg>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-rule pt-3.5 text-center">
                  <div>
                    <div className="font-display text-lg font-semibold text-ink">24</div>
                    <div className="font-mono text-[10px] text-ink-subtle uppercase">
                      Interview Challenges
                    </div>
                  </div>
                  <div>
                    <div className="font-display text-lg font-semibold text-ink">12</div>
                    <div className="font-mono text-[10px] text-ink-subtle uppercase">
                      Live Simulators
                    </div>
                  </div>
                  <div>
                    <div className="font-display text-lg font-semibold text-cobalt">4</div>
                    <div className="font-mono text-[10px] text-ink-subtle uppercase">
                      Export Formats
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        <nav
          aria-label="About sections"
          className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-rule py-3"
        >
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-rule bg-sheet px-3 py-1.5 font-mono text-[11px] text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt"
            >
              <span className="text-cobalt">{s.num}</span>
              <span>{s.label}</span>
            </a>
          ))}
        </nav>

        <motion.section
          id="whiteboard"
          {...revealProps}
          className="scroll-mt-20 border-b border-rule py-14 lg:py-20"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
                01 · The Drafting Whiteboard
              </p>
              <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
                Fast enough for rough notes. Precise enough for architecture.
              </h2>
              <p className="mt-3.5 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
                Every tool stays out of your way until you need it. Sketch
                freehand, drop pre-styled architecture blocks, route 90° elbow
                or curved connectors, group subsystems in named frames, and flip
                between crisp drafting lines and a hand-drawn sketchy feel.
              </p>

              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSketchyPreview((v) => !v)}
                  className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-sm border border-rule-strong bg-sheet px-3 font-mono text-[11px] text-ink transition-colors hover:border-cobalt hover:text-cobalt"
                >
                  <span>Preview style:</span>
                  <span className="font-semibold text-cobalt">
                    {sketchyPreview ? "Sketchy" : "Architectural"}
                  </span>
                </button>
                <Link
                  href="/boards"
                  className="inline-flex h-8 items-center px-2.5 font-mono text-[11px] text-cobalt hover:underline"
                >
                  Try editor →
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="relative overflow-hidden rounded-md border border-rule-strong bg-sheet p-5">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-40"
                  style={{
                    backgroundImage:
                      "linear-gradient(to right, var(--rule) 1px, transparent 1px), linear-gradient(to bottom, var(--rule) 1px, transparent 1px)",
                    backgroundSize: "20px 20px",
                  }}
                />
                <svg
                  viewBox="0 0 560 190"
                  className="relative h-auto w-full"
                  role="img"
                  aria-label="Interactive preview of frames, bound elbow arrows, snap guides, and sketchy vs clean style"
                >
                  <rect
                    x="18"
                    y="32"
                    width="524"
                    height="142"
                    rx="6"
                    fill="var(--cobalt-tint)"
                    fillOpacity="0.35"
                    stroke="var(--cobalt)"
                    strokeOpacity="0.55"
                    strokeWidth="1.25"
                    strokeDasharray="6 4"
                  />
                  <rect
                    x="18"
                    y="12"
                    width="136"
                    height="20"
                    rx="3"
                    fill="var(--sheet)"
                    stroke="var(--cobalt)"
                    strokeOpacity="0.5"
                    strokeWidth="1"
                  />
                  <text x="27" y="25.5" fill="var(--cobalt)" fontSize="10" fontWeight="600" className="font-mono">
                    CHECKOUT BOUNDARY
                  </text>

                  <line
                    x1="280"
                    y1="38"
                    x2="280"
                    y2="168"
                    stroke="var(--cobalt)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.7"
                  />

                  <rect
                    x="44"
                    y="66"
                    width="124"
                    height="62"
                    rx={sketchyPreview ? 1 : 4}
                    fill="var(--sheet)"
                    stroke="var(--ink)"
                    strokeWidth={sketchyPreview ? 2 : 1.5}
                    strokeDasharray={sketchyPreview ? "120 2 60 2" : undefined}
                  />
                  <text x="106" y="95" textAnchor="middle" fill="var(--ink)" fontSize="12.5" fontWeight="500" className="font-sans">
                    API Gateway
                  </text>
                  <text x="106" y="112" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9.5" className="font-mono">
                    Elbow route
                  </text>

                  <path
                    d="M 168 97 L 194 97 L 194 97 L 218 97"
                    stroke="var(--cobalt)"
                    strokeWidth="1.8"
                    fill="none"
                  />
                  <polygon points="218,97 210,93 210,101" fill="var(--cobalt)" />

                  <rect
                    x="218"
                    y="66"
                    width="124"
                    height="62"
                    rx={sketchyPreview ? 1 : 4}
                    fill="var(--cobalt-tint)"
                    stroke="var(--cobalt)"
                    strokeWidth="1.8"
                  />
                  <text x="280" y="95" textAnchor="middle" fill="var(--ink)" fontSize="12.5" fontWeight="600" className="font-sans">
                    Order Service
                  </text>
                  <text x="280" y="112" textAnchor="middle" fill="var(--cobalt)" fontSize="9.5" className="font-mono">
                    Snapped center
                  </text>

                  <path
                    d="M 342 97 Q 370 68, 398 97"
                    stroke="var(--ink)"
                    strokeWidth="1.6"
                    strokeDasharray="5 3"
                    fill="none"
                  />
                  <polygon points="398,97 389,94 393,102" fill="var(--ink)" />

                  <rect
                    x="398"
                    y="66"
                    width="120"
                    height="62"
                    rx={sketchyPreview ? 1 : 4}
                    fill="var(--sheet)"
                    stroke="var(--ink)"
                    strokeWidth={sketchyPreview ? 2 : 1.5}
                  />
                  <text x="458" y="95" textAnchor="middle" fill="var(--ink)" fontSize="12.5" fontWeight="500" className="font-sans">
                    Event Queue
                  </text>
                  <text x="458" y="112" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9.5" className="font-mono">
                    Curved async
                  </text>
                </svg>
              </div>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {WHITEBOARD_CAPABILITIES.map((block) => (
              <div
                key={block.group}
                className="rounded-md border border-rule bg-sheet p-5"
              >
                <h3 className="font-mono text-[11px] font-semibold tracking-[0.08em] text-cobalt uppercase">
                  {block.group}
                </h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted sm:text-[13px]">
                  {block.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt/75"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </motion.section>

        <motion.section
          id="guided-view"
          {...revealProps}
          className="scroll-mt-20 border-b border-rule py-14 lg:py-20"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <div className="rounded-md border border-rule-strong bg-sheet p-5 shadow-[0_12px_32px_-20px_rgba(27,26,23,0.16)]">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[10.5px] tracking-[0.08em] text-ink-subtle uppercase">
                    Interactive Guided View Preview
                  </span>
                  <div className="flex items-center gap-1">
                    {GUIDED_DEMO_STEPS.map((s, idx) => (
                      <button
                        key={s.num}
                        type="button"
                        onClick={() => setActiveGuidedIdx(idx)}
                        className={`cursor-pointer rounded-xs px-2 py-0.5 font-mono text-[10.5px] transition-colors ${
                          idx === activeGuidedIdx
                            ? "bg-cobalt text-white"
                            : "border border-rule bg-paper text-ink-muted hover:border-cobalt hover:text-cobalt"
                        }`}
                      >
                        {s.num}
                      </button>
                    ))}
                  </div>
                </div>

                <svg
                  viewBox="0 0 340 210"
                  className="h-auto w-full rounded-sm border border-rule bg-paper/60"
                  role="img"
                  aria-label="Animated Guided View camera framing across three architecture regions"
                >
                  <rect x="28" y="42" width="106" height="54" rx="4" fill="var(--sheet)" stroke="var(--ink)" strokeWidth="1.3" />
                  <text x="81" y="73" textAnchor="middle" fill="var(--ink)" fontSize="11" fontWeight="500">
                    Client & Edge
                  </text>

                  <rect x="172" y="42" width="134" height="54" rx="4" fill="var(--sheet)" stroke="var(--ink)" strokeWidth="1.3" />
                  <text x="239" y="73" textAnchor="middle" fill="var(--ink)" fontSize="11" fontWeight="500">
                    Queue + Workers
                  </text>

                  <rect x="172" y="136" width="134" height="48" rx="4" fill="var(--sheet)" stroke="var(--ink)" strokeWidth="1.3" />
                  <text x="239" y="164" textAnchor="middle" fill="var(--ink)" fontSize="11" fontWeight="500">
                    Primary DB
                  </text>

                  <path d="M 134 69 L 172 69" stroke="var(--ink-subtle)" strokeWidth="1.4" />
                  <path d="M 239 96 L 239 136" stroke="var(--ink-subtle)" strokeWidth="1.4" strokeDasharray="4 3" />

                  <motion.rect
                    animate={{
                      x: activeGuided.box.x,
                      y: activeGuided.box.y,
                      width: activeGuided.box.w,
                      height: activeGuided.box.h,
                    }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 260, damping: 28 }
                    }
                    rx="6"
                    fill="var(--cobalt)"
                    fillOpacity="0.08"
                    stroke="var(--cobalt)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                </svg>

                <div className="mt-3.5 min-h-[76px] rounded-sm border border-rule bg-paper/75 p-3">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeGuided.num}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] font-semibold text-cobalt uppercase">
                          Step {activeGuided.num} of 03 · {activeGuided.title}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveGuidedIdx(
                              (prev) => (prev + 1) % GUIDED_DEMO_STEPS.length
                            )
                          }
                          className="cursor-pointer font-mono text-[10.5px] text-cobalt hover:underline"
                        >
                          Next →
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                        {activeGuided.caption}
                      </p>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
                02 · Guided View Walkthroughs
              </p>
              <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
                Turn any sprawling board into a clear, playable story.
              </h2>
              <p className="mt-3.5 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
                Guided View is System Sketch’s signature feature. Frame any
                cluster of shapes, handwritten notes, or Canvas Frames as a
                named step with a caption. When someone opens your shared link,
                the camera glides smoothly from shot to shot—while keeping the
                rest of the system visible for context.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-sm border border-rule bg-sheet p-3.5">
                  <div className="font-mono text-[10.5px] font-semibold text-ink uppercase">
                    Authoring
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Frame from selection, draw a custom shot box, convert a
                    Frame element in one click, reorder steps, or reframe
                    without losing captions.
                  </p>
                </div>
                <div className="rounded-sm border border-rule bg-sheet p-3.5">
                  <div className="font-mono text-[10.5px] font-semibold text-ink uppercase">
                    Reader Experience
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Keyboard Back/Next, mobile-safe caption placement, reduced
                    motion support, and instant exit to pan and zoom the full
                    canvas.
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <Link
                  href="/view?sample=workshop"
                  className="inline-flex h-9 items-center gap-2 rounded-sm border border-rule-strong bg-sheet px-3.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
                >
                  <span>Open live walkthrough sample</span>
                  <span aria-hidden="true" className="font-mono">→</span>
                </Link>
              </div>
            </div>
          </div>
        </motion.section>

        <motion.section
          id="practice"
          {...revealProps}
          className="scroll-mt-20 border-b border-rule py-14 lg:py-20"
        >
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
              03 · System Design Practice & Simulators
            </p>
            <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
              Learn architecture by drawing, predicting, and breaking your own
              designs.
            </h2>
            <p className="mt-3.5 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
              Go beyond reading static blog posts. System Sketch includes{" "}
              <strong className="font-medium text-ink">
                24 progressive interview challenges
              </strong>{" "}
              (7 structured chapters each: Scope, Quantify, Contracts, Baseline,
              Deep-dive, Operate, and Defend) paired with{" "}
              <strong className="font-medium text-ink">
                12 deterministic workload simulators
              </strong>{" "}
              and a linked Whiteboard that stays in sync with your attempt.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {PRACTICE_TIERS.map((t, idx) => (
              <motion.div
                key={t.tier}
                whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                transition={{ duration: 0.16 }}
                className="flex flex-col justify-between rounded-md border border-rule-strong bg-sheet p-5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] font-semibold text-cobalt uppercase">
                      Tier 0{idx + 1} · {t.tier}
                    </span>
                    <span className="rounded-xs border border-rule bg-paper px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                      {t.count}
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-medium text-ink">
                    {t.examples}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    {t.focus}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-md border border-cobalt/30 bg-cobalt-tint/50 px-5 py-4">
            <div className="max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-[13px]">
              <strong className="font-medium text-ink">
                Guided Practice & Timed Mock:
              </strong>{" "}
              Ask clarifying questions, run viral cache-miss, duplicate-webhook,
              or hot-partition incidents directly on your own board, inspect
              request traces, and export your full architecture notes as
              Markdown.
            </div>
            <Link
              href="/practice"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm bg-cobalt px-4 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep"
            >
              <span>Open Practice Library</span>
              <span aria-hidden="true" className="font-mono">→</span>
            </Link>
          </div>
        </motion.section>

        <motion.section
          id="export"
          {...revealProps}
          className="scroll-mt-20 border-b border-rule py-14 lg:py-20"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
                04 · Code ↔ Diagram & Export
              </p>
              <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
                Import Mermaid, drop stencils, export anywhere.
              </h2>
              <p className="mt-3.5 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
                Paste any Mermaid flowchart under{" "}
                <strong className="font-medium text-ink">
                  Insert → From Mermaid
                </strong>{" "}
                to generate native, fully editable nodes, subgraphs, and bound
                arrows—then copy any board back out as clean Mermaid code for
                GitHub PRs and RFCs.
              </p>

              <div className="mt-5 rounded-md border border-rule-strong bg-sheet p-4 font-mono text-[11.5px] leading-relaxed text-ink-muted">
                <div className="mb-2 flex items-center justify-between text-[10px] text-ink-subtle uppercase">
                  <span>Mermaid Round-Trip</span>
                  <span className="text-cobalt">Bidirectional</span>
                </div>
                <pre className="overflow-x-auto text-ink">
{`flowchart LR
  GW["API Gateway"] -->|Checkout| PAY["Payment Service"]
  PAY -.->|Event| Q["Durable Queue"]`}
                </pre>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-7">
              {EXPORT_TARGETS.map((item) => (
                <div
                  key={item.title}
                  className="rounded-md border border-rule bg-sheet p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-ink">
                      {item.title}
                    </h3>
                    <span className="font-mono text-[10px] text-cobalt">
                      {item.formats}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        <motion.section
          id="cloud"
          {...revealProps}
          className="scroll-mt-20 border-b border-rule py-14 lg:py-20"
        >
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
              05 · Local-First, Cloud Sync & Collaboration
            </p>
            <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
              Start as a guest. Publish with one link when you’re ready.
            </h2>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-md border border-rule bg-sheet p-6">
              <div className="font-mono text-[10.5px] font-semibold text-ink-subtle uppercase">
                No Account Required
              </div>
              <h3 className="mt-1.5 font-display text-xl font-semibold text-ink">
                Instant Guest Workspace
              </h3>
              <ul className="mt-3.5 space-y-2 text-xs leading-relaxed text-ink-muted sm:text-[13px]">
                <li>• Every board autosaves locally in your browser with zero sign-up friction.</li>
                <li>• Organize boards into folders, duplicate, rename, or start from curated templates.</li>
                <li>• Generate compressed URL snapshot links or portable .systemsketch files offline.</li>
                <li>• Click Publish anytime—your guest board carries straight into your new account once.</li>
              </ul>
            </div>

            <div className="rounded-md border border-cobalt/40 bg-sheet p-6">
              <div className="font-mono text-[10.5px] font-semibold text-cobalt uppercase">
                Signed-In Cloud Boards
              </div>
              <h3 className="mt-1.5 font-display text-xl font-semibold text-ink">
                Sync, Collaborate & Publish
              </h3>
              <ul className="mt-3.5 space-y-2 text-xs leading-relaxed text-ink-muted sm:text-[13px]">
                <li>• Autosave to PostgreSQL with revision conflict detection—never silently overwrite edits.</li>
                <li>• Invite collaborators via shareable join links to edit cloud boards together.</li>
                <li>• Publish read-only snapshots at stable /p/[slug] URLs that anyone can open signed out.</li>
                <li>• Keep draft edits private until you click Publish changes, or Unpublish instantaneously.</li>
              </ul>
            </div>
          </div>
        </motion.section>

        <motion.section
          id="architecture"
          {...revealProps}
          className="scroll-mt-20 border-b border-rule py-14 lg:py-20"
        >
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
              06 · Under the Hood
            </p>
            <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
              Engineered cleanly, with security by default.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
              Auth tokens stay exclusively in server-issued HttpOnly cookies
              (never in browser storage), ownership is enforced on every server
              query, and every interactive view respects keyboard navigation and
              reduced motion.
            </p>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TECH_SPECS.map((spec) => (
              <div
                key={spec.label}
                className="rounded-md border border-rule bg-sheet p-4"
              >
                <div className="font-mono text-[10px] font-semibold tracking-[0.08em] text-cobalt uppercase">
                  {spec.label}
                </div>
                <div className="mt-1.5 text-sm font-medium text-ink">
                  {spec.value}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {spec.note}
                </p>
              </div>
            ))}
          </div>
        </motion.section>

        <motion.section
          {...revealProps}
          className="pt-14 lg:pt-18"
        >
          <div className="flex flex-col items-start justify-between gap-6 rounded-md border border-rule-strong bg-sheet p-7 sm:p-9 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
                Ready when you are
              </p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
                Open a fresh sheet and draw your next system.
              </h2>
              <p className="mt-2 text-sm text-ink-muted">
                No account required to start sketching, framing Guided Views, or
                practicing system design challenges.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/boards"
                className="inline-flex h-11 items-center gap-2 rounded-sm bg-cobalt px-5 text-sm font-medium text-white transition-colors hover:bg-cobalt-deep"
              >
                <span>Open whiteboard</span>
                <span aria-hidden="true" className="font-mono text-xs">→</span>
              </Link>
              <Link
                href="/practice"
                className="inline-flex h-11 items-center gap-2 rounded-sm border border-rule-strong bg-paper px-4 text-sm font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt"
              >
                <span>Try Practice</span>
              </Link>
            </div>
          </div>
        </motion.section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-3 border-t border-rule px-5 py-6 text-xs text-ink-subtle sm:px-8 lg:px-10">
        <span className="font-display font-medium text-ink">System Sketch</span>
        <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
          <Link href="/" className="hover:text-cobalt">Home</Link>
          <Link href="/boards" className="hover:text-cobalt">My Boards</Link>
          <Link href="/practice" className="hover:text-cobalt">Practice</Link>
          <Link href="/systems" className="hover:text-cobalt">Lab</Link>
        </div>
      </footer>
    </div>
  );
}
