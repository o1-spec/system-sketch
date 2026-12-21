import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "System Design Curriculum | System Sketch",
  description:
    "Progressive 7-chapter system design interview journeys with editable diagrams, playable traces, and worked reference answers.",
};

export default function CurriculumChallengeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
