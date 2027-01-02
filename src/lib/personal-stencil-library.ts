import { duplicateElements } from "@/lib/whiteboard-selection-ops";
import { getSelectionBounds } from "@/lib/whiteboard-geometry";
import type { WhiteboardElement } from "@/types/whiteboard";

const STORAGE_KEY = "ss_wb_personal_stencils_v1";
const MAX_ITEMS = 100;
const MAX_ELEMENTS_PER_ITEM = 150;

export interface PersonalStencil {
  id: string;
  name: string;
  elements: WhiteboardElement[];
  createdAt: string;
}

function copyWithOffset(el: WhiteboardElement, dx: number, dy: number): WhiteboardElement {
  if (el.type === "freehand") {
    return { ...el, points: el.points.map((point) => ({ x: point.x + dx, y: point.y + dy })) };
  }
  if (el.type === "arrow") {
    return { ...el, start: { x: el.start.x + dx, y: el.start.y + dy }, end: { x: el.end.x + dx, y: el.end.y + dy } };
  }
  return { ...el, x: el.x + dx, y: el.y + dy };
}

function cloneSelected(elements: WhiteboardElement[]): WhiteboardElement[] {
  const ids = new Set(elements.map((element) => element.id));
  const duplicated = duplicateElements(elements, ids, 0);
  return duplicated.nextElements
    .filter((element) => duplicated.newSelectedIds.has(element.id))
    .map((element) => ({ ...element, groupId: element.groupId }));
}

export function normalizeStencilElements(elements: WhiteboardElement[]): WhiteboardElement[] {
  const clones = cloneSelected(elements);
  const bounds = getSelectionBounds(clones);
  if (!bounds) return [];
  return clones.map((element) => copyWithOffset(element, -bounds.x, -bounds.y));
}

export function instantiatePersonalStencil(
  stencil: PersonalStencil,
  centerX: number,
  centerY: number
): WhiteboardElement[] {
  const clones = cloneSelected(stencil.elements);
  const bounds = getSelectionBounds(clones);
  if (!bounds) return [];
  const dx = centerX - (bounds.x + bounds.width / 2);
  const dy = centerY - (bounds.y + bounds.height / 2);
  return clones.map((element) => copyWithOffset(element, dx, dy));
}

export function readPersonalStencils(): PersonalStencil[] {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is PersonalStencil =>
      Boolean(item && typeof item === "object" && typeof item.id === "string" &&
        typeof item.name === "string" && Array.isArray(item.elements) &&
        item.elements.length > 0 && item.elements.length <= MAX_ELEMENTS_PER_ITEM)
    ).slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function writePersonalStencils(stencils: PersonalStencil[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stencils.slice(0, MAX_ITEMS)));
    return true;
  } catch {
    return false;
  }
}

export function createPersonalStencil(
  name: string,
  elements: WhiteboardElement[]
): PersonalStencil | null {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName || elements.length === 0 || elements.length > MAX_ELEMENTS_PER_ITEM) return null;
  const normalized = normalizeStencilElements(elements);
  return normalized.length
    ? { id: `stencil-${crypto.randomUUID()}`, name: cleanName, elements: normalized, createdAt: new Date().toISOString() }
    : null;
}
