"use client";

import { Suspense, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { getCurriculumChallenge } from "@/data/curriculum-index";

function LegacyJourneyRedirect() {
  const params = useParams<{ journeyId: string }>();
  const router = useRouter();
  const journeyId =
    typeof params?.journeyId === "string" ? params.journeyId : "";

  useEffect(() => {
    const match = getCurriculumChallenge(journeyId);
    router.replace(match ? `/practice/curriculum/${match.id}` : "/practice");
  }, [journeyId, router]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-muted">
      Redirecting to the 7-chapter curriculum…
    </div>
  );
}

export default function PracticeJourneyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Redirecting to the 7-chapter curriculum…
        </div>
      }
    >
      <LegacyJourneyRedirect />
    </Suspense>
  );
}
