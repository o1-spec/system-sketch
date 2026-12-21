import {
  getElementBounds,
  getElementsInsideFrame,
  isShapeElement,
} from "@/lib/whiteboard-geometry";
import type { FrameElement, WhiteboardElement } from "@/types/whiteboard";

function sanitizeMermaidLabel(raw: string): string {
  return raw
    .replace(/\r?\n/g, "<br/>")
    .replace(/"/g, "'")
    .trim();
}

function sanitizeEdgeLabel(raw: string): string {
  return raw
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "/")
    .trim();
}

export function exportBoardToMermaid(elements: WhiteboardElement[]): string {
  const shapes = elements.filter((el) => isShapeElement(el));
  if (shapes.length === 0) {
    return "";
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of shapes) {
    const b = getElementBounds(s, elements);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }

  const direction = maxY - minY > (maxX - minX) * 1.15 ? "TB" : "LR";
  const idMap = new Map<string, string>();
  shapes.forEach((s, idx) => {
    idMap.set(s.id, `N${idx + 1}`);
  });

  const formatNode = (el: WhiteboardElement): string => {
    const mid = idMap.get(el.id);
    if (!mid || !isShapeElement(el)) return "";
    const label = sanitizeMermaidLabel(el.label?.trim() || mid);
    if (el.type === "diamond") return `${mid}{"${label}"}`;
    if (el.type === "ellipse") return `${mid}(["${label}"])`;
    return `${mid}["${label}"]`;
  };

  const frames = elements.filter((el): el is FrameElement => el.type === "frame");
  const claimedInFrame = new Set<string>();
  const lines: string[] = [`flowchart ${direction}`];

  frames.forEach((frame, idx) => {
    const insideIds = getElementsInsideFrame(frame, elements);
    const frameShapes = shapes.filter(
      (s) => insideIds.has(s.id) && !claimedInFrame.has(s.id)
    );
    if (frameShapes.length === 0) return;
    const title = sanitizeMermaidLabel(frame.name || `Frame ${idx + 1}`);
    lines.push(`  subgraph F${idx + 1}["${title}"]`);
    for (const s of frameShapes) {
      claimedInFrame.add(s.id);
      lines.push(`    ${formatNode(s)}`);
    }
    lines.push("  end");
  });

  for (const s of shapes) {
    if (claimedInFrame.has(s.id)) continue;
    lines.push(`  ${formatNode(s)}`);
  }

  const arrows = elements.filter((el) => el.type === "arrow");
  for (const arrow of arrows) {
    const fromId = arrow.startBinding
      ? idMap.get(arrow.startBinding.elementId)
      : undefined;
    const toId = arrow.endBinding
      ? idMap.get(arrow.endBinding.elementId)
      : undefined;
    if (!fromId || !toId) continue;

    const isDashed =
      arrow.strokeStyle === "dashed" ||
      arrow.strokeStyle === "dotted" ||
      Boolean(arrow.dashed);
    const connector = arrow.noArrowhead
      ? isDashed
        ? "-.-"
        : "---"
      : isDashed
        ? "-.->"
        : "-->";
    const edgeLabel = arrow.label ? sanitizeEdgeLabel(arrow.label) : "";
    if (edgeLabel) {
      lines.push(`  ${fromId} ${connector}|${edgeLabel}| ${toId}`);
    } else {
      lines.push(`  ${fromId} ${connector} ${toId}`);
    }
  }

  return lines.join("\n");
}
