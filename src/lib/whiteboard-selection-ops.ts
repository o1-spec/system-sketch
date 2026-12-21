import {
  createId,
  getElementBounds,
  resolveArrowEndpoints,
} from "@/lib/whiteboard-geometry";
import type {
  ArrowRouting,
  ElementFillColor,
  ElementStrokeColor,
  ElementStrokeStyle,
  WhiteboardElement,
} from "@/types/whiteboard";

export const CLIPBOARD_STORAGE_KEY = "ss_wb_clipboard_v1";
export const CLIPBOARD_TEXT_PREFIX = "SYSTEM_SKETCH_CLIPBOARD_V1:";

export interface CopiedElementStyle {
  stroke: ElementStrokeColor;
  fill?: ElementFillColor;
  strokeWidth?: number;
  strokeStyle?: ElementStrokeStyle;
  opacity?: number;
  roughness?: 0 | 1;
  edgeStyle?: "rounded" | "sharp";
  routing?: ArrowRouting;
}

export function expandSelectionWithGroups(
  elements: WhiteboardElement[],
  seedIds: Set<string>
): Set<string> {
  const expanded = new Set(seedIds);
  const groupIds = new Set<string>();
  for (const el of elements) {
    if (expanded.has(el.id) && el.groupId) {
      groupIds.add(el.groupId);
    }
  }
  if (groupIds.size === 0) return expanded;
  for (const el of elements) {
    if (el.groupId && groupIds.has(el.groupId)) {
      expanded.add(el.id);
    }
  }
  return expanded;
}

export function groupElements(
  elements: WhiteboardElement[],
  selectedIds: Set<string>
): { nextElements: WhiteboardElement[]; groupId: string | null } {
  if (selectedIds.size < 2) {
    return { nextElements: elements, groupId: null };
  }
  const groupId = createId("grp");
  const nextElements = elements.map((el) =>
    selectedIds.has(el.id) ? { ...el, groupId } : el
  );
  return { nextElements, groupId };
}

export function ungroupElements(
  elements: WhiteboardElement[],
  selectedIds: Set<string>
): WhiteboardElement[] {
  const targetGroups = new Set<string>();
  for (const el of elements) {
    if (selectedIds.has(el.id) && el.groupId) {
      targetGroups.add(el.groupId);
    }
  }
  if (targetGroups.size === 0) return elements;
  return elements.map((el) => {
    if (!el.groupId || !targetGroups.has(el.groupId)) return el;
    const rest = { ...el };
    delete rest.groupId;
    return rest;
  });
}

export function duplicateElements(
  elements: WhiteboardElement[],
  selectedIds: Set<string>,
  offset = 28
): {
  nextElements: WhiteboardElement[];
  newSelectedIds: Set<string>;
} {
  const toDuplicate = elements.filter((el) => selectedIds.has(el.id));
  if (toDuplicate.length === 0) {
    return { nextElements: elements, newSelectedIds: new Set() };
  }

  const idMap = new Map<string, string>();
  const groupMap = new Map<string, string>();

  for (const el of toDuplicate) {
    const prefix = el.type === "rectangle" ? "rect" : el.type;
    idMap.set(el.id, createId(prefix));
    if (el.groupId && !groupMap.has(el.groupId)) {
      groupMap.set(el.groupId, createId("grp"));
    }
  }

  const copies: WhiteboardElement[] = toDuplicate.map((el) => {
    const newId = idMap.get(el.id)!;
    const newGroupId = el.groupId ? groupMap.get(el.groupId) : undefined;

    if (
      el.type === "rectangle" ||
      el.type === "diamond" ||
      el.type === "ellipse" ||
      el.type === "text" ||
      el.type === "image" ||
      el.type === "frame"
    ) {
      return {
        ...el,
        id: newId,
        groupId: newGroupId,
        x: el.x + offset,
        y: el.y + offset,
      };
    }

    if (el.type === "freehand") {
      return {
        ...el,
        id: newId,
        groupId: newGroupId,
        points: el.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
      };
    }

    const resolved = resolveArrowEndpoints(el, elements);
    const remappedStart =
      el.startBinding && idMap.has(el.startBinding.elementId)
        ? {
            ...el.startBinding,
            elementId: idMap.get(el.startBinding.elementId)!,
          }
        : null;
    const remappedEnd =
      el.endBinding && idMap.has(el.endBinding.elementId)
        ? {
            ...el.endBinding,
            elementId: idMap.get(el.endBinding.elementId)!,
          }
        : null;

    return {
      ...el,
      id: newId,
      groupId: newGroupId,
      start: { x: resolved.start.x + offset, y: resolved.start.y + offset },
      end: { x: resolved.end.x + offset, y: resolved.end.y + offset },
      startBinding: remappedStart,
      endBinding: remappedEnd,
    };
  });

  return {
    nextElements: [...elements, ...copies],
    newSelectedIds: new Set(copies.map((c) => c.id)),
  };
}

