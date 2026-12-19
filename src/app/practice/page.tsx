import type { Metadata } from "next";
import { PracticeHomeClient } from "@/components/practice/PracticeHomeClient";

export const metadata: Metadata = {
  title: "System Design Practice — System Sketch",
  description:
    "Hands-on system design exercises with reproducible simulated workloads, timelines, and target grading.",
};

export default function PracticeHomePage() {
  return <PracticeHomeClient />;
}
