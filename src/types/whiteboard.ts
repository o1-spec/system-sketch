export type WhiteboardTool =
  | "select"
  | "pan"
  | "rectangle"
  | "diamond"
  | "ellipse"
  | "arrow"
  | "line"
  | "freehand"
  | "eraser"
  | "text"
  | "laser"
  | "frame";

export type ElementStrokeColor =
  | "ink"
  | "cobalt"
  | "emerald"
  | "amber"
  | "coral"
  | "muted";

export type ElementFillColor =
  | "sheet"
  | "paper"
  | "cobalt-tint"
  | "emerald-tint"
  | "amber-tint"
  | "coral-tint"
  | "none";

export type ElementStrokeStyle = "solid" | "dashed" | "dotted";

export type ArrowRouting = "straight" | "elbow" | "curved";

export type CanvasBackground = "paper" | "white" | "mist" | "blueprint" | "sand" | "rose";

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
  rx: number;
  ry: number;
}

interface BaseElement {
  id: string;
  stroke: ElementStrokeColor;
  groupId?: string;
  strokeWidth?: number;
  strokeStyle?: ElementStrokeStyle;
  opacity?: number;
  roughness?: 0 | 1;
}

export interface RectangleElement extends BaseElement {
  type: "rectangle";
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  fill?: ElementFillColor;
  dashed?: boolean;
  edgeStyle?: "rounded" | "sharp";
}

export interface DiamondElement extends BaseElement {
  type: "diamond";
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  fill?: ElementFillColor;
  dashed?: boolean;
  edgeStyle?: "rounded" | "sharp";
}

export interface EllipseElement extends BaseElement {
  type: "ellipse";
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  fill?: ElementFillColor;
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
  dashed?: boolean;
  noArrowhead?: boolean;
  routing?: ArrowRouting;
}

export interface FreehandElement extends BaseElement {
  type: "freehand";
  points: Point[];
  strokeWidth?: number;
}

export interface ImageElement extends BaseElement {
  type: "image";
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  alt?: string;
}

export interface FrameElement extends BaseElement {
  type: "frame";
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  fill?: ElementFillColor;
}

export type WhiteboardElement =
  | RectangleElement
  | DiamondElement
  | EllipseElement
  | TextElement
  | ArrowElement
  | FreehandElement
  | ImageElement
  | FrameElement;

export type StepFailureScenarioId =
  | "redis-outage"
  | "duplicate-webhook"
  | "hot-partition"
  | "rate-limit-store-outage"
  | "session-revocation-lag";

export interface GuidedStep {
  id: string;
  title: string;
  caption: string;
  focus: Rect;
  failureScenarioId?: StepFailureScenarioId;
}

export interface WhiteboardDocument {
  version: 1;
  canvasBackground?: CanvasBackground;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
  updatedAt: string;
}
