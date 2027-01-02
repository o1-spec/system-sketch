"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  WORKED_GALLERY_DESIGNS,
  type WorkedGalleryDesign,
} from "@/data/worked-gallery";
import { createBoard } from "@/lib/boards-storage";
import { getSelectionBounds } from "@/lib/whiteboard-geometry";
import {
  WhiteboardDefs,
  WhiteboardElementsLayer,
  useWhiteboardIdPrefix,
} from "@/components/whiteboard/WhiteboardElementsLayer";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

function GalleryBoardPreview({ design }: { design: WorkedGalleryDesign }) {
  const idPrefix = useWhiteboardIdPrefix();
  const bounds = getSelectionBounds(design.elements, design.elements) ?? {
    x: 0,
    y: 0,
    width: 920,
    height: 360,
  };
  const pad = 28;
  const vx = bounds.x - pad;
  const vy = bounds.y - pad;
  const vw = Math.max(bounds.width + pad * 2, 320);
  const vh = Math.max(bounds.height + pad * 2, 180);

  return (
    <div className="h-[220px] overflow-hidden rounded-md border border-rule bg-sheet">
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        role="img"
        aria-label={`${design.title} architecture diagram preview`}
      >
        <WhiteboardDefs idPrefix={idPrefix} />
        <rect
          x={vx}
          y={vy}
          width={vw}
          height={vh}
          fill={`url(#${idPrefix}-grid-major)`}
        />
        <WhiteboardElementsLayer
          elements={design.elements}
          idPrefix={idPrefix}
        />
      </svg>
    </div>
  );
}

export function GalleryHomeClient() {
  const router = useRouter();

  const handleDuplicateToEditor = (design: WorkedGalleryDesign) => {
    const created = createBoard({
      title: design.title,
      elements: design.elements,
      steps: design.steps,
    });
    router.push(`/editor/${created.id}`);
  };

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
                  d="M9.75 6H15.5C16.88 6 18 7.12 18 8.5V14.25"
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
              Worked Designs Gallery
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/practice"
              className="hidden rounded-sm px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:text-cobalt sm:inline-flex"
            >
              Practice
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
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-cobalt">
            Complete Editable Boards · Direct Step Links
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-[2.25rem]">
            Worked System Designs
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-muted sm:text-[15px]">
            Step through complete architecture boards with Guided View, jump
            straight to any decision via a direct step link, or duplicate any
            design into your whiteboard to adapt it for your own system.
          </p>
        </div>

        <div className="mt-10 space-y-8">
          {WORKED_GALLERY_DESIGNS.map((design) => (
            <article
              key={design.id}
              className="ss-card overflow-hidden rounded-lg border border-rule-strong bg-sheet p-5 shadow-[0_1px_2px_rgba(27,26,23,0.04)] hover:border-cobalt/70 sm:p-6"
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-7">
                  <Link
                    href={`/gallery/${design.id}?step=1`}
                    className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  >
                    <GalleryBoardPreview design={design} />
                  </Link>
                </div>

                <div className="flex flex-col justify-between lg:col-span-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-xs border border-cobalt/30 bg-cobalt-tint px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-cobalt">
                        {design.difficulty}
                      </span>
                      <span className="font-mono text-[10.5px] text-ink-subtle">
                        {design.category} · {design.steps.length} steps
                      </span>
                    </div>

                    <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
                      <Link
                        href={`/gallery/${design.id}?step=1`}
                        className="hover:text-cobalt"
                      >
                        {design.title}
                      </Link>
                    </h2>

                    <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                      {design.subtitle}
                    </p>

                    <div className="mt-4">
                      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-subtle">
                        Jump to a Guided View step
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {design.steps.map((step, idx) => (
                          <Link
                            key={step.id}
                            href={`/gallery/${design.id}?step=${idx + 1}`}
                            className="inline-flex items-center gap-1 rounded-xs border border-rule bg-paper px-2 py-1 font-mono text-[10.5px] text-ink-muted transition-colors hover:border-cobalt hover:text-cobalt"
                          >
                            <span className="font-semibold text-cobalt">
                              0{idx + 1}
                            </span>
                            <span className="max-w-[190px] truncate">
                              {step.title}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-rule pt-4">
                    <Link
                      href={`/gallery/${design.id}?step=1`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-cobalt px-4 text-xs font-medium text-white transition-colors hover:bg-cobalt-deep"
                    >
                      <span>Walk through</span>
                      <span aria-hidden="true" className="font-mono">
                        →
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDuplicateToEditor(design)}
                      className="ss-action inline-flex h-9 cursor-pointer items-center rounded-sm border border-rule-strong bg-paper px-3.5 text-xs font-medium text-ink hover:border-cobalt hover:text-cobalt"
                    >
                      Duplicate &amp; edit
                    </button>

                    {design.simulatorHref && (
                      <Link
                        href={design.simulatorHref}
                        className="inline-flex h-9 items-center px-2 font-mono text-[11px] text-cobalt hover:underline"
                      >
                        Try in Lab ↗
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
