import { createBoard, getBoard, saveBoard } from "@/lib/boards-storage";
import type {
  CurriculumChallenge,
  CurriculumEdge,
  CurriculumNode,
  CurriculumNodeKind,
  CurriculumProgressState,
} from "@/types/curriculum";
import type {
  ArrowElement,
  EllipseElement,
  GuidedStep,
  RectangleElement,
  WhiteboardElement,
} from "@/types/whiteboard";

const NODE_ID_PREFIX = "ss-node-";
const EDGE_ID_PREFIX = "ss-edge-";
const BOUNDARY_ID_PREFIX = "ss-bound-";

function toWbNodeId(nodeId: string): string {
  return nodeId.startsWith(NODE_ID_PREFIX) ? nodeId : `${NODE_ID_PREFIX}${nodeId}`;
}

function fromWbNodeId(wbId: string): string {
  if (wbId.startsWith(NODE_ID_PREFIX)) return wbId.slice(NODE_ID_PREFIX.length);
  if (wbId.startsWith("wb-n-")) return wbId.slice(5);
  return wbId;
}

function toWbEdgeId(edgeId: string): string {
  return edgeId.startsWith(EDGE_ID_PREFIX) ? edgeId : `${EDGE_ID_PREFIX}${edgeId}`;
}

function fromWbEdgeId(wbId: string): string {
  if (wbId.startsWith(EDGE_ID_PREFIX)) return wbId.slice(EDGE_ID_PREFIX.length);
  if (wbId.startsWith("wb-e-")) return wbId.slice(5);
  return wbId;
}

function inferNodeKindFromLabel(
  label: string,
  shapeType: "rectangle" | "ellipse"
): CurriculumNodeKind {
  const lower = label.toLowerCase();
  if (shapeType === "ellipse") return "actor";
  if (lower.includes("db") || lower.includes("database") || lower.includes("store") || lower.includes("ledger")) {
    return "database";
  }
  if (lower.includes("cache") || lower.includes("redis") || lower.includes("cdn")) {
    return "cache";
  }
  if (lower.includes("queue") || lower.includes("log") || lower.includes("kafka") || lower.includes("stream")) {
    return "queue";
  }
  if (lower.includes("worker") || lower.includes("reconcil") || lower.includes("consumer")) {
    return "worker";
  }
  if (lower.includes("gateway") || lower.includes("edge") || lower.includes("limiter")) {
    return "gateway";
  }
  if (lower.includes("external") || lower.includes("provider") || lower.includes("psp")) {
    return "external";
  }
  return "service";
}

function parseLabelAndRole(raw: string | undefined, fallbackRole: string): {
  label: string;
  role: string;
} {
  const text = (raw ?? "").trim();
  if (!text) return { label: "Component", role: fallbackRole };
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const label = lines[0] ?? "Component";
  const second = lines[1];
  if (second && second.startsWith("(") && second.endsWith(")")) {
    return { label, role: second.slice(1, -1) || fallbackRole };
  }
  return { label, role: fallbackRole };
}

function buildGuidedStepsFromTraces(
  challenge: CurriculumChallenge,
  nodes: CurriculumNode[]
): GuidedStep[] {
  const steps: GuidedStep[] = [];
  for (const trace of [challenge.normalTrace, challenge.failureTrace]) {
    for (let i = 0; i < trace.steps.length; i += 1) {
      const s = trace.steps[i];
      const target =
        nodes.find((n) => n.id === s.nodeId) ??
        challenge.referenceNodes.find((n) => n.id === s.nodeId);
      if (!target) continue;
      steps.push({
        id: `ss-step-${trace.id}-${i}`,
        title: `${trace.kind === "failure" ? "[Recovery] " : ""}${s.title}`,
        caption: s.detail,
        focus: {
          x: Math.max(0, target.x - 90),
          y: Math.max(0, target.y - 70),
          width: target.width + 180,
          height: target.height + 140,
        },
      });
    }
  }
  return steps;
}

