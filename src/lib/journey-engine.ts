import type {
  JourneyDefinition,
  JourneyEdge,
  JourneyNode,
  JourneyProgressState,
  JourneySimulationReport,
  JourneyTrace,
} from "@/types/journey";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

function hasNode(nodes: JourneyNode[], idOrKind: string): boolean {
  return nodes.some((n) => n.id === idOrKind || n.kind === idOrKind);
}

function hasPath(
  edges: JourneyEdge[],
  fromId: string,
  toId: string
): boolean {
  const visited = new Set<string>([fromId]);
  const q = [fromId];
  while (q.length > 0) {
    const curr = q.shift()!;
    if (curr === toId) return true;
    for (const e of edges) {
      if (e.from === curr && !visited.has(e.to)) {
        visited.add(e.to);
        q.push(e.to);
      }
    }
  }
  return false;
}

export function evaluateHappyPath(
  nodes: JourneyNode[],
  edges: JourneyEdge[]
): { passed: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!hasNode(nodes, "payment-svc")) missing.push("Add the core API service to the canvas.");
  if (!hasNode(nodes, "payment-db")) missing.push("Add the owned database to the canvas.");
  if (!hasNode(nodes, "order-svc")) missing.push("Add the downstream service to the canvas.");

  if (missing.length === 0) {
    if (!hasPath(edges, "customer-app", "payment-svc")) {
      missing.push("Connect Client → Core Service (checkout initiation).");
    }
    if (!hasPath(edges, "payment-svc", "payment-db")) {
      missing.push("Connect Core Service → Database (persist attempt).");
    }
    if (!hasPath(edges, "payment-svc", "psp")) {
      missing.push("Connect Core Service → External Provider (create session).");
    }
    if (!hasPath(edges, "psp", "payment-svc") && !hasPath(edges, "psp", "webhook-queue")) {
      missing.push("Connect External Provider → Core Service or Queue (async webhook).");
    }
    if (!hasPath(edges, "payment-svc", "order-svc") && !hasPath(edges, "webhook-worker", "order-svc") && !hasPath(edges, "outbox", "order-svc")) {
      missing.push("Connect confirmation path → Downstream Service (mark paid).");
    }
  }

  return { passed: missing.length === 0, missing };
}

export function evaluateWorkloadEstimates(
  def: JourneyDefinition,
  state: JourneyProgressState
): {
  passed: boolean;
  normalVal: number;
  peakVal: number;
  webhookVal: number;
  feedback: string;
} {
  const normalVal = Number(state.estNormalRps);
  const peakVal = Number(state.estPeakRps);
  const webhookVal = Number(state.estPeakWebhooks);

  const nOk =
    Number.isFinite(normalVal) &&
    Math.abs(normalVal - def.workload.expectedNormalRps) <=
      Math.max(1, def.workload.expectedNormalRps * 0.2);
  const pOk =
    Number.isFinite(peakVal) &&
    Math.abs(peakVal - def.workload.expectedPeakRps) <=
      Math.max(2, def.workload.expectedPeakRps * 0.2);
  const wOk =
    Number.isFinite(webhookVal) &&
    Math.abs(webhookVal - def.workload.expectedPeakWebhooks) <=
      Math.max(3, def.workload.expectedPeakWebhooks * 0.2);

  const calc = `${def.workload.ordersPerHour.toLocaleString()}/hr ÷ 3,600 = ${def.workload.expectedNormalRps}/s normal; ×${def.workload.peakMultiplier} peak = ${def.workload.expectedPeakRps}/s; +${def.workload.retryRatePct}% retries = ${def.workload.expectedPeakWebhooks} events/s.`;

  if (nOk && pOk && wOk) {
    return {
      passed: true,
      normalVal,
      peakVal,
      webhookVal,
      feedback: `Estimates match the workload math (${calc}) These numbers will drive Chapter 5's failure simulation.`,
    };
  }

  return {
    passed: false,
    normalVal: Number.isFinite(normalVal) ? normalVal : 0,
    peakVal: Number.isFinite(peakVal) ? peakVal : 0,
    webhookVal: Number.isFinite(webhookVal) ? webhookVal : 0,
    feedback: `Check your math: ${calc}`,
  };
}

