"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { WhiteboardEditor } from "@/components/whiteboard/WhiteboardEditor";

function BoardEditorContent() {
  const params = useParams<{ boardId: string }>();
  const searchParams = useSearchParams();
  const boardId = typeof params.boardId === "string" ? params.boardId : "";
  const openMermaid = searchParams.get("openMermaid") === "1";

  if (!boardId) return null;
  return (
    <WhiteboardEditor
      key={boardId}
      boardId={boardId}
      initialOpenMermaid={openMermaid}
    />
  );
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