export function reorderElements(
  elements: WhiteboardElement[],
  selectedIds: Set<string>,
  direction: "back" | "backward" | "forward" | "front"
): WhiteboardElement[] {
  if (selectedIds.size === 0) return elements;
  const next = [...elements];

  if (direction === "back") {
    const picked = next.filter((el) => selectedIds.has(el.id));
    const rest = next.filter((el) => !selectedIds.has(el.id));
    return [...picked, ...rest];
  }

  if (direction === "front") {
    const picked = next.filter((el) => selectedIds.has(el.id));
    const rest = next.filter((el) => !selectedIds.has(el.id));
    return [...rest, ...picked];
  }

  if (direction === "backward") {
    for (let i = 1; i < next.length; i += 1) {
      if (selectedIds.has(next[i].id) && !selectedIds.has(next[i - 1].id)) {
        const tmp = next[i - 1];
        next[i - 1] = next[i];
        next[i] = tmp;
      }
    }
    return next;
  }

  for (let i = next.length - 2; i >= 0; i -= 1) {
    if (selectedIds.has(next[i].id) && !selectedIds.has(next[i + 1].id)) {
      const tmp = next[i + 1];
      next[i + 1] = next[i];
      next[i] = tmp;
    }
  }
  return next;
}

function shiftElement(el: WhiteboardElement, dx: number, dy: number): WhiteboardElement {
  if (dx === 0 && dy === 0) return el;
  if (
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "ellipse" ||
    el.type === "text" ||
    el.type === "image" ||
    el.type === "frame"
  ) {
    return { ...el, x: el.x + dx, y: el.y + dy };
  }
  if (el.type === "freehand") {
    return {
      ...el,
      points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    };
  }
  return {
    ...el,
    start: { x: el.start.x + dx, y: el.start.y + dy },
    end: { x: el.end.x + dx, y: el.end.y + dy },
  };
}

export type AlignmentKind =
  | "left"
  | "center-x"
  | "right"
  | "top"
  | "center-y"
  | "bottom";

export function alignElements(
  elements: WhiteboardElement[],
  selectedIds: Set<string>,
  kind: AlignmentKind
): WhiteboardElement[] {
  const targets = elements.filter((el) => selectedIds.has(el.id));
  if (targets.length < 2) return elements;

  const boundsMap = new Map(
    targets.map((el) => [el.id, getElementBounds(el, elements)])
  );
  const allBounds = Array.from(boundsMap.values());
  const minX = Math.min(...allBounds.map((b) => b.x));
  const maxX = Math.max(...allBounds.map((b) => b.x + b.width));
  const midX = (minX + maxX) / 2;
  const minY = Math.min(...allBounds.map((b) => b.y));
  const maxY = Math.max(...allBounds.map((b) => b.y + b.height));
  const midY = (minY + maxY) / 2;

  return elements.map((el) => {
    const b = boundsMap.get(el.id);
    if (!b) return el;
    let dx = 0;
    let dy = 0;
    if (kind === "left") dx = minX - b.x;
    else if (kind === "center-x") dx = midX - (b.x + b.width / 2);
    else if (kind === "right") dx = maxX - (b.x + b.width);
    else if (kind === "top") dy = minY - b.y;
    else if (kind === "center-y") dy = midY - (b.y + b.height / 2);
    else if (kind === "bottom") dy = maxY - (b.y + b.height);
    return shiftElement(el, dx, dy);
  });
}

