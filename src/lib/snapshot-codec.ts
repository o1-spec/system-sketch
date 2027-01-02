import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import type {
  ArrowBinding,
  CanvasBackground,
  ElementFillColor,
  ElementStrokeColor,
  ElementStrokeStyle,
  GuidedStep,
  Point,
  Rect,
  WhiteboardElement,
} from "@/types/whiteboard";

export const SNAPSHOT_FORMAT = "system-sketch" as const;
export const SNAPSHOT_VERSION = 1 as const;
export const HASH_PARAM_PREFIX = "s=";
export const ENCODED_VERSION_PREFIX = "v1.";

export const MAX_SHARE_LINK_CHARS = 8000;

const MAX_DECODE_FRAGMENT_CHARS = 65_000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ELEMENTS = 2000;
const MAX_STEPS = 100;
const MAX_TOTAL_POINTS = 60_000;

export interface PortableBoardSnapshot {
  format: typeof SNAPSHOT_FORMAT;
  version: typeof SNAPSHOT_VERSION;
  canvasBackground?: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  exportedAt?: string;
}

export type SnapshotErrorReason =
  | "missing"
  | "malformed"
  | "oversized"
  | "unsupported";

export type SnapshotDecodeResult =
  | { ok: true; snapshot: PortableBoardSnapshot }
  | { ok: false; reason: SnapshotErrorReason; message: string };

