"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { getCurriculumChallenge } from "@/data/curriculum-index";
import { CurriculumWorkspace } from "@/components/practice/CurriculumWorkspace";

function CurriculumRouteContent() {
  const params = useParams<{ challengeId: string }>();
  const challengeId =
    typeof params?.challengeId === "string" ? params.challengeId : "";
  const challenge = getCurriculumChallenge(challengeId);

  if (!challenge) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-4 text-center text-ink">
        <div className="max-w-md rounded-xl border border-rule bg-sheet p-6">
          <div className="font-mono text-xs uppercase tracking-[0.1em] text-cobalt">
            Challenge not found
          </div>
          <h1 className="mt-2 font-display text-xl font-semibold text-ink">
            We couldn&apos;t find that curriculum lesson
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            Choose any of the 24 progressive system design challenges from the Practice library.
          </p>
          <Link
            href="/practice"
            className="mt-4 inline-flex rounded-md bg-ink px-4 py-2 font-mono text-xs font-medium text-sheet transition hover:bg-cobalt"
          >
            Back to Practice Library
          </Link>
        </div>
      </div>
    );
  }

  return <CurriculumWorkspace key={challenge.id} challenge={challenge} />;
}

export default function CurriculumChallengePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-muted">
          Loading curriculum workspace…
        </div>
      }
    >
      <CurriculumRouteContent />
    </Suspense>
  );
}
