"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { PublishedViewerClient } from "@/components/whiteboard/PublishedViewerClient";

function PublishedBoardContent() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params.slug === "string" ? params.slug : "";
  if (!slug) return null;
  return <PublishedViewerClient slug={slug} />;
}

export default function PublishedBoardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center bg-paper font-mono text-xs text-ink-subtle uppercase">
          Opening published board…
        </div>
      }
    >
      <PublishedBoardContent />
    </Suspense>
  );
}
