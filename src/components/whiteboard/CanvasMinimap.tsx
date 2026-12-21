"use client";

import { useMemo, useRef } from "react";
import {
  getElementBounds,
  getSelectionBounds,
} from "@/lib/whiteboard-geometry";
import type { Camera, WhiteboardElement } from "@/types/whiteboard";

interface CanvasMinimapProps {
  elements: WhiteboardElement[];
  camera: Camera;
  viewport: { width: number; height: number };
  onNavigate: (nextCamera: Camera) => void;
  onClose: () => void;
}

const MAP_W = 196;
const MAP_H = 128;

export function CanvasMinimap({
  elements,
  camera,
  viewport,
  onNavigate,
  onClose,
}: CanvasMinimapProps) {
  const draggingRef = useRef(false);

  const viewWorld = useMemo(() => {
    const x = -camera.x / camera.zoom;
    const y = -camera.y / camera.zoom;
    const width = viewport.width / camera.zoom;
    const height = viewport.height / camera.zoom;
    return { x, y, width, height };
  }, [camera, viewport]);

  const worldBox = useMemo(() => {
    const content = getSelectionBounds(elements, elements);
    const minX = Math.min(
      content ? content.x - 120 : viewWorld.x - 120,
      viewWorld.x - 80
    );
    const minY = Math.min(
      content ? content.y - 120 : viewWorld.y - 120,
      viewWorld.y - 80
    );
    const maxX = Math.max(
      content ? content.x + content.width + 120 : viewWorld.x + viewWorld.width + 120,
      viewWorld.x + viewWorld.width + 80
    );
    const maxY = Math.max(
      content ? content.y + content.height + 120 : viewWorld.y + viewWorld.height + 120,
      viewWorld.y + viewWorld.height + 80
    );
    return {
      x: minX,
      y: minY,
      width: Math.max(maxX - minX, 400),
      height: Math.max(maxY - minY, 260),
    };
  }, [elements, viewWorld]);

  const scale = Math.min(MAP_W / worldBox.width, MAP_H / worldBox.height);
  const offsetX = (MAP_W - worldBox.width * scale) / 2;
  const offsetY = (MAP_H - worldBox.height * scale) / 2;

  const toMapX = (wx: number) => offsetX + (wx - worldBox.x) * scale;
  const toMapY = (wy: number) => offsetY + (wy - worldBox.y) * scale;

  const jumpToClientPoint = (clientX: number, clientY: number, el: SVGSVGElement) => {
    const rect = el.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const wx = worldBox.x + (mx - offsetX) / scale;
    const wy = worldBox.y + (my - offsetY) / scale;
    onNavigate({
      x: viewport.width / 2 - wx * camera.zoom,
      y: viewport.height / 2 - wy * camera.zoom,
      zoom: camera.zoom,
    });
  };

  return (
    <div className="overflow-hidden rounded-sm border border-rule-strong bg-sheet/95 shadow-lg backdrop-blur-[2px]">
      <div className="flex items-center justify-between border-b border-rule px-2 py-1">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-soft">
          Minimap
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xs px-1 font-mono text-[10px] text-ink-soft hover:bg-paper hover:text-ink"
          aria-label="Hide minimap"
        >
          ×
        </button>
      </div>
      <svg
        width={MAP_W}
        height={MAP_H}
        className="block cursor-crosshair bg-paper/70"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          jumpToClientPoint(e.clientX, e.clientY, e.currentTarget);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          jumpToClientPoint(e.clientX, e.clientY, e.currentTarget);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
      >
        {elements.map((el) => {
          const b = getElementBounds(el, elements);
          const x = toMapX(b.x);
          const y = toMapY(b.y);
          const w = Math.max(b.width * scale, 2);
          const h = Math.max(b.height * scale, 2);
          if (el.type === "frame") {
            return (
              <rect
                key={el.id}
                x={x}
                y={y}
                width={w}
                height={h}
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.35"
                strokeDasharray="2 2"
                strokeWidth="0.9"
              />
            );
          }
          return (
            <rect
              key={el.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx="1"
              fill="currentColor"
              fillOpacity={el.type === "arrow" ? "0.25" : "0.45"}
            />
          );
        })}

        <rect
          x={toMapX(viewWorld.x)}
          y={toMapY(viewWorld.y)}
          width={Math.max(viewWorld.width * scale, 10)}
          height={Math.max(viewWorld.height * scale, 8)}
          rx="1.5"
          fill="#1B4DFF"
          fillOpacity="0.12"
          stroke="#1B4DFF"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}
