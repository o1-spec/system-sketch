import type {
  ArrowElement,
  Camera,
  EllipseElement,
  Point,
  Rect,
  RectangleElement,
  WhiteboardElement,
} from "@/types/whiteboard";

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isShapeElement(
  el: WhiteboardElement
): el is RectangleElement | EllipseElement {
  return el.type === "rectangle" || el.type === "ellipse";
}

/** Returns axis-aligned bounding box in world coordinates for any element. */
export function getElementBounds(
  el: WhiteboardElement,
  allElements?: WhiteboardElement[]
): Rect {
  if (el.type === "rectangle" || el.type === "ellipse" || el.type === "text") {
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

  // Arrow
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

/** Computes the union bounding box of a list of elements. */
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

/**
 * Computes the perimeter intersection point on a rectangle or ellipse
 * from its center toward a target point, keeping attached arrows cleanly
 * anchored to the outer edge as shapes move or resize.
 */
function getShapeBoundaryPoint(
  shape: RectangleElement | EllipseElement,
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

  // Rectangle ray intersection
  const scaleX = dx !== 0 ? hw / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? hh / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY);

  return {
    x: cx + dx * scale,
    y: cy + dy * scale,
  };
}

/** Resolves live world start/end points for an arrow, honoring shape bindings. */
export function resolveArrowEndpoints(
  arrow: ArrowElement,
  elements: WhiteboardElement[]
): { start: Point; end: Point } {
  const startShape = arrow.startBinding
    ? elements.find(
        (e): e is RectangleElement | EllipseElement =>
          e.id === arrow.startBinding?.elementId && isShapeElement(e)
      )
    : undefined;

  const endShape = arrow.endBinding
    ? elements.find(
        (e): e is RectangleElement | EllipseElement =>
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

/** Finds a shape containing (or within margin of) a world point for arrow snapping. */
export function findShapeAtPoint(
  point: Point,
  elements: WhiteboardElement[],
  margin = 14,
  excludeId?: string
): (RectangleElement | EllipseElement) | null {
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

/** Distance from point P to line segment AB (used for arrow hit-testing). */
export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Hit-tests all elements from top-most to bottom-most at a world point. */
export function hitTestElement(
  point: Point,
  elements: WhiteboardElement[],
  zoom: number
): WhiteboardElement | null {
  const hitPad = 8 / Math.max(zoom, 0.35);

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.type === "arrow") {
      const { start, end } = resolveArrowEndpoints(el, elements);
      if (pointToSegmentDistance(point, start, end) <= hitPad + 4) {
        return el;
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

/** Converts an array of freehand points into a smooth quadratic SVG path. */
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

/** Computes a camera { x, y, zoom } that frames a target world Rect nicely inside a viewport. */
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
