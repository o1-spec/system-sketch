import { createId, resolveArrowEndpoints } from "@/lib/whiteboard-geometry";
import type { WhiteboardElement } from "@/types/whiteboard";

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
      el.type === "image"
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
