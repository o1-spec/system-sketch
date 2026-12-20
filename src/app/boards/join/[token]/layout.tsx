import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Join Shared Board",
  description: "Join a collaborative System Sketch whiteboard via invite link.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function JoinBoardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
