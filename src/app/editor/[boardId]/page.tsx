"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { WhiteboardEditor } from "@/components/whiteboard/WhiteboardEditor";

function BoardEditorContent() {
  const params = useParams<{ boardId: string }>();
  const boardId = typeof params.boardId === "string" ? params.boardId : "";

  if (!boardId) return null;
  return <WhiteboardEditor key={boardId} boardId={boardId} />;
}

export default function BoardEditorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center bg-paper text-ink">
          <p className="font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
            Opening board…
          </p>
        </div>
      }
    >
      <BoardEditorContent />
    </Suspense>
  );
}
