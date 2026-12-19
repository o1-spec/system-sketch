"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { getPracticeExercise } from "@/data/practice-exercises";
import { PracticeWorkspace } from "@/components/practice/PracticeWorkspace";

function PracticeExerciseContent() {
  const params = useParams<{ exerciseId: string }>();
  const exercise = getPracticeExercise(params.exerciseId);

  if (!exercise) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center text-ink">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-subtle">
          Exercise not found
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold">
          We couldn&apos;t find that practice exercise.
        </h1>
        <Link
          href="/practice"
          className="mt-5 rounded-md bg-cobalt px-4 py-2 text-sm font-medium text-white transition hover:bg-cobalt/90"
        >
          Back to Practice
        </Link>
      </div>
    );
  }

  return <PracticeWorkspace exercise={exercise} />;
}

export default function PracticeExercisePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Loading practice workspace...
        </div>
      }
    >
      <PracticeExerciseContent />
    </Suspense>
  );
}
