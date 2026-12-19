import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Published Walkthrough",
  description:
    "Explore a published System Sketch whiteboard and step through its interactive Guided View.",
  openGraph: {
    title: "Published Walkthrough — System Sketch",
    description:
      "Explore a published System Sketch whiteboard and step through its interactive Guided View.",
  },
};

export default function PublishedBoardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
