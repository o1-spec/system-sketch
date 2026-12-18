import type { Metadata } from "next";
import { MyBoardsClient } from "@/components/boards/MyBoardsClient";

export const metadata: Metadata = {
  title: "My Boards — System Sketch",
  description:
    "Return to your saved whiteboards, start a blank sheet, or open a starter template.",
};

export default function BoardsPage() {
  return <MyBoardsClient />;
}