export function runJourneyFailureSimulation(
  def: JourneyDefinition,
  state: JourneyProgressState
): JourneySimulationReport {
  const peakRpsUsed =
    Number(state.estPeakRps) > 0
      ? Number(state.estPeakRps)
      : def.workload.expectedPeakRps;
  const peakWebhooksUsed =
    Number(state.estPeakWebhooks) > 0
      ? Number(state.estPeakWebhooks)
      : def.workload.expectedPeakWebhooks;

  const eligibleOrders = Math.round(peakRpsUsed * 20);
  const outageOrders = Math.round(peakRpsUsed * 5);
  const duplicateEvents = Math.round(
    eligibleOrders * (def.workload.retryRatePct / 100)
  );

  const hasDb = hasNode(state.nodes, "payment-db");
  const hasQueue = hasNode(state.nodes, "queue");
  const hasWorker = hasNode(state.nodes, "worker");
  const hasReconciler = hasNode(state.nodes, "reconciler");
  const hasOutbox = hasNode(state.nodes, "outbox");
  const hasIdempStore = hasNode(state.nodes, "idempotency");
  const paySvc = state.nodes.find((n) => n.id === "payment-svc");
  const workerNode = state.nodes.find((n) => n.kind === "worker");

  const hasDedupe =
    hasIdempStore ||
    Boolean(paySvc?.idempotencyEnabled) ||
    Boolean(workerNode?.idempotencyEnabled) ||
    (hasOutbox && state.doubleAttemptChoice === def.doubleAttemptQuestion.options[0]?.id);

  const hasOutageRecovery =
    (hasQueue && hasWorker) || hasReconciler || hasOutbox;

  const delayedPassed = hasDb;
  const duplicatePaidTransitions = hasDedupe ? 0 : duplicateEvents;
  const duplicatePassed = duplicatePaidTransitions === 0;
  const pendingOrders = hasOutageRecovery ? 0 : outageOrders;
  const paidOrders = eligibleOrders - pendingOrders;
  const outagePassed = pendingOrders === 0;
  const retriesExecuted = hasOutageRecovery ? outageOrders : Math.round(outageOrders * 0.2);

  const patterns: string[] = [];
  if (hasIdempStore) patterns.push("Idempotency Store");
  else if (paySvc?.idempotencyEnabled || workerNode?.idempotencyEnabled)
    patterns.push("Service-level Idempotency");
  if (hasQueue && hasWorker) patterns.push("Durable Queue + Worker");
  if (hasOutbox) patterns.push("Transactional Outbox");
  if (hasReconciler) patterns.push("Reconciliation Job");

  const designPatternDetected =
    patterns.length > 0 ? patterns.join(" + ") : "Synchronous Happy Path only";

  const passedAll = delayedPassed && duplicatePassed && outagePassed;

  return {
    runAt: new Date().toISOString(),
    peakRpsUsed,
    peakWebhooksUsed,
    eligibleOrders,
    paidOrders,
    pendingOrders,
    duplicatePaidTransitions,
    retriesExecuted,
    incidents: [
      {
        id: "inc-delayed",
        title: "Delayed webhook (4s late after customer closed app)",
        passed: delayedPassed,
        outcome: delayedPassed
          ? "Pending attempt persisted in DB; late server-to-server webhook matched and confirmed the order."
          : "Missing Payment DB prevented matching the delayed webhook to a pending attempt.",
      },
      {
        id: "inc-duplicate",
        title: `Duplicate webhook delivery (${duplicateEvents} repeated events)`,
        passed: duplicatePassed,
        outcome: duplicatePassed
          ? "Every duplicate event was deduplicated; each order transitioned to paid exactly once (0 duplicates)."
          : `${duplicatePaidTransitions} duplicate paid transitions were applied. Add an Idempotency Store or toggle Idempotency ON.`,
      },
      {
        id: "inc-outage",
        title: `Downstream outage (5s downtime affecting ${outageOrders} orders)`,
        passed: outagePassed,
        outcome: outagePassed
          ? `All ${outageOrders} outage-window orders recovered via ${patterns.filter((p) => !p.includes("Idempotency")).join(" / ") || "async retry"} (${paidOrders}/${eligibleOrders} paid).`
          : `${pendingOrders} orders remained stuck in pending. Add Durable Queue + Worker, Reconciliation Job, or Transactional Outbox.`,
      },
    ],
    passedAll,
    designPatternDetected,
    evidenceSummary: passedAll
      ? `Passed with ${designPatternDetected}: ${paidOrders}/${eligibleOrders} eligible orders paid, 0 pending, 0 duplicate transitions at ${peakWebhooksUsed} peak events/s.`
      : `Current design (${designPatternDetected}) left ${pendingOrders} pending orders and ${duplicatePaidTransitions} duplicate paid transitions.`,
  };
}

