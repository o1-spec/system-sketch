import type {
  CurriculumChallenge,
  CurriculumEdge,
  CurriculumLiveIncidentRun,
  CurriculumLiveIncidentStep,
  CurriculumNode,
  CurriculumProgressState,
} from "@/types/curriculum";

function findNode(
  nodes: CurriculumNode[],
  predicate: (n: CurriculumNode) => boolean
): CurriculumNode | undefined {
  return nodes.find(predicate);
}

function textOf(node: CurriculumNode): string {
  return `${node.id} ${node.label} ${node.role} ${node.kind} ${node.owner}`.toLowerCase();
}

function findEdgeBetween(
  edges: CurriculumEdge[],
  fromId: string,
  toId: string
): CurriculumEdge | undefined {
  return edges.find((e) => e.from === fromId && e.to === toId);
}

function reachableNodeIds(
  startIds: string[],
  edges: CurriculumEdge[]
): Set<string> {
  const visited = new Set<string>(startIds);
  const queue = [...startIds];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const e of edges) {
      if (e.from === curr && !visited.has(e.to)) {
        visited.add(e.to);
        queue.push(e.to);
      }
    }
  }
  return visited;
}

function detectUnsupportedNodes(
  nodes: CurriculumNode[],
  edges: CurriculumEdge[],
  participatingIds: Set<string>
): string[] {
  const notes: string[] = [];
  for (const n of nodes) {
    if (!participatingIds.has(n.id)) {
      const hasAnyEdge = edges.some((e) => e.from === n.id || e.to === n.id);
      notes.push(
        hasAnyEdge
          ? `"${n.label}" is not reachable from the incident entry path, so it did not participate.`
          : `"${n.label}" has no connected arrows yet, so traffic cannot route through it.`
      );
    }
  }
  return notes.slice(0, 3);
}