export function distributeElements(
  elements: WhiteboardElement[],
  selectedIds: Set<string>,
  axis: "horizontal" | "vertical"
): WhiteboardElement[] {
  const targets = elements.filter((el) => selectedIds.has(el.id));
  if (targets.length < 3) return elements;

  const entries = targets
    .map((el) => ({ el, b: getElementBounds(el, elements) }))
    .sort((a, z) => (axis === "horizontal" ? a.b.x - z.b.x : a.b.y - z.b.y));

  const first = entries[0].b;
  const last = entries[entries.length - 1].b;
  const span =
    axis === "horizontal"
      ? last.x + last.width - first.x
      : last.y + last.height - first.y;
  const totalSize = entries.reduce(
    (sum, item) => sum + (axis === "horizontal" ? item.b.width : item.b.height),
    0
  );
  const gap = (span - totalSize) / (entries.length - 1);

  const deltaMap = new Map<string, { dx: number; dy: number }>();
  let cursor = axis === "horizontal" ? first.x : first.y;
  for (const item of entries) {
    if (axis === "horizontal") {
      deltaMap.set(item.el.id, { dx: cursor - item.b.x, dy: 0 });
      cursor += item.b.width + gap;
    } else {
      deltaMap.set(item.el.id, { dx: 0, dy: cursor - item.b.y });
      cursor += item.b.height + gap;
    }
  }

  return elements.map((el) => {
    const d = deltaMap.get(el.id);
    return d ? shiftElement(el, d.dx, d.dy) : el;
  });
}

export function extractElementStyle(el: WhiteboardElement): CopiedElementStyle {
  const style: CopiedElementStyle = {
    stroke: el.stroke,
    strokeWidth: el.strokeWidth,
    strokeStyle: el.strokeStyle,
    opacity: el.opacity,
    roughness: el.roughness,
  };
  if (
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "ellipse" ||
    el.type === "frame"
  ) {
    style.fill = el.fill;
  }
  if (el.type === "rectangle" || el.type === "diamond") {
    style.edgeStyle = el.edgeStyle;
  }
  if (el.type === "arrow") {
    style.routing = el.routing;
  }
  return style;
}

export function applyElementStyle(
  el: WhiteboardElement,
  style: CopiedElementStyle
): WhiteboardElement {
  const base = {
    ...el,
    stroke: style.stroke,
    strokeWidth: style.strokeWidth ?? el.strokeWidth,
    strokeStyle: style.strokeStyle ?? el.strokeStyle,
    opacity: style.opacity ?? el.opacity,
    roughness: style.roughness ?? el.roughness,
  };
  if (
    base.type === "rectangle" ||
    base.type === "diamond"
  ) {
    return {
      ...base,
      fill: style.fill ?? base.fill,
      edgeStyle: style.edgeStyle ?? base.edgeStyle,
    };
  }
  if (base.type === "ellipse" || base.type === "frame") {
    return {
      ...base,
      fill: style.fill ?? base.fill,
    };
  }
  if (base.type === "arrow") {
    return {
      ...base,
      routing: style.routing ?? base.routing,
    };
  }
  return base;
}

export function preparePastedElements(
  copied: WhiteboardElement[],
  offset = 28
): { pasted: WhiteboardElement[]; newSelectedIds: Set<string> } {
  const { nextElements, newSelectedIds } = duplicateElements(
    copied,
    new Set(copied.map((c) => c.id)),
    offset
  );
  const pasted = nextElements.slice(copied.length);
  return { pasted, newSelectedIds };
}
