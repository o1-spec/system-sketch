import { MarkerType } from "@xyflow/react";
import type {
  ComponentKind,
  ComponentPaletteItem,
  DiagramSnapshot,
  SketchEdge,
  SketchNode,
} from "@/types/editor";

export const COMPONENT_PALETTE: ComponentPaletteItem[] = [
  {
    kind: "client",
    label: "Client",
    defaultName: "Client App",
    roleTag: "CLIENT",
  },
  {
    kind: "api-service",
    label: "API Service",
    defaultName: "API Service",
    roleTag: "API SERVICE",
  },
  {
    kind: "database",
    label: "Database",
    defaultName: "Database",
    roleTag: "DATABASE",
  },
  {
    kind: "queue",
    label: "Queue",
    defaultName: "Message Queue",
    roleTag: "QUEUE",
  },
  {
    kind: "worker",
    label: "Worker",
    defaultName: "Background Worker",
    roleTag: "WORKER",
  },
  {
    kind: "external-service",
    label: "External Service",
    defaultName: "External Service",
    roleTag: "EXTERNAL",
  },
];

export const PALETTE_BY_KIND: Record<ComponentKind, ComponentPaletteItem> =
  COMPONENT_PALETTE.reduce(
    (acc, item) => {
      acc[item.kind] = item;
      return acc;
    },
    {} as Record<ComponentKind, ComponentPaletteItem>
  );

function randomShortId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export function createStableNodeId(kind: ComponentKind): string {
  return `node-${kind}-${randomShortId()}`;
}

export function createStableEdgeId(): string {
  return `edge-${randomShortId()}`;
}

export function createEdgeMarker(selected = false) {
  return {
    type: MarkerType.ArrowClosed,
    width: 15,
    height: 15,
    color: selected ? "#1b4dff" : "#6b655a",
  };
}

/**
 * Editable version of the Payment Integration Service diagram featured on the landing page.
 * Preserves stable node and edge IDs so future walkthrough recording can reference them directly.
 */
export function createPaymentExampleSnapshot(): DiagramSnapshot {
  const nodes: SketchNode[] = [
    {
      id: "customer-app",
      type: "sketchNode",
      position: { x: 60, y: 180 },
      data: {
        label: "Customer App",
        kind: "client",
      },
    },
    {
      id: "payment-service",
      type: "sketchNode",
      position: { x: 384, y: 180 },
      data: {
        label: "Payment Service",
        kind: "api-service",
      },
    },
    {
      id: "payment-provider",
      type: "sketchNode",
      position: { x: 720, y: 48 },
      data: {
        label: "Payment Provider",
        kind: "external-service",
      },
    },
    {
      id: "payment-db",
      type: "sketchNode",
      position: { x: 384, y: 360 },
      data: {
        label: "Payment DB",
        kind: "database",
      },
    },
    {
      id: "order-service",
      type: "sketchNode",
      position: { x: 720, y: 312 },
      data: {
        label: "Order Service",
        kind: "api-service",
      },
    },
  ];

  const edges: SketchEdge[] = [
    {
      id: "app-to-payment",
      type: "sketchEdge",
      source: "customer-app",
      target: "payment-service",
      sourceHandle: "right",
      targetHandle: "left",
      markerEnd: createEdgeMarker(false),
      data: {
        label: "Create checkout",
        parallelOffset: -18,
      },
    },
    {
      id: "payment-to-app",
      type: "sketchEdge",
      source: "payment-service",
      target: "customer-app",
      sourceHandle: "left",
      targetHandle: "right",
      markerEnd: createEdgeMarker(false),
      data: {
        label: "Return checkout URL",
        parallelOffset: 18,
      },
    },
    {
      id: "payment-to-db",
      type: "sketchEdge",
      source: "payment-service",
      target: "payment-db",
      sourceHandle: "bottom",
      targetHandle: "top",
      markerEnd: createEdgeMarker(false),
      data: {
        label: "Save payment attempt",
      },
    },
    {
      id: "payment-to-provider",
      type: "sketchEdge",
      source: "payment-service",
      target: "payment-provider",
      sourceHandle: "right",
      targetHandle: "left",
      markerEnd: createEdgeMarker(false),
      data: {
        label: "Request checkout URL",
        parallelOffset: -18,
      },
    },
    {
      id: "provider-to-payment",
      type: "sketchEdge",
      source: "payment-provider",
      target: "payment-service",
      sourceHandle: "left",
      targetHandle: "right",
      markerEnd: createEdgeMarker(false),
      data: {
        label: "Send webhook",
        parallelOffset: 18,
      },
    },
    {
      id: "payment-to-order",
      type: "sketchEdge",
      source: "payment-service",
      target: "order-service",
      sourceHandle: "right",
      targetHandle: "left",
      markerEnd: createEdgeMarker(false),
      data: {
        label: "Mark order paid",
      },
    },
  ];

  return { nodes, edges };
}
