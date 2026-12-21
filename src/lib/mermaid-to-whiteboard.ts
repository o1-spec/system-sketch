import { createId, getSelectionBounds } from "@/lib/whiteboard-geometry";
import type {
  ArrowElement,
  EllipseElement,
  RectangleElement,
  WhiteboardElement,
} from "@/types/whiteboard";

export interface MermaidImportResult {
  ok: true;
  direction: "TB" | "LR";
  elements: WhiteboardElement[];
  stats: {
    nodes: number;
    edges: number;
    subgraphs: number;
  };
}

export interface MermaidImportError {
  ok: false;
  error: string;
}

export type MermaidParseOutput = MermaidImportResult | MermaidImportError;

interface ParsedNode {
  rawId: string;
  label: string;
  shape: "rect" | "ellipse" | "db" | "decision";
  subgraphId: string | null;
}

interface ParsedEdge {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
}

interface ParsedSubgraph {
  id: string;
  label: string;
  memberIds: string[];
}

const UNSUPPORTED_HEADERS = [
  "sequencediagram",
  "classdiagram",
  "statediagram",
  "erdiagram",
  "gantt",
  "pie",
  "journey",
  "gitgraph",
  "mindmap",
  "timeline",
];

function stripQuotes(text: string): string {
  const t = text.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function parseNodeToken(
  token: string
): { rawId: string; label?: string; shape?: ParsedNode["shape"] } | null {
  const trimmed = token.trim().replace(/;+$/, "").trim();
  if (!trimmed) return null;

  const dbMatch = /^([A-Za-z0-9_-]+)\s*\[\((.+)\)\]$/.exec(trimmed);
  if (dbMatch) {
    return { rawId: dbMatch[1], label: stripQuotes(dbMatch[2]), shape: "db" };
  }

  const circleMatch = /^([A-Za-z0-9_-]+)\s*\(\((.+)\)\)$/.exec(trimmed);
  if (circleMatch) {
    return {
      rawId: circleMatch[1],
      label: stripQuotes(circleMatch[2]),
      shape: "ellipse",
    };
  }

  const stadiumMatch = /^([A-Za-z0-9_-]+)\s*\(\[(.+)\]\)$/.exec(trimmed);
  if (stadiumMatch) {
    return {
      rawId: stadiumMatch[1],
      label: stripQuotes(stadiumMatch[2]),
      shape: "ellipse",
    };
  }

  const roundMatch = /^([A-Za-z0-9_-]+)\s*\((.+)\)$/.exec(trimmed);
  if (roundMatch) {
    return {
      rawId: roundMatch[1],
      label: stripQuotes(roundMatch[2]),
      shape: "ellipse",
    };
  }

  const decMatch = /^([A-Za-z0-9_-]+)\s*\{(.+)\}$/.exec(trimmed);
  if (decMatch) {
    return {
      rawId: decMatch[1],
      label: stripQuotes(decMatch[2]),
      shape: "decision",
    };
  }

  const rectMatch = /^([A-Za-z0-9_-]+)\s*\[(.+)\]$/.exec(trimmed);
  if (rectMatch) {
    return {
      rawId: rectMatch[1],
      label: stripQuotes(rectMatch[2]),
      shape: "rect",
    };
  }

  const bareMatch = /^([A-Za-z0-9_-]+)$/.exec(trimmed);
  if (bareMatch) {
    return { rawId: bareMatch[1] };
  }

  return null;
}

function parseEdgeLine(line: string): {
  left: string;
  right: string;
  label: string;
  dashed: boolean;
} | null {
  const pipeEdge =
    /^(.+?)\s+(-->|-\.->|==>)\s*\|([^|]*)\|\s*(.+)$/.exec(line);
  if (pipeEdge) {
    return {
      left: pipeEdge[1].trim(),
      right: pipeEdge[4].trim(),
      label: stripQuotes(pipeEdge[3]),
      dashed: pipeEdge[2] === "-.->",
    };
  }

  const inlineDashed = /^(.+?)\s+-\.\s*(.+?)\s*\.->\s*(.+)$/.exec(line);
  if (inlineDashed) {
    return {
      left: inlineDashed[1].trim(),
      right: inlineDashed[3].trim(),
      label: stripQuotes(inlineDashed[2]),
      dashed: true,
    };
  }

  const inlineSolid = /^(.+?)\s+--\s*(.+?)\s*-->\s*(.+)$/.exec(line);
  if (inlineSolid) {
    return {
      left: inlineSolid[1].trim(),
      right: inlineSolid[3].trim(),
      label: stripQuotes(inlineSolid[2]),
      dashed: false,
    };
  }

  const plainEdge = /^(.+?)\s+(-->|-\.->|==>)\s+(.+)$/.exec(line);
  if (plainEdge) {
    return {
      left: plainEdge[1].trim(),
      right: plainEdge[3].trim(),
      label: "",
      dashed: plainEdge[2] === "-.->",
    };
  }

  return null;
}

function wrapLabel(label: string, maxChars = 24): string {
  if (label.length <= maxChars) return label;
  const words = label.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.join("\n");
}

export function parseMermaidFlowchart(
  rawInput: string,
  existingElements: WhiteboardElement[] = []
): MermaidParseOutput {
  const cleanedLines = rawInput
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/%%.*$/, "").trim())
    .filter((line) => line.length > 0);

  if (cleanedLines.length === 0) {
    return {
      ok: false,
      error: "Paste a Mermaid flowchart (for example: flowchart LR followed by A -->|label| B).",
    };
  }

  let direction: "TB" | "LR" = "TB";
  let startIdx = 0;

  const firstLower = cleanedLines[0].toLowerCase();
  const unsupported = UNSUPPORTED_HEADERS.find((h) => firstLower.startsWith(h));
  if (unsupported) {
    return {
      ok: false,
      error: `Only Mermaid flowcharts are supported right now ("${cleanedLines[0]}" is not supported yet). Start with "flowchart TB" or "flowchart LR".`,
    };
  }

  const headerMatch = /^(?:flowchart|graph)\s+(TB|TD|BT|LR|RL)\b/i.exec(
    cleanedLines[0]
  );
  if (headerMatch) {
    const dir = headerMatch[1].toUpperCase();
    direction = dir === "LR" || dir === "RL" ? "LR" : "TB";
    startIdx = 1;
  } else if (/^(?:flowchart|graph)\b/i.test(cleanedLines[0])) {
    startIdx = 1;
  }

  const nodes = new Map<string, ParsedNode>();
  const nodeOrder: string[] = [];
  const edges: ParsedEdge[] = [];
  const subgraphs: ParsedSubgraph[] = [];
  const subgraphStack: ParsedSubgraph[] = [];

  function upsertNode(
    rawId: string,
    label?: string,
    shape?: ParsedNode["shape"]
  ) {
    const activeSub =
      subgraphStack.length > 0 ? subgraphStack[subgraphStack.length - 1] : null;
    const existing = nodes.get(rawId);
    if (existing) {
      if (label && existing.label === existing.rawId) existing.label = label;
      if (shape && existing.shape === "rect") existing.shape = shape;
      if (!existing.subgraphId && activeSub) {
        existing.subgraphId = activeSub.id;
        if (!activeSub.memberIds.includes(rawId)) {
          activeSub.memberIds.push(rawId);
        }
      }
      return;
    }
    const created: ParsedNode = {
      rawId,
      label: label ?? rawId,
      shape: shape ?? "rect",
      subgraphId: activeSub ? activeSub.id : null,
    };
    nodes.set(rawId, created);
    nodeOrder.push(rawId);
    if (activeSub && !activeSub.memberIds.includes(rawId)) {
      activeSub.memberIds.push(rawId);
    }
  }

  for (let i = startIdx; i < cleanedLines.length; i += 1) {
    const line = cleanedLines[i];
    if (
      /^classDef\b|^class\b|^style\b|^linkStyle\b|^click\b|^direction\b/i.test(
        line
      )
    ) {
      continue;
    }

    if (/^subgraph\b/i.test(line)) {
      const rest = line.replace(/^subgraph\b/i, "").trim();
      const idLabelMatch = /^([A-Za-z0-9_-]+)\s*\[(.+)\]$/.exec(rest);
      const sg: ParsedSubgraph = {
        id: idLabelMatch ? idLabelMatch[1] : `sg-${subgraphs.length + 1}`,
        label: idLabelMatch
          ? stripQuotes(idLabelMatch[2])
          : stripQuotes(rest) || `Group ${subgraphs.length + 1}`,
        memberIds: [],
      };
      subgraphs.push(sg);
      subgraphStack.push(sg);
      continue;
    }

    if (/^end$/i.test(line)) {
      if (subgraphStack.length === 0) {
        return {
          ok: false,
          error: `Unexpected "end" on line ${i + 1} with no matching subgraph.`,
        };
      }
      subgraphStack.pop();
      continue;
    }

    const parsedEdge = parseEdgeLine(line);
    if (parsedEdge) {
      const leftNode = parseNodeToken(parsedEdge.left);
      const rightNode = parseNodeToken(parsedEdge.right);
      if (!leftNode || !rightNode) {
        return {
          ok: false,
          error: `Could not parse connection on line ${i + 1}: "${line}". Use standard Mermaid syntax like A -->|label| B.`,
        };
      }
      upsertNode(leftNode.rawId, leftNode.label, leftNode.shape);
      upsertNode(rightNode.rawId, rightNode.label, rightNode.shape);
      edges.push({
        from: leftNode.rawId,
        to: rightNode.rawId,
        label: parsedEdge.label,
        dashed: parsedEdge.dashed,
      });
      continue;
    }

    const standalone = parseNodeToken(line);
    if (standalone) {
      upsertNode(standalone.rawId, standalone.label, standalone.shape);
      continue;
    }

    return {
      ok: false,
      error: `Could not understand line ${i + 1}: "${line}". Check for unclosed brackets or unsupported Mermaid syntax.`,
    };
  }

  if (subgraphStack.length > 0) {
    return {
      ok: false,
      error: `Subgraph "${subgraphStack[subgraphStack.length - 1].label}" is missing a closing "end" line.`,
    };
  }

  if (nodeOrder.length === 0) {
    return {
      ok: false,
      error: "No nodes found in Mermaid input. Add at least one node or arrow such as A[API] --> B[Database].",
    };
  }

  const indegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const id of nodeOrder) {
    indegree.set(id, 0);
    outgoing.set(id, []);
  }
  for (const e of edges) {
    if (e.from === e.to) continue;
    outgoing.get(e.from)?.push(e.to);
    indegree.set(e.to, (indegree.get(e.to) ?? 0) + 1);
  }

  const layerMap = new Map<string, number>();
  const queue: string[] = [];
  for (const id of nodeOrder) {
    if ((indegree.get(id) ?? 0) === 0) {
      layerMap.set(id, 0);
      queue.push(id);
    }
  }
  if (queue.length === 0 && nodeOrder.length > 0) {
    layerMap.set(nodeOrder[0], 0);
    queue.push(nodeOrder[0]);
  }

  const visitedCount = new Map<string, number>();
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const currLayer = layerMap.get(curr) ?? 0;
    for (const next of outgoing.get(curr) ?? []) {
      const seen = visitedCount.get(next) ?? 0;
      if (seen > nodeOrder.length) continue;
      visitedCount.set(next, seen + 1);
      const nextLayer = Math.max(layerMap.get(next) ?? 0, currLayer + 1);
      layerMap.set(next, nextLayer);
      const rem = (indegree.get(next) ?? 1) - 1;
      indegree.set(next, rem);
      if (rem <= 0) queue.push(next);
    }
  }

  for (const id of nodeOrder) {
    if (!layerMap.has(id)) layerMap.set(id, 0);
  }

  const layers = new Map<number, string[]>();
  for (const id of nodeOrder) {
    const l = layerMap.get(id) ?? 0;
    const list = layers.get(l) ?? [];
    list.push(id);
    layers.set(l, list);
  }

  const existingBounds =
    existingElements.length > 0
      ? getSelectionBounds(existingElements, existingElements)
      : null;
  const originX = existingBounds ? Math.round(existingBounds.x + existingBounds.width + 120) : 120;
  const originY = existingBounds ? Math.round(existingBounds.y) : 100;

  const nodeW = 192;
  const nodeH = 74;
  const colGap = 250;
  const rowGap = 136;

  const positions = new Map<string, { x: number; y: number; width: number; height: number }>();
  const sortedLayerKeys = [...layers.keys()].sort((a, b) => a - b);

  for (const l of sortedLayerKeys) {
    const ids = layers.get(l) ?? [];
    ids.forEach((id, idx) => {
      const x = direction === "LR" ? originX + l * colGap : originX + idx * colGap;
      const y = direction === "LR" ? originY + idx * rowGap : originY + l * rowGap;
      positions.set(id, { x, y, width: nodeW, height: nodeH });
    });
  }

  const elements: WhiteboardElement[] = [];

  for (const sg of subgraphs) {
    const memberPos = sg.memberIds
      .map((id) => positions.get(id))
      .filter((p): p is { x: number; y: number; width: number; height: number } => Boolean(p));
    if (memberPos.length === 0) continue;
    const minX = Math.min(...memberPos.map((p) => p.x));
    const minY = Math.min(...memberPos.map((p) => p.y));
    const maxX = Math.max(...memberPos.map((p) => p.x + p.width));
    const maxY = Math.max(...memberPos.map((p) => p.y + p.height));
    const padX = 34;
    const padTop = 48;
    const padBottom = 30;
    const boundary: RectangleElement = {
      id: createId("rect"),
      type: "rectangle",
      x: minX - padX,
      y: minY - padTop,
      width: maxX - minX + padX * 2,
      height: maxY - minY + padTop + padBottom,
      label: sg.label,
      stroke: "muted",
      fill: "cobalt-tint",
      dashed: true,
    };
    elements.push(boundary);
  }

  const rawIdToWbId = new Map<string, string>();
  for (const rawId of nodeOrder) {
    const node = nodes.get(rawId)!;
    const pos = positions.get(rawId)!;
    const wrapped = wrapLabel(node.label, 22);
    if (node.shape === "ellipse") {
      const el: EllipseElement = {
        id: createId("ellipse"),
        type: "ellipse",
        x: pos.x,
        y: pos.y,
        width: pos.width,
        height: pos.height,
        label: wrapped,
        stroke: "ink",
        fill: "sheet",
      };
      rawIdToWbId.set(rawId, el.id);
      elements.push(el);
    } else {
      const el: RectangleElement = {
        id: createId("rect"),
        type: "rectangle",
        x: pos.x,
        y: pos.y,
        width: pos.width,
        height: pos.height,
        label: wrapped,
        stroke: node.shape === "db" ? "cobalt" : "ink",
        fill:
          node.shape === "db"
            ? "paper"
            : node.shape === "decision"
              ? "cobalt-tint"
              : "sheet",
      };
      rawIdToWbId.set(rawId, el.id);
      elements.push(el);
    }
  }

  for (const edge of edges) {
    const fromId = rawIdToWbId.get(edge.from);
    const toId = rawIdToWbId.get(edge.to);
    const fromPos = positions.get(edge.from);
    const toPos = positions.get(edge.to);
    if (!fromId || !toId || !fromPos || !toPos) continue;
    const arrow: ArrowElement = {
      id: createId("arrow"),
      type: "arrow",
      start: { x: fromPos.x + fromPos.width / 2, y: fromPos.y + fromPos.height / 2 },
      end: { x: toPos.x + toPos.width / 2, y: toPos.y + toPos.height / 2 },
      startBinding: { elementId: fromId, rx: 0.5, ry: 0.5 },
      endBinding: { elementId: toId, rx: 0.5, ry: 0.5 },
      label: edge.label || undefined,
      stroke: edge.dashed ? "cobalt" : "ink",
      dashed: edge.dashed || undefined,
    };
    elements.push(arrow);
  }

  return {
    ok: true,
    direction,
    elements,
    stats: {
      nodes: nodeOrder.length,
      edges: edges.length,
      subgraphs: subgraphs.length,
    },
  };
}
