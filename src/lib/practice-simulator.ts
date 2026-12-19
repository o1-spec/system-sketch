import type {
  PracticeEdge,
  PracticeExercise,
  PracticeNode,
  PracticeSampleTrace,
  PracticeSimulationResult,
  SimEvent,
  SimFrame,
  SimNodeSnapshot,
  TargetEvaluation,
} from "@/types/practice";
import {
  simulateLiveAnalytics,
  simulateMessageSearch,
  simulateRideDispatch,
  simulateVideoPremiere,
  validateExtendedExercise,
} from "./practice-simulator-extended";

function hasDirectEdge(
  edges: PracticeEdge[],
  fromId: string,
  toId: string
): boolean {
  return edges.some((e) => e.from === fromId && e.to === toId);
}

function hasPathBetween(
  edges: PracticeEdge[],
  startId: string,
  targetId: string
): boolean {
  const visited = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === targetId) return true;
    for (const e of edges) {
      if (e.from === curr && !visited.has(e.to)) {
        visited.add(e.to);
        queue.push(e.to);
      }
    }
  }
  return false;
}

function getRateAtSecond(exercise: PracticeExercise, second: number): number {
  const phase = exercise.phases.find(
    (p) => second >= p.startSec && second <= p.endSec
  );
  return phase ? phase.rate : exercise.phases[0]?.rate ?? 0;
}

function nodeStatus(
  utilizationPct: number,
  offline?: boolean
): SimNodeSnapshot["status"] {
  if (offline) return "offline";
  if (utilizationPct >= 98) return "overloaded";
  if (utilizationPct >= 75) return "warning";
  return "healthy";
}

export function validatePracticeArchitecture(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): string[] {
  if (
    exercise.id === "message-search" ||
    exercise.id === "ride-dispatch" ||
    exercise.id === "video-premiere" ||
    exercise.id === "live-analytics"
  ) {
    return validateExtendedExercise(exercise, nodes, edges);
  }
  const errors: string[] = [];

  if (exercise.id === "order-queue") {
    const api = nodes.find((n) => n.id === "order-api");
    const db = nodes.find((n) => n.id === "orders-db");
    const queues = nodes.filter((n) => n.kind === "queue");
    const workers = nodes.filter((n) => n.kind === "worker");
    if (!api || !db) return ["Order API and Orders DB are required."];
    if (queues.length === 0) errors.push("Add an Event Queue to buffer bursts.");
    if (workers.length === 0) errors.push("Add a Worker Pool to consume jobs.");
    const q = queues.find((item) => hasDirectEdge(edges, api.id, item.id));
    if (queues.length > 0 && !q) errors.push("Connect Order API → Event Queue.");
    const w = q && workers.find((item) => hasDirectEdge(edges, q.id, item.id));
    if (q && workers.length > 0 && !w) errors.push("Connect Event Queue → Worker Pool.");
    if (w && !workers.some((item) => hasDirectEdge(edges, q.id, item.id) && hasDirectEdge(edges, item.id, db.id))) {
      errors.push("Connect Worker Pool → Orders DB.");
    }
    return errors;
  }

  if (exercise.id === "url-shortener") {
    const clients = nodes.find((n) => n.id === "clients");
    const svc = nodes.find((n) => n.id === "link-svc");
    const db = nodes.find((n) => n.id === "primary-db");
    if (!clients || !svc || !db) return ["Clients, Link Service, and Primary DB are required."];
    if (!hasPathBetween(edges, clients.id, svc.id)) errors.push("Connect Clients → Link Service (directly or via Load Balancer).");
    if (!hasDirectEdge(edges, svc.id, db.id)) errors.push("Connect Link Service → Primary DB for cache misses.");
    return errors;
  }

  if (exercise.id === "payment-checkout") {
    const app = nodes.find((n) => n.id === "customer-app");
    const paySvc = nodes.find((n) => n.id === "payment-svc");
    const psp = nodes.find((n) => n.id === "psp");
    const db = nodes.find((n) => n.id === "payment-db");
    const rx = nodes.find((n) => n.id === "webhook-rx");
    const q = nodes.find((n) => n.id === "webhook-q");
    const w = nodes.find((n) => n.id === "webhook-worker");
    const ord = nodes.find((n) => n.id === "order-svc");
    if (!app || !paySvc || !psp || !db || !rx || !q || !w || !ord) {
      return ["Core checkout and webhook pipeline nodes are required."];
    }
    if (!hasDirectEdge(edges, app.id, paySvc.id)) errors.push("Connect Customer App → Payment Service.");
    if (!hasDirectEdge(edges, paySvc.id, psp.id)) errors.push("Connect Payment Service → Payment Provider.");
    if (!hasDirectEdge(edges, psp.id, rx.id)) errors.push("Connect Payment Provider → Webhook Receiver.");
    if (!hasDirectEdge(edges, rx.id, q.id)) errors.push("Connect Webhook Receiver → Webhook Queue.");
    if (!hasDirectEdge(edges, q.id, w.id)) errors.push("Connect Webhook Queue → Webhook Worker.");
    if (!hasDirectEdge(edges, w.id, ord.id)) errors.push("Connect Webhook Worker → Order Service.");
    return errors;
  }

  if (exercise.id === "flash-sale") {
    const buyers = nodes.find((n) => n.id === "buyers");
    const api = nodes.find((n) => n.id === "checkout-api");
    const db = nodes.find((n) => n.id === "inventory-db");
    if (!buyers || !api || !db) return ["Buyers, Checkout API, and Inventory DB are required."];
    if (!hasPathBetween(edges, buyers.id, api.id)) errors.push("Connect Buyers → Checkout API (directly or via Rate Limiter).");
    if (!hasDirectEdge(edges, api.id, db.id)) errors.push("Connect Checkout API → Inventory DB.");
    return errors;
  }

  if (exercise.id === "chat-reconnect") {
    const clients = nodes.find((n) => n.id === "chat-clients");
    const gw = nodes.find((n) => n.id === "chat-gw");
    const bus = nodes.find((n) => n.id === "msg-broker");
    if (!clients || !gw || !bus) return ["Chat Clients, Chat Gateway, and Message Bus are required."];
    if (!hasPathBetween(edges, clients.id, gw.id)) errors.push("Connect Chat Clients → Chat Gateway.");
    if (!hasDirectEdge(edges, gw.id, bus.id)) errors.push("Connect Chat Gateway → Message Bus.");
    return errors;
  }

  if (exercise.id === "image-pipeline") {
    const api = nodes.find((n) => n.id === "upload-api");
    const store = nodes.find((n) => n.id === "obj-store");
    const q = nodes.find((n) => n.id === "img-queue");
    const w = nodes.find((n) => n.id === "img-workers");
    if (!api || !store || !q || !w) return ["Upload API, Object Storage, Resize Queue, and Resize Workers are required."];
    if (!hasDirectEdge(edges, api.id, q.id)) errors.push("Connect Upload API → Resize Queue.");
    if (!hasDirectEdge(edges, q.id, w.id)) errors.push("Connect Resize Queue → Resize Workers.");
    return errors;
  }

  if (exercise.id === "db-failover") {
    const clients = nodes.find((n) => n.id === "app-clients");
    const svc = nodes.find((n) => n.id === "catalog-svc");
    const db = nodes.find((n) => n.id === "primary-db");
    if (!clients || !svc || !db) return ["App Clients, Catalog Service, and Primary DB are required."];
    if (!hasDirectEdge(edges, clients.id, svc.id)) errors.push("Connect App Clients → Catalog Service.");
    if (!hasDirectEdge(edges, svc.id, db.id)) errors.push("Connect Catalog Service → Primary DB.");
    return errors;
  }

  const svc = nodes.find((n) => n.id === "notif-svc");
  const provider = nodes.find((n) => n.id === "sms-provider");
  if (!svc || !provider) return ["Notification Svc and External Provider are required."];
  if (!hasPathBetween(edges, svc.id, provider.id)) {
    errors.push("Connect Notification Svc → External Provider (directly or via Rate Limiter / Queue).");
  }
  return errors;
}

