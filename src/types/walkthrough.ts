export type DiagramNodeKind = "client" | "service" | "external" | "database";

export interface Point {
  x: number;
  y: number;
}

export interface NodeLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiagramNode {
  id: string;
  label: string;
  kind: DiagramNodeKind;
  role: string;
  desktop: NodeLayout;
  mobile: NodeLayout;
}

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  desktopPath: string;
  mobilePath: string;
  desktopLabelPos: Point;
  mobileLabelPos: Point;
}

export interface WalkthroughStep {
  id: string;
  edgeId: string;
  from: string;
  to: string;
  requestLabel: string;
  caption: string;
}

export interface WalkthroughRoute {
  id: string;
  name: string;
  summary: string;
  steps: WalkthroughStep[];
}

export interface SystemDiagram {
  id: string;
  title: string;
  sheetCode: string;
  desktopViewBox: { width: number; height: number };
  mobileViewBox: { width: number; height: number };
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  routes: WalkthroughRoute[];
}
