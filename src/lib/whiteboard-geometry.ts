import type {
  ArrowElement,
  Camera,
  DiamondElement,
  EllipseElement,
  FrameElement,
  Point,
  Rect,
  RectangleElement,
  WhiteboardElement,
} from "@/types/whiteboard";

export interface SnapGuide {
  orientation: "vertical" | "horizontal";
  pos: number;
  start: number;
  end: number;
}

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isShapeElement(
  el: WhiteboardElement
): el is RectangleElement | DiamondElement | EllipseElement {
  return (
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "ellipse"
  );
}

export function getElementBounds(
  el: WhiteboardElement,
  allElements?: WhiteboardElement[]
): Rect {
  if (
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "ellipse" ||
    el.type === "text" ||
    el.type === "image" ||
    el.type === "frame"
  ) {
    return {
      x: el.x,
      y: el.y,
      width: Math.max(el.width, 1),
      height: Math.max(el.height, 1),
    };
  }

  if (el.type === "freehand") {
    if (el.points.length === 0) {
      return { x: 0, y: 0, width: 1, height: 1 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return {
      x: minX,
      y: minY,
      width: Math.max(maxX - minX, 8),
      height: Math.max(maxY - minY, 8),
    };
  }

  const { start, end } = resolveArrowEndpoints(el, allElements ?? []);
  const minX = Math.min(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxX = Math.max(start.x, end.x);
  const maxY = Math.max(start.y, end.y);
  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 12),
    height: Math.max(maxY - minY, 12),
  };
}

export function getSelectionBounds(
  elements: WhiteboardElement[],
  allElements?: WhiteboardElement[]
): Rect | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const b = getElementBounds(el, allElements ?? elements);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 24),
    height: Math.max(maxY - minY, 24),
  };
}

function getShapeBoundaryPoint(
  shape: RectangleElement | DiamondElement | EllipseElement,
  toward: Point,
  pad = 4
): Point {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;

  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: shape.x + shape.width + pad, y: cy };
  }

  const hw = shape.width / 2 + pad;
  const hh = shape.height / 2 + pad;

  if (shape.type === "ellipse") {
    const angle = Math.atan2(dy, dx);
    return {
      x: cx + Math.cos(angle) * hw,
      y: cy + Math.sin(angle) * hh,
    };
  }

  if (shape.type === "diamond") {
    const denom = Math.abs(dx) / hw + Math.abs(dy) / hh;
    const scale = denom > 0 ? 1 / denom : 1;
    return {
      x: cx + dx * scale,
      y: cy + dy * scale,
    };
  }

  const scaleX = dx !== 0 ? hw / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? hh / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY);

  return {
    x: cx + dx * scale,
    y: cy + dy * scale,
  };
}

export function resolveArrowEndpoints(
  arrow: ArrowElement,
  elements: WhiteboardElement[]
): { start: Point; end: Point } {
  const startShape = arrow.startBinding
    ? elements.find(
        (e): e is RectangleElement | DiamondElement | EllipseElement =>
          e.id === arrow.startBinding?.elementId && isShapeElement(e)
      )
    : undefined;

  const endShape = arrow.endBinding
    ? elements.find(
        (e): e is RectangleElement | DiamondElement | EllipseElement =>
          e.id === arrow.endBinding?.elementId && isShapeElement(e)
      )
    : undefined;

  const startRef = startShape
    ? {
        x: startShape.x + startShape.width / 2,
        y: startShape.y + startShape.height / 2,
      }
    : arrow.start;

  const endRef = endShape
    ? {
        x: endShape.x + endShape.width / 2,
        y: endShape.y + endShape.height / 2,
      }
    : arrow.end;

  const start = startShape
    ? getShapeBoundaryPoint(startShape, endRef, 3)
    : arrow.start;

  const end = endShape
    ? getShapeBoundaryPoint(endShape, startRef, 5)
    : arrow.end;

  return { start, end };
}