export function runBoardIncidentSimulation(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): CurriculumLiveIncidentRun {
  const nodes = state.learnerNodes;
  const edges = state.learnerEdges;
  const ranAt = new Date().toISOString();

  if (challenge.id === "url-shortener") {
    const entry =
      findNode(nodes, (n) => n.kind === "actor" || n.kind === "client") ??
      nodes[0];
    const gateway = findNode(
      nodes,
      (n) => n.kind === "gateway" || textOf(n).includes("gateway")
    );
    const cache = findNode(
      nodes,
      (n) => n.kind === "cache" || textOf(n).includes("cache") || textOf(n).includes("redis")
    );
    const coalescer = findNode(
      nodes,
      (n) =>
        textOf(n).includes("coalesc") ||
        textOf(n).includes("singleflight") ||
        (n.kind === "service" && Boolean(n.idempotencyEnabled))
    );
    const db = findNode(
      nodes,
      (n) => n.kind === "database" || textOf(n).includes("database") || textOf(n).includes("db")
    );

    const startIds = entry ? [entry.id] : [];
    const reachable = reachableNodeIds(startIds, edges);
    const unsupportedNotes = detectUnsupportedNodes(nodes, edges, reachable);

    const steps: CurriculumLiveIncidentStep[] = [];
    if (entry) {
      steps.push({
        nodeId: entry.id,
        title: "Viral spike hits short link (500 concurrent requests)",
        detail: "A hot link's TTL expires while 500 visitors request GET /aB3x9K simultaneously.",
        status: "slow",
      });
    }

    const firstHopTarget = gateway ?? cache ?? db;
    const entryEdge =
      entry && firstHopTarget ? findEdgeBetween(edges, entry.id, firstHopTarget.id) : undefined;
    if (gateway && reachable.has(gateway.id)) {
      steps.push({
        nodeId: gateway.id,
        edgeId: entryEdge?.id,
        title: `${gateway.label} receives 500/s viral burst`,
        detail: "Routes hot-key lookup inward toward your caching and data tier.",
        status: "slow",
      });
    }

    if (!cache || !reachable.has(cache.id)) {
      const targetId = db?.id ?? gateway?.id ?? entry?.id ?? "";
      if (targetId) {
        steps.push({
          nodeId: targetId,
          title: "No reachable Cache — burst hits origin directly",
          detail:
            "Without a connected Cache on the read path, all 500 concurrent viral lookups slam the primary database.",
          status: "error",
        });
      }
      return {
        incidentKey: "viral-cache-miss",
        incidentLabel: "Viral Cache Miss (500 Concurrent Requests)",
        ranAt,
        outcome: "failed",
        affectedNodeId: db?.id ?? gateway?.id ?? null,
        stalledEdgeId: null,
        plainSummary:
          "Failed: Your board has no connected Cache on the redirect path, so the viral spike overwhelms the database. Add and connect a Cache + Miss Coalescer, then rerun.",
        unsupportedNotes,
        steps,
      };
    }

    const toCacheEdge = edges.find((e) => e.to === cache.id && reachable.has(e.from));
    steps.push({
      nodeId: cache.id,
      edgeId: toCacheEdge?.id,
      title: `Hot key expires in ${cache.label}`,
      detail: "500 concurrent lookups miss the cache at the exact same millisecond.",
      status: "slow",
    });

    if (!coalescer || !reachable.has(coalescer.id)) {
      const cacheToDbEdge = db ? edges.find((e) => e.to === db.id && reachable.has(e.from)) : undefined;
      steps.push({
        nodeId: db?.id ?? cache.id,
        edgeId: cacheToDbEdge?.id,
        title: "Cache stampede saturates primary database",
        detail:
          "All 500 misses fall through to the database concurrently. Connect a Miss Coalescer (or enable Idempotency/Singleflight on Link Service) to collapse them into 1 query.",
        status: "error",
      });
      return {
        incidentKey: "viral-cache-miss",
        incidentLabel: "Viral Cache Miss (500 Concurrent Requests)",
        ranAt,
        outcome: "partial",
        affectedNodeId: db?.id ?? cache.id,
        stalledEdgeId: cacheToDbEdge?.id ?? null,
        plainSummary:
          "Stampede detected: Cache is connected, but 500 simultaneous misses still hammer the database. Connect a Miss Coalescer (or enable Idempotency on a service between Cache and DB) and rerun.",
        unsupportedNotes,
        steps,
      };
    }

    const toCoalEdge = edges.find((e) => e.to === coalescer.id && reachable.has(e.from));
    steps.push({
      nodeId: coalescer.id,
      edgeId: toCoalEdge?.id,
      title: `${coalescer.label} collapses 500 misses into 1 fill`,
      detail: "499 callers wait briefly on the single in-flight database lookup.",
      status: "recovered",
    });

    if (db && reachable.has(db.id)) {
      const coalToDb = findEdgeBetween(edges, coalescer.id, db.id);
      steps.push({
        nodeId: db.id,
        edgeId: coalToDb?.id,
        title: `${db.label} executes 1 read and repopulates cache`,
        detail: "Database stays under 1% load and all 500 redirects succeed within SLO.",
        status: "ok",
      });
    }

    return {
      incidentKey: "viral-cache-miss",
      incidentLabel: "Viral Cache Miss (500 Concurrent Requests)",
      ranAt,
      outcome: "passed",
      affectedNodeId: coalescer.id,
      stalledEdgeId: null,
      plainSummary:
        "Passed: Your board's Cache + Coalescer collapses all 500 concurrent misses into a single database read and keeps p95 latency healthy.",
      unsupportedNotes,
      steps,
    };
  }

  if (challenge.id === "payment-integration") {
    const provider =
      findNode(nodes, (n) => n.kind === "external" || textOf(n).includes("provider") || textOf(n).includes("psp")) ??
      nodes[0];
    const intake = findNode(
      nodes,
      (n) => textOf(n).includes("webhook") || textOf(n).includes("intake") || n.kind === "gateway"
    );
    const payDb = findNode(
      nodes,
      (n) => n.kind === "database" || textOf(n).includes("pay-db") || textOf(n).includes("payment db")
    );
    const queue = findNode(nodes, (n) => n.kind === "queue" || textOf(n).includes("queue") || textOf(n).includes("inbox"));
    const worker = findNode(nodes, (n) => n.kind === "worker" || textOf(n).includes("worker"));
    const reconciler = findNode(nodes, (n) => textOf(n).includes("reconcil"));
    const orderSvc = findNode(nodes, (n) => textOf(n).includes("order"));

    const startIds = provider ? [provider.id] : nodes.slice(0, 1).map((n) => n.id);
    const reachable = reachableNodeIds(startIds, edges);
    const unsupportedNotes = detectUnsupportedNodes(nodes, edges, reachable);

    const hasDedupe =
      nodes.some((n) => n.idempotencyEnabled && reachable.has(n.id)) ||
      (intake && reachable.has(intake.id) && Boolean(payDb && reachable.has(payDb.id)));
    const hasAsyncDecouple =
      Boolean(queue && reachable.has(queue.id)) ||
      Boolean(worker && reachable.has(worker.id)) ||
      Boolean(reconciler && nodes.some((n) => n.id === reconciler.id)) ||
      edges.some((e) => e.kind === "async" && reachable.has(e.from));

    const steps: CurriculumLiveIncidentStep[] = [];
    if (provider) {
      steps.push({
        nodeId: provider.id,
        title: "Provider sends payment.succeeded webhook twice",
        detail: "Same provider_event_id arrives twice while Order Service experiences a 20s outage.",
        status: "slow",
      });
    }

    const firstTarget = intake ?? payDb ?? worker ?? orderSvc;
    const firstEdge = provider && firstTarget ? findEdgeBetween(edges, provider.id, firstTarget.id) : undefined;
    if (firstTarget && reachable.has(firstTarget.id)) {
      steps.push({
        nodeId: firstTarget.id,
        edgeId: firstEdge?.id,
        title: `${firstTarget.label} receives duplicate webhook`,
        detail: hasDedupe
          ? "Idempotency guard detects duplicate provider_event_id and drops the second write safely."
          : "No idempotency guard is enabled on this path — the duplicate event is processed a second time!",
        status: hasDedupe ? "ok" : "error",
      });
    }

    if (!hasDedupe) {
      return {
        incidentKey: "duplicate-webhook",
        incidentLabel: "Duplicate Webhook + Order Service Outage",
        ranAt,
        outcome: "failed",
        affectedNodeId: orderSvc?.id ?? firstTarget?.id ?? null,
        stalledEdgeId: firstEdge?.id ?? null,
        plainSummary:
          "Failed: Duplicate webhook triggered a second paid transition. Select Payment DB or Webhook Intake on My Board and toggle Idempotency ON, then rerun.",
        unsupportedNotes,
        steps,
      };
    }

    if (!hasAsyncDecouple) {
      const toOrderEdge = orderSvc ? edges.find((e) => e.to === orderSvc.id) : undefined;
      steps.push({
        nodeId: orderSvc?.id ?? payDb?.id ?? firstTarget?.id ?? "",
        edgeId: toOrderEdge?.id,
        title: "Order Service outage drops synchronous confirmation",
        detail:
          "Because confirmation runs synchronously with no Queue/Worker or Reconciliation Job, the order stays stuck in pending.",
        status: "error",
      });
      return {
        incidentKey: "duplicate-webhook",
        incidentLabel: "Duplicate Webhook + Order Service Outage",
        ranAt,
        outcome: "partial",
        affectedNodeId: orderSvc?.id ?? payDb?.id ?? null,
        stalledEdgeId: toOrderEdge?.id ?? null,
        plainSummary:
          "Partially safe: Duplicates are blocked, but Order Service's 20s outage leaves the order stuck in pending. Add an async Queue/Worker or Reconciliation Job and rerun.",
        unsupportedNotes,
        steps,
      };
    }

    const recoverNode = worker ?? reconciler ?? queue ?? payDb;
    if (recoverNode) {
      steps.push({
        nodeId: recoverNode.id,
        title: `${recoverNode.label} retries safely after outage`,
        detail: "Durable async handoff retries once Order Service recovers at t=20s.",
        status: "recovered",
      });
    }
    if (orderSvc) {
      const toOrder = edges.find((e) => e.to === orderSvc.id);
      steps.push({
        nodeId: orderSvc.id,
        edgeId: toOrder?.id,
        title: `${orderSvc.label} marks order paid exactly once`,
        detail: "100% of eligible orders recover with 0 duplicate paid transitions.",
        status: "ok",
      });
    }

    return {
      incidentKey: "duplicate-webhook",
      incidentLabel: "Duplicate Webhook + Order Service Outage",
      ranAt,
      outcome: "passed",
      affectedNodeId: recoverNode?.id ?? null,
      stalledEdgeId: null,
      plainSummary:
        "Passed: Duplicate webhook is deduplicated and async retry/reconciliation confirms the order exactly once after Order Service recovers.",
      unsupportedNotes,
      steps,
    };
  }

  if (challenge.id === "live-analytics") {
    const producer =
      findNode(nodes, (n) => n.kind === "actor" || n.kind === "client") ?? nodes[0];
    const log = findNode(
      nodes,
      (n) => n.kind === "queue" || textOf(n).includes("log") || textOf(n).includes("partition")
    );
    const consumer = findNode(
      nodes,
      (n) => n.kind === "worker" || textOf(n).includes("consumer") || textOf(n).includes("aggregat")
    );
    const store = findNode(
      nodes,
      (n) => n.kind === "database" || textOf(n).includes("dashboard") || textOf(n).includes("store")
    );

    const startIds = producer ? [producer.id] : [];
    const reachable = reachableNodeIds(startIds, edges);
    const unsupportedNotes = detectUnsupportedNodes(nodes, edges, reachable);

    const steps: CurriculumLiveIncidentStep[] = [];
    if (producer) {
      steps.push({
        nodeId: producer.id,
        title: "70% celebrity tenant skew + 5s late events arrive",
        detail: "One hot tenant generates 210 of 300 events/s while mobile batches arrive 5s late.",
        status: "slow",
      });
    }

    if (!log || !reachable.has(log.id)) {
      steps.push({
        nodeId: store?.id ?? producer?.id ?? "",
        title: "No Partitioned Log buffering skewed stream",
        detail: "Unbuffered spike hits downstream storage directly and drops late bursts.",
        status: "error",
      });
      return {
        incidentKey: "hot-partition",
        incidentLabel: "Hot Partition Skew (70% Single Tenant)",
        ranAt,
        outcome: "failed",
        affectedNodeId: store?.id ?? producer?.id ?? null,
        stalledEdgeId: null,
        plainSummary:
          "Failed: Add and connect a Partitioned Log (Queue) + Consumer/Aggregator so skewed events are buffered and partitioned.",
        unsupportedNotes,
        steps,
      };
    }

    const salted =
      Boolean(log.idempotencyEnabled) ||
      textOf(log).includes("salt") ||
      edges.some(
        (e) =>
          (e.from === log.id || e.to === log.id) &&
          e.label.toLowerCase().includes("salt")
      );

    const toLogEdge = edges.find((e) => e.to === log.id && reachable.has(e.from));
    steps.push({
      nodeId: log.id,
      edgeId: toLogEdge?.id,
      title: salted
        ? `${log.label} spreads hot key via salted partitions`
        : `Hot Partition 0 pinned at 210 ev/s (> 120/s cap)`,
      detail: salted
        ? "All 4 partitions stay balanced at 75 ev/s with 0s lag."
        : "Single tenant_id key overloads Partition 0 while Partitions 1–3 sit idle. Enable Idempotency/Salting on the Partitioned Log (or label its arrow 'salted') and rerun.",
      status: salted ? "recovered" : "error",
    });

    if (!salted) {
      const logToCons = consumer ? findEdgeBetween(edges, log.id, consumer.id) : undefined;
      return {
        incidentKey: "hot-partition",
        incidentLabel: "Hot Partition Skew (70% Single Tenant)",
        ranAt,
        outcome: "partial",
        affectedNodeId: log.id,
        stalledEdgeId: logToCons?.id ?? null,
        plainSummary:
          "Hot partition bottleneck: Partition 0 falls behind at 210 ev/s. Select your Partitioned Log, toggle Idempotency/Salting ON (or edit its edge label to include 'salted'), and rerun.",
        unsupportedNotes,
        steps,
      };
    }

    if (consumer && reachable.has(consumer.id)) {
      const logToCons = findEdgeBetween(edges, log.id, consumer.id);
      steps.push({
        nodeId: consumer.id,
        edgeId: logToCons?.id,
        title: `${consumer.label} folds 5s-late arrivals via watermark`,
        detail: "Idempotent upsert updates window v2 cleanly with >= 99% count accuracy.",
        status: "ok",
      });
    }

    return {
      incidentKey: "hot-partition",
      incidentLabel: "Hot Partition Skew (70% Single Tenant)",
      ranAt,
      outcome: "passed",
      affectedNodeId: log.id,
      stalledEdgeId: null,
      plainSummary:
        "Passed: Salted partition keys keep all 4 partitions balanced at 75 ev/s (0s lag) and late events fold cleanly into the dashboard rollup.",
      unsupportedNotes,
      steps,
    };
  }

  const startNode =
    findNode(nodes, (n) => n.kind === "actor" || n.kind === "client" || n.kind === "external") ??
    nodes[0];
  const reachable = startNode ? reachableNodeIds([startNode.id], edges) : new Set<string>();
  const unsupportedNotes = detectUnsupportedNodes(nodes, edges, reachable);

  const requiredTokens = challenge.deepDiveConstraint.requiredKeywordsOrComponents;
  const matchedNodes = nodes.filter(
    (n) =>
      reachable.has(n.id) &&
      requiredTokens.some((tok) => textOf(n).includes(tok.toLowerCase()))
  );

  const steps: CurriculumLiveIncidentStep[] = [];
  if (startNode) {
    steps.push({
      nodeId: startNode.id,
      title: `Incident starts: ${challenge.incident.title}`,
      detail: challenge.incident.expectedDivergence,
      status: "slow",
    });
  }

  if (matchedNodes.length === 0) {
    const firstConnected = nodes.find((n) => n.id !== startNode?.id && reachable.has(n.id)) ?? startNode;
    if (firstConnected) {
      steps.push({
        nodeId: firstConnected.id,
        title: `Bottleneck hits ${firstConnected.label}`,
        detail: `No reachable resilience component (${requiredTokens.join(", ")}) detected on My Board.`,
        status: "error",
      });
    }
    return {
      incidentKey: "generic",
      incidentLabel: challenge.incident.title,
      ranAt,
      outcome: "failed",
      affectedNodeId: firstConnected?.id ?? null,
      stalledEdgeId: null,
      plainSummary: `Failed: Connect a resilience component addressing ${challenge.deepDiveConstraint.title} (${requiredTokens.join(", ")}) on My Board and rerun.`,
      unsupportedNotes,
      steps,
    };
  }

  const hero = matchedNodes[0];
  const inEdge = edges.find((e) => e.to === hero.id && reachable.has(e.from));
  steps.push({
    nodeId: hero.id,
    edgeId: inEdge?.id,
    title: `${hero.label} absorbs ${challenge.deepDiveConstraint.title.toLowerCase()}`,
    detail:
      challenge.chapters[4]?.whyItWorks ??
      challenge.incident.expectedDivergence,
    status: "recovered",
  });

  return {
    incidentKey: "generic",
    incidentLabel: challenge.incident.title,
    ranAt,
    outcome: "passed",
    affectedNodeId: hero.id,
    stalledEdgeId: null,
    plainSummary: `Passed: Traffic routes through ${hero.label} and recovers cleanly from "${challenge.incident.title}".`,
    unsupportedNotes,
    steps,
  };
}
