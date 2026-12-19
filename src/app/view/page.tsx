import type { Metadata } from "next";
import { ViewPageClient } from "@/components/whiteboard/ViewPageClient";

export const metadata: Metadata = {
  title: "Board Viewer",
  description:
    "Read-only System Sketch whiteboard and Guided View walkthrough reader.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ViewPage() {
  return <ViewPageClient />;
}
