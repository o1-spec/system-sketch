"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { WhiteboardEditor } from "@/components/whiteboard/WhiteboardEditor";

function CloudBoardEditorContent() {
  const params = useParams<{ boardId: string }>();
  const searchParams = useSearchParams();
  const boardId = typeof params.boardId === "string" ? params.boardId : "";
  const openPublish = searchParams.get("openPublish") === "1";

  if (!boardId) return null;
  return (
    <WhiteboardEditor
      key={`cloud-${boardId}`}
      boardId={boardId}
      storageMode="cloud"
      initialOpenPublish={openPublish}
    />
  );
}

export default function CloudBoardEditorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center bg-paper text-ink">
          <p className="font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
            Opening cloud board…
          </p>
        </div>
      }
    >
      <CloudBoardEditorContent />
    </Suspense>
  );
}
