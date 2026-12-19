import type {
  PracticeEdge,
  PracticeExercise,
  PracticeNode,
  PracticeSampleTrace,
  PracticeSimulationResult,
  SampleTraceHop,
  SimEvent,
  SimFrame,
  SimNodeSnapshot,
  TargetEvaluation,
} from "@/types/practice";

function hasDirectEdge(
  edges: PracticeEdge[],
  fromId: string,
  toId: string
): boolean {
  return edges.some((e) => e.from === fromId && e.to === toId);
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

function validateOrderQueue(
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): string[] {
  const errors: string[] = [];
  const api = nodes.find((n) => n.id === "order-api");
  const db = nodes.find((n) => n.id === "orders-db");
  const queues = nodes.filter((n) => n.kind === "queue");
  const workers = nodes.filter((n) => n.kind === "worker");

  if (!api || !db) {
    errors.push("Order API and Orders DB are required.");
    return errors;
  }
  if (queues.length === 0) {
    errors.push("Add an Event Queue to buffer incoming bursts.");
  }
  if (workers.length === 0) {
    errors.push("Add a Worker Pool to consume queued jobs.");
  }
  const connectedQueue = queues.find((q) => hasDirectEdge(edges, api.id, q.id));
  if (queues.length > 0 && !connectedQueue) {
    errors.push("Connect Order API → Event Queue.");
  }
  const connectedWorker =
    connectedQueue &&
    workers.find((w) => hasDirectEdge(edges, connectedQueue.id, w.id));
  if (connectedQueue && workers.length > 0 && !connectedWorker) {
    errors.push("Connect Event Queue → Worker Pool.");
  }
  if (
    connectedWorker &&
    !workers.some(
      (w) =>
        hasDirectEdge(edges, connectedQueue.id, w.id) &&
        hasDirectEdge(edges, w.id, db.id)
    )
  ) {
    errors.push("Connect Worker Pool → Orders DB.");
  }
  return errors;
}

function validateUrlShortener(
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): string[] {
  const errors: string[] = [];
  const clients = nodes.find((n) => n.id === "clients");
  const svc = nodes.find((n) => n.id === "link-svc");
  const db = nodes.find((n) => n.id === "primary-db");

  if (!clients || !svc || !db) {
    errors.push("Clients, Link Service, and Primary DB are required.");
    return errors;
  }
  if (!hasDirectEdge(edges, clients.id, svc.id)) {
    errors.push("Connect Clients → Link Service.");
  }
  if (!hasDirectEdge(edges, svc.id, db.id)) {
    errors.push("Connect Link Service → Primary DB for cache misses.");
  }
  return errors;
}

function validatePaymentCheckout(
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): string[] {
  const errors: string[] = [];
  const app = nodes.find((n) => n.id === "customer-app");
  const svc = nodes.find((n) => n.id === "payment-svc");
  const psp = nodes.find((n) => n.id === "psp");
  const db = nodes.find((n) => n.id === "payment-db");
  const ord = nodes.find((n) => n.id === "order-svc");

  if (!app || !svc || !psp || !db || !ord) {
    errors.push("All five core payment components are required.");
    return errors;
  }
  if (!hasDirectEdge(edges, app.id, svc.id)) {
    errors.push("Connect Customer App → Payment Service.");
  }
  if (!hasDirectEdge(edges, svc.id, db.id)) {
    errors.push("Connect Payment Service → Payment DB.");
  }
  if (!hasDirectEdge(edges, svc.id, psp.id)) {
    errors.push("Connect Payment Service → Payment Provider.");
  }
  if (!hasDirectEdge(edges, psp.id, svc.id)) {
    errors.push("Connect Payment Provider → Payment Service for webhooks.");
  }
  if (!hasDirectEdge(edges, svc.id, ord.id)) {
    errors.push("Connect Payment Service → Order Service.");
  }
  return errors;
}

export function validatePracticeArchitecture(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): string[] {
  if (exercise.id === "order-queue") return validateOrderQueue(nodes, edges);
  if (exercise.id === "url-shortener") return validateUrlShortener(nodes, edges);
  return validatePaymentCheckout(nodes, edges);
}

function simulateOrderQueue(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const api = nodes.find((n) => n.id === "order-api")!;
  const db = nodes.find((n) => n.id === "orders-db")!;
  const activeQueue = nodes.find(
    (n) => n.kind === "queue" && hasDirectEdge(edges, api.id, n.id)
  )!;
  const connectedWorkers = nodes.filter(
    (n) =>
      n.kind === "worker" &&
      hasDirectEdge(edges, activeQueue.id, n.id) &&
      hasDirectEdge(edges, n.id, db.id)
  );

  const maxBuffer = activeQueue.config.maxQueueDepth ?? 1500;
  const dbCap = db.config.offline ? 0 : db.config.capacityRps ?? 450;
  const apiCap = api.config.offline ? 0 : api.config.capacityRps ?? 300;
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

    let availableForDrain = queueDepth + acceptedByApi;
    if (availableForDrain > maxBuffer + effectiveDrainCap) {
      const overflow = availableForDrain - (maxBuffer + effectiveDrainCap);
      droppedThisSec += overflow;
      availableForDrain -= overflow;
    }

    const processedThisSec = Math.min(availableForDrain, effectiveDrainCap);
    queueDepth = Math.max(0, availableForDrain - processedThisSec);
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
    if (oldestJobAgeSec > maxOldestJobAgeSec) {
      maxOldestJobAgeSec = oldestJobAgeSec;
    }

    const workerUtil =
      totalWorkerCap > 0
        ? Math.min(100, Math.round((processedThisSec / totalWorkerCap) * 100))
        : 0;

    if (sec === 10) {
      events.push({
        id: "ev-burst-start",
        second: 10,
        severity: "info",
        title: "Burst started",
        detail: `Incoming load jumped from 80 to 150 jobs/sec for 20 seconds.`,
        nodeIds: [api.id, activeQueue.id],
      });
    }

    if (sec === 30) {
      events.push({
        id: "ev-burst-end",
        second: 30,
        severity: "info",
        title: "Burst ended",
        detail: `Incoming rate returned to 80 jobs/sec; ${queueDepth} jobs currently queued.`,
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
        detail: `Workers process ${effectiveDrainCap} jobs/sec while ${incoming} jobs/sec arrive.`,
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
        detail: `Queue buffer or service capacity exceeded; ${droppedThisSec} jobs dropped at t=${sec}s.`,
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
        detail:
          drainSecAfterBurst <= 10
            ? `Queue returned to 0 within the 10-second recovery target.`
            : `Queue cleared ${drainSecAfterBurst}s after burst ended (target: <= 10s).`,
        nodeIds: [activeQueue.id, ...connectedWorkers.map((w) => w.id)],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === api.id) {
        const u = apiCap > 0 ? Math.round((acceptedByApi / apiCap) * 100) : 100;
        nodeSnapshots[n.id] = {
          load: acceptedByApi,
          capacity: apiCap,
          utilizationPct: u,
          status: nodeStatus(u, n.config.offline),
        };
      } else if (n.id === activeQueue.id) {
        const u = Math.min(100, Math.round((queueDepth / maxBuffer) * 100));
        nodeSnapshots[n.id] = {
          load: queueDepth,
          capacity: maxBuffer,
          utilizationPct: u,
          queueDepth,
          status: queueDepth > maxBuffer * 0.75 ? "overloaded" : queueDepth > 0 ? "warning" : "healthy",
        };
      } else if (connectedWorkers.some((w) => w.id === n.id)) {
        const wCap = n.config.offline
          ? 0
          : (n.config.workers ?? 2) * (n.config.perWorkerRate ?? 60);
        const share = totalWorkerCap > 0 ? wCap / totalWorkerCap : 0;
        const wLoad = Math.round(processedThisSec * share);
        const u = wCap > 0 ? Math.min(100, Math.round((wLoad / wCap) * 100)) : 0;
        nodeSnapshots[n.id] = {
          load: wLoad,
          capacity: wCap,
          utilizationPct: u,
          status: nodeStatus(u, n.config.offline),
        };
      } else if (n.id === db.id) {
        const u = dbCap > 0 ? Math.round((processedThisSec / dbCap) * 100) : 100;
        nodeSnapshots[n.id] = {
          load: processedThisSec,
          capacity: dbCap,
          utilizationPct: u,
          status: nodeStatus(u, n.config.offline),
        };
      } else {
        nodeSnapshots[n.id] = {
          load: 0,
          capacity: n.config.capacityRps ?? 100,
          utilizationPct: 0,
          status: n.config.offline ? "offline" : "healthy",
        };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: processedThisSec,
      queueDepth,
      oldestJobAgeSec,
      workerUtilizationPct: workerUtil,
      p95LatencyMs: Math.round(28 + oldestJobAgeSec * 1000),
      errorRatePct:
        incoming > 0 ? Math.round((droppedThisSec / incoming) * 100) : 0,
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
      title: `Peak queue depth: ${peakQueueDepth} jobs`,
      detail: `Oldest waiting job reached ${maxOldestJobAgeSec}s at peak burst.`,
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
      detail: `Worker capacity (${effectiveDrainCap} jobs/sec) stayed ahead of the 150 jobs/sec burst.`,
      nodeIds: connectedWorkers.map((w) => w.id),
    });
  } else if (drainSecAfterBurst === null && queueDepth > 0) {
    events.push({
      id: "ev-not-drained",
      second: exercise.durationSec - 1,
      severity: "error",
      title: `Backlog still had ${queueDepth} jobs at end of run`,
      detail: `Workers did not drain the queue before the 15-second recovery window ended.`,
      nodeIds: [activeQueue.id, ...connectedWorkers.map((w) => w.id)],
    });
  }

  events.sort((a, b) => a.second - b.second);

  const finalQueueRemaining = frames[frames.length - 1]?.queueDepth ?? 0;
  const processedAll = totalDropped === 0 && finalQueueRemaining === 0;
  const drainedInTime =
    drainSecAfterBurst !== null && drainSecAfterBurst <= 10;

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "process-all",
      label: "Process every job",
      passed: processedAll,
      measured:
        totalDropped > 0
          ? `${totalDropped} dropped (${totalProcessed}/${totalArrived} processed)`
          : finalQueueRemaining > 0
            ? `${finalQueueRemaining} jobs still stuck in queue`
            : `${totalProcessed} / ${totalArrived} jobs processed (0 dropped)`,
      expected: "0 dropped, 0 remaining",
      explanation: processedAll
        ? "Every incoming job was accepted, queued, and written to Orders DB."
        : "Some jobs were either dropped or remained unprocessed at the end of the run.",
      relevantEventId: dropLogged
        ? "ev-jobs-dropped"
        : finalQueueRemaining > 0
          ? "ev-not-drained"
          : "ev-burst-start",
    },
    {
      targetId: "drain-10s",
      label: "Drain backlog within 10s after burst",
      passed: drainedInTime,
      measured:
        drainSecAfterBurst === null
          ? `Did not drain (${finalQueueRemaining} left after 15s)`
          : `${drainSecAfterBurst}s after burst ended`,
      expected: "<= 10s after burst ends",
      explanation: drainedInTime
        ? `At ${effectiveDrainCap} jobs/sec total worker capacity, the queue recovered in ${drainSecAfterBurst}s.`
        : `Peak backlog reached ${peakQueueDepth} jobs and took ${
            drainSecAfterBurst ?? ">15"
          }s to drain at ${effectiveDrainCap} jobs/sec worker capacity.`,
      relevantEventId:
        drainSecAfterBurst !== null
          ? "ev-backlog-drained"
          : "ev-not-drained",
    },
  ];

  const sampleFrame = frames[24] ?? frames[0];
  const sampleWait = sampleFrame.oldestJobAgeSec;
  const sampleTraceHops: SampleTraceHop[] = [
    {
      nodeId: api.id,
      nodeLabel: api.label,
      action: "POST /orders accepted job_burst_42",
      timing: "t=24.0s (+8 ms)",
      status: "ok",
    },
    {
      nodeId: activeQueue.id,
      nodeLabel: activeQueue.label,
      action:
        sampleWait > 0
          ? `Queued behind ${sampleFrame.queueDepth} jobs`
          : "Dispatched immediately (0 backlog)",
      timing: sampleWait > 0 ? `waited ${sampleWait}s` : "+4 ms",
      status: sampleWait > 3 ? "slow" : "ok",
    },
    {
      nodeId: connectedWorkers[0]?.id ?? "worker-pool",
      nodeLabel: connectedWorkers[0]?.label ?? "Worker Pool",
      action: `Processed by worker (${sampleFrame.workerUtilizationPct}% pool util)`,
      timing: "+18 ms",
      status: sampleFrame.workerUtilizationPct >= 98 ? "slow" : "ok",
    },
    {
      nodeId: db.id,
      nodeLabel: db.label,
      action: "Committed order row",
      timing: "+12 ms",
      status: db.config.offline ? "error" : "ok",
    },
  ];

  const baselineFrame = frames[4] ?? frames[0];
  const recoverySec =
    drainSecAfterBurst !== null ? burstEndSec + drainSecAfterBurst : exercise.durationSec - 1;
  const recoveryFrame = frames[Math.min(recoverySec, frames.length - 1)] ?? frames[frames.length - 1];

  const sampleTraces: PracticeSampleTrace[] = [
    {
      id: "trace-oq-baseline",
      subjectId: "job_base_104",
      arrivalSec: 4,
      stateLabel: "Completed (fast)",
      status: "ok",
      summary: `Arrived during 80 jobs/s baseline at t=4s; drained immediately with ${baselineFrame.queueDepth} queued.`,
      hops: [
        {
          nodeId: api.id,
          nodeLabel: api.label,
          action: "POST /orders accepted job_base_104",
          timing: "t=4.00s (+6 ms)",
          status: "ok",
        },
        {
          nodeId: activeQueue.id,
          nodeLabel: activeQueue.label,
          action: "Dispatched immediately (0 backlog)",
          timing: "t=4.01s (+3 ms)",
          status: "ok",
        },
        {
          nodeId: connectedWorkers[0]?.id ?? "worker-pool",
          nodeLabel: connectedWorkers[0]?.label ?? "Worker Pool",
          action: `Processed by worker (${baselineFrame.workerUtilizationPct}% pool util)`,
          timing: "t=4.03s (+16 ms)",
          status: "ok",
        },
        {
          nodeId: db.id,
          nodeLabel: db.label,
          action: "Committed order row",
          timing: "t=4.04s (+10 ms)",
          status: db.config.offline ? "error" : "ok",
        },
      ],
    },
    {
      id: "trace-oq-burst",
      subjectId: "job_burst_42",
      arrivalSec: 24,
      stateLabel: sampleWait > 3 ? `Delayed (${sampleWait}s wait)` : "Completed",
      status: sampleWait > 3 ? "slow" : "ok",
      summary: `Arrived during the 150 jobs/s burst at t=24s; waited ${sampleWait}s behind ${sampleFrame.queueDepth} jobs.`,
      hops: sampleTraceHops,
    },
    {
      id: "trace-oq-recovery",
      subjectId: "job_rec_819",
      arrivalSec: Math.min(34, exercise.durationSec - 1),
      stateLabel:
        recoveryFrame.queueDepth > 0
          ? `Still queued (${recoveryFrame.queueDepth} ahead)`
          : "Recovered",
      status: recoveryFrame.queueDepth > 0 ? "slow" : "ok",
      summary:
        recoveryFrame.queueDepth > 0
          ? `Entered during recovery while ${recoveryFrame.queueDepth} jobs were still clearing.`
          : `Processed cleanly after backlog cleared at t=${recoverySec}s.`,
      hops: [
        {
          nodeId: api.id,
          nodeLabel: api.label,
          action: "POST /orders accepted job_rec_819",
          timing: `t=${Math.min(34, exercise.durationSec - 1)}.0s (+7 ms)`,
          status: "ok",
        },
        {
          nodeId: activeQueue.id,
          nodeLabel: activeQueue.label,
          action:
            frames[Math.min(34, frames.length - 1)].queueDepth > 0
              ? `Queued behind ${frames[Math.min(34, frames.length - 1)].queueDepth} draining jobs`
              : "Queue empty — immediate dispatch",
          timing:
            frames[Math.min(34, frames.length - 1)].oldestJobAgeSec > 0
              ? `waited ${frames[Math.min(34, frames.length - 1)].oldestJobAgeSec}s`
              : "+4 ms",
          status:
            frames[Math.min(34, frames.length - 1)].oldestJobAgeSec > 2
              ? "slow"
              : "ok",
        },
        {
          nodeId: connectedWorkers[0]?.id ?? "worker-pool",
          nodeLabel: connectedWorkers[0]?.label ?? "Worker Pool",
          action: "Order finalized by worker",
          timing: "+18 ms",
          status: "ok",
        },
        {
          nodeId: db.id,
          nodeLabel: db.label,
          action: "Committed order row",
          timing: "+11 ms",
          status: db.config.offline ? "error" : "ok",
        },
      ],
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: {
      subjectId: "job_burst_42",
      summary: `Arrived during the 150 jobs/sec burst at t=24s; total wait in queue was ${sampleWait}s.`,
      hops: sampleTraceHops,
    },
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
      successRatePct:
        totalArrived > 0
          ? Number(((totalProcessed / totalArrived) * 100).toFixed(1))
          : 100,
      duplicatePaidTotal: 0,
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
  const cache = nodes.find(
    (n) => n.kind === "cache" && hasDirectEdge(edges, svc.id, n.id)
  );
  const replicas = nodes.filter(
    (n) => n.kind === "replica" && hasDirectEdge(edges, svc.id, n.id)
  );

  const dbCap = db.config.offline ? 0 : db.config.capacityRps ?? 240;
  const replicaCap = replicas.reduce(
    (s, r) => s + (r.config.offline ? 0 : r.config.capacityRps ?? 260),
    0
  );
  const totalReadDbCap = dbCap + replicaCap;
  const svcCap = svc.config.offline ? 0 : svc.config.capacityRps ?? 900;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];

  let totalArrived = 0;
  let totalProcessed = 0;
  let totalDropped = 0;
  let maxSpikeP95 = 0;
  let spikeOverloadLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalArrived += incoming;

    const inSpike = sec >= 10 && sec <= 24;
    const inScheduledOutage = sec >= 25 && sec <= 30;
    const cacheActive =
      Boolean(cache) && !cache?.config.offline && !inScheduledOutage;
    const hitRatio = cacheActive ? (cache?.config.cacheHitPct ?? 85) / 100 : 0;

    const acceptedBySvc = Math.min(incoming, svcCap);
    const cacheHits = Math.round(acceptedBySvc * hitRatio);
    const dbRequests = acceptedBySvc - cacheHits;
    const dbServed = Math.min(dbRequests, totalReadDbCap);
    const dropped = incoming - (cacheHits + dbServed);

    totalProcessed += cacheHits + dbServed;
    totalDropped += dropped;

    const dbRatio =
      totalReadDbCap > 0 ? dbRequests / totalReadDbCap : dbRequests > 0 ? 3 : 0;
    const dbLatency =
      totalReadDbCap === 0
        ? 450
        : 28 * (1 + Math.max(0, dbRatio - 0.5) * 4.8);
    const p95 = Math.round(
      10 + (1 - hitRatio) * dbLatency + (dropped > 0 ? 180 : 0)
    );
    if (inSpike && p95 > maxSpikeP95) maxSpikeP95 = p95;

    if (sec === 10) {
      events.push({
        id: "ev-viral-spike",
        second: 10,
        severity: "info",
        title: "Viral traffic spike (520 req/s)",
        detail: cache
          ? `Redis Cache absorbs ${Math.round(hitRatio * 100)}% of reads while ${dbRequests} req/s reach DB.`
          : `No cache connected — all 520 req/s hit Primary DB (${totalReadDbCap} req/s capacity).`,
        nodeIds: cache ? [svc.id, cache.id, db.id] : [svc.id, db.id],
      });
    }

    if (inSpike && dropped > 0 && !spikeOverloadLogged) {
      spikeOverloadLogged = true;
      events.push({
        id: "ev-db-overload",
        second: sec,
        severity: "error",
        title: "Primary DB overloaded during spike",
        detail: `${dbRequests} req/s exceeded ${totalReadDbCap} req/s DB capacity; p95 hit ${p95} ms.`,
        nodeIds: [db.id, svc.id],
      });
    }

    if (sec === 25) {
      events.push({
        id: "ev-cache-outage",
        second: 25,
        severity: dbRequests > totalReadDbCap ? "error" : "warning",
        title: "Cache outage window (6s)",
        detail:
          dbRequests > totalReadDbCap
            ? `All ${incoming} req/s fell through to DB and exceeded ${totalReadDbCap} req/s capacity.`
            : `All ${incoming} req/s fell through to DB (${Math.round(dbRatio * 100)}% load) and survived without drops.`,
        nodeIds: cache ? [cache.id, db.id] : [db.id],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === clients.id) {
        nodeSnapshots[n.id] = {
          load: incoming,
          capacity: 2000,
          utilizationPct: Math.round((incoming / 2000) * 100),
          status: "healthy",
        };
      } else if (n.id === svc.id) {
        const u = svcCap > 0 ? Math.round((acceptedBySvc / svcCap) * 100) : 100;
        nodeSnapshots[n.id] = {
          load: acceptedBySvc,
          capacity: svcCap,
          utilizationPct: u,
          status: nodeStatus(u, n.config.offline),
        };
      } else if (cache && n.id === cache.id) {
        const cCap = cache.config.capacityRps ?? 1500;
        const u = cacheActive ? Math.round((cacheHits / cCap) * 100) : 0;
        nodeSnapshots[n.id] = {
          load: cacheHits,
          capacity: cCap,
          utilizationPct: u,
          status: cacheActive ? nodeStatus(u, false) : "offline",
        };
      } else if (n.id === db.id) {
        const share = totalReadDbCap > 0 ? dbCap / totalReadDbCap : 1;
        const load = Math.round(dbRequests * share);
        const u = dbCap > 0 ? Math.min(150, Math.round((load / dbCap) * 100)) : 100;
        nodeSnapshots[n.id] = {
          load,
          capacity: dbCap,
          utilizationPct: Math.min(100, u),
          status: nodeStatus(u, n.config.offline),
        };
      } else if (replicas.some((r) => r.id === n.id)) {
        const rCap = n.config.offline ? 0 : n.config.capacityRps ?? 260;
        const share = totalReadDbCap > 0 ? rCap / totalReadDbCap : 0;
        const load = Math.round(dbRequests * share);
        const u = rCap > 0 ? Math.min(100, Math.round((load / rCap) * 100)) : 0;
        nodeSnapshots[n.id] = {
          load,
          capacity: rCap,
          utilizationPct: u,
          status: nodeStatus(u, n.config.offline),
        };
      } else {
        nodeSnapshots[n.id] = {
          load: 0,
          capacity: n.config.capacityRps ?? 100,
          utilizationPct: 0,
          status: n.config.offline ? "offline" : "healthy",
        };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: cacheHits + dbServed,
      queueDepth: 0,
      oldestJobAgeSec: 0,
      workerUtilizationPct: Math.min(100, Math.round(dbRatio * 100)),
      p95LatencyMs: p95,
      errorRatePct: incoming > 0 ? Math.round((dropped / incoming) * 100) : 0,
      droppedTotal: totalDropped,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const successRatePct =
    totalArrived > 0
      ? Number(((totalProcessed / totalArrived) * 100).toFixed(1))
      : 100;
  const p95Pass = maxSpikeP95 <= 60;
  const successPass = successRatePct >= 99;

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "spike-p95",
      label: "Keep viral spike p95 latency <= 60 ms",
      passed: p95Pass,
      measured: `${maxSpikeP95} ms peak p95`,
      expected: "<= 60 ms",
      explanation: p95Pass
        ? `Redis Cache absorbed the viral spike so p95 latency stayed at ${maxSpikeP95} ms.`
        : `Without enough cache hit coverage, Primary DB saturated and pushed p95 latency to ${maxSpikeP95} ms.`,
      relevantEventId: spikeOverloadLogged ? "ev-db-overload" : "ev-viral-spike",
    },
    {
      targetId: "success-99",
      label: "Keep overall success rate >= 99%",
      passed: successPass,
      measured: `${successRatePct}% served (${totalDropped} dropped)`,
      expected: ">= 99% served",
      explanation: successPass
        ? `Your architecture served ${successRatePct}% of requests across both the viral spike and the 6s cache outage.`
        : `${totalDropped} requests were dropped when database load exceeded ${totalReadDbCap} req/s.`,
      relevantEventId: spikeOverloadLogged ? "ev-db-overload" : "ev-cache-outage",
    },
  ];

  const hops: SampleTraceHop[] = [
    {
      nodeId: clients.id,
      nodeLabel: clients.label,
      action: "GET /s/launch-26 during 520 req/s spike",
      timing: "t=15.0s",
      status: "ok",
    },
    {
      nodeId: svc.id,
      nodeLabel: svc.label,
      action: cache ? "Checked Redis Cache first" : "No cache wired — queried Primary DB directly",
      timing: "+6 ms",
      status: "ok",
    },
    cache
      ? {
          nodeId: cache.id,
          nodeLabel: cache.label,
          action: `Cache hit (${cache.config.cacheHitPct ?? 85}% hit rate) → 302 Redirect`,
          timing: "+3 ms",
          status: "ok",
        }
      : {
          nodeId: db.id,
          nodeLabel: db.label,
          action: "Primary DB saturated (520 / 240 req/s)",
          timing: `+${maxSpikeP95} ms`,
          status: "error",
        },
  ];

  const usTraces: PracticeSampleTrace[] = [
    {
      id: "trace-us-spike",
      subjectId: "GET /s/launch-26",
      arrivalSec: 15,
      stateLabel: cache ? "Cache hit (9 ms)" : `DB saturated (${maxSpikeP95} ms)`,
      status: cache ? "ok" : "error",
      summary: cache
        ? `Served from ${cache.label} in ~9 ms during the 520 req/s viral spike.`
        : `Hit saturated Primary DB directly during the viral spike (${maxSpikeP95} ms p95).`,
      hops,
    },
    {
      id: "trace-us-outage",
      subjectId: "GET /s/promo-9",
      arrivalSec: 27,
      stateLabel: totalReadDbCap >= 220 ? "Fallback served" : "Dropped on outage",
      status: totalReadDbCap >= 220 ? "slow" : "error",
      summary:
        "Arrived during the 6-second cache outage window (220 req/s); fell through directly to Primary DB.",
      hops: [
        {
          nodeId: clients.id,
          nodeLabel: clients.label,
          action: "GET /s/promo-9 during cache outage",
          timing: "t=27.0s",
          status: "ok",
        },
        {
          nodeId: svc.id,
          nodeLabel: svc.label,
          action: "Cache unavailable — fell back to database",
          timing: "+8 ms",
          status: "slow",
        },
        {
          nodeId: db.id,
          nodeLabel: db.label,
          action:
            totalReadDbCap >= 220
              ? "Primary DB served fallback lookup (220/240 req/s)"
              : "Database capacity exceeded during outage",
          timing: totalReadDbCap >= 220 ? "+38 ms" : "503 Timeout",
          status: totalReadDbCap >= 220 ? "slow" : "error",
        },
      ],
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: {
      subjectId: "GET /s/launch-26",
      summary: cache
        ? `Served from ${cache.label} in ~9 ms during the viral spike.`
        : `Hit saturated Primary DB directly during the viral spike (${maxSpikeP95} ms p95).`,
      hops,
    },
    sampleTraces: usTraces,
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
      recoveredSec: 31,
      spikeP95LatencyMs: maxSpikeP95,
      successRatePct,
      duplicatePaidTotal: 0,
    },
  };
}

function simulatePaymentCheckout(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): PracticeSimulationResult {
  const app = nodes.find((n) => n.id === "customer-app")!;
  const svc = nodes.find((n) => n.id === "payment-svc")!;
  const psp = nodes.find((n) => n.id === "psp")!;
  const db = nodes.find((n) => n.id === "payment-db")!;
  const ord = nodes.find((n) => n.id === "order-svc")!;
  const idempStore = nodes.find(
    (n) => n.kind === "idempotency" && hasDirectEdge(edges, svc.id, n.id)
  );

  const hasIdempotency =
    Boolean(svc.config.idempotencyEnabled) ||
    (Boolean(idempStore) && !idempStore?.config.offline);

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];

  let totalArrived = 0;
  let totalConfirmed = 0;
  let duplicatePaidTotal = 0;
  let dupEventLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalArrived += incoming;
    const inRetryWindow = sec >= 10 && sec <= 23;
    const repeatedWebhooks = inRetryWindow ? Math.round(incoming * 0.2) : 0;

    const svcUp = !svc.config.offline && !psp.config.offline && !db.config.offline && !ord.config.offline;
    const confirmedThisSec = svcUp ? incoming : 0;
    totalConfirmed += confirmedThisSec;

    const dupThisSec = svcUp && !hasIdempotency ? repeatedWebhooks : 0;
    duplicatePaidTotal += dupThisSec;

    if (sec === 10) {
      events.push({
        id: "ev-delayed-webhooks",
        second: 10,
        severity: "info",
        title: "Delayed & repeated webhooks began",
        detail: "PSP began delivering webhooks 4s late and retrying 20% of deliveries.",
        nodeIds: [psp.id, svc.id],
      });
    }

    if (dupThisSec > 0 && !dupEventLogged) {
      dupEventLogged = true;
      events.push({
        id: "ev-dup-paid",
        second: sec,
        severity: "error",
        title: "Duplicate paid transition sent to Order Service",
        detail:
          "Without idempotency deduplication, repeated PSP webhooks marked the same orders paid more than once.",
        nodeIds: [svc.id, ord.id],
      });
    }

    if (sec === 14 && hasIdempotency) {
      events.push({
        id: "ev-deduped",
        second: 14,
        severity: "success",
        title: "Repeated webhooks safely deduplicated",
        detail: idempStore
          ? `${idempStore.label} detected duplicate webhook keys and returned 200 OK without re-updating Order Service.`
          : "Payment Service idempotency key check ignored duplicate webhooks safely.",
        nodeIds: idempStore ? [svc.id, idempStore.id] : [svc.id, db.id],
      });
    }

    const totalWebhookLoad = incoming + repeatedWebhooks;
    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      const cap = n.config.offline ? 0 : n.config.capacityRps ?? 300;
      const load =
        n.id === svc.id || n.id === psp.id
          ? totalWebhookLoad
          : n.id === ord.id
            ? confirmedThisSec + dupThisSec
            : n.id === idempStore?.id
              ? totalWebhookLoad
              : incoming;
      const u = cap > 0 ? Math.min(100, Math.round((load / cap) * 100)) : 100;
      nodeSnapshots[n.id] = {
        load,
        capacity: cap,
        utilizationPct: u,
        status:
          n.id === ord.id && dupThisSec > 0
            ? "overloaded"
            : nodeStatus(u, n.config.offline),
      };
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: confirmedThisSec,
      queueDepth: 0,
      oldestJobAgeSec: inRetryWindow ? 4 : 0,
      workerUtilizationPct: Math.round((totalWebhookLoad / 240) * 100),
      p95LatencyMs: inRetryWindow ? 145 : 88,
      errorRatePct: svcUp ? 0 : 100,
      droppedTotal: totalArrived - totalConfirmed,
      duplicatePaidTotal,
      nodeSnapshots,
    });
  }

  const zeroDuplicates = duplicatePaidTotal === 0;
  const confirmedAll = totalConfirmed === totalArrived;

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "zero-duplicates",
      label: "Mark each paid order exactly once",
      passed: zeroDuplicates,
      measured:
        duplicatePaidTotal === 0
          ? "0 duplicate paid updates"
          : `${duplicatePaidTotal} duplicate paid updates`,
      expected: "0 duplicate paid updates",
      explanation: zeroDuplicates
        ? "Idempotency protection deduplicated all repeated PSP webhooks."
        : `Repeated webhooks caused ${duplicatePaidTotal} duplicate mark-paid calls to Order Service.`,
      relevantEventId: zeroDuplicates ? "ev-deduped" : "ev-dup-paid",
    },
    {
      targetId: "confirm-all",
      label: "Confirm 100% of valid webhooks",
      passed: confirmedAll,
      measured: `${totalConfirmed} / ${totalArrived} confirmed`,
      expected: "100% confirmed",
      explanation: confirmedAll
        ? "All valid checkouts, including 4s-delayed webhooks, confirmed cleanly."
        : "One or more components were offline during webhook confirmation.",
      relevantEventId: "ev-delayed-webhooks",
    },
  ];

  const hops: SampleTraceHop[] = [
    {
      nodeId: app.id,
      nodeLabel: app.label,
      action: "POST /checkout for order_9041",
      timing: "t=11.0s",
      status: "ok",
    },
    {
      nodeId: psp.id,
      nodeLabel: psp.label,
      action: "Delivered webhook #1 (4s delayed) + retry #2",
      timing: "t=15.0s & 15.6s",
      status: "slow",
    },
    {
      nodeId: idempStore ? idempStore.id : svc.id,
      nodeLabel: idempStore ? idempStore.label : svc.label,
      action: hasIdempotency
        ? "Webhook #1 confirmed; retry #2 deduplicated (200 OK)"
        : "Processed BOTH webhook #1 and retry #2 without dedupe",
      timing: "+9 ms",
      status: hasIdempotency ? "ok" : "error",
    },
    {
      nodeId: ord.id,
      nodeLabel: ord.label,
      action: hasIdempotency
        ? "order_9041 marked paid once"
        : "order_9041 marked paid TWICE (duplicate event!)",
      timing: "+14 ms",
      status: hasIdempotency ? "ok" : "error",
    },
  ];

  const pcTraces: PracticeSampleTrace[] = [
    {
      id: "trace-pc-dup",
      subjectId: "order_9041",
      arrivalSec: 15,
      stateLabel: hasIdempotency ? "Paid once (deduped)" : "Paid twice (duplicate)",
      status: hasIdempotency ? "ok" : "error",
      summary: hasIdempotency
        ? "Delayed webhook confirmed once; duplicate retry safely ignored."
        : "Duplicate webhook caused order_9041 to be marked paid twice.",
      hops,
    },
    {
      id: "trace-pc-normal",
      subjectId: "order_8820",
      arrivalSec: 4,
      stateLabel: "Paid once",
      status: "ok",
      summary: "Normal checkout during steady phase confirmed cleanly on first webhook.",
      hops: [
        {
          nodeId: app.id,
          nodeLabel: app.label,
          action: "POST /checkout for order_8820",
          timing: "t=4.0s",
          status: "ok",
        },
        {
          nodeId: svc.id,
          nodeLabel: svc.label,
          action: "Created pending payment attempt",
          timing: "+11 ms",
          status: "ok",
        },
        {
          nodeId: psp.id,
          nodeLabel: psp.label,
          action: "Delivered payment.succeeded webhook",
          timing: "+62 ms",
          status: "ok",
        },
        {
          nodeId: ord.id,
          nodeLabel: ord.label,
          action: "order_8820 marked paid",
          timing: "+15 ms",
          status: "ok",
        },
      ],
    },
  ];

  return {
    valid: true,
    validationErrors: [],
    frames,
    events,
    sampleTrace: {
      subjectId: "order_9041",
      summary: hasIdempotency
        ? "Delayed webhook confirmed once; duplicate retry safely ignored."
        : "Duplicate webhook caused order_9041 to be marked paid twice.",
      hops,
    },
    sampleTraces: pcTraces,
    evaluations,
    allPassed: evaluations.every((e) => e.passed),
    summaryMetrics: {
      totalArrived,
      totalProcessed: totalConfirmed,
      totalDropped: totalArrived - totalConfirmed,
      peakQueueDepth: 0,
      maxOldestJobAgeSec: 4,
      drainSecondsAfterBurst: 0,
      burstStartSec: 10,
      burstEndSec: 23,
      recoveredSec: 24,
      spikeP95LatencyMs: 145,
      successRatePct:
        totalArrived > 0
          ? Number(((totalConfirmed / totalArrived) * 100).toFixed(1))
          : 100,
      duplicatePaidTotal,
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
        explanation: "Architecture could not run due to missing connections.",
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

  if (exercise.id === "order-queue") {
    return simulateOrderQueue(exercise, nodes, edges);
  }
  if (exercise.id === "url-shortener") {
    return simulateUrlShortener(exercise, nodes, edges);
  }
  return simulatePaymentCheckout(exercise, nodes, edges);
}