export interface ShareLinkResult {
  withinLimit: boolean;
  fragment: string;
  length: number;
  maxChars: number;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function compactElement(el: WhiteboardElement): WhiteboardElement {
  if (el.type === "freehand") {
    return {
      ...el,
      points: el.points.map((p) => ({ x: round1(p.x), y: round1(p.y) })),
    };
  }
  if (el.type === "arrow") {
    return {
      ...el,
      start: { x: round1(el.start.x), y: round1(el.start.y) },
      end: { x: round1(el.end.x), y: round1(el.end.y) },
      startBinding: el.startBinding
        ? {
            elementId: el.startBinding.elementId,
            rx: round1(el.startBinding.rx),
            ry: round1(el.startBinding.ry),
          }
        : null,
      endBinding: el.endBinding
        ? {
            elementId: el.endBinding.elementId,
            rx: round1(el.endBinding.rx),
            ry: round1(el.endBinding.ry),
          }
        : null,
    };
  }
  return {
    ...el,
    x: round1(el.x),
    y: round1(el.y),
    width: round1(el.width),
    height: round1(el.height),
  };
}

function compactStep(step: GuidedStep): GuidedStep {
  return {
    id: step.id,
    title: step.title,
    caption: step.caption,
    focus: {
      x: round1(step.focus.x),
      y: round1(step.focus.y),
      width: round1(step.focus.width),
      height: round1(step.focus.height),
    },
  };
}

export function buildPortableSnapshot(
  elements: WhiteboardElement[],
  steps: GuidedStep[],
  includeTimestamp = false,
  canvasBackground: CanvasBackground = "paper"
): PortableBoardSnapshot {
  const snapshot: PortableBoardSnapshot = {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    canvasBackground,
    elements: elements.map(compactElement),
    steps: steps.map(compactStep),
  };
  if (includeTimestamp) {
    snapshot.exportedAt = new Date().toISOString();
  }
  return snapshot;
}

export function encodeSnapshotToFragment(
  elements: WhiteboardElement[],
  steps: GuidedStep[],
  canvasBackground: CanvasBackground = "paper"
): ShareLinkResult {
  const snapshot = buildPortableSnapshot(elements, steps, false, canvasBackground);
  const json = JSON.stringify(snapshot);
  const compressed = compressToEncodedURIComponent(json);
  const fragment = `#${HASH_PARAM_PREFIX}${ENCODED_VERSION_PREFIX}${compressed}`;
  return {
    withinLimit: fragment.length <= MAX_SHARE_LINK_CHARS,
    fragment,
    length: fragment.length,
    maxChars: MAX_SHARE_LINK_CHARS,
  };
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isCanvasBackground(v: unknown): v is CanvasBackground {
  return v === "paper" || v === "white" || v === "mist" ||
    v === "blueprint" || v === "sand" || v === "rose";
}

function isValidStroke(v: unknown): v is ElementStrokeColor {
  return (
    v === "ink" ||
    v === "cobalt" ||
    v === "emerald" ||
    v === "amber" ||
    v === "coral" ||
    v === "muted"
  );
}

function isValidStrokeStyle(v: unknown): v is ElementStrokeStyle | undefined {
  return v === undefined || v === "solid" || v === "dashed" || v === "dotted";
}

function isValidPoint(v: unknown): v is Point {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return isFiniteNum(p.x) && isFiniteNum(p.y);
}

function isValidRect(v: unknown): v is Rect {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    isFiniteNum(r.x) &&
    isFiniteNum(r.y) &&
    isFiniteNum(r.width) &&
    isFiniteNum(r.height) &&
    r.width > 0 &&
    r.height > 0
  );
}

function isValidBinding(v: unknown): v is ArrowBinding | null | undefined {
  if (v === null || v === undefined) return true;
  if (typeof v !== "object") return false;
  const b = v as Record<string, unknown>;
  return (
    typeof b.elementId === "string" &&
    b.elementId.length > 0 &&
    isFiniteNum(b.rx) &&
    isFiniteNum(b.ry)
  );
}

function isValidFill(v: unknown): v is ElementFillColor | undefined {
  return (
    v === undefined ||
    v === "sheet" ||
    v === "paper" ||
    v === "cobalt-tint" ||
    v === "emerald-tint" ||
    v === "amber-tint" ||
    v === "coral-tint" ||
    v === "none"
  );
}

export function validateSnapshot(raw: unknown): SnapshotDecodeResult {
  if (!raw || typeof raw !== "object") {
    return {
      ok: false,
      reason: "malformed",
      message: "This snapshot does not contain valid System Sketch board data.",
    };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.format !== undefined && obj.format !== SNAPSHOT_FORMAT) {
    return {
      ok: false,
      reason: "unsupported",
      message:
        "This file or link is not a supported System Sketch snapshot format.",
    };
  }

  if (typeof obj.version !== "number") {
    return {
      ok: false,
      reason: "malformed",
      message: "Snapshot version information is missing or invalid.",
    };
  }
  if (obj.version !== SNAPSHOT_VERSION) {
    return {
      ok: false,
      reason: "unsupported",
      message: `Snapshot format v${obj.version} is not supported by this version of System Sketch.`,
    };
  }

  if (!Array.isArray(obj.elements) || !Array.isArray(obj.steps)) {
    return {
      ok: false,
      reason: "malformed",
      message: "Snapshot is missing its board elements or walkthrough steps.",
    };
  }

  if (obj.elements.length > MAX_ELEMENTS || obj.steps.length > MAX_STEPS) {
    return {
      ok: false,
      reason: "oversized",
      message:
        "This snapshot exceeds the maximum safe board size for browser viewing.",
    };
  }

  let totalPoints = 0;
  const validatedElements: WhiteboardElement[] = [];

  for (const item of obj.elements) {
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        reason: "malformed",
        message: "One or more board objects in this snapshot are corrupted.",
      };
    }

    const e = item as Record<string, unknown>;
    if (
      typeof e.id !== "string" ||
      e.id.length === 0 ||
      !isValidStroke(e.stroke)
    ) {
      return {
        ok: false,
        reason: "malformed",
        message: "A board object is missing its identifier or stroke style.",
      };
    }