export function buildPlayableTraces(
  def: JourneyDefinition,
  nodes: JourneyNode[],
  edges: JourneyEdge[]
): JourneyTrace[] {
  const byId = (id: string) => nodes.find((n) => n.id === id);
  const edgeBetween = (a: string, b: string) =>
    edges.find((e) => e.from === a && e.to === b)?.id;

  const checkoutSteps = [
    {
      nodeId: "customer-app",
      edgeId: edgeBetween("customer", "customer-app"),
      title: "Customer initiates checkout",
      detail: "App sends checkout request with an idempotency key.",
    },
    ...(byId("payment-svc")
      ? [
          {
            nodeId: "payment-svc",
            edgeId: edgeBetween("customer-app", "payment-svc"),
            title: `${byId("payment-svc")!.label} validates request`,
            detail: "Validates order amount and idempotency key.",
          },
        ]
      : []),
    ...(byId("payment-db")
      ? [
          {
            nodeId: "payment-db",
            edgeId: edgeBetween("payment-svc", "payment-db"),
            title: `Persist pending state in ${byId("payment-db")!.label}`,
            detail: "Creates durable pending attempt before calling external provider.",
          },
        ]
      : []),
    {
      nodeId: "psp",
      edgeId: edgeBetween("payment-svc", "psp"),
      title: `Create session with ${byId("psp")?.label ?? "Provider"}`,
      detail: "Returns hosted checkout URL to the client.",
    },
  ];

  const queueNode = nodes.find((n) => n.kind === "queue");
  const workerNode = nodes.find((n) => n.kind === "worker");
  const idempNode = nodes.find((n) => n.kind === "idempotency");
  const reconcilerNode = nodes.find((n) => n.kind === "reconciler");
  const outboxNode = nodes.find((n) => n.kind === "outbox");

  const confirmSteps = [
    {
      nodeId: "psp",
      title: `${byId("psp")?.label ?? "Provider"} sends signed webhook`,
      detail: "Asynchronous payment.succeeded event arrives server-to-server.",
    },
    ...(queueNode
      ? [
          {
            nodeId: queueNode.id,
            edgeId: edgeBetween("psp", queueNode.id) ?? edgeBetween("payment-svc", queueNode.id),
            title: `Buffer event in ${queueNode.label}`,
            detail: "Durably enqueued and acknowledged fast (200 OK).",
          },
        ]
      : []),
    ...(idempNode
      ? [
          {
            nodeId: idempNode.id,
            edgeId: edgeBetween("payment-svc", idempNode.id) ?? edgeBetween(workerNode?.id ?? "", idempNode.id),
            title: `Deduplicate in ${idempNode.label}`,
            detail: "Rejects duplicate event_id so paid transition runs once.",
          },
        ]
      : []),
    ...(workerNode
      ? [
          {
            nodeId: workerNode.id,
            edgeId: edgeBetween(queueNode?.id ?? "payment-svc", workerNode.id),
            title: `${workerNode.label} processes confirmation`,
            detail: "Updates payment state and retries transient errors.",
          },
        ]
      : byId("payment-svc")
        ? [
            {
              nodeId: "payment-svc",
              edgeId: edgeBetween("psp", "payment-svc"),
              title: `${byId("payment-svc")!.label} verifies webhook`,
              detail: "Validates signature and updates attempt to paid.",
            },
          ]
        : []),
    ...(byId("order-svc")
      ? [
          {
            nodeId: "order-svc",
            edgeId:
              edgeBetween(workerNode?.id ?? "payment-svc", "order-svc") ??
              edgeBetween(outboxNode?.id ?? "", "order-svc"),
            title: `${byId("order-svc")!.label} marks order paid`,
            detail: "Applies exactly one paid transition and starts fulfillment.",
          },
        ]
      : []),
  ];

  const recoverySteps = [
    {
      nodeId: "payment-db",
      title: "Detect order stuck in pending during outage",
      detail: "Monitoring flags pending attempt exceeding threshold.",
    },
    ...(reconcilerNode
      ? [
          {
            nodeId: reconcilerNode.id,
            edgeId: edgeBetween(reconcilerNode.id, "payment-db"),
            title: `${reconcilerNode.label} queries provider status`,
            detail: "Confirms payment succeeded with external provider.",
          },
        ]
      : outboxNode
        ? [
            {
              nodeId: outboxNode.id,
              edgeId: edgeBetween("payment-db", outboxNode.id),
              title: `${outboxNode.label} relays pending event`,
              detail: "Retries committed outbox row after outage clears.",
            },
          ]
        : workerNode
          ? [
              {
                nodeId: workerNode.id,
                title: `${workerNode.label} retries queued event`,
                detail: "Exponential backoff retry succeeds once downstream recovers.",
              },
            ]
          : []),
    ...(byId("order-svc")
      ? [
          {
            nodeId: "order-svc",
            title: `${byId("order-svc")!.label} confirms recovery`,
            detail: "Pending backlog returns to 0 with 0 duplicate transitions.",
          },
        ]
      : []),
  ].filter((s) => byId(s.nodeId));

  return [
    {
      id: `${def.id}-checkout`,
      name: def.id === "payment-integration" ? "Checkout Initiation" : "Primary Write Flow",
      flow: "checkout",
      steps: checkoutSteps,
    },
    {
      id: `${def.id}-confirm`,
      name: def.id === "payment-integration" ? "Payment Confirmation" : "Async Delivery Flow",
      flow: "confirm",
      steps: confirmSteps,
    },
    {
      id: `${def.id}-recovery`,
      name: "Outage Recovery",
      flow: "recovery",
      steps: recoverySteps,
    },
  ];
}

