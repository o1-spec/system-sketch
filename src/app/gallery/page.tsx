import type { Metadata } from "next";
import { GalleryHomeClient } from "@/components/gallery/GalleryHomeClient";

export const metadata: Metadata = {
  title: "Worked System Designs Gallery",
  description:
    "Explore complete, editable system design boards with step-by-step Guided Views. Walk through Viral URL Shortener, Real-Time Chat, and Ride Matching, share links to individual steps, or duplicate any board to edit.",
};

export default function GalleryPage() {
  return <GalleryHomeClient />;
}
