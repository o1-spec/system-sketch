import type { Metadata } from "next";
import { AboutPageClient } from "@/components/AboutPageClient";

export const metadata: Metadata = {
  title: "About",
  description:
    "Explore everything System Sketch does: infinite drafting whiteboard, step-by-step Guided Views, 24 System Design challenges with live simulators, Mermaid import/export, PDF/PNG export, and cloud collaboration.",
};

export default function AboutPage() {
  return <AboutPageClient />;
}