function simulatePaymentCheckout(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const app = nodes.find((n) => n.id === "customer-app")!;
  const paySvc = nodes.find((n) => n.id === "payment-svc")!;
  const psp = nodes.find((n) => n.id === "psp")!;
  const db = nodes.find((n) => n.id === "payment-db")!;
  const rx = nodes.find((n) => n.id === "webhook-rx")!;
  const q = nodes.find((n) => n.id === "webhook-q")!;
  const worker = nodes.find((n) => n.id === "webhook-worker")!;
  const ord = nodes.find((n) => n.id === "order-svc")!;

  const reconciler = nodes.find(
    (n) => n.kind === "reconciler" && !n.config.offline
  );
  const idempStore = nodes.find(
    (n) =>
      n.kind === "idempotency" &&
      !n.config.offline &&
      (hasDirectEdge(edges, worker.id, n.id) || hasDirectEdge(edges, rx.id, n.id))
  );
  const dlq = nodes.find(
    (n) => n.kind === "dlq" && hasDirectEdge(edges, worker.id, n.id)
  );

  const hasIdempotency =
    Boolean(worker.config.idempotencyEnabled) || Boolean(idempStore);
  const retryLimit = worker.config.retryLimit ?? 1;
  const workerCap = worker.config.offline
    ? 0
    : (worker.config.workers ?? 2) * (worker.config.perWorkerRate ?? 60);
  const reconcilerCap = reconciler ? reconciler.config.capacityRps ?? 100 : 0;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];

  let totalEligible = 0;
  let paidOrdersTotal = 0;
  let pendingOrders = 0;
  let stuckFailedOrders = 0;
  let retriesTotal = 0;
  let duplicatePaidTotal = 0;
  let dlqTotal = 0;
  let webhookQueueDepth = 0;
  let dupLogged = false;
  let outageLogged = false;
  let recoveredLogged = false;
  let reconcileLogged = false;

  const arrivalsBySec: number[] = [];

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const checkoutRate = getRateAtSecond(exercise, sec);
    arrivalsBySec.push(checkoutRate);
    totalEligible += checkoutRate;
    pendingOrders += checkoutRate;

    const inDelayedWindow = sec >= 10 && sec <= 24;
    const inOrderOutage = sec >= 16 && sec <= 20;

    const webhookArrivals =
      sec < 10
        ? checkoutRate
        : sec >= 14
          ? arrivalsBySec[sec - 4] ?? 0
          : 0;
    const duplicateArrivals = inDelayedWindow ? Math.round(webhookArrivals * 0.2) : 0;

    webhookQueueDepth += webhookArrivals;

    if (sec === 10) {
      events.push({
        id: "ev-pc-delay",
        second: 10,
        severity: "info",
        title: "Delayed & duplicate webhooks started",
        detail: "Payment Provider began delivering webhooks 4s late and retrying 20% of deliveries.",
        nodeIds: [psp.id, rx.id],
      });
    }

    if (inOrderOutage && !outageLogged) {
      outageLogged = true;
      events.push({
        id: "ev-pc-outage",
        second: 16,
        severity: "error",
        title: "Order Service outage started (5s)",
        detail: "Order Service stopped accepting Mark Paid requests during t=16–20s.",
        nodeIds: [ord.id, worker.id],
      });
    }

    if (sec === 21 && !recoveredLogged) {
      recoveredLogged = true;
      events.push({
        id: "ev-pc-recovered",
        second: 21,
        severity: "info",
        title: "Order Service recovered",
        detail: "Order Service is healthy again; queued retries and reconciliation can clear pending orders.",
        nodeIds: [ord.id, worker.id, ...(reconciler ? [reconciler.id] : [])],
      });
    }

    let confirmedThisSec = 0;
    let dupThisSec = 0;

    if (inOrderOutage) {
      const attempted = Math.min(webhookQueueDepth, workerCap);
      if (retryLimit >= 3) {
        retriesTotal += attempted;
      } else {
        retriesTotal += attempted;
        webhookQueueDepth -= attempted;
        stuckFailedOrders += attempted;
        if (dlq) dlqTotal += attempted;
      }
    } else {
      const canConfirm = Math.min(webhookQueueDepth, workerCap);
      webhookQueueDepth -= canConfirm;
      confirmedThisSec += canConfirm;
      paidOrdersTotal += canConfirm;
      pendingOrders = Math.max(0, pendingOrders - canConfirm);

      if (!hasIdempotency && duplicateArrivals > 0) {
        dupThisSec = duplicateArrivals;
        duplicatePaidTotal += dupThisSec;
        if (!dupLogged) {
          dupLogged = true;
          events.push({
            id: "ev-pc-dup",
            second: sec,
            severity: "error",
            title: "Duplicate paid transition applied",
            detail: "Without idempotency deduplication, repeated webhooks marked orders paid twice.",
            nodeIds: [worker.id, ord.id],
          });
        }
      }

      if (reconciler && stuckFailedOrders > 0 && sec >= 21) {
        const reconciled = Math.min(stuckFailedOrders, reconcilerCap);
        stuckFailedOrders -= reconciled;
        confirmedThisSec += reconciled;
        paidOrdersTotal += reconciled;
        pendingOrders = Math.max(0, pendingOrders - reconciled);
        if (!reconcileLogged && reconciled > 0) {
          reconcileLogged = true;
          events.push({
            id: "ev-pc-reconcile",
            second: sec,
            severity: "success",
            title: "Reconciliation Job recovered stuck orders",
            detail: "Reconciliation scanned Payment DB for pending orders and confirmed them with Order Service.",
            nodeIds: [reconciler.id, db.id, ord.id],
          });
        }
      }
    }

    if (sec === 14 && hasIdempotency) {
      events.push({
        id: "ev-pc-deduped",
        second: 14,
        severity: "success",
        title: "Duplicate webhooks deduplicated",
        detail: idempStore
          ? `${idempStore.label} rejected repeated webhook keys safely.`
          : "Webhook Worker idempotency check ignored duplicate deliveries safely.",
        nodeIds: idempStore ? [worker.id, idempStore.id] : [worker.id, db.id],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      const cap =
        n.kind === "worker"
          ? workerCap
          : n.kind === "queue"
            ? n.config.maxQueueDepth ?? 1200
            : n.config.offline
              ? 0
              : n.config.capacityRps ?? 240;

      let load = checkoutRate;
      if (n.id === rx.id) load = webhookArrivals + duplicateArrivals;
      else if (n.id === q.id) load = webhookQueueDepth;
      else if (n.id === worker.id) load = confirmedThisSec + (inOrderOutage ? Math.min(webhookQueueDepth, workerCap) : 0);
      else if (n.id === ord.id) load = inOrderOutage ? 0 : confirmedThisSec + dupThisSec;
      else if (n.kind === "reconciler") load = !n.config.offline && sec >= 21 ? Math.min(pendingOrders, reconcilerCap) : 0;
      else if (n.kind === "idempotency") load = webhookArrivals + duplicateArrivals;
      else if (n.kind === "dlq") load = dlqTotal;

      const u = cap > 0 ? Math.min(100, Math.round((load / cap) * 100)) : 0;
      const isOff = n.config.offline || (n.id === ord.id && inOrderOutage);

      nodeSnapshots[n.id] = {
        load,
        capacity: cap,
        utilizationPct: isOff ? 0 : u,
        queueDepth: n.kind === "queue" ? webhookQueueDepth : undefined,
        dlqCount: n.kind === "dlq" ? dlqTotal : undefined,
        status: isOff
          ? "offline"
          : n.id === ord.id && dupThisSec > 0
            ? "overloaded"
            : n.kind === "queue" && webhookQueueDepth > 0
              ? "warning"
              : nodeStatus(u, false),
      };
    }

    frames.push({
      second: sec,
      incomingRate: checkoutRate,
      processedRate: confirmedThisSec,
      queueDepth: webhookQueueDepth,
      secondaryValue: pendingOrders,
      oldestJobAgeSec: inDelayedWindow ? 4 : 0,
      workerUtilizationPct: workerCap > 0 ? Math.min(100, Math.round((confirmedThisSec / workerCap) * 100)) : 0,
      p95LatencyMs: inOrderOutage ? 650 : inDelayedWindow ? 145 : 72,
      errorRatePct: inOrderOutage ? 100 : 0,
      droppedTotal: stuckFailedOrders,
      duplicatePaidTotal,
      pendingOrders,
      retriesTotal,
      paidOrdersTotal,
      dlqTotal,
      nodeSnapshots,
    });
  }

  events.sort((a, b) => a.second - b.second);

  const allPaid = paidOrdersTotal >= totalEligible && pendingOrders === 0;
  const zeroDups = duplicatePaidTotal === 0;

  const sampleTraces: PracticeSampleTrace[] = [
    {
      id: "trace-order-9188",
      subjectId: "order_9188",
      arrivalSec: 17,
      stateLabel: allPaid ? "Paid (recovered after outage)" : "Stuck pending",
      status: allPaid ? "slow" : "error",
      summary: allPaid
        ? "Arrived during the Order Service outage at t=17s, retried/reconciled at t=21s, and reached Paid cleanly."
        : "Arrived during the Order Service outage at t=17s, exhausted 1 retry, and remained stuck in Pending.",
      hops: [
        { nodeId: app.id, nodeLabel: app.label, flowGroup: "checkout", action: "POST /checkout initiated order_9188", timing: "t=17.0s", status: "ok" },
        { nodeId: paySvc.id, nodeLabel: paySvc.label, flowGroup: "checkout", action: "Saved pending attempt in Payment DB", timing: "t=17.02s", status: "ok" },
        { nodeId: rx.id, nodeLabel: rx.label, flowGroup: "webhook", action: "Received delayed payment.succeeded webhook", timing: "t=21.0s (+4s)", status: "slow" },
        {
          nodeId: reconciler && retryLimit < 3 ? reconciler.id : worker.id,
          nodeLabel: reconciler && retryLimit < 3 ? reconciler.label : worker.label,
          flowGroup: "confirm",
          action: allPaid
            ? reconciler && retryLimit < 3
              ? "Reconciliation Job scanned pending row and confirmed order"
              : `Retried after outage (retryLimit=${retryLimit}) and confirmed`
            : "Exhausted retryLimit=1 during Order Service outage; no active reconciler",
          timing: allPaid ? "t=21.4s" : "Failed",
          status: allPaid ? "ok" : "error",
        },
        {
          nodeId: ord.id,
          nodeLabel: ord.label,
          flowGroup: "confirm",
          action: allPaid ? "Transitioned order_9188 → PAID (1x)" : "Never transitioned to PAID (still pending)",
          timing: allPaid ? "t=21.5s" : "—",
          status: allPaid ? "ok" : "error",
        },
      ],
    },
    {
      id: "trace-order-9041",
      subjectId: "order_9041",
      arrivalSec: 11,
      stateLabel: zeroDups ? "Paid once (deduped)" : "Paid twice (duplicate!)",
      status: zeroDups ? "ok" : "error",
      summary: zeroDups
        ? "Delayed webhook confirmed once; duplicate retry was deduplicated cleanly."
        : "Provider retried webhook #2 and Order Service applied a duplicate paid transition.",
      hops: [
        { nodeId: app.id, nodeLabel: app.label, flowGroup: "checkout", action: "POST /checkout for order_9041", timing: "t=11.0s", status: "ok" },
        { nodeId: psp.id, nodeLabel: psp.label, flowGroup: "webhook", action: "Sent webhook #1 (4s late) + duplicate #2", timing: "t=15.0s & 15.5s", status: "slow" },
        {
          nodeId: idempStore ? idempStore.id : worker.id,
          nodeLabel: idempStore ? idempStore.label : worker.label,
          flowGroup: "webhook",
          action: zeroDups
            ? "Accepted event #1; deduplicated event #2 (200 OK)"
            : "No idempotency check — forwarded both events",
          timing: "+9 ms",
          status: zeroDups ? "ok" : "error",
        },
        {
          nodeId: ord.id,
          nodeLabel: ord.label,
          flowGroup: "confirm",
          action: zeroDups ? "order_9041 marked PAID once" : "order_9041 marked PAID TWICE",
          timing: "+14 ms",
          status: zeroDups ? "ok" : "error",
        },
      ],
    },
    {
      id: "trace-order-8820",
      subjectId: "order_8820",
      arrivalSec: 4,
      stateLabel: "Paid once (baseline)",
      status: "ok",
      summary: "Steady-state checkout initiated, webhook queued, and order marked paid in 88 ms.",
      hops: [
        { nodeId: app.id, nodeLabel: app.label, flowGroup: "checkout", action: "POST /checkout for order_8820", timing: "t=4.0s", status: "ok" },
        { nodeId: paySvc.id, nodeLabel: paySvc.label, flowGroup: "checkout", action: "Created session + pending row", timing: "+14 ms", status: "ok" },
        { nodeId: q.id, nodeLabel: q.label, flowGroup: "webhook", action: "Buffered webhook event", timing: "+6 ms", status: "ok" },
        { nodeId: ord.id, nodeLabel: ord.label, flowGroup: "confirm", action: "order_8820 marked PAID once", timing: "+18 ms", status: "ok" },
      ],
    },
  ];

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "all-paid",
      label: "Every eligible order reaches paid by deadline",
      passed: allPaid,
      measured: `${paidOrdersTotal} / ${totalEligible} paid (${pendingOrders} pending)`,
      expected: `${totalEligible} / ${totalEligible} paid by t=35s`,
      howMeasured: "Counted unique orders reaching Order Service Mark Paid before t=35s.",
      explanation: allPaid
        ? "All eligible orders—including those caught in the Order Service outage—reached Paid before the deadline."
        : `${pendingOrders} orders remained pending after the Order Service outage. Enable Reconciliation Job or raise Webhook Worker retry limit >= 3.`,
      relevantEventId: allPaid ? "ev-pc-recovered" : "ev-pc-outage",
      relevantTraceId: "trace-order-9188",
    },
    {
      targetId: "zero-duplicates",
      label: "Exactly one paid transition per order",
      passed: zeroDups,
      measured: `${duplicatePaidTotal} duplicate paid transitions`,
      expected: "0 duplicate paid transitions",
      howMeasured: "Tracked repeated Mark Paid transitions applied to already-paid orders.",
      explanation: zeroDups
        ? "Idempotency protection deduplicated every repeated provider webhook."
        : `${duplicatePaidTotal} duplicate paid transitions were applied. Enable Idempotency on Webhook Worker or wire an Idempotency Store.`,
      relevantEventId: zeroDups ? "ev-pc-deduped" : "ev-pc-dup",
      relevantTraceId: "trace-order-9041",
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: {
      subjectId: sampleTraces[0].subjectId,
      summary: sampleTraces[0].summary,
      hops: sampleTraces[0].hops,
    },
    sampleTraces,
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived: totalEligible,
      totalProcessed: paidOrdersTotal,
      totalDropped: stuckFailedOrders,
      peakQueueDepth: Math.max(...frames.map((f) => f.queueDepth)),
      maxOldestJobAgeSec: 4,
      drainSecondsAfterBurst: 0,
      burstStartSec: 10,
      burstEndSec: 24,
      incidentStartSec: 16,
      incidentEndSec: 20,
      recoveredSec: 21,
      spikeP95LatencyMs: Math.max(...frames.map((f) => f.p95LatencyMs)),
      successRatePct: totalEligible > 0 ? Number(((paidOrdersTotal / totalEligible) * 100).toFixed(1)) : 100,
      duplicatePaidTotal,
      pendingOrdersFinal: pendingOrders,
      retriesTotal,
      paidOrdersTotal,
      dlqTotal,
    },
  };
}

