import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Whiteboard Editor",
  description:
    "Draw shapes, freehand sketches, connectors, and Guided View walkthroughs on an infinite drafting canvas.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
