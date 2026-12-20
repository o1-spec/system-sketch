"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { getPracticeJourney } from "@/data/practice-journeys";
import { JourneyWorkspace } from "@/components/practice/JourneyWorkspace";

function JourneyRouteContent() {
  const params = useParams<{ journeyId: string }>();
  const journey = getPracticeJourney(params.journeyId);

  if (!journey) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center text-ink">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-subtle">
          Journey not found
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold">
          We couldn&apos;t find that guided journey.
        </h1>
        <Link
          href="/practice"
          className="mt-5 rounded-md bg-cobalt px-4 py-2 text-sm font-medium text-white hover:bg-cobalt/90"
        >
          Back to Practice Library
        </Link>
      </div>
    );
  }

  return <JourneyWorkspace journey={journey} />;
}

export default function PracticeJourneyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Loading guided journey…
        </div>
      }
    >
      <JourneyRouteContent />
    </Suspense>
  );
}