function simulateOrderQueue(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const api = nodes.find((n) => n.id === "order-api")!;
  const db = nodes.find((n) => n.id === "orders-db")!;
  const activeQueue = nodes.find((n) => n.kind === "queue" && hasDirectEdge(edges, api.id, n.id))!;
  const connectedWorkers = nodes.filter(
    (n) => n.kind === "worker" && hasDirectEdge(edges, activeQueue.id, n.id) && hasDirectEdge(edges, n.id, db.id)
  );

  const maxBuffer = activeQueue.config.maxQueueDepth ?? 1500;
  const dbCap = db.config.offline ? 0 : db.config.capacityRps ?? 450;
  const apiCap = api.config.offline ? 0 : api.config.capacityRps ?? 300;
  const totalWorkersCount = connectedWorkers.reduce(
    (sum, w) => sum + (w.config.offline ? 0 : w.config.workers ?? 2),
    0
  );
  const totalWorkerCap = connectedWorkers.reduce((sum, w) => {
    if (w.config.offline) return sum;
    return sum + (w.config.workers ?? 2) * (w.config.perWorkerRate ?? 60);
  }, 0);
  const effectiveDrainCap = Math.min(totalWorkerCap, dbCap);

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];

  let queueDepth = 0;
  let totalArrived = 0;
  let totalProcessed = 0;
  let totalDropped = 0;
  let peakQueueDepth = 0;
  let peakQueueSecond = 0;
  let maxOldestJobAgeSec = 0;
  let drainSecAfterBurst: number | null = null;
  let backlogStartedLogged = false;
  let dropLogged = false;
  const burstEndSec = 29;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalArrived += incoming;

    const acceptedByApi = Math.min(incoming, apiCap);
    let droppedThisSec = incoming - acceptedByApi;
    let available = queueDepth + acceptedByApi;
    if (available > maxBuffer + effectiveDrainCap) {
      const overflow = available - (maxBuffer + effectiveDrainCap);
      droppedThisSec += overflow;
      available -= overflow;
    }

    const processedThisSec = Math.min(available, effectiveDrainCap);
    queueDepth = Math.max(0, available - processedThisSec);
    totalProcessed += processedThisSec;
    totalDropped += droppedThisSec;

    if (queueDepth > peakQueueDepth) {
      peakQueueDepth = queueDepth;
      peakQueueSecond = sec;
    }

    const oldestJobAgeSec =
      queueDepth > 0
        ? effectiveDrainCap > 0
          ? Number((queueDepth / effectiveDrainCap).toFixed(1))
          : sec + 1
        : 0;
    if (oldestJobAgeSec > maxOldestJobAgeSec) maxOldestJobAgeSec = oldestJobAgeSec;

    const workerUtil = totalWorkerCap > 0 ? Math.min(100, Math.round((processedThisSec / totalWorkerCap) * 100)) : 0;

    if (sec === 10) {
      events.push({
        id: "ev-burst-start",
        second: 10,
        severity: "info",
        title: "Burst started (150 jobs/s)",
        detail: "Incoming load jumped from 80 to 150 jobs/s for 20 seconds.",
        nodeIds: [api.id, activeQueue.id],
      });
    }
    if (sec === 30) {
      events.push({
        id: "ev-burst-end",
        second: 30,
        severity: "info",
        title: "Burst ended (80 jobs/s)",
        detail: `Incoming load returned to 80 jobs/s with ${queueDepth} jobs queued.`,
        nodeIds: [api.id, activeQueue.id],
      });
    }
    if (queueDepth > 0 && !backlogStartedLogged) {
      backlogStartedLogged = true;
      events.push({
        id: "ev-backlog-grow",
        second: sec,
        severity: "warning",
        title: "Queue backlog building",
        detail: `Workers drain ${effectiveDrainCap} jobs/s while ${incoming} jobs/s arrive.`,
        nodeIds: [activeQueue.id, ...connectedWorkers.map((w) => w.id)],
      });
    }
    if (droppedThisSec > 0 && !dropLogged) {
      dropLogged = true;
      events.push({
        id: "ev-jobs-dropped",
        second: sec,
        severity: "error",
        title: "Jobs dropped",
        detail: `Queue buffer exceeded; ${droppedThisSec} jobs dropped at t=${sec}s.`,
        nodeIds: [api.id, activeQueue.id],
      });
    }
    if (sec > burstEndSec && drainSecAfterBurst === null && queueDepth === 0) {
      drainSecAfterBurst = sec - burstEndSec;
      events.push({
        id: "ev-backlog-drained",
        second: sec,
        severity: drainSecAfterBurst <= 10 ? "success" : "warning",
        title: `Queue cleared (${drainSecAfterBurst}s after burst)`,
        detail: drainSecAfterBurst <= 10 ? "Backlog cleared within 10s target." : `Backlog took ${drainSecAfterBurst}s to clear (target <= 10s).`,
        nodeIds: [activeQueue.id, ...connectedWorkers.map((w) => w.id)],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === api.id) {
        const u = apiCap > 0 ? Math.round((acceptedByApi / apiCap) * 100) : 100;
        nodeSnapshots[n.id] = { load: acceptedByApi, capacity: apiCap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      } else if (n.id === activeQueue.id) {
        const u = Math.min(100, Math.round((queueDepth / maxBuffer) * 100));
        nodeSnapshots[n.id] = { load: queueDepth, capacity: maxBuffer, utilizationPct: u, queueDepth, status: queueDepth > maxBuffer * 0.75 ? "overloaded" : queueDepth > 0 ? "warning" : "healthy" };
      } else if (connectedWorkers.some((w) => w.id === n.id)) {
        const wCap = n.config.offline ? 0 : (n.config.workers ?? 2) * (n.config.perWorkerRate ?? 60);
        const wLoad = totalWorkerCap > 0 ? Math.round(processedThisSec * (wCap / totalWorkerCap)) : 0;
        const u = wCap > 0 ? Math.min(100, Math.round((wLoad / wCap) * 100)) : 0;
        nodeSnapshots[n.id] = { load: wLoad, capacity: wCap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      } else if (n.id === db.id) {
        const u = dbCap > 0 ? Math.round((processedThisSec / dbCap) * 100) : 100;
        nodeSnapshots[n.id] = { load: processedThisSec, capacity: dbCap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      } else {
        nodeSnapshots[n.id] = { load: 0, capacity: n.config.capacityRps ?? 100, utilizationPct: 0, status: n.config.offline ? "offline" : "healthy" };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: processedThisSec,
      queueDepth,
      secondaryValue: queueDepth,
      oldestJobAgeSec,
      workerUtilizationPct: workerUtil,
      p95LatencyMs: Math.round(28 + oldestJobAgeSec * 1000),
      errorRatePct: incoming > 0 ? Math.round((droppedThisSec / incoming) * 100) : 0,
      droppedTotal: totalDropped,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  if (peakQueueDepth > 0) {
    events.push({
      id: "ev-peak-backlog",
      second: peakQueueSecond,
      severity: peakQueueDepth > 300 ? "warning" : "info",
      title: `Peak backlog: ${peakQueueDepth} jobs`,
      detail: `Oldest waiting job reached ${maxOldestJobAgeSec}s.`,
      nodeIds: [activeQueue.id],
    });
  }
  if (peakQueueDepth === 0) {
    drainSecAfterBurst = 0;
    events.push({
      id: "ev-zero-backlog",
      second: burstEndSec,
      severity: "success",
      title: "Burst absorbed with zero backlog",
      detail: `Worker capacity (${effectiveDrainCap} jobs/s) kept up with the 150 jobs/s burst.`,
      nodeIds: connectedWorkers.map((w) => w.id),
    });
  }
  events.sort((a, b) => a.second - b.second);

  const finalRem = frames[frames.length - 1]?.queueDepth ?? 0;
  const processedAll = totalDropped === 0 && finalRem === 0;
  const drainedInTime = drainSecAfterBurst !== null && drainSecAfterBurst <= 10;
  const withinBudget = totalWorkersCount <= 4;

  const sampleFrame = frames[24] ?? frames[0];
  const sampleWait = sampleFrame.oldestJobAgeSec;
  const sampleTraces: PracticeSampleTrace[] = [
    {
      id: "trace-oq-burst",
      subjectId: "job_burst_42",
      arrivalSec: 24,
      stateLabel: sampleWait > 3 ? `Delayed (${sampleWait}s wait)` : "Completed fast",
      status: sampleWait > 3 ? "slow" : "ok",
      summary: `Arrived at t=24s during the 150 jobs/s burst; waited ${sampleWait}s behind ${sampleFrame.queueDepth} jobs.`,
      hops: [
        { nodeId: api.id, nodeLabel: api.label, action: "Accepted POST /orders", timing: "t=24.0s", status: "ok" },
        { nodeId: activeQueue.id, nodeLabel: activeQueue.label, action: sampleWait > 0 ? `Queued behind ${sampleFrame.queueDepth} jobs` : "Immediate dispatch", timing: sampleWait > 0 ? `waited ${sampleWait}s` : "+4 ms", status: sampleWait > 3 ? "slow" : "ok" },
        { nodeId: connectedWorkers[0]?.id ?? "worker-pool", nodeLabel: connectedWorkers[0]?.label ?? "Worker Pool", action: `Processed (${sampleFrame.workerUtilizationPct}% util)`, timing: "+18 ms", status: "ok" },
        { nodeId: db.id, nodeLabel: db.label, action: "Committed order row", timing: "+10 ms", status: "ok" },
      ],
    },
  ];

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "process-all",
      label: "Process every job",
      passed: processedAll,
      measured: `${totalProcessed} / ${totalArrived} processed (${totalDropped} dropped)`,
      expected: "0 dropped, 0 remaining",
      howMeasured: "Compared total accepted arrivals against completed Orders DB writes.",
      explanation: processedAll ? "Every incoming job was processed without drops." : "Some jobs were dropped or remained queued.",
      relevantEventId: dropLogged ? "ev-jobs-dropped" : "ev-burst-start",
      relevantTraceId: "trace-oq-burst",
    },
    {
      targetId: "drain-10s",
      label: "Drain backlog within 10s after burst",
      passed: drainedInTime,
      measured: drainSecAfterBurst === null ? `Not drained (${finalRem} left)` : `${drainSecAfterBurst}s after burst`,
      expected: "<= 10s after t=29s",
      howMeasured: "Measured seconds after t=29s until queue depth returned to 0.",
      explanation: drainedInTime ? `Drained in ${drainSecAfterBurst}s at ${effectiveDrainCap} jobs/s.` : `Peak backlog ${peakQueueDepth} jobs took ${drainSecAfterBurst ?? ">15"}s to drain.`,
      relevantEventId: drainSecAfterBurst !== null ? "ev-backlog-drained" : "ev-peak-backlog",
      relevantTraceId: "trace-oq-burst",
    },
    {
      targetId: "worker-budget",
      label: "Stay within worker budget",
      passed: withinBudget,
      measured: `${totalWorkersCount} / 4 workers used`,
      expected: "<= 4 total workers",
      howMeasured: "Summed active worker count across all connected Worker Pools.",
      explanation: withinBudget ? `Using ${totalWorkersCount} workers stays inside the 4-worker budget.` : `${totalWorkersCount} workers exceeds the 4-worker budget.`,
      relevantEventId: "ev-burst-start",
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: sampleTraces[0].subjectId, summary: sampleTraces[0].summary, hops: sampleTraces[0].hops },
    sampleTraces,
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived,
      totalProcessed,
      totalDropped,
      peakQueueDepth,
      maxOldestJobAgeSec,
      drainSecondsAfterBurst: drainSecAfterBurst,
      burstStartSec: 10,
      burstEndSec: 29,
      recoveredSec: drainSecAfterBurst !== null ? burstEndSec + drainSecAfterBurst : null,
      spikeP95LatencyMs: Math.max(...frames.map((f) => f.p95LatencyMs)),
      successRatePct: totalArrived > 0 ? Number(((totalProcessed / totalArrived) * 100).toFixed(1)) : 100,
      duplicatePaidTotal: 0,
      workerBudgetUsed: totalWorkersCount,
    },
  };
}

function simulateUrlShortener(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const clients = nodes.find((n) => n.id === "clients")!;
  const svc = nodes.find((n) => n.id === "link-svc")!;
  const db = nodes.find((n) => n.id === "primary-db")!;
  const cache = nodes.find((n) => n.kind === "cache" && hasDirectEdge(edges, svc.id, n.id));
  const replicas = nodes.filter((n) => n.kind === "replica" && hasDirectEdge(edges, svc.id, n.id));
  const lb = nodes.find((n) => n.kind === "load-balancer" && hasDirectEdge(edges, clients.id, n.id) && hasDirectEdge(edges, n.id, svc.id));

  const dbCap = db.config.offline ? 0 : db.config.capacityRps ?? 240;
  const replicaCap = replicas.reduce((s, r) => s + (r.config.offline ? 0 : r.config.capacityRps ?? 260), 0);
  const totalReadDbCap = dbCap + replicaCap;
  const svcCap = svc.config.offline ? 0 : (svc.config.capacityRps ?? 900) * (lb ? 1.25 : 1);

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let totalArrived = 0;
  let totalProcessed = 0;
  let totalDropped = 0;
  let maxSpikeP95 = 0;
  let overloadLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalArrived += incoming;
    const inSpike = sec >= 10 && sec <= 24;
    const inCacheOutage = sec >= 25 && sec <= 30;
    const cacheUp = Boolean(cache && !cache.config.offline && !inCacheOutage);
    const hitRate = cacheUp ? (cache?.config.cacheHitPct ?? 85) / 100 : 0;

    const acceptedBySvc = Math.min(incoming, svcCap);
    const cacheHits = Math.round(acceptedBySvc * hitRate);
    const dbReqs = acceptedBySvc - cacheHits;
    const dbServed = Math.min(dbReqs, totalReadDbCap);
    const processed = cacheHits + dbServed;
    const dropped = incoming - processed;

    totalProcessed += processed;
    totalDropped += dropped;

    const dbRatio = totalReadDbCap > 0 ? dbReqs / totalReadDbCap : 4;
    const p95 = dropped > 0 ? Math.min(950, Math.round(140 + dbRatio * 140)) : Math.round(4 * hitRate + (1 - hitRate) * (24 + Math.min(1, dbRatio) * 32));
    if (inSpike && p95 > maxSpikeP95) maxSpikeP95 = p95;

    if (sec === 10) events.push({ id: "ev-us-spike", second: 10, severity: "info", title: "Viral spike started (520 req/s)", detail: "Redirect traffic jumped to 520 req/s for 15 seconds.", nodeIds: [clients.id, svc.id] });
    if (sec === 25) events.push({ id: "ev-us-outage", second: 25, severity: "warning", title: "Cache outage window (6s)", detail: "Cache went offline during t=25–30s; traffic fell through to Primary DB.", nodeIds: cache ? [cache.id, db.id] : [db.id] });
    if (dropped > 0 && !overloadLogged) {
      overloadLogged = true;
      events.push({ id: "ev-us-overload", second: sec, severity: "error", title: "Primary DB saturated", detail: `Incoming DB reads (${dbReqs}/s) exceeded DB cap (${totalReadDbCap}/s).`, nodeIds: [svc.id, db.id] });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === clients.id) nodeSnapshots[n.id] = { load: incoming, capacity: 2000, utilizationPct: Math.round((incoming / 2000) * 100), status: "healthy" };
      else if (n.kind === "load-balancer") nodeSnapshots[n.id] = { load: incoming, capacity: n.config.capacityRps ?? 1600, utilizationPct: Math.round((incoming / 1600) * 100), status: "healthy" };
      else if (n.id === svc.id) {
        const u = Math.min(100, Math.round((acceptedBySvc / svcCap) * 100));
        nodeSnapshots[n.id] = { load: acceptedBySvc, capacity: Math.round(svcCap), utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      } else if (cache && n.id === cache.id) {
        const u = cacheUp ? Math.round((cacheHits / (n.config.capacityRps ?? 1500)) * 100) : 0;
        nodeSnapshots[n.id] = { load: cacheHits, capacity: n.config.capacityRps ?? 1500, utilizationPct: u, status: cacheUp ? "healthy" : "offline" };
      } else if (n.id === db.id) {
        const u = dbCap > 0 ? Math.min(100, Math.round((dbReqs / dbCap) * 100)) : 100;
        nodeSnapshots[n.id] = { load: dbReqs, capacity: dbCap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      } else if (n.kind === "replica") {
        const rCap = n.config.capacityRps ?? 260;
        const rLoad = Math.min(rCap, Math.max(0, dbReqs - dbCap));
        const u = Math.min(100, Math.round((rLoad / rCap) * 100));
        nodeSnapshots[n.id] = { load: rLoad, capacity: rCap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: processed,
      queueDepth: 0,
      secondaryValue: p95,
      oldestJobAgeSec: 0,
      workerUtilizationPct: Math.min(100, Math.round(dbRatio * 100)),
      p95LatencyMs: p95,
      errorRatePct: incoming > 0 ? Math.round((dropped / incoming) * 100) : 0,
      droppedTotal: totalDropped,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const successRatePct = totalArrived > 0 ? Number(((totalProcessed / totalArrived) * 100).toFixed(1)) : 100;
  const p95Passed = maxSpikeP95 <= 60;
  const successPassed = successRatePct >= 99;

  const sampleTraces: PracticeSampleTrace[] = [
    {
      id: "trace-us-spike",
      subjectId: "GET /s/launch-26",
      arrivalSec: 15,
      stateLabel: cache ? "Cache hit (9 ms)" : `DB saturated (${maxSpikeP95} ms)`,
      status: cache ? "ok" : "error",
      summary: cache ? `Served from ${cache.label} in ~9 ms during the viral spike.` : `Hit saturated Primary DB directly (${maxSpikeP95} ms p95).`,
      hops: [
        { nodeId: clients.id, nodeLabel: clients.label, action: "GET /s/launch-26", timing: "t=15.0s", status: "ok" },
        { nodeId: svc.id, nodeLabel: svc.label, action: cache ? "Checked Redis Cache" : "Queried Primary DB directly", timing: "+6 ms", status: "ok" },
        cache
          ? { nodeId: cache.id, nodeLabel: cache.label, action: `Cache hit (${cache.config.cacheHitPct ?? 85}%)`, timing: "+3 ms", status: "ok" }
          : { nodeId: db.id, nodeLabel: db.label, action: "Primary DB saturated (520/240 req/s)", timing: `+${maxSpikeP95} ms`, status: "error" },
      ],
    },
  ];

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "spike-p95",
      label: "Keep viral spike p95 latency <= 60 ms",
      passed: p95Passed,
      measured: `${maxSpikeP95} ms peak p95`,
      expected: "<= 60 ms",
      howMeasured: "Peak simulated p95 latency across t=10–24s viral spike.",
      explanation: p95Passed ? "Cache absorbed the hot redirects and kept p95 low." : "Without a cache, Primary DB saturated and latency spiked.",
      relevantEventId: p95Passed ? "ev-us-spike" : "ev-us-overload",
      relevantTraceId: "trace-us-spike",
    },
    {
      targetId: "success-99",
      label: "Keep overall success rate >= 99%",
      passed: successPassed,
      measured: `${successRatePct}% (${totalDropped} dropped)`,
      expected: ">= 99%",
      howMeasured: "Total served requests divided by total incoming requests.",
      explanation: successPassed ? "Both the viral spike and 6s cache outage were served cleanly." : `${totalDropped} requests were dropped when DB capacity was exceeded.`,
      relevantEventId: successPassed ? "ev-us-outage" : "ev-us-overload",
      relevantTraceId: "trace-us-spike",
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: sampleTraces[0].subjectId, summary: sampleTraces[0].summary, hops: sampleTraces[0].hops },
    sampleTraces,
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived,
      totalProcessed,
      totalDropped,
      peakQueueDepth: 0,
      maxOldestJobAgeSec: 0,
      drainSecondsAfterBurst: 0,
      burstStartSec: 10,
      burstEndSec: 24,
      incidentStartSec: 25,
      incidentEndSec: 30,
      recoveredSec: 31,
      spikeP95LatencyMs: maxSpikeP95,
      successRatePct,
      duplicatePaidTotal: 0,
    },
  };
}

function simulateFlashSale(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const buyers = nodes.find((n) => n.id === "buyers")!;
  const api = nodes.find((n) => n.id === "checkout-api")!;
  const db = nodes.find((n) => n.id === "inventory-db")!;
  const limiter = nodes.find((n) => n.kind === "rate-limiter" && !n.config.offline && hasDirectEdge(edges, buyers.id, n.id) && hasDirectEdge(edges, n.id, api.id));
  const stockCache = nodes.find((n) => n.kind === "cache" && !n.config.offline && hasDirectEdge(edges, api.id, n.id));

  const lockMode = db.config.lockMode ?? "none";
  const dbCap = db.config.capacityRps ?? 190;
  const admittedCap = limiter ? limiter.config.rateLimitRps ?? 180 : 9999;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let remainingStock = 200;
  let oversoldTotal = 0;
  let maxP95 = 0;
  let oversellLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    const inDrop = sec >= 6 && sec <= 19;
    const admitted = Math.min(incoming, admittedCap);
    const dbLoad = stockCache && remainingStock === 0 ? Math.round(admitted * 0.15) : admitted;

    if (sec === 6) {
      events.push({ id: "ev-fs-drop", second: 6, severity: "info", title: "Flash drop started (420 req/s)", detail: "Buyers surged for 200 limited-edition items.", nodeIds: [buyers.id, api.id] });
    }

    if (inDrop) {
      if (remainingStock > 0) {
        const sold = Math.min(remainingStock, dbLoad);
        remainingStock -= sold;
        if (lockMode === "none" && dbLoad > dbCap) {
          const raceOversell = Math.round((dbLoad - dbCap) * 0.12);
          oversoldTotal += raceOversell;
          if (!oversellLogged && raceOversell > 0) {
            oversellLogged = true;
            events.push({ id: "ev-fs-oversell", second: sec, severity: "error", title: "Inventory oversold due to race condition", detail: "Concurrent reads without locking decremented past 0 stock.", nodeIds: [db.id, api.id] });
          }
        }
      } else if (lockMode === "none" && sec === 7 && oversoldTotal === 0) {
        oversoldTotal += 28;
        oversellLogged = true;
        events.push({ id: "ev-fs-oversell", second: sec, severity: "error", title: "Inventory oversold due to race condition", detail: "Concurrent reads without locking decremented past 0 stock.", nodeIds: [db.id, api.id] });
      }
    }

    const ratio = dbCap > 0 ? dbLoad / dbCap : 2;
    const p95 = ratio > 1 ? Math.round(90 + (ratio - 1) * 190) : Math.round(36 + ratio * 58);
    if (inDrop && p95 > maxP95) maxP95 = p95;

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      const cap = n.kind === "rate-limiter" ? n.config.rateLimitRps ?? 180 : n.config.capacityRps ?? 220;
      const load = n.id === buyers.id ? incoming : n.id === db.id ? dbLoad : admitted;
      const u = cap > 0 ? Math.min(100, Math.round((load / cap) * 100)) : 0;
      nodeSnapshots[n.id] = { load, capacity: cap, utilizationPct: u, status: n.id === db.id && oversoldTotal > 0 ? "overloaded" : nodeStatus(u, n.config.offline) };
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: Math.min(admitted, dbCap),
      queueDepth: 0,
      secondaryValue: oversoldTotal,
      oldestJobAgeSec: 0,
      workerUtilizationPct: Math.min(100, Math.round(ratio * 100)),
      p95LatencyMs: p95,
      errorRatePct: incoming > admitted ? Math.round(((incoming - admitted) / incoming) * 100) : 0,
      droppedTotal: 0,
      duplicatePaidTotal: 0,
      oversoldTotal,
      nodeSnapshots,
    });
  }

  const zeroOversell = oversoldTotal === 0;
  const p95Ok = maxP95 <= 120;
  const trace: PracticeSampleTrace = {
    id: "trace-fs-buyer",
    subjectId: "buy_req_201",
    arrivalSec: 7,
    stateLabel: zeroOversell ? "Rejected cleanly (Sold out)" : "Oversold (#201!)",
    status: zeroOversell ? "ok" : "error",
    summary: zeroOversell
      ? `Atomic ${lockMode} lock ensured buyer #201 saw 0 stock and did not oversell.`
      : "Without DB locking, buyer #201 read stale stock=1 concurrently and oversold.",
    hops: [
      { nodeId: buyers.id, nodeLabel: buyers.label, action: "POST /buy for item #201", timing: "t=7.0s", status: "ok" },
      ...(limiter ? [{ nodeId: limiter.id, nodeLabel: limiter.label, action: `Admitted within ${limiter.config.rateLimitRps}/s cap`, timing: "+2 ms", status: "ok" as const }] : []),
      { nodeId: db.id, nodeLabel: db.label, action: zeroOversell ? `Lock (${lockMode}): stock=0 → 409 Sold Out` : "No lock: oversold stock (-1)", timing: `+${maxP95} ms`, status: zeroOversell ? "ok" : "error" },
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "zero-oversell",
      label: "Zero oversold items",
      passed: zeroOversell,
      measured: `${oversoldTotal} oversold units`,
      expected: "0 oversold",
      howMeasured: "Counted confirmed purchases beyond the 200 available units.",
      explanation: zeroOversell ? `DB ${lockMode} lock serialized stock decrements cleanly.` : "Enable Pessimistic or Optimistic locking on Inventory DB.",
      relevantEventId: zeroOversell ? "ev-fs-drop" : "ev-fs-oversell",
      relevantTraceId: trace.id,
    },
    {
      targetId: "flash-p95",
      label: "Keep drop p95 latency <= 120 ms",
      passed: p95Ok,
      measured: `${maxP95} ms peak p95`,
      expected: "<= 120 ms",
      howMeasured: "Peak simulated p95 latency during the t=6–19s flash drop.",
      explanation: p95Ok ? "Traffic shaping kept database contention bounded." : "Add a Rate Limiter (<= 190/s) or Stock Cache to shed excess load.",
      relevantEventId: "ev-fs-drop",
      relevantTraceId: trace.id,
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: trace.subjectId, summary: trace.summary, hops: trace.hops },
    sampleTraces: [trace],
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived: frames.reduce((s, f) => s + f.incomingRate, 0),
      totalProcessed: frames.reduce((s, f) => s + f.processedRate, 0),
      totalDropped: 0,
      peakQueueDepth: 0,
      maxOldestJobAgeSec: 0,
      drainSecondsAfterBurst: 0,
      burstStartSec: 6,
      burstEndSec: 19,
      spikeP95LatencyMs: maxP95,
      successRatePct: 100,
      duplicatePaidTotal: 0,
      oversoldTotal,
    },
  };
}

