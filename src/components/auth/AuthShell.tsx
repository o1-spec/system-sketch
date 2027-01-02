"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

interface AuthShellProps {
  mode: "sign-in" | "sign-up";
  title: string;
  subtitle?: string;
  nextQuery?: string;
  isResumingPublish?: boolean;
  children: ReactNode;
}

const PREVIEW_STEPS = [
  {
    id: 0,
    label: "01 · Capture",
    caption: "Customer App sends checkout request to API Gateway.",
    activeNodes: ["client", "gateway"],
    activeEdge: "e1",
  },
  {
    id: 1,
    label: "02 · Buffer",
    caption: "Event Queue absorbs traffic spikes before workers consume.",
    activeNodes: ["gateway", "queue"],
    activeEdge: "e2",
  },
  {
    id: 2,
    label: "03 · Commit",
    caption: "Worker Pool processes jobs and writes confirmed orders.",
    activeNodes: ["queue", "workers", "db"],
    activeEdge: "e3",
  },
];

export function AuthShell({
  mode,
  title,
  subtitle,
  nextQuery = "",
  isResumingPublish = false,
  children,
}: AuthShellProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % PREVIEW_STEPS.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion]);

  const step = PREVIEW_STEPS[activeStep] ?? PREVIEW_STEPS[0];

  return (
    <div className="grid min-h-dvh w-full bg-paper text-ink lg:grid-cols-[1.12fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-rule bg-paper px-10 py-8 lg:flex xl:px-14 xl:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(207, 200, 188, 0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(207, 200, 188, 0.32) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cobalt"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
              <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.5" fill="#EEF3FF" />
              <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
            </svg>
            <span className="font-display text-[17px] font-semibold tracking-[-0.02em]">
              System Sketch
            </span>
          </Link>

          <span className="font-mono text-[10.5px] tracking-[0.08em] text-ink-subtle uppercase">
            Sheet 01 · Guided Architecture
          </span>
        </div>

        <div className="relative z-10 my-auto py-8">
          <h2 className="max-w-[16ch] font-display text-[2.35rem] leading-[1.06] font-semibold tracking-[-0.03em] text-ink xl:text-[2.75rem]">
            {isResumingPublish
              ? "Your draft is ready to publish."
              : "Draw the system. Walk people through it."}
          </h2>
          <p className="mt-3.5 max-w-[46ch] text-[14.5px] leading-relaxed text-ink-muted">
            {isResumingPublish
              ? "Sign in or create an account to move your guest board into your cloud workspace and share a live public link."
              : "Keep your architecture boards synced across devices, publish clean Guided View walkthroughs, and test designs under load."}
          </p>

          <div className="mt-8 overflow-hidden rounded-lg border border-rule-strong bg-sheet/95 shadow-[0_1px_2px_rgba(27,26,23,0.04),0_20px_44px_-28px_rgba(27,26,23,0.2)]">
            <div className="flex items-center justify-between border-b border-rule bg-paper/75 px-4 py-2">
              <div className="flex items-center gap-2 font-mono text-[10.5px] text-ink-subtle">
                <span className="h-2 w-2 rounded-full bg-cobalt" />
                <span>order-pipeline.sketch</span>
              </div>
              <div className="flex items-center gap-1">
                {PREVIEW_STEPS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveStep(s.id)}
                    className={`rounded px-2 py-0.5 font-mono text-[10px] transition ${
                      activeStep === s.id
                        ? "bg-cobalt text-white"
                        : "text-ink-subtle hover:bg-sheet hover:text-ink"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-4 py-5">
              <svg
                viewBox="0 0 540 164"
                className="h-auto w-full"
                role="img"
                aria-label="Interactive architecture diagram preview"
              >
                <defs>
                  <marker
                    id="auth-arrow"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#9C948A" />
                  </marker>
                  <marker
                    id="auth-arrow-active"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#1B4DFF" />
                  </marker>
                </defs>

                <line
                  x1="108"
                  y1="82"
                  x2="148"
                  y2="82"
                  stroke={step.activeEdge === "e1" ? "#1B4DFF" : "#BDB6AA"}
                  strokeWidth={step.activeEdge === "e1" ? 2 : 1.3}
                  markerEnd={
                    step.activeEdge === "e1"
                      ? "url(#auth-arrow-active)"
                      : "url(#auth-arrow)"
                  }
                />
                <line
                  x1="248"
                  y1="82"
                  x2="288"
                  y2="82"
                  stroke={step.activeEdge === "e2" ? "#1B4DFF" : "#BDB6AA"}
                  strokeWidth={step.activeEdge === "e2" ? 2 : 1.3}
                  markerEnd={
                    step.activeEdge === "e2"
                      ? "url(#auth-arrow-active)"
                      : "url(#auth-arrow)"
                  }
                />
                <line
                  x1="388"
                  y1="82"
                  x2="428"
                  y2="82"
                  stroke={step.activeEdge === "e3" ? "#1B4DFF" : "#BDB6AA"}
                  strokeWidth={step.activeEdge === "e3" ? 2 : 1.3}
                  markerEnd={
                    step.activeEdge === "e3"
                      ? "url(#auth-arrow-active)"
                      : "url(#auth-arrow)"
                  }
                />

                {[
                  { id: "client", x: 10, role: "CLIENT", label: "Web App", w: 96 },
                  { id: "gateway", x: 150, role: "INGRESS", label: "Order API", w: 96 },
                  { id: "queue", x: 290, role: "QUEUE", label: "Job Queue", w: 96 },
                  { id: "workers", x: 430, role: "WORKERS", label: "Worker Pool", w: 100 },
                ].map((node) => {
                  const active = step.activeNodes.includes(node.id);
                  return (
                    <g key={node.id} transform={`translate(${node.x}, 52)`}>
                      <rect
                        width={node.w}
                        height={60}
                        rx={7}
                        fill={active ? "#EEF3FF" : "#FCFBF8"}
                        stroke={active ? "#1B4DFF" : "#CFC8BC"}
                        strokeWidth={active ? 1.7 : 1.1}
                      />
                      <text
                        x={10}
                        y={20}
                        fontSize="8"
                        fontFamily="var(--font-mono), monospace"
                        fill={active ? "#1B4DFF" : "#8C857B"}
                        letterSpacing="0.08em"
                      >
                        {node.role}
                      </text>
                      <text
                        x={10}
                        y={39}
                        fontSize="11.5"
                        fontWeight="600"
                        fill="#1B1A17"
                      >
                        {node.label}
                      </text>
                      <rect
                        x={10}
                        y={48}
                        width={node.w - 20}
                        height={3.5}
                        rx={1.75}
                        fill={active ? "#1B4DFF" : "#E5DFD5"}
                        opacity={active ? 0.85 : 1}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-rule bg-paper/55 px-4 py-2.5 text-xs text-ink-muted">
              <span>{step.caption}</span>
              <span className="shrink-0 font-mono text-[10px] text-cobalt">
                Guided View
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between font-mono text-[11px] text-ink-subtle">
          <span>Whiteboards · Guided Views · Practice Lab</span>
          <span>HttpOnly session security</span>
        </div>
      </section>

      <section className="flex min-h-dvh flex-col justify-between bg-sheet px-5 py-5 sm:px-10 sm:py-8 lg:px-14 xl:px-20">
        <header className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cobalt lg:invisible"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.25" stroke="currentColor" strokeWidth="1.5" />
              <rect x="14.25" y="14.25" width="7.5" height="7.5" rx="1.25" stroke="#1B4DFF" strokeWidth="1.5" fill="#EEF3FF" />
              <path d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25" stroke="#1B4DFF" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="18" cy="14.25" r="1.75" fill="#1B4DFF" />
            </svg>
            <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">
              System Sketch
            </span>
          </Link>

          <Link
            href="/boards"
            className="inline-flex items-center gap-1.5 rounded-sm border border-rule bg-paper px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-rule-strong hover:text-ink"
          >
            <span>Continue as guest</span>
            <span aria-hidden="true" className="font-mono text-[11px]">
              →
            </span>
          </Link>
        </header>

        <main className="ss-page-enter mx-auto my-auto w-full max-w-[392px] py-8 sm:py-10">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-7 grid grid-cols-2 rounded-md border border-rule bg-paper p-1"
          >
            <Link
              href={`/auth/sign-in${nextQuery}`}
              role="tab"
              aria-selected={mode === "sign-in"}
              className={`rounded-sm py-2 text-center text-xs font-medium transition-colors ${
                mode === "sign-in"
                  ? "bg-sheet text-ink shadow-[0_1px_2px_rgba(27,26,23,0.08)]"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Sign in
            </Link>
            <Link
              href={`/auth/sign-up${nextQuery}`}
              role="tab"
              aria-selected={mode === "sign-up"}
              className={`rounded-sm py-2 text-center text-xs font-medium transition-colors ${
                mode === "sign-up"
                  ? "bg-sheet text-ink shadow-[0_1px_2px_rgba(27,26,23,0.08)]"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Create account
            </Link>
          </div>

          <h1 className="font-display text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.03em] text-ink">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">
              {subtitle}
            </p>
          )}

          <div className="mt-6">{children}</div>
        </main>

        <footer className="pb-[env(safe-area-inset-bottom)] text-center text-[11.5px] text-ink-subtle lg:text-left">
          Local guest boards stay on this device until you import them.
        </footer>
      </section>
    </div>
  );
}
