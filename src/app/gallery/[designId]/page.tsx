"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { GalleryDesignClient } from "@/components/gallery/GalleryDesignClient";

function GalleryDesignContent() {
  const params = useParams<{ designId: string }>();
  const designId = typeof params.designId === "string" ? params.designId : "";
  if (!designId) return null;
  return <GalleryDesignClient designId={designId} />;
}

export default function GalleryDesignPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center bg-paper font-mono text-xs uppercase text-ink-subtle">
          Opening worked design…
        </div>
      }
    >
      <GalleryDesignContent />
    </Suspense>
  );
}