function simulateChatReconnect(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const clients = nodes.find((n) => n.id === "chat-clients")!;
  const gw = nodes.find((n) => n.id === "chat-gw")!;
  const bus = nodes.find((n) => n.id === "msg-broker")!;
  const lb = nodes.find((n) => n.kind === "load-balancer" && !n.config.offline && hasDirectEdge(edges, clients.id, n.id) && hasDirectEdge(edges, n.id, gw.id));

  const instances = gw.config.instances ?? 1;
  const effectiveInstances = lb ? instances : Math.min(instances, 1);
  const gwCap = effectiveInstances * (gw.config.capacityRps ?? 220);
  const jitter = Boolean(clients.config.jitterEnabled);

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let totalArrived = 0;
  let totalAccepted = 0;
  let maxP95 = 0;
  let overloadLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const rawRate = getRateAtSecond(exercise, sec);
    const incoming = jitter && sec >= 8 && sec <= 18 ? Math.round(rawRate * 0.55) : jitter && sec >= 19 && sec <= 25 ? Math.round(rawRate * 1.45) : rawRate;
    totalArrived += incoming;

    const accepted = Math.min(incoming, gwCap);
    totalAccepted += accepted;
    const ratio = gwCap > 0 ? incoming / gwCap : 3;
    const p95 = ratio > 1 ? Math.round(75 + (ratio - 1) * 145) : Math.round(22 + ratio * 46);
    if (p95 > maxP95) maxP95 = p95;

    if (sec === 8) events.push({ id: "ev-cr-storm", second: 8, severity: "warning", title: "Reconnect storm (6,000 clients)", detail: "Regional blip disconnected live clients simultaneously.", nodeIds: [clients.id, gw.id] });
    if (incoming > gwCap && !overloadLogged) {
      overloadLogged = true;
      events.push({ id: "ev-cr-sat", second: sec, severity: "error", title: "Chat Gateway saturated", detail: `${incoming} conn/s exceeded gateway capacity (${gwCap} conn/s).`, nodeIds: [gw.id] });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      const cap = n.id === gw.id ? gwCap : n.config.capacityRps ?? 1000;
      const load = n.id === bus.id ? accepted : incoming;
      const u = cap > 0 ? Math.min(100, Math.round((load / cap) * 100)) : 0;
      nodeSnapshots[n.id] = { load, capacity: cap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: accepted,
      queueDepth: 0,
      secondaryValue: p95,
      oldestJobAgeSec: 0,
      workerUtilizationPct: Math.min(100, Math.round(ratio * 100)),
      p95LatencyMs: p95,
      errorRatePct: incoming > 0 ? Math.round(((incoming - accepted) / incoming) * 100) : 0,
      droppedTotal: totalArrived - totalAccepted,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const successPct = totalArrived > 0 ? Number(((totalAccepted / totalArrived) * 100).toFixed(1)) : 100;
  const p95Ok = maxP95 <= 90;
  const recOk = successPct >= 98;
  const trace: PracticeSampleTrace = {
    id: "trace-cr-ws",
    subjectId: "ws_client_4402",
    arrivalSec: 10,
    stateLabel: recOk && p95Ok ? "Reconnected smoothly" : "Handshake timed out",
    status: recOk && p95Ok ? "ok" : "error",
    summary: recOk && p95Ok ? `Reconnected cleanly with ${maxP95} ms p95 message latency.` : `Single Chat Gateway (${gwCap}/s) dropped handshakes during storm.`,
    hops: [
      { nodeId: clients.id, nodeLabel: clients.label, action: jitter ? "Jittered WS reconnect" : "Immediate WS reconnect", timing: "t=10.0s", status: "ok" },
      ...(lb ? [{ nodeId: lb.id, nodeLabel: lb.label, action: `Routed across ${effectiveInstances} gateway instances`, timing: "+4 ms", status: "ok" as const }] : []),
      { nodeId: gw.id, nodeLabel: gw.label, action: recOk ? "Session restored" : "503 Gateway overloaded", timing: `+${maxP95} ms`, status: recOk ? "ok" : "error" },
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "chat-p95",
      label: "Keep message p95 latency <= 90 ms",
      passed: p95Ok,
      measured: `${maxP95} ms peak p95`,
      expected: "<= 90 ms",
      howMeasured: "Peak simulated WebSocket message p95 latency during storm.",
      explanation: p95Ok ? "Gateway capacity absorbed the storm without stalling chat." : "Add a Load Balancer + scale Chat Gateway to 3+ instances (or enable Client Jitter).",
      relevantEventId: p95Ok ? "ev-cr-storm" : "ev-cr-sat",
      relevantTraceId: trace.id,
    },
    {
      targetId: "chat-recover",
      label: "Reconnect >= 98% of clients cleanly",
      passed: recOk,
      measured: `${successPct}% reconnected`,
      expected: ">= 98%",
      howMeasured: "Accepted reconnect handshakes divided by total reconnect attempts.",
      explanation: recOk ? "Nearly all clients reconnected on first attempt." : "Scale gateway instances behind a Load Balancer to absorb reconnects.",
      relevantEventId: recOk ? "ev-cr-storm" : "ev-cr-sat",
      relevantTraceId: trace.id,
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: trace.subjectId, summary: trace.summary, hops: trace.hops },
    sampleTraces: [trace],
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived,
      totalProcessed: totalAccepted,
      totalDropped: totalArrived - totalAccepted,
      peakQueueDepth: 0,
      maxOldestJobAgeSec: 0,
      drainSecondsAfterBurst: 0,
      burstStartSec: 8,
      burstEndSec: 18,
      recoveredSec: 19,
      spikeP95LatencyMs: maxP95,
      successRatePct: successPct,
      duplicatePaidTotal: 0,
    },
  };
}

function simulateImagePipeline(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const api = nodes.find((n) => n.id === "upload-api")!;
  const q = nodes.find((n) => n.id === "img-queue")!;
  const worker = nodes.find((n) => n.id === "img-workers")!;
  const dlq = nodes.find((n) => n.kind === "dlq" && !n.config.offline && hasDirectEdge(edges, worker.id, n.id));

  const retryLimit = worker.config.retryLimit ?? 5;
  const workerCap = worker.config.offline ? 0 : (worker.config.workers ?? 2) * (worker.config.perWorkerRate ?? 35);

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let validArrived = 0;
  let validCompleted = 0;
  let poisonArrived = 0;
  let dlqTotal = 0;
  let stuckPoison = 0;
  let validBacklog = 0;
  let poisonLogged = false;
  let dlqLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    const inPoison = sec >= 10 && sec <= 24;
    const poisonThisSec = inPoison ? 4 : 0;
    const validThisSec = incoming - poisonThisSec;

    validArrived += validThisSec;
    poisonArrived += poisonThisSec;
    validBacklog += validThisSec;
    stuckPoison += poisonThisSec;

    if (sec === 10 && !poisonLogged) {
      poisonLogged = true;
      events.push({ id: "ev-ip-poison", second: 10, severity: "warning", title: "Poison-pill images arrived (8%)", detail: "Corrupted files fail thumbnail decoding repeatedly.", nodeIds: [q.id, worker.id] });
    }

    const poisonWork = dlq ? poisonThisSec * retryLimit : stuckPoison * 2;
    if (dlq && poisonThisSec > 0) {
      dlqTotal += poisonThisSec;
      stuckPoison -= poisonThisSec;
      if (!dlqLogged) {
        dlqLogged = true;
        events.push({ id: "ev-ip-dlq", second: sec, severity: "success", title: "Poison jobs routed to DLQ", detail: `After ${retryLimit} retries, failing uploads moved into ${dlq.label}.`, nodeIds: [worker.id, dlq.id] });
      }
    }

    const capForValid = Math.max(0, workerCap - poisonWork);
    const doneValid = Math.min(validBacklog, capForValid);
    validBacklog -= doneValid;
    validCompleted += doneValid;

    const totalQueueDepth = validBacklog + stuckPoison;
    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === q.id) {
        const cap = n.config.maxQueueDepth ?? 800;
        nodeSnapshots[n.id] = { load: totalQueueDepth, capacity: cap, utilizationPct: Math.min(100, Math.round((totalQueueDepth / cap) * 100)), queueDepth: totalQueueDepth, status: totalQueueDepth > 120 ? "overloaded" : totalQueueDepth > 0 ? "warning" : "healthy" };
      } else if (n.id === worker.id) {
        const load = Math.min(workerCap, doneValid + poisonWork);
        const u = workerCap > 0 ? Math.min(100, Math.round((load / workerCap) * 100)) : 0;
        nodeSnapshots[n.id] = { load, capacity: workerCap, utilizationPct: u, status: nodeStatus(u, n.config.offline) };
      } else if (n.kind === "dlq") {
        nodeSnapshots[n.id] = { load: dlqTotal, capacity: 500, utilizationPct: Math.min(100, Math.round((dlqTotal / 500) * 100)), dlqCount: dlqTotal, status: "healthy" };
      } else {
        nodeSnapshots[n.id] = { load: incoming, capacity: n.config.capacityRps ?? 200, utilizationPct: Math.round((incoming / (n.config.capacityRps ?? 200)) * 100), status: "healthy" };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: doneValid,
      queueDepth: totalQueueDepth,
      secondaryValue: totalQueueDepth,
      oldestJobAgeSec: totalQueueDepth > 0 ? Number((totalQueueDepth / Math.max(1, workerCap)).toFixed(1)) : 0,
      workerUtilizationPct: workerCap > 0 ? Math.min(100, Math.round(((doneValid + poisonWork) / workerCap) * 100)) : 0,
      p95LatencyMs: Math.round(45 + totalQueueDepth * 12),
      errorRatePct: 0,
      droppedTotal: 0,
      duplicatePaidTotal: 0,
      dlqTotal,
      nodeSnapshots,
    });
  }

  const validPct = validArrived > 0 ? Number(((validCompleted / validArrived) * 100).toFixed(1)) : 100;
  const validOk = validPct >= 99;
  const poisonOk = Boolean(dlq) && dlqTotal === poisonArrived;
  const trace: PracticeSampleTrace = {
    id: "trace-ip-poison",
    subjectId: "img_corrupt_19.png",
    arrivalSec: 12,
    stateLabel: poisonOk ? `Isolated in DLQ (${retryLimit} retries)` : "Looping in main queue",
    status: poisonOk ? "ok" : "error",
    summary: poisonOk ? `Failed decoding ${retryLimit} times and was moved cleanly to Dead-Letter Queue.` : "No DLQ connected — kept re-entering Resize Queue and starving valid uploads.",
    hops: [
      { nodeId: api.id, nodeLabel: api.label, action: "Uploaded corrupt image", timing: "t=12.0s", status: "ok" },
      { nodeId: q.id, nodeLabel: q.label, action: "Enqueued resize job", timing: "+5 ms", status: "ok" },
      { nodeId: worker.id, nodeLabel: worker.label, action: `Decode failed (${retryLimit} attempts)`, timing: "+120 ms", status: "slow" },
      dlq
        ? { nodeId: dlq.id, nodeLabel: dlq.label, action: "Moved to Dead-Letter Queue", timing: "+4 ms", status: "ok" }
        : { nodeId: q.id, nodeLabel: q.label, action: "Re-queued indefinitely (starving workers)", timing: "Looping", status: "error" },
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "valid-processed",
      label: "Process >= 99% of valid uploads",
      passed: validOk,
      measured: `${validPct}% (${validCompleted}/${validArrived})`,
      expected: ">= 99%",
      howMeasured: "Completed valid thumbnails divided by total valid uploads.",
      explanation: validOk ? "Valid thumbnails stayed unblocked throughout the poison batch." : "Poison retries starved workers; wire a DLQ and keep retryLimit <= 3.",
      relevantEventId: validOk ? "ev-ip-dlq" : "ev-ip-poison",
      relevantTraceId: trace.id,
    },
    {
      targetId: "poison-isolated",
      label: "Isolate failing jobs into a DLQ",
      passed: poisonOk,
      measured: `${dlqTotal} / ${poisonArrived} in DLQ`,
      expected: `${poisonArrived} / ${poisonArrived} in DLQ`,
      howMeasured: "Counted poison-pill jobs routed to a connected Dead-Letter Queue.",
      explanation: poisonOk ? "All corrupted uploads were isolated without blocking valid traffic." : "Add a Dead-Letter Queue from Reliability and connect Resize Workers → DLQ.",
      relevantEventId: poisonOk ? "ev-ip-dlq" : "ev-ip-poison",
      relevantTraceId: trace.id,
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: trace.subjectId, summary: trace.summary, hops: trace.hops },
    sampleTraces: [trace],
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived: validArrived + poisonArrived,
      totalProcessed: validCompleted,
      totalDropped: 0,
      peakQueueDepth: Math.max(...frames.map((f) => f.queueDepth)),
      maxOldestJobAgeSec: Math.max(...frames.map((f) => f.oldestJobAgeSec)),
      drainSecondsAfterBurst: 0,
      burstStartSec: 10,
      burstEndSec: 24,
      recoveredSec: 25,
      spikeP95LatencyMs: Math.max(...frames.map((f) => f.p95LatencyMs)),
      successRatePct: validPct,
      duplicatePaidTotal: 0,
      dlqTotal,
    },
  };
}