    if (e.type === "rectangle" || e.type === "diamond") {
      if (
        !isFiniteNum(e.x) ||
        !isFiniteNum(e.y) ||
        !isFiniteNum(e.width) ||
        !isFiniteNum(e.height) ||
        !isValidFill(e.fill) ||
        !isValidStrokeStyle(e.strokeStyle) ||
        (e.label !== undefined && typeof e.label !== "string") ||
        (e.dashed !== undefined && typeof e.dashed !== "boolean")
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "A shape object in this snapshot is invalid.",
        };
      }
      validatedElements.push({
        id: e.id,
        type: e.type,
        x: e.x,
        y: e.y,
        width: Math.max(e.width, 1),
        height: Math.max(e.height, 1),
        label: e.label,
        fill: e.fill,
        dashed: e.dashed,
        stroke: e.stroke,
        strokeWidth: isFiniteNum(e.strokeWidth) ? e.strokeWidth : undefined,
        strokeStyle: e.strokeStyle,
        opacity: isFiniteNum(e.opacity) ? e.opacity : undefined,
        roughness: e.roughness === 0 || e.roughness === 1 ? e.roughness : undefined,
        edgeStyle:
          e.edgeStyle === "sharp" || e.edgeStyle === "rounded"
            ? e.edgeStyle
            : undefined,
        groupId: typeof e.groupId === "string" ? e.groupId : undefined,
      });
    } else if (e.type === "ellipse") {
      if (
        !isFiniteNum(e.x) ||
        !isFiniteNum(e.y) ||
        !isFiniteNum(e.width) ||
        !isFiniteNum(e.height) ||
        !isValidFill(e.fill) ||
        (e.label !== undefined && typeof e.label !== "string")
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "An ellipse object in this snapshot is invalid.",
        };
      }
      validatedElements.push({
        id: e.id,
        type: "ellipse",
        x: e.x,
        y: e.y,
        width: Math.max(e.width, 1),
        height: Math.max(e.height, 1),
        label: e.label,
        fill: e.fill,
        stroke: e.stroke,
      });
    } else if (e.type === "text") {
      const variant = e.variant;
      if (
        !isFiniteNum(e.x) ||
        !isFiniteNum(e.y) ||
        !isFiniteNum(e.width) ||
        !isFiniteNum(e.height) ||
        typeof e.text !== "string" ||
        (e.fontSize !== undefined && !isFiniteNum(e.fontSize)) ||
        (variant !== undefined &&
          variant !== "sans" &&
          variant !== "mono" &&
          variant !== "note")
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "A text object in this snapshot is invalid.",
        };
      }
      validatedElements.push({
        id: e.id,
        type: "text",
        x: e.x,
        y: e.y,
        width: Math.max(e.width, 1),
        height: Math.max(e.height, 1),
        text: e.text,
        fontSize: e.fontSize,
        variant,
        stroke: e.stroke,
      });
    } else if (e.type === "arrow") {
      if (
        !isValidPoint(e.start) ||
        !isValidPoint(e.end) ||
        !isValidBinding(e.startBinding) ||
        !isValidBinding(e.endBinding) ||
        (e.label !== undefined && typeof e.label !== "string")
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "An arrow connector in this snapshot is invalid.",
        };
      }
      validatedElements.push({
        id: e.id,
        type: "arrow",
        start: e.start,
        end: e.end,
        startBinding: e.startBinding ?? null,
        endBinding: e.endBinding ?? null,
        label: e.label,
        dashed: typeof e.dashed === "boolean" ? e.dashed : undefined,
        noArrowhead:
          typeof e.noArrowhead === "boolean" ? e.noArrowhead : undefined,
        strokeStyle: isValidStrokeStyle(e.strokeStyle)
          ? e.strokeStyle
          : undefined,
        strokeWidth: isFiniteNum(e.strokeWidth) ? e.strokeWidth : undefined,
        opacity: isFiniteNum(e.opacity) ? e.opacity : undefined,
        roughness: e.roughness === 0 || e.roughness === 1 ? e.roughness : undefined,
        routing:
          e.routing === "straight" ||
          e.routing === "elbow" ||
          e.routing === "curved"
            ? e.routing
            : undefined,
        groupId: typeof e.groupId === "string" ? e.groupId : undefined,
        stroke: e.stroke,
      });
    } else if (e.type === "frame") {
      if (
        !isFiniteNum(e.x) ||
        !isFiniteNum(e.y) ||
        !isFiniteNum(e.width) ||
        !isFiniteNum(e.height) ||
        typeof e.name !== "string" ||
        !isValidFill(e.fill)
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "A frame element in this snapshot is invalid.",
        };
      }
      validatedElements.push({
        id: e.id,
        type: "frame",
        x: e.x,
        y: e.y,
        width: Math.max(e.width, 40),
        height: Math.max(e.height, 40),
        name: e.name,
        fill: e.fill,
        strokeWidth: isFiniteNum(e.strokeWidth) ? e.strokeWidth : undefined,
        strokeStyle: isValidStrokeStyle(e.strokeStyle)
          ? e.strokeStyle
          : undefined,
        opacity: isFiniteNum(e.opacity) ? e.opacity : undefined,
        roughness: e.roughness === 0 || e.roughness === 1 ? e.roughness : undefined,
        groupId: typeof e.groupId === "string" ? e.groupId : undefined,
        stroke: e.stroke,
      });
    } else if (e.type === "image") {
      if (
        !isFiniteNum(e.x) ||
        !isFiniteNum(e.y) ||
        !isFiniteNum(e.width) ||
        !isFiniteNum(e.height) ||
        typeof e.src !== "string" ||
        !e.src.startsWith("data:image/")
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "An image element in this snapshot is invalid.",
        };
      }
      validatedElements.push({
        id: e.id,
        type: "image",
        x: e.x,
        y: e.y,
        width: Math.max(e.width, 16),
        height: Math.max(e.height, 16),
        src: e.src,
        alt: typeof e.alt === "string" ? e.alt : undefined,
        opacity: isFiniteNum(e.opacity) ? e.opacity : undefined,
        groupId: typeof e.groupId === "string" ? e.groupId : undefined,
        stroke: e.stroke,
      });
    } else if (e.type === "freehand") {
      if (
        !Array.isArray(e.points) ||
        e.points.length === 0 ||
        (e.strokeWidth !== undefined && !isFiniteNum(e.strokeWidth))
      ) {
        return {
          ok: false,
          reason: "malformed",
          message: "A freehand stroke in this snapshot is invalid.",
        };
      }
      totalPoints += e.points.length;
      if (totalPoints > MAX_TOTAL_POINTS) {
        return {
          ok: false,
          reason: "oversized",
          message:
            "This snapshot contains too many freehand stroke points to load safely.",
        };
      }
      const pts: Point[] = [];
      for (const p of e.points) {
        if (!isValidPoint(p)) {
          return {
            ok: false,
            reason: "malformed",
            message: "A freehand stroke contains invalid coordinates.",
          };
        }
        pts.push({ x: p.x, y: p.y });
      }
      validatedElements.push({
        id: e.id,
        type: "freehand",
        points: pts,
        strokeWidth: e.strokeWidth,
        stroke: e.stroke,
      });
    } else {
      return {
        ok: false,
        reason: "unsupported",
        message: `Unsupported board object type "${String(e.type)}" in this snapshot.`,
      };
    }
  }

  const validatedSteps: GuidedStep[] = [];
  for (const step of obj.steps) {
    if (!step || typeof step !== "object") {
      return {
        ok: false,
        reason: "malformed",
        message: "A walkthrough step in this snapshot is invalid.",
      };
    }
    const s = step as Record<string, unknown>;
    if (
      typeof s.id !== "string" ||
      s.id.length === 0 ||
      typeof s.title !== "string" ||
      typeof s.caption !== "string" ||
      !isValidRect(s.focus)
    ) {
      return {
        ok: false,
        reason: "malformed",
        message: "A walkthrough step is missing its title or focus area.",
      };
    }
    validatedSteps.push({
      id: s.id,
      title: s.title,
      caption: s.caption,
      focus: s.focus,
      failureScenarioId:
        s.failureScenarioId === "redis-outage" ||
        s.failureScenarioId === "duplicate-webhook" ||
        s.failureScenarioId === "hot-partition"
          ? s.failureScenarioId
          : undefined,
    });
  }

  return {
    ok: true,
    snapshot: {
      format: SNAPSHOT_FORMAT,
      version: SNAPSHOT_VERSION,
      canvasBackground: isCanvasBackground(obj.canvasBackground)
        ? obj.canvasBackground
        : "paper",
      elements: validatedElements,
      steps: validatedSteps,
      exportedAt:
        typeof obj.exportedAt === "string" ? obj.exportedAt : undefined,
    },
  };
}

