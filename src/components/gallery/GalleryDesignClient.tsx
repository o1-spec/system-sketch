"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getWorkedGalleryDesign } from "@/data/worked-gallery";
import { createBoard } from "@/lib/boards-storage";
import { BoardReader } from "@/components/whiteboard/BoardReader";

export function GalleryDesignClient({ designId }: { designId: string }) {
  const router = useRouter();
  const design = getWorkedGalleryDesign(designId);
  const [initialStepIndex, setInitialStepIndex] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const raw = new URLSearchParams(window.location.search).get("step");
      const parsed = raw ? Number.parseInt(raw, 10) : NaN;
      if (Number.isFinite(parsed) && parsed >= 1) {
        setInitialStepIndex(parsed - 1);
      } else {
        setInitialStepIndex(null);
      }
      setReady(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [designId]);

  if (!design) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-ink">
        <div className="w-full max-w-md rounded-md border border-rule-strong bg-sheet p-6">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-cobalt">
            Gallery · Not found
          </p>
          <h1 className="mt-2 font-display text-2xl font-semibold text-ink">
            Worked design not found
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Return to the Gallery to browse available worked system designs.
          </p>
          <div className="mt-5">
            <Link
              href="/gallery"
              className="inline-flex h-9 items-center rounded-sm bg-cobalt px-4 text-xs font-medium text-white hover:bg-cobalt-deep"
            >
              Back to Gallery
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-paper font-mono text-xs uppercase tracking-[0.08em] text-ink-subtle">
        Opening {design.title}…
      </div>
    );
  }

  const handleDuplicateToEditor = () => {
    const created = createBoard({
      title: design.title,
      elements: design.elements,
      steps: design.steps,
    });
    router.push(`/editor/${created.id}`);
  };

  return (
    <BoardReader
      key={`${design.id}-${initialStepIndex ?? "full"}`}
      elements={design.elements}
      steps={design.steps}
      mode="view"
      syncStepUrl
      initialWalkthroughActive={
        initialStepIndex !== null ? true : design.steps.length > 0
      }
      initialStepIndex={initialStepIndex ?? 0}
      sourceLabel={`${design.title} · Worked Design`}
      backHref="/gallery"
      backLabel="Gallery"
      onDuplicateToEditor={handleDuplicateToEditor}
    />
  );
}