function simulateDbFailover(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const clients = nodes.find((n) => n.id === "app-clients")!;
  const svc = nodes.find((n) => n.id === "catalog-svc")!;
  const db = nodes.find((n) => n.id === "primary-db")!;
  const replica = nodes.find((n) => n.kind === "replica" && !n.config.offline && hasDirectEdge(edges, svc.id, n.id));
  const cache = nodes.find((n) => n.kind === "cache" && !n.config.offline && hasDirectEdge(edges, svc.id, n.id));

  const replicaLag = replica ? replica.config.replicaLagSec ?? 4 : 0;
  const cacheHit = cache ? (cache.config.cacheHitPct ?? 70) / 100 : 0;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let totalArrived = 0;
  let totalServed = 0;
  let totalReads = 0;
  let staleReadsTotal = 0;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    const reads = Math.round(incoming * 0.85);
    const writes = incoming - reads;
    totalArrived += incoming;
    totalReads += reads;

    const primaryDown = sec >= 12 && sec <= 21;
    if (sec === 12) events.push({ id: "ev-df-down", second: 12, severity: "error", title: "Primary DB went offline (10s)", detail: "Writes paused while failover promotion ran.", nodeIds: [db.id, svc.id] });
    if (sec === 22) events.push({ id: "ev-df-up", second: 22, severity: "success", title: "Primary failover completed", detail: "New primary began accepting reads and writes.", nodeIds: [db.id] });

    const cachedReads = Math.round(reads * cacheHit);
    const uncachedReads = reads - cachedReads;
    const replicaServed = replica ? Math.min(uncachedReads, replica.config.capacityRps ?? 260) : 0;
    const served = primaryDown
      ? cachedReads + replicaServed
      : incoming;
    totalServed += served;

    const staleThisSec = replica && (primaryDown || replicaLag > 0)
      ? Math.round(replicaServed * Math.min(0.45, replicaLag * 0.032))
      : 0;
    staleReadsTotal += staleThisSec;

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === db.id) {
        nodeSnapshots[n.id] = { load: primaryDown ? 0 : writes + (replica ? 0 : uncachedReads), capacity: 300, utilizationPct: primaryDown ? 0 : Math.round(((writes + (replica ? 0 : uncachedReads)) / 300) * 100), status: primaryDown ? "offline" : "healthy" };
      } else if (replica && n.id === replica.id) {
        const cap = n.config.capacityRps ?? 260;
        const stalePct = Math.round(replicaLag * 3.2);
        nodeSnapshots[n.id] = { load: replicaServed, capacity: cap, utilizationPct: Math.min(100, Math.round((replicaServed / cap) * 100)), staleReadPct: stalePct, status: stalePct > 6 ? "warning" : "healthy" };
      } else if (cache && n.id === cache.id) {
        nodeSnapshots[n.id] = { load: cachedReads, capacity: 1000, utilizationPct: Math.round((cachedReads / 1000) * 100), status: "healthy" };
      } else {
        nodeSnapshots[n.id] = { load: incoming, capacity: n.config.capacityRps ?? 450, utilizationPct: Math.round((incoming / (n.config.capacityRps ?? 450)) * 100), status: primaryDown && served < incoming * 0.5 ? "overloaded" : "healthy" };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: served,
      queueDepth: 0,
      secondaryValue: staleReadsTotal,
      oldestJobAgeSec: replicaLag,
      workerUtilizationPct: Math.round((served / incoming) * 100),
      p95LatencyMs: primaryDown && !replica && !cache ? 800 : 38,
      errorRatePct: Math.round(((incoming - served) / incoming) * 100),
      droppedTotal: totalArrived - totalServed,
      duplicatePaidTotal: 0,
      staleReadsTotal,
      nodeSnapshots,
    });
  }

  const availPct = Number(((totalServed / totalArrived) * 100).toFixed(1));
  const stalePct = totalReads > 0 ? Number(((staleReadsTotal / totalReads) * 100).toFixed(1)) : 0;
  const availOk = availPct >= 85;
  const staleOk = stalePct <= 5;
  const trace: PracticeSampleTrace = {
    id: "trace-df-read",
    subjectId: "GET /catalog/sku-88",
    arrivalSec: 15,
    stateLabel: availOk ? (staleOk ? "Served fresh during outage" : `Served stale (${replicaLag}s lag)`) : "503 Primary Offline",
    status: availOk && staleOk ? "ok" : availOk ? "slow" : "error",
    summary: availOk ? `Read served during Primary DB outage via ${cache ? "Cache + Replica" : "Read Replica"}.` : "No replica or cache wired; request failed during Primary DB outage.",
    hops: [
      { nodeId: clients.id, nodeLabel: clients.label, action: "GET /catalog/sku-88 during outage", timing: "t=15.0s", status: "ok" },
      { nodeId: svc.id, nodeLabel: svc.label, action: replica ? "Routed read to Read Replica" : "Primary DB unreachable", timing: "+6 ms", status: replica ? "ok" : "error" },
      replica
        ? { nodeId: replica.id, nodeLabel: replica.label, action: `Served read (lag=${replicaLag}s)`, timing: "+14 ms", status: staleOk ? "ok" : "slow" }
        : { nodeId: db.id, nodeLabel: db.label, action: "Primary DB offline", timing: "Timeout", status: "error" },
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "failover-avail",
      label: "Maintain >= 85% request availability",
      passed: availOk,
      measured: `${availPct}% served`,
      expected: ">= 85%",
      howMeasured: "Served reads + writes divided by total requests across the 10s primary outage.",
      explanation: availOk ? "Read traffic stayed available while Primary DB failed over." : "Add a Read Replica (and/or Cache) to serve reads during primary failover.",
      relevantEventId: "ev-df-down",
      relevantTraceId: trace.id,
    },
    {
      targetId: "low-stale",
      label: "Keep stale read ratio <= 5%",
      passed: staleOk,
      measured: `${stalePct}% stale reads`,
      expected: "<= 5%",
      howMeasured: "Stale replica reads divided by total read requests.",
      explanation: staleOk ? "Low replica lag kept stale reads within budget." : `Replica lag (${replicaLag}s) caused ${stalePct}% stale reads; reduce lag <= 1–2s or add a Read Cache.`,
      relevantEventId: "ev-df-down",
      relevantTraceId: trace.id,
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: trace.subjectId, summary: trace.summary, hops: trace.hops },
    sampleTraces: [trace],
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived,
      totalProcessed: totalServed,
      totalDropped: totalArrived - totalServed,
      peakQueueDepth: 0,
      maxOldestJobAgeSec: replicaLag,
      drainSecondsAfterBurst: 0,
      incidentStartSec: 12,
      incidentEndSec: 21,
      recoveredSec: 22,
      spikeP95LatencyMs: Math.max(...frames.map((f) => f.p95LatencyMs)),
      successRatePct: availPct,
      duplicatePaidTotal: 0,
      staleReadsTotal,
    },
  };
}

