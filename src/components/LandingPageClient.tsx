"use client";

import { useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { createUrlShortenerWalkthroughBoard } from "@/data/sample-whiteboard";
import { createBoard } from "@/lib/boards-storage";
import {
  GuidedBoardDemo,
  type GuidedBoardDemoHandle,
} from "@/components/whiteboard/GuidedBoardDemo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export function LandingPageClient() {
  const router = useRouter();
  const demoRef = useRef<GuidedBoardDemoHandle | null>(null);
  const prefersReducedMotion = Boolean(useReducedMotion());
  const sampleBoard = useMemo(() => createUrlShortenerWalkthroughBoard(), []);

  const handleStepDemo = () => {
    demoRef.current?.focusDemo();
  };

  const handleTriggerOutage = () => {
    demoRef.current?.triggerFailureDemo();
  };

  const handlePasteMermaid = () => {
    const created = createBoard({
      title: "Mermaid Walkthrough",
      elements: [],
      steps: [],
    });
    router.push(`/editor/${created.id}?openMermaid=1`);
  };

  const handleOpenDemoInEditor = () => {
    const created = createBoard({
      title: sampleBoard.title,
      elements: sampleBoard.elements,
      steps: sampleBoard.steps,
    });
    router.push(`/editor/${created.id}`);
  };

  return (
    <div className="min-h-screen bg-paper text-ink">

      <header className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 pt-5 pb-3 sm:px-8 sm:pt-6 sm:pb-4 lg:px-10 lg:pt-8">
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
              stroke="#1B4DFF"
              strokeWidth="1.5"
              fill="#EEF3FF"
            />
            <path
              d="M9.75 6H15.5C16.8807 6 18 7.11929 18 8.5V14.25"
              stroke="#1B4DFF"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
          </svg>
          <span className="font-display text-[17px] font-semibold tracking-[-0.02em] text-ink">
            System Sketch
          </span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
          <Link
            href="/gallery"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-cobalt sm:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span>Gallery</span>
          </Link>
          <Link
            href="/practice"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-cobalt sm:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span>Practice</span>
          </Link>
          <Link
            href="/about"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-cobalt sm:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span>About</span>
          </Link>
          <Link
            href="/boards"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-3 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt sm:h-9 sm:px-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            <span>Open whiteboard</span>
            <span aria-hidden="true" className="font-mono text-[11px]">
              →
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] px-4 pt-5 pb-14 sm:px-8 sm:pt-6 sm:pb-16 lg:px-10 lg:pt-10 lg:pb-24">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10 xl:gap-12">

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0.9, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.34,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="flex flex-col lg:col-span-4 lg:pt-5"
          >
            <p className="mb-4 font-mono text-[11px] font-medium tracking-[0.12em] text-cobalt uppercase">
              For engineers explaining system designs
            </p>

            <h1 className="font-display text-[2.05rem] leading-[1.06] font-semibold tracking-[-0.03em] text-ink sm:text-[3rem] lg:text-[3.1rem] xl:text-[3.35rem]">
              A whiteboard you can walk people through
            </h1>

            <p className="mt-5 max-w-[38ch] text-base leading-relaxed text-ink-muted sm:text-[17px]">
              Paste your Mermaid diagram or sketch on a warm drafting canvas—then
              guide teammates step by step, link directly to key decisions, and
              show what breaks under failure.
            </p>

            <div className="mt-6 flex flex-col gap-2.5 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={handlePasteMermaid}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-sm bg-cobalt px-5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(27,77,255,0.22)] transition-colors hover:bg-cobalt-deep sm:justify-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <span>Paste Mermaid, get a walkthrough</span>
                <span aria-hidden="true" className="font-mono text-xs">
                  →
                </span>
              </button>

              <Link
                href="/gallery/viral-url-shortener"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-sm border border-rule-strong bg-sheet px-4 text-sm font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt sm:justify-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 12 12"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M2.5 1.75L10.25 6L2.5 10.25V1.75Z" />
                </svg>
                <span>Try a walkthrough</span>
              </Link>
            </div>

            <div className="mt-8 border-t border-rule pt-5">
              <p className="font-mono text-[11px] leading-relaxed text-ink-subtle">
                Explore <span className="text-ink">Viral URL Shortener</span>{" "}
                with <span className="text-ink">Back</span> /{" "}
                <span className="text-ink">Next</span>,{" "}
                <button
                  type="button"
                  onClick={handleTriggerOutage}
                  className="cursor-pointer font-semibold text-[#B91C1C] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  ⚡ trigger the Redis outage live
                </button>
                ,{" "}
                <button
                  type="button"
                  onClick={handleStepDemo}
                  className="cursor-pointer text-cobalt underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  advance preview
                </button>
                , or{" "}
                <button
                  type="button"
                  onClick={handleOpenDemoInEditor}
                  className="cursor-pointer text-cobalt underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                >
                  open this diagram in the editor →
                </button>
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0.92, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.4,
              delay: prefersReducedMotion ? 0 : 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="min-w-0 lg:col-span-8"
          >
            <GuidedBoardDemo
              ref={demoRef}
              elements={sampleBoard.elements}
              steps={sampleBoard.steps}
            />
          </motion.div>
        </div>

        <section
          aria-labelledby="closing-heading"
          className="mt-16 border-t border-rule pt-12 lg:mt-24 lg:pt-16"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="font-mono text-[11px] tracking-[0.12em] text-ink-subtle uppercase">
                Built for RFCs, PR reviews, and design docs
              </p>
              <h2
                id="closing-heading"
                className="mt-3 font-display text-2xl leading-tight font-semibold tracking-[-0.025em] text-ink sm:text-[1.9rem]"
              >
                Bring your diagram, walk teammates through it, and show what
                breaks.
              </h2>
              <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-ink-muted sm:text-[15px]">
                Import Mermaid flowcharts into editable nodes, frame Guided View
                steps with interactive failure scenarios, and share direct links
                to the exact step a reviewer needs—no sign-up required.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 lg:col-span-5 lg:justify-end">
              <Link
                href="/boards"
                className="inline-flex h-10 items-center gap-2 rounded-sm border border-rule-strong bg-sheet px-4 text-sm font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <span>Open whiteboard</span>
                <span aria-hidden="true" className="font-mono text-xs">
                  →
                </span>
              </Link>
              <Link
                href="/practice"
                className="inline-flex h-10 items-center gap-2 rounded-sm px-3 text-sm font-medium text-ink-muted transition-colors hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
              >
                <span>System Design Practice →</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-6 text-xs text-ink-subtle sm:px-8 lg:px-10">
        <span className="font-display font-medium text-ink">System Sketch</span>
        <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
          <Link href="/gallery" className="hover:text-cobalt">
            Gallery
          </Link>
          <Link href="/practice" className="hover:text-cobalt">
            Practice
          </Link>
          <Link href="/systems" className="hover:text-cobalt">
            System Lab
          </Link>
          <Link href="/about" className="hover:text-cobalt">
            About
          </Link>
          <Link href="/boards" className="hover:text-cobalt">
            My Boards
          </Link>
        </div>
      </footer>
    </div>
  );
}
