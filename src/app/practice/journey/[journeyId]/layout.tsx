import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Guided Design Journey",
  description:
    "Step-by-step 6-chapter system design journey: clarify requirements, estimate load, design APIs, draw the happy path, handle failures, and export your design package.",
  openGraph: {
    title: "Guided Design Journey — System Sketch",
    description:
      "Build and defend a production system design across 6 persistent chapters with playable traces and failure simulations.",
  },
};

export default function PracticeJourneyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
