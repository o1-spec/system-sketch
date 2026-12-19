import { Suspense } from "react";
import type { Metadata } from "next";
import { MyBoardsClient } from "@/components/boards/MyBoardsClient";

export const metadata: Metadata = {
  title: "My Boards",
  description:
    "Return to your cloud and local whiteboards, start a blank sheet, or open a starter template.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function BoardsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center bg-paper font-mono text-xs text-ink-subtle uppercase">
          Loading My Boards…
        </div>
      }
    >
      <MyBoardsClient />
    </Suspense>
  );
}
