import type { Metadata } from "next";
import { LandingPageClient } from "@/components/LandingPageClient";

export const metadata: Metadata = {
  title: {
    absolute: "System Sketch — A whiteboard you can walk people through",
  },
  description:
    "Sketch ideas, wireframes, and connected systems on a warm drafting whiteboard—then walk people through step by step.",
  openGraph: {
    title: "System Sketch — A whiteboard you can walk people through",
    description:
      "Sketch ideas, wireframes, and connected systems on a warm drafting whiteboard—then walk people through step by step.",
  },
};

export default function HomePage() {
  return <LandingPageClient />;
}