export function exportJourneyMarkdown(
  def: JourneyDefinition,
  state: JourneyProgressState
): string {
  const traces = buildPlayableTraces(def, state.nodes, state.edges);
  const sim = state.lastSimulation;

  const lines = [
    `# ${def.title} — System Design Package`,
    ``,
    `Generated by System Sketch Practice · ${new Date().toISOString().slice(0, 10)}`,
    ``,
    `## 1. Requirements, Assumptions & Scope`,
    `- **Requirements:** ${state.requirementsNote || "Not specified"}`,
    `- **Assumptions:** ${state.assumptionsNote || "Not specified"}`,
    `- **Scope:** ${state.scopeNote || "Not specified"}`,
    ``,
    `## 2. Workload Estimates`,
    `- **${def.workload.normalLabel}:** ${state.estNormalRps || def.workload.expectedNormalRps}`,
    `- **${def.workload.peakLabel}:** ${state.estPeakRps || def.workload.expectedPeakRps}`,
    `- **${def.workload.asyncLabel}:** ${state.estPeakWebhooks || def.workload.expectedPeakWebhooks}`,
    ``,
    `## 3. API Contracts & State Model`,
    `### Checkout / Primary API`,
    "```",
    state.apiInitiate,
    "```",
    `### Status API`,
    "```",
    state.apiStatus,
    "```",
    `### Webhook / Async Handler`,
    "```",
    state.apiWebhook,
    "```",
    `### State Machine & Duplicate Attempt Policy`,
    `- **States:** ${state.stateModelNote}`,
    `- **Two-attempt decision:** ${state.doubleAttemptChoice || "Not selected"}`,
    `- **Rationale:** ${state.doubleAttemptRationale || "—"}`,
    ``,
    `## 4. Architecture & Ownership`,
    ...state.nodes.map(
      (n) =>
        `- **${n.label}** (${n.role}) · Owner: ${n.owner ?? "Core"} ${
          n.external ? "· External Provider" : ""
        }`
    ),
    ``,
    `### Connections (Sync vs Async)`,
    ...state.edges.map((e) => {
      const from = state.nodes.find((n) => n.id === e.from)?.label ?? e.from;
      const to = state.nodes.find((n) => n.id === e.to)?.label ?? e.to;
      return `- ${from} → ${to}: **${e.label}** (${e.kind.toUpperCase()})`;
    }),
    ``,
    `## 5. Failure Simulation & Resilience`,
    `- **Detected pattern:** ${sim?.designPatternDetected ?? "Not run"}`,
    `- **Result:** ${sim?.evidenceSummary ?? "Run Chapter 5 simulation to record evidence."}`,
    `- **Learner design rationale:** ${state.failureDesignRationale || "—"}`,
    ``,
    `## 6. Operations & Alerts`,
    `- **Stuck-pending detection:** ${state.stuckDetectionPlan || "—"}`,
    `- **Retry policy:** ${state.retryPolicyPlan || "—"}`,
    `- **Recovery verification:** ${state.recoveryVerifyPlan || "—"}`,
    `- **Selected alerts:** ${state.selectedAlerts.join(", ") || "None"}`,
    ``,
    `## 7. Playable Traces`,
    ...traces.flatMap((tr) => [
      `### ${tr.name}`,
      ...tr.steps.map((s, idx) => `${idx + 1}. **${s.title}** — ${s.detail}`),
      ``,
    ]),
  ];

  return lines.join("\n");
}

