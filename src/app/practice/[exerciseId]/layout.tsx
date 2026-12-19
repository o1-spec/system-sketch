import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Practice Workspace",
  description:
    "Interactive system design workspace with live architecture simulation, timeline scrubbing, request traces, and target grading.",
  openGraph: {
    title: "Practice Workspace — System Sketch",
    description:
      "Build or modify an architecture, run a reproducible workload, inspect live metrics, and verify measurable targets.",
  },
};

export default function PracticeExerciseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