export function findShapeAtPoint(
  point: Point,
  elements: WhiteboardElement[],
  margin = 14,
  excludeId?: string
): (RectangleElement | DiamondElement | EllipseElement) | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (!isShapeElement(el) || el.id === excludeId) continue;
    if (
      point.x >= el.x - margin &&
      point.x <= el.x + el.width + margin &&
      point.y >= el.y - margin &&
      point.y <= el.y + el.height + margin
    ) {
      return el;
    }
  }
  return null;
}

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function computeArrowPath(
  arrow: ArrowElement,
  start: Point,
  end: Point
): { d: string; labelPos: Point; hitSegments: [Point, Point][] } {
  const routing = arrow.routing ?? "straight";

  if (routing === "elbow") {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const horizontalFirst = Math.abs(dx) >= Math.abs(dy);
    const p1: Point = horizontalFirst
      ? { x: start.x + dx / 2, y: start.y }
      : { x: start.x, y: start.y + dy / 2 };
    const p2: Point = horizontalFirst
      ? { x: start.x + dx / 2, y: end.y }
      : { x: end.x, y: start.y + dy / 2 };
    const d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    const labelPos: Point = {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2,
    };
    return {
      d,
      labelPos,
      hitSegments: [
        [start, p1],
        [p1, p2],
        [p2, end],
      ],
    };
  }

  if (routing === "curved") {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(64, dist * 0.22);
    const nx = -dy / dist;
    const ny = dx / dist;
    const cx = (start.x + end.x) / 2 + nx * bend;
    const cy = (start.y + end.y) / 2 + ny * bend;
    const d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    const evalQ = (t: number): Point => ({
      x: (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * cx + t * t * end.x,
      y: (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * cy + t * t * end.y,
    });
    const samples = [0, 0.25, 0.5, 0.75, 1].map(evalQ);
    const hitSegments: [Point, Point][] = [];
    for (let i = 0; i < samples.length - 1; i += 1) {
      hitSegments.push([samples[i], samples[i + 1]]);
    }
    return {
      d,
      labelPos: samples[2],
      hitSegments,
    };
  }

  return {
    d: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
    labelPos: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
    hitSegments: [[start, end]],
  };
}

export function getElementsInsideFrame(
  frame: FrameElement,
  elements: WhiteboardElement[]
): Set<string> {
  const inside = new Set<string>();
  for (const el of elements) {
    if (el.id === frame.id || el.type === "frame") continue;
    const b = getElementBounds(el, elements);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (
      cx >= frame.x &&
      cx <= frame.x + frame.width &&
      cy >= frame.y &&
      cy <= frame.y + frame.height
    ) {
      inside.add(el.id);
    }
  }
  return inside;
}

export function computeSnapGuides(
  movingIds: Set<string>,
  movingBounds: Rect,
  allElements: WhiteboardElement[],
  threshold = 6
): { dx: number; dy: number; guides: SnapGuide[] } {
  const others = allElements
    .filter((el) => !movingIds.has(el.id) && el.type !== "freehand")
    .map((el) => getElementBounds(el, allElements));

  if (others.length === 0) return { dx: 0, dy: 0, guides: [] };

  const mX = [
    movingBounds.x,
    movingBounds.x + movingBounds.width / 2,
    movingBounds.x + movingBounds.width,
  ];
  const mY = [
    movingBounds.y,
    movingBounds.y + movingBounds.height / 2,
    movingBounds.y + movingBounds.height,
  ];

  let bestDx = 0;
  let bestDistX = threshold + 1;
  let guideX: SnapGuide | null = null;

  let bestDy = 0;
  let bestDistY = threshold + 1;
  let guideY: SnapGuide | null = null;

  for (const ob of others) {
    const oX = [ob.x, ob.x + ob.width / 2, ob.x + ob.width];
    for (const mx of mX) {
      for (const ox of oX) {
        const diff = ox - mx;
        const dist = Math.abs(diff);
        if (dist < bestDistX) {
          bestDistX = dist;
          bestDx = diff;
          guideX = {
            orientation: "vertical",
            pos: ox,
            start: Math.min(movingBounds.y, ob.y) - 18,
            end: Math.max(movingBounds.y + movingBounds.height, ob.y + ob.height) + 18,
          };
        }
      }
    }

    const oY = [ob.y, ob.y + ob.height / 2, ob.y + ob.height];
    for (const my of mY) {
      for (const oy of oY) {
        const diff = oy - my;
        const dist = Math.abs(diff);
        if (dist < bestDistY) {
          bestDistY = dist;
          bestDy = diff;
          guideY = {
            orientation: "horizontal",
            pos: oy,
            start: Math.min(movingBounds.x, ob.x) - 18,
            end: Math.max(movingBounds.x + movingBounds.width, ob.x + ob.width) + 18,
          };
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (guideX && bestDistX <= threshold) guides.push(guideX);
  else bestDx = 0;
  if (guideY && bestDistY <= threshold) guides.push(guideY);
  else bestDy = 0;

  return { dx: bestDx, dy: bestDy, guides };
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number, step: number): number {
  const x = Math.sin(seed * 0.0001 + step * 12.9898) * 43758.5453;
  return x - Math.floor(x) - 0.5;
}

export function buildSketchySegment(
  a: Point,
  b: Point,
  seedId: string,
  offsetIdx = 0
): string {
  const seed = hashSeed(seedId) + offsetIdx * 31;
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const amp = Math.min(2.6, Math.max(0.8, dist * 0.012));
  const j1 = seededRand(seed, 1) * amp;
  const j2 = seededRand(seed, 2) * amp;
  const j3 = seededRand(seed, 3) * amp;
  const j4 = seededRand(seed, 4) * amp;
  const midX = (a.x + b.x) / 2 + seededRand(seed, 5) * amp * 1.4;
  const midY = (a.y + b.y) / 2 + seededRand(seed, 6) * amp * 1.4;
  return `M ${(a.x + j1).toFixed(1)} ${(a.y + j2).toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)}, ${(b.x + j3).toFixed(1)} ${(b.y + j4).toFixed(1)}`;
}

export function buildSketchyRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  seedId: string
): string {
  const tl = { x, y };
  const tr = { x: x + w, y };
  const br = { x: x + w, y: y + h };
  const bl = { x, y: y + h };
  return [
    buildSketchySegment(tl, tr, seedId, 1),
    buildSketchySegment(tr, br, seedId, 2),
    buildSketchySegment(br, bl, seedId, 3),
    buildSketchySegment(bl, tl, seedId, 4),
    buildSketchySegment(tl, tr, seedId, 11),
    buildSketchySegment(tr, br, seedId, 12),
    buildSketchySegment(br, bl, seedId, 13),
    buildSketchySegment(bl, tl, seedId, 14),
  ].join(" ");
}

export function buildSketchyDiamondPath(
  x: number,
  y: number,
  w: number,
  h: number,
  seedId: string
): string {
  const top = { x: x + w / 2, y };
  const right = { x: x + w, y: y + h / 2 };
  const bottom = { x: x + w / 2, y: y + h };
  const left = { x, y: y + h / 2 };
  return [
    buildSketchySegment(top, right, seedId, 1),
    buildSketchySegment(right, bottom, seedId, 2),
    buildSketchySegment(bottom, left, seedId, 3),
    buildSketchySegment(left, top, seedId, 4),
    buildSketchySegment(top, right, seedId, 11),
    buildSketchySegment(right, bottom, seedId, 12),
  ].join(" ");
}

export function buildSketchyEllipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seedId: string
): string {
  const seed = hashSeed(seedId);
  const steps = 20;
  const pts: Point[] = [];
  for (let i = 0; i <= steps + 2; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble = 1 + seededRand(seed, i + 1) * 0.045;
    pts.push({
      x: cx + Math.cos(angle) * rx * wobble,
      y: cy + Math.sin(angle) * ry * wobble,
    });
  }
  return pointsToSmoothPath(pts);
}

export function hitTestElement(
  point: Point,
  elements: WhiteboardElement[],
  zoom: number
): WhiteboardElement | null {
  const hitPad = 8 / Math.max(zoom, 0.35);

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type === "frame") continue;
    if (el.type === "arrow") {
      const { start, end } = resolveArrowEndpoints(el, elements);
      const { hitSegments } = computeArrowPath(el, start, end);
      for (const [a, b] of hitSegments) {
        if (pointToSegmentDistance(point, a, b) <= hitPad + 4) {
          return el;
        }
      }
      continue;
    }

    if (el.type === "freehand") {
      for (let j = 1; j < el.points.length; j++) {
        if (
          pointToSegmentDistance(point, el.points[j - 1], el.points[j]) <=
          hitPad + 4
        ) {
          return el;
        }
      }
      continue;
    }

    const b = getElementBounds(el);
    if (
      point.x >= b.x - hitPad &&
      point.x <= b.x + b.width + hitPad &&
      point.y >= b.y - hitPad &&
      point.y <= b.y + b.height + hitPad
    ) {
      return el;
    }
  }

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type !== "frame") continue;
    const inHeader =
      point.x >= el.x - hitPad &&
      point.x <= el.x + Math.min(el.width, 240) + hitPad &&
      point.y >= el.y - 26 - hitPad &&
      point.y <= el.y + hitPad;
    const inBody =
      point.x >= el.x - hitPad &&
      point.x <= el.x + el.width + hitPad &&
      point.y >= el.y - hitPad &&
      point.y <= el.y + el.height + hitPad;
    if (inHeader || inBody) {
      return el;
    }
  }
  return null;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function pointsToSmoothPath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} l 0.1 0.1`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function computeCameraForRect(
  rect: Rect,
  viewportWidth: number,
  viewportHeight: number,
  padding = 56,
  maxZoom = 1.65,
  minZoom = 0.25
): Camera {
  const safeW = Math.max(viewportWidth - padding * 2, 80);
  const safeH = Math.max(viewportHeight - padding * 2, 80);

  const zoom = Math.min(
    maxZoom,
    Math.max(
      minZoom,
      Math.min(safeW / Math.max(rect.width, 40), safeH / Math.max(rect.height, 40))
    )
  );

  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;

  return {
    x: viewportWidth / 2 - centerX * zoom,
    y: viewportHeight / 2 - centerY * zoom,
    zoom,
  };
}

export function normalizeRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}