export function decodeSnapshotFromHash(hash: string): SnapshotDecodeResult {
  const cleaned = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!cleaned.trim()) {
    return {
      ok: false,
      reason: "missing",
      message:
        "No board snapshot was found in this link. Open a .systemsketch file or return to the editor.",
    };
  }

  if (cleaned.length > MAX_DECODE_FRAGMENT_CHARS) {
    return {
      ok: false,
      reason: "oversized",
      message:
        "This link snapshot is too large to decode safely. Ask the author to share a .systemsketch file instead.",
    };
  }

  const parts = cleaned.split("&");
  const sPart = parts.find((p) => p.startsWith(HASH_PARAM_PREFIX));
  if (!sPart) {
    return {
      ok: false,
      reason: "missing",
      message:
        "This link does not contain a System Sketch snapshot payload.",
    };
  }

  const payload = sPart.slice(HASH_PARAM_PREFIX.length);
  if (!payload) {
    return {
      ok: false,
      reason: "missing",
      message: "The snapshot payload in this link is empty.",
    };
  }

  const dotIndex = payload.indexOf(".");
  if (dotIndex <= 0) {
    return {
      ok: false,
      reason: "malformed",
      message: "This snapshot link appears incomplete or malformed.",
    };
  }

  const versionTag = payload.slice(0, dotIndex + 1);
  if (versionTag !== ENCODED_VERSION_PREFIX) {
    return {
      ok: false,
      reason: "unsupported",
      message: `This link uses an unsupported snapshot version (${versionTag.replace(".", "")}).`,
    };
  }

  const compressed = payload.slice(dotIndex + 1);
  const decompressed = decompressFromEncodedURIComponent(compressed);
  if (!decompressed) {
    return {
      ok: false,
      reason: "malformed",
      message:
        "Could not decode this snapshot link. It may have been truncated when copied.",
    };
  }

  try {
    const parsed: unknown = JSON.parse(decompressed);
    return validateSnapshot(parsed);
  } catch {
    return {
      ok: false,
      reason: "malformed",
      message:
        "This snapshot link could not be parsed. It may be corrupted or truncated.",
    };
  }
}

export function serializeSnapshotFile(
  elements: WhiteboardElement[],
  steps: GuidedStep[],
  canvasBackground: CanvasBackground = "paper"
): string {
  const snapshot = buildPortableSnapshot(elements, steps, true, canvasBackground);
  return JSON.stringify(snapshot, null, 2);
}

export function parseSnapshotFile(rawText: string): SnapshotDecodeResult {
  if (!rawText.trim()) {
    return {
      ok: false,
      reason: "missing",
      message: "The selected file is empty.",
    };
  }
  if (rawText.length > MAX_FILE_BYTES) {
    return {
      ok: false,
      reason: "oversized",
      message: "The selected .systemsketch file exceeds the 5 MB browser limit.",
    };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    return validateSnapshot(parsed);
  } catch {
    return {
      ok: false,
      reason: "malformed",
      message:
        "Could not read this file. Make sure it is a valid .systemsketch export.",
    };
  }
}

export function downloadBoardFile(
  elements: WhiteboardElement[],
  steps: GuidedStep[],
  filename = "system-sketch-board.systemsketch",
  canvasBackground: CanvasBackground = "paper"
): void {
  const json = serializeSnapshotFile(elements, steps, canvasBackground);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