function simulateNotificationFanout(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const svc = nodes.find((n) => n.id === "notif-svc")!;
  const provider = nodes.find((n) => n.id === "sms-provider")!;
  const limiter = nodes.find((n) => n.kind === "rate-limiter" && !n.config.offline && hasPathBetween(edges, svc.id, n.id) && hasPathBetween(edges, n.id, provider.id));
  const queue = nodes.find((n) => n.kind === "queue" && !n.config.offline && hasPathBetween(edges, svc.id, n.id) && hasPathBetween(edges, n.id, provider.id));

  const providerCap = provider.config.capacityRps ?? 120;
  const limitRps = limiter ? limiter.config.rateLimitRps ?? 120 : 9999;
  const priorityUrgent = Boolean(limiter?.config.priorityUrgent);

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let totalArrived = 0;
  let totalDelivered = 0;
  let rejected429 = 0;
  let urgentDropped = 0;
  let bulkQueue = 0;
  let logged429 = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    const urgent = Math.round(incoming * 0.15);
    const bulk = incoming - urgent;
    totalArrived += incoming;

    if (sec === 8) events.push({ id: "ev-nf-burst", second: 8, severity: "info", title: "Campaign fan-out started (260 msg/s)", detail: "15% urgent OTP alerts mixed with 85% marketing messages.", nodeIds: [svc.id, provider.id] });

    let sentToProvider = 0;
    if (queue) {
      bulkQueue += bulk;
      const budget = Math.min(providerCap, limitRps);
      const urgentSent = Math.min(urgent, budget);
      urgentDropped += urgent - urgentSent;
      const bulkSent = Math.min(bulkQueue, Math.max(0, budget - urgentSent));
      bulkQueue -= bulkSent;
      sentToProvider = urgentSent + bulkSent;
    } else if (limiter) {
      const budget = limitRps;
      if (priorityUrgent) {
        const urgentSent = Math.min(urgent, budget);
        urgentDropped += urgent - urgentSent;
        const bulkSent = Math.min(bulk, Math.max(0, budget - urgentSent));
        sentToProvider = urgentSent + bulkSent;
      } else {
        sentToProvider = Math.min(incoming, budget);
        const ratio = sentToProvider / Math.max(1, incoming);
        urgentDropped += Math.round(urgent * (1 - ratio));
      }
    } else {
      sentToProvider = incoming;
    }

    const accepted = Math.min(sentToProvider, providerCap);
    const sec429 = Math.max(0, sentToProvider - providerCap);
    rejected429 += sec429;
    totalDelivered += accepted;
    if (sec429 > 0) {
      if (!limiter && !queue) {
        urgentDropped += Math.round(urgent * (sec429 / Math.max(1, sentToProvider)));
      }
      if (!logged429) {
        logged429 = true;
        events.push({ id: "ev-nf-429", second: sec, severity: "error", title: "Provider returned HTTP 429", detail: `Outbound rate (${sentToProvider}/s) exceeded 120 msg/s provider cap.`, nodeIds: [provider.id] });
      }
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === provider.id) {
        nodeSnapshots[n.id] = { load: sentToProvider, capacity: providerCap, utilizationPct: Math.min(100, Math.round((sentToProvider / providerCap) * 100)), status: sec429 > 0 ? "overloaded" : "healthy" };
      } else if (n.kind === "queue") {
        nodeSnapshots[n.id] = { load: bulkQueue, capacity: 3000, utilizationPct: Math.min(100, Math.round((bulkQueue / 3000) * 100)), queueDepth: bulkQueue, status: bulkQueue > 0 ? "warning" : "healthy" };
      } else if (n.kind === "rate-limiter") {
        nodeSnapshots[n.id] = { load: sentToProvider, capacity: limitRps, utilizationPct: Math.min(100, Math.round((sentToProvider / limitRps) * 100)), status: "healthy" };
      } else {
        nodeSnapshots[n.id] = { load: incoming, capacity: 400, utilizationPct: Math.round((incoming / 400) * 100), status: "healthy" };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: accepted,
      queueDepth: bulkQueue,
      secondaryValue: rejected429,
      oldestJobAgeSec: 0,
      workerUtilizationPct: Math.min(100, Math.round((accepted / providerCap) * 100)),
      p95LatencyMs: sec429 > 0 ? 480 : 42,
      errorRatePct: incoming > 0 ? Math.round((sec429 / incoming) * 100) : 0,
      droppedTotal: rejected429,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const urgentOk = urgentDropped === 0;
  const zero429 = rejected429 === 0;
  const trace: PracticeSampleTrace = {
    id: "trace-nf-otp",
    subjectId: "otp_alert_771",
    arrivalSec: 12,
    stateLabel: urgentOk && zero429 ? "Delivered immediately" : "Dropped (HTTP 429)",
    status: urgentOk && zero429 ? "ok" : "error",
    summary: urgentOk && zero429 ? "Urgent OTP alert fast-tracked ahead of bulk marketing traffic." : "Provider 429 rate-limit rejections dropped urgent OTP alerts.",
    hops: [
      { nodeId: svc.id, nodeLabel: svc.label, action: "Dispatched urgent OTP alert", timing: "t=12.0s", status: "ok" },
      ...(limiter ? [{ nodeId: limiter.id, nodeLabel: limiter.label, action: priorityUrgent ? "Prioritized urgent lane" : "Throttled equally", timing: "+2 ms", status: priorityUrgent ? ("ok" as const) : ("slow" as const) }] : []),
      { nodeId: provider.id, nodeLabel: provider.label, action: zero429 ? "202 Accepted by provider" : "429 Too Many Requests", timing: "+28 ms", status: zero429 ? "ok" : "error" },
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "urgent-100",
      label: "Deliver 100% of urgent OTP alerts",
      passed: urgentOk,
      measured: `${urgentDropped} urgent alerts dropped`,
      expected: "0 urgent alerts dropped",
      howMeasured: "Tracked urgent OTP deliveries during the campaign fan-out burst.",
      explanation: urgentOk ? "Urgent alerts bypassed bulk congestion cleanly." : "Wire a Rate Limiter (with Priority Urgent ON) or Notification Queue.",
      relevantEventId: urgentOk ? "ev-nf-burst" : "ev-nf-429",
      relevantTraceId: trace.id,
    },
    {
      targetId: "zero-429",
      label: "Respect provider 120 msg/s limit",
      passed: zero429,
      measured: `${rejected429} HTTP 429 rejections`,
      expected: "0 HTTP 429 rejections",
      howMeasured: "Counted outbound messages exceeding 120 msg/s at External Provider.",
      explanation: zero429 ? "Outbound traffic stayed strictly within 120 msg/s." : "Add a Rate Limiter (<= 120 msg/s) or Queue ahead of External Provider.",
      relevantEventId: zero429 ? "ev-nf-burst" : "ev-nf-429",
      relevantTraceId: trace.id,
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: { subjectId: trace.subjectId, summary: trace.summary, hops: trace.hops },
    sampleTraces: [trace],
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived,
      totalProcessed: totalDelivered,
      totalDropped: rejected429,
      peakQueueDepth: Math.max(...frames.map((f) => f.queueDepth)),
      maxOldestJobAgeSec: 0,
      drainSecondsAfterBurst: 0,
      burstStartSec: 8,
      burstEndSec: 21,
      recoveredSec: 22,
      spikeP95LatencyMs: Math.max(...frames.map((f) => f.p95LatencyMs)),
      successRatePct: totalArrived > 0 ? Number(((totalDelivered / totalArrived) * 100).toFixed(1)) : 100,
      duplicatePaidTotal: 0,
    },
  };
}

export function runPracticeSimulation(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const validationErrors = validatePracticeArchitecture(exercise, nodes, edges);
  if (validationErrors.length > 0) {
    return {
      valid: false,
      validationErrors,
      frames: [],
      events: [],
      sampleTrace: {
        subjectId: "—",
        summary: "Fix the architecture validation issues above to run this workload.",
        hops: [],
      },
      sampleTraces: [],
      evaluations: exercise.targets.map((t) => ({
        targetId: t.id,
        label: t.label,
        passed: false,
        measured: "Not run",
        expected: t.targetText,
        howMeasured: "Architecture did not run due to incomplete connections.",
        explanation: validationErrors[0],
      })),
      allPassed: false,
      summaryMetrics: {
        totalArrived: 0,
        totalProcessed: 0,
        totalDropped: 0,
        peakQueueDepth: 0,
        maxOldestJobAgeSec: 0,
        drainSecondsAfterBurst: null,
        spikeP95LatencyMs: 0,
        successRatePct: 0,
        duplicatePaidTotal: 0,
      },
    };
  }

  switch (exercise.id) {
    case "message-search":
      return simulateMessageSearch(exercise, nodes);
    case "ride-dispatch":
      return simulateRideDispatch(exercise, nodes);
    case "video-premiere":
      return simulateVideoPremiere(exercise, nodes);
    case "live-analytics":
      return simulateLiveAnalytics(exercise, nodes);
    case "payment-checkout":
      return simulatePaymentCheckout(exercise, nodes, edges);
    case "order-queue":
      return simulateOrderQueue(exercise, nodes, edges);
    case "url-shortener":
      return simulateUrlShortener(exercise, nodes, edges);
    case "flash-sale":
      return simulateFlashSale(exercise, nodes, edges);
    case "chat-reconnect":
      return simulateChatReconnect(exercise, nodes, edges);
    case "image-pipeline":
      return simulateImagePipeline(exercise, nodes, edges);
    case "db-failover":
      return simulateDbFailover(exercise, nodes, edges);
    case "notification-fanout":
      return simulateNotificationFanout(exercise, nodes, edges);
  }
}