function nodeToWhiteboardElement(node: CurriculumNode): RectangleElement | EllipseElement {
  const id = toWbNodeId(node.id);
  const label = `${node.label}\n(${node.role})`;
  const stroke = node.external ? "muted" : node.layer === "ops" ? "cobalt" : "ink";
  const fill = node.external
    ? "paper"
    : node.layer === "deepdive"
      ? "cobalt-tint"
      : "sheet";

  if (node.kind === "actor" || node.kind === "client") {
    return {
      id,
      type: "ellipse",
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      label,
      stroke,
      fill,
    };
  }
  return {
    id,
    type: "rectangle",
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    label,
    stroke,
    fill,
  };
}

function edgeToWhiteboardElement(
  edge: CurriculumEdge,
  nodes: CurriculumNode[]
): ArrowElement | null {
  const from = nodes.find((n) => n.id === edge.from);
  const to = nodes.find((n) => n.id === edge.to);
  if (!from || !to) return null;
  return {
    id: toWbEdgeId(edge.id),
    type: "arrow",
    start: { x: from.x + from.width / 2, y: from.y + from.height / 2 },
    end: { x: to.x + to.width / 2, y: to.y + to.height / 2 },
    startBinding: { elementId: toWbNodeId(from.id), rx: 0.5, ry: 0.5 },
    endBinding: { elementId: toWbNodeId(to.id), rx: 0.5, ry: 0.5 },
    label: edge.label,
    stroke: edge.kind === "async" ? "cobalt" : "ink",
  };
}

export interface SyncToBoardResult {
  ok: boolean;
  boardId: string | null;
  syncedAt: string | null;
  error?: string;
}

export function syncCurriculumToLinkedBoard(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): SyncToBoardResult {
  try {
    const existing = state.linkedBoardId ? getBoard(state.linkedBoardId) : null;
    const nodeElements = state.learnerNodes.map(nodeToWhiteboardElement);
    const edgeElements = state.learnerEdges
      .map((e) => edgeToWhiteboardElement(e, state.learnerNodes))
      .filter((el): el is ArrowElement => el !== null);

    if (existing) {
      const preservedAnnotations = existing.elements.filter((el) => {
        if (el.type === "freehand" || el.type === "text") return true;
        if (el.id.startsWith(BOUNDARY_ID_PREFIX) || (el.type === "rectangle" && el.dashed)) {
          return true;
        }
        return false;
      });

      const mergedElements: WhiteboardElement[] = [
        ...preservedAnnotations.filter((el) => el.type === "rectangle" && el.dashed),
        ...nodeElements,
        ...edgeElements,
        ...preservedAnnotations.filter((el) => el.type === "freehand" || el.type === "text"),
      ];

      const customSteps = existing.steps.filter((s) => !s.id.startsWith("ss-step-"));
      const mergedSteps =
        customSteps.length > 0
          ? existing.steps
          : buildGuidedStepsFromTraces(challenge, state.learnerNodes);

      const nowIso = new Date().toISOString();
      saveBoard({
        ...existing,
        elements: mergedElements,
        steps: mergedSteps,
        updatedAt: nowIso,
      });
      const verified = getBoard(existing.id);
      if (!verified) {
        return {
          ok: false,
          boardId: existing.id,
          syncedAt: null,
          error: "Could not save linked whiteboard to browser storage.",
        };
      }
      return {
        ok: true,
        boardId: verified.id,
        syncedAt: verified.updatedAt,
      };
    }

    const boundaryElements: RectangleElement[] = challenge.boundaries
      .filter((b) => !b.deploymentOnly)
      .map((b) => ({
        id: `${BOUNDARY_ID_PREFIX}${b.id}`,
        type: "rectangle",
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        label: b.label,
        stroke: b.tone === "cobalt" ? "cobalt" : "muted",
        fill: b.tone === "cobalt" ? "cobalt-tint" : "paper",
        dashed: true,
      }));

    const created = createBoard({
      title: `${challenge.shortTitle} · Practice Design`,
      elements: [...boundaryElements, ...nodeElements, ...edgeElements],
      steps: buildGuidedStepsFromTraces(challenge, state.learnerNodes),
    });

    return {
      ok: true,
      boardId: created.id,
      syncedAt: created.updatedAt,
    };
  } catch {
    return {
      ok: false,
      boardId: state.linkedBoardId ?? null,
      syncedAt: null,
      error: "Browser storage failed while syncing with Whiteboard.",
    };
  }
}

