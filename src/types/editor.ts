import type { Edge, Node } from "@xyflow/react";

export type ComponentKind =
  | "client"
  | "api-service"
  | "database"
  | "queue"
  | "worker"
  | "external-service";

export interface ComponentPaletteItem {
  kind: ComponentKind;
  label: string;
  defaultName: string;
  roleTag: string;
}

export interface SketchNodeData {
  label: string;
  kind: ComponentKind;
  [key: string]: unknown;
}

export interface SketchEdgeData {
  label: string;
  /** Optional perpendicular offset in px to separate parallel/bidirectional edges */
  parallelOffset?: number;
  [key: string]: unknown;
}

export type SketchNode = Node<SketchNodeData, "sketchNode">;
export type SketchEdge = Edge<SketchEdgeData, "sketchEdge">;

export interface DiagramSnapshot {
  nodes: SketchNode[];
  edges: SketchEdge[];
}

export interface SavedDiagramPayload {
  version: 1;
  nodes: SketchNode[];
  edges: SketchEdge[];
  updatedAt: string;
}
