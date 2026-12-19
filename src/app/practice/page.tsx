import type { Metadata } from "next";
import { PracticeHomeClient } from "@/components/practice/PracticeHomeClient";

export const metadata: Metadata = {
  title: "System Design Practice",
  description:
    "Hands-on system design exercises with reproducible simulated workloads, interactive timelines, request traces, and target grading.",
  openGraph: {
    title: "System Design Practice — System Sketch",
    description:
      "Build architectures, run burst workloads, inspect bottlenecks, and verify measurable targets across queues, caches, and webhooks.",
  },
};

export default function PracticeHomePage() {
  return <PracticeHomeClient />;
}