export function exportJourneyToWhiteboard(
  def: JourneyDefinition,
  state: JourneyProgressState
): { elements: WhiteboardElement[]; steps: GuidedStep[] } {
  const elements: WhiteboardElement[] = [];

  for (const n of state.nodes) {
    elements.push({
      id: `jn-${n.id}`,
      type: "rectangle",
      x: n.x + 80,
      y: n.y + 80,
      width: n.width + 12,
      height: n.height,
      stroke: n.external ? "muted" : n.kind === "api" || n.kind === "worker" ? "cobalt" : "ink",
      fill: n.external ? "paper" : n.kind === "api" ? "cobalt-tint" : "sheet",
      dashed: Boolean(n.external),
      label: `${n.label}\n${n.role}`,
    });
  }

  for (const e of state.edges) {
    const from = state.nodes.find((n) => n.id === e.from);
    const to = state.nodes.find((n) => n.id === e.to);
    if (!from || !to) continue;
    elements.push({
      id: `je-${e.id}`,
      type: "arrow",
      stroke: e.kind === "async" ? "cobalt" : "ink",
      start: { x: from.x + 80 + from.width / 2, y: from.y + 80 + from.height / 2 },
      end: { x: to.x + 80 + to.width / 2, y: to.y + 80 + to.height / 2 },
      startBinding: { elementId: `jn-${from.id}`, rx: 0.5, ry: 0.5 },
      endBinding: { elementId: `jn-${to.id}`, rx: 0.5, ry: 0.5 },
      label: `${e.label} (${e.kind})`,
    });
  }

  const traces = buildPlayableTraces(def, state.nodes, state.edges);
  const steps: GuidedStep[] = traces.map((tr, idx) => ({
    id: `js-${idx + 1}`,
    title: tr.name,
    caption: tr.steps.map((s) => s.title).join(" → "),
    focus: { x: 40, y: 40, width: 840, height: 420 },
  }));

  return { elements, steps };
}
