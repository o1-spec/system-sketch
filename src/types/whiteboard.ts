export type WhiteboardTool =
  | "select"
  | "pan"
  | "rectangle"
  | "ellipse"
  | "text"
  | "arrow"
  | "freehand"
  | "frame";

export type ElementStrokeColor = "ink" | "cobalt" | "muted";

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface ArrowBinding {
  elementId: string;
  /** Normalized point relative to shape bounds (0..1) or center-ray attachment */
  rx: number;
  ry: number;
}

interface BaseElement {
  id: string;
  stroke: ElementStrokeColor;
}

export interface RectangleElement extends BaseElement {
  type: "rectangle";
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  fill?: "sheet" | "paper" | "cobalt-tint" | "none";
  dashed?: boolean;
}

export interface EllipseElement extends BaseElement {
  type: "ellipse";
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  fill?: "sheet" | "paper" | "cobalt-tint" | "none";
}

export interface TextElement extends BaseElement {
  type: "text";
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize?: number;
  variant?: "sans" | "mono" | "note";
}

export interface ArrowElement extends BaseElement {
  type: "arrow";
  start: Point;
  end: Point;
  startBinding?: ArrowBinding | null;
  endBinding?: ArrowBinding | null;
  label?: string;
}

export interface FreehandElement extends BaseElement {
  type: "freehand";
  points: Point[];
  strokeWidth?: number;
}

export type WhiteboardElement =
  | RectangleElement
  | EllipseElement
  | TextElement
  | ArrowElement
  | FreehandElement;

export interface GuidedStep {
  id: string;
  title: string;
  caption: string;
  focus: Rect;
}

export interface WhiteboardDocument {
  version: 1;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  updatedAt: string;
}
