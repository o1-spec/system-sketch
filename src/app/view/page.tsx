import type { Metadata } from "next";
import { ViewPageClient } from "@/components/whiteboard/ViewPageClient";

export const metadata: Metadata = {
  title: "View Board — System Sketch",
  description: "Read-only whiteboard and Guided View walkthrough reader.",
};

export default function ViewPage() {
  return <ViewPageClient />;
}