export interface HydrateFromBoardResult {
  found: boolean;
  changed: boolean;
  nodes: CurriculumNode[];
  edges: CurriculumEdge[];
  annotationCount: number;
  boardUpdatedAt: string | null;
}

export function hydrateCurriculumFromLinkedBoard(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): HydrateFromBoardResult {
  if (!state.linkedBoardId) {
    return {
      found: false,
      changed: false,
      nodes: state.learnerNodes,
      edges: state.learnerEdges,
      annotationCount: 0,
      boardUpdatedAt: null,
    };
  }

  const board = getBoard(state.linkedBoardId);
  if (!board) {
    return {
      found: false,
      changed: false,
      nodes: state.learnerNodes,
      edges: state.learnerEdges,
      annotationCount: 0,
      boardUpdatedAt: null,
    };
  }

  const existingNodeMap = new Map<string, CurriculumNode>();
  for (const n of challenge.referenceNodes) existingNodeMap.set(n.id, n);
  for (const n of state.learnerNodes) existingNodeMap.set(n.id, n);

  const existingEdgeMap = new Map<string, CurriculumEdge>();
  for (const e of challenge.referenceEdges) existingEdgeMap.set(e.id, e);
  for (const e of state.learnerEdges) existingEdgeMap.set(e.id, e);

  const nextNodes: CurriculumNode[] = [];
  const wbToCurrNodeId = new Map<string, string>();
  let annotationCount = 0;

  for (const el of board.elements) {
    if (el.type === "freehand" || el.type === "text") {
      annotationCount += 1;
      continue;
    }
    if (el.type === "rectangle" && (el.dashed || el.id.startsWith(BOUNDARY_ID_PREFIX))) {
      continue;
    }
    if (el.type === "rectangle" || el.type === "ellipse") {
      const currId = fromWbNodeId(el.id);
      wbToCurrNodeId.set(el.id, currId);
      const prev = existingNodeMap.get(currId);
      const parsed = parseLabelAndRole(el.label, prev?.role ?? "CUSTOM");
      const inferredKind =
        prev?.kind ?? inferNodeKindFromLabel(parsed.label, el.type);
      nextNodes.push({
        id: currId,
        label: parsed.label,
        role: parsed.role,
        kind: inferredKind,
        owner: prev?.owner ?? "Custom",
        external: prev?.external ?? inferredKind === "external",
        layer: prev?.layer ?? "baseline",
        x: Math.round(el.x),
        y: Math.round(el.y),
        width: Math.max(96, Math.round(el.width)),
        height: Math.max(52, Math.round(el.height)),
        idempotencyEnabled: prev?.idempotencyEnabled,
      });
    }
  }

  const validNodeIds = new Set(nextNodes.map((n) => n.id));
  const nextEdges: CurriculumEdge[] = [];

  for (const el of board.elements) {
    if (el.type !== "arrow") continue;
    const fromWb = el.startBinding?.elementId;
    const toWb = el.endBinding?.elementId;
    if (!fromWb || !toWb) continue;
    const fromId = wbToCurrNodeId.get(fromWb) ?? fromWbNodeId(fromWb);
    const toId = wbToCurrNodeId.get(toWb) ?? fromWbNodeId(toWb);
    if (!validNodeIds.has(fromId) || !validNodeIds.has(toId) || fromId === toId) {
      continue;
    }
    const edgeId = fromWbEdgeId(el.id);
    const prev = existingEdgeMap.get(edgeId);
    nextEdges.push({
      id: edgeId,
      from: fromId,
      to: toId,
      label: (el.label ?? "").trim() || prev?.label || "call",
      kind: prev?.kind ?? (el.stroke === "cobalt" ? "async" : "sync"),
      layer: prev?.layer ?? "baseline",
    });
  }

  if (nextNodes.length === 0) {
    return {
      found: true,
      changed: false,
      nodes: state.learnerNodes,
      edges: state.learnerEdges,
      annotationCount,
      boardUpdatedAt: board.updatedAt,
    };
  }

  const changed =
    JSON.stringify(nextNodes) !== JSON.stringify(state.learnerNodes) ||
    JSON.stringify(nextEdges) !== JSON.stringify(state.learnerEdges);

  return {
    found: true,
    changed,
    nodes: nextNodes,
    edges: nextEdges,
    annotationCount,
    boardUpdatedAt: board.updatedAt,
  };
}
