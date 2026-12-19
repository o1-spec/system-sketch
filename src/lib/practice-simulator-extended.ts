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

export function validateExtendedExercise(
  exercise: PracticeExercise,
  nodes: PracticeNode[],
  edges: PracticeEdge[]
): string[] {
  const errors: string[] = [];

  if (exercise.id === "message-search") {
    const api = nodes.find((n) => n.id === "chat-api");
    const store = nodes.find((n) => n.id === "msg-store");
    const q = nodes.find((n) => n.id === "idx-queue");
    const w = nodes.find((n) => n.id === "idx-workers");
    const sa = nodes.find((n) => n.id === "shard-a");
    const sb = nodes.find((n) => n.id === "shard-b");
    if (!api || !store || !q || !w || !sa || !sb) {
      return ["Chat API, Message Store, Indexing Queue, Batch Workers, and both Search Shards are required."];
    }
    if (!hasDirectEdge(edges, api.id, store.id)) errors.push("Connect Chat API → Message Store.");
    if (!hasDirectEdge(edges, api.id, q.id)) errors.push("Connect Chat API → Indexing Queue.");
    if (!hasDirectEdge(edges, q.id, w.id)) errors.push("Connect Indexing Queue → Batch Workers.");
    if (!hasDirectEdge(edges, w.id, sa.id)) errors.push("Connect Batch Workers → Search Shard A.");
    if (!hasDirectEdge(edges, w.id, sb.id)) errors.push("Connect Batch Workers → Search Shard B.");
    return errors;
  }

  if (exercise.id === "ride-dispatch") {
    const stream = nodes.find((n) => n.id === "loc-stream");
    const geo = nodes.find((n) => n.id === "geo-idx");
    const match = nodes.find((n) => n.id === "match-svc");
    const db = nodes.find((n) => n.id === "assign-db");
    if (!stream || !geo || !match || !db) return ["Driver Stream, Geo Index, Matching Service, and Assignment Store are required."];
    if (!hasDirectEdge(edges, stream.id, geo.id)) errors.push("Connect Driver Stream → Geo Index.");
    if (!hasDirectEdge(edges, geo.id, match.id)) errors.push("Connect Geo Index → Matching Service.");
    if (!hasDirectEdge(edges, match.id, db.id)) errors.push("Connect Matching Service → Assignment Store.");
    return errors;
  }

  if (exercise.id === "video-premiere") {
    const players = nodes.find((n) => n.id === "players");
    const cache = nodes.find((n) => n.id === "edge-cache");
    const origin = nodes.find((n) => n.id === "origin-store");
    if (!players || !cache || !origin) return ["Video Players, Regional Cache, and Origin Store are required."];
    if (!hasDirectEdge(edges, players.id, cache.id)) errors.push("Connect Video Players → Regional Cache.");
    if (!hasDirectEdge(edges, cache.id, origin.id)) errors.push("Connect Regional Cache → Origin Store.");
    return errors;
  }

  const prod = nodes.find((n) => n.id === "producers");
  const log = nodes.find((n) => n.id === "event-log");
  const cons = nodes.find((n) => n.id === "consumers");
  const agg = nodes.find((n) => n.id === "aggregator");
  const db = nodes.find((n) => n.id === "dash-db");
  if (!prod || !log || !cons || !agg || !db) return ["Event Producers, Partitioned Log, Consumer Group, Window Aggregator, and Dashboard Store are required."];
  if (!hasDirectEdge(edges, prod.id, log.id)) errors.push("Connect Event Producers → Partitioned Log.");
  if (!hasDirectEdge(edges, log.id, cons.id)) errors.push("Connect Partitioned Log → Consumer Group.");
  if (!hasDirectEdge(edges, cons.id, agg.id)) errors.push("Connect Consumer Group → Window Aggregator.");
  if (!hasDirectEdge(edges, agg.id, db.id)) errors.push("Connect Window Aggregator → Dashboard Store.");
  return errors;
}

export function simulateMessageSearch(
  exercise: PracticeExercise,
  nodes: PracticeNode[]
): PracticeSimulationResult {
  const api = nodes.find((n) => n.id === "chat-api")!;
  const store = nodes.find((n) => n.id === "msg-store")!;
  const q = nodes.find((n) => n.id === "idx-queue")!;
  const worker = nodes.find((n) => n.id === "idx-workers")!;
  const shardA = nodes.find((n) => n.id === "shard-a")!;
  const shardB = nodes.find((n) => n.id === "shard-b")!;

  const workersCount = worker.config.offline ? 0 : worker.config.workers ?? 2;
  const perWorkerRate = worker.config.perWorkerRate ?? 110;
  const totalWorkerCap = workersCount * perWorkerRate;
  const grouping = worker.config.batchGrouping ?? "global";
  const shardACap = shardA.config.capacityRps ?? 180;
  const shardBBaseCap = shardB.config.capacityRps ?? 180;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];

  let backlogA = 0;
  let backlogB = 0;
  let maxLagA = 0;
  let maxLagB = 0;
  let recoverySecAfterIncident: number | null = null;
  let totalArrived = 0;
  let totalIndexed = 0;
  let slowLogged = false;
  let holLogged = false;
  const incidentEndSec = 22;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    const inA = Math.round(incoming / 2);
    const inB = incoming - inA;
    totalArrived += incoming;

    const inSlowdown = sec >= 10 && sec <= 22;
    const shardBCap = inSlowdown ? Math.round(shardBBaseCap * 0.35) : shardBBaseCap;

    if (sec === 10 && !slowLogged) {
      slowLogged = true;
      events.push({
        id: "ev-ms-slow",
        second: 10,
        severity: "error",
        title: "Search Shard B slowed to 35% speed",
        detail: `Shard B throughput dropped from ${shardBBaseCap} to ${shardBCap} msg/s for 13 seconds.`,
        nodeIds: [shardB.id, worker.id],
      });
    }

    if (sec === 23) {
      events.push({
        id: "ev-ms-shard-ok",
        second: 23,
        severity: "info",
        title: "Search Shard B speed restored",
        detail: `Shard B returned to ${shardBBaseCap} msg/s; draining ${backlogB} queued Shard B messages.`,
        nodeIds: [shardB.id, q.id],
      });
    }

    backlogA += inA;
    backlogB += inB;

    let doneA = 0;
    let doneB = 0;

    if (grouping === "global" && inSlowdown) {
      const stalledCapPerShard = Math.min(Math.floor(totalWorkerCap / 2), shardBCap);
      doneA = Math.min(backlogA, stalledCapPerShard);
      doneB = Math.min(backlogB, stalledCapPerShard);
      if (!holLogged && backlogA - doneA > 0) {
        holLogged = true;
        events.push({
          id: "ev-ms-hol",
          second: sec,
          severity: "warning",
          title: "Head-of-line blocking hit healthy Shard A",
          detail: "Global batching stalled shared workers behind slow Shard B, delaying healthy Shard A too.",
          nodeIds: [worker.id, shardA.id, shardB.id],
        });
      }
    } else {
      const capA = Math.min(shardACap, Math.floor(totalWorkerCap * 0.55));
      doneA = Math.min(backlogA, capA);
      const remainingWorkerCap = Math.max(0, totalWorkerCap - doneA);
      doneB = Math.min(backlogB, Math.min(shardBCap, remainingWorkerCap));
    }

    backlogA -= doneA;
    backlogB -= doneB;
    totalIndexed += doneA + doneB;

    const lagA = Number((backlogA / Math.max(1, inA)).toFixed(1));
    const lagB = Number((backlogB / Math.max(1, inB)).toFixed(1));
    if (lagA > maxLagA) maxLagA = lagA;
    if (lagB > maxLagB) maxLagB = lagB;

    if (sec > incidentEndSec && recoverySecAfterIncident === null && backlogB === 0) {
      recoverySecAfterIncident = sec - incidentEndSec;
      events.push({
        id: "ev-ms-recovered",
        second: sec,
        severity: recoverySecAfterIncident <= 10 ? "success" : "warning",
        title: `Shard B caught up in ${recoverySecAfterIncident}s`,
        detail:
          recoverySecAfterIncident <= 10
            ? "Shard B indexing backlog cleared within the 10-second freshness target."
            : `Shard B took ${recoverySecAfterIncident}s to recover (target <= 10s).`,
        nodeIds: [shardB.id, worker.id],
      });
    }

    const totalQueue = backlogA + backlogB;
    const writeP95 = 24;
    const workerUtil = totalWorkerCap > 0 ? Math.min(100, Math.round(((doneA + doneB) / totalWorkerCap) * 100)) : 0;

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === api.id || n.id === store.id) {
        const cap = n.config.capacityRps ?? 500;
        nodeSnapshots[n.id] = {
          load: incoming,
          capacity: cap,
          utilizationPct: Math.round((incoming / cap) * 100),
          status: "healthy",
        };
      } else if (n.id === q.id) {
        const cap = n.config.maxQueueDepth ?? 3000;
        nodeSnapshots[n.id] = {
          load: totalQueue,
          capacity: cap,
          utilizationPct: Math.min(100, Math.round((totalQueue / cap) * 100)),
          queueDepth: totalQueue,
          downstreamImpact: totalQueue > 200 ? "Batch Workers & Search Shards lagging" : undefined,
          status: totalQueue > 600 ? "overloaded" : totalQueue > 0 ? "warning" : "healthy",
        };
      } else if (n.id === worker.id) {
        nodeSnapshots[n.id] = {
          load: doneA + doneB,
          capacity: totalWorkerCap,
          utilizationPct: workerUtil,
          downstreamImpact:
            grouping === "global" && inSlowdown
              ? "Head-of-line blocking stalls Shard A"
              : undefined,
          status: grouping === "global" && inSlowdown ? "overloaded" : nodeStatus(workerUtil, n.config.offline),
        };
      } else if (n.id === shardA.id) {
        const u = Math.min(100, Math.round((doneA / shardACap) * 100));
        nodeSnapshots[n.id] = {
          load: doneA,
          capacity: shardACap,
          utilizationPct: u,
          lagSec: lagA,
          status: lagA > 2 ? "warning" : "healthy",
        };
      } else if (n.id === shardB.id) {
        const u = shardBCap > 0 ? Math.min(100, Math.round((doneB / shardBCap) * 100)) : 100;
        nodeSnapshots[n.id] = {
          load: doneB,
          capacity: shardBCap,
          utilizationPct: u,
          lagSec: lagB,
          downstreamImpact: inSlowdown ? "Growing Shard B indexing backlog" : undefined,
          status: inSlowdown ? "overloaded" : lagB > 2 ? "warning" : "healthy",
        };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: doneA + doneB,
      queueDepth: totalQueue,
      secondaryValue: lagB,
      oldestJobAgeSec: Math.max(lagA, lagB),
      workerUtilizationPct: workerUtil,
      p95LatencyMs: writeP95,
      errorRatePct: 0,
      droppedTotal: 0,
      duplicatePaidTotal: 0,
      shardALagSec: lagA,
      shardBLagSec: lagB,
      nodeSnapshots,
    });
  }

  const writeOk = true;
  const shardAOk = maxLagA <= 2.0;
  const budgetOk = workersCount <= 4;
  const shardBOk = recoverySecAfterIncident !== null && recoverySecAfterIncident <= 10 && budgetOk;

  const sampleTraces: PracticeSampleTrace[] = [
    {
      id: "trace-ms-shardb",
      subjectId: "msg_ch9_4821",
      arrivalSec: 16,
      stateLabel: shardBOk ? `Searchable after ${maxLagB}s lag` : `Delayed (${maxLagB}s lag)`,
      status: shardBOk ? "slow" : "error",
      summary: `Chat write committed in 24 ms; async Shard B indexing waited behind slow shard and caught up in ${recoverySecAfterIncident ?? ">17"}s.`,
      hops: [
        { nodeId: api.id, nodeLabel: api.label, action: "POST /channels/9/messages accepted", timing: "t=16.00s (+8 ms)", status: "ok" },
        { nodeId: store.id, nodeLabel: store.label, action: "Message committed (visible in chat)", timing: "t=16.02s (+16 ms)", status: "ok" },
        { nodeId: q.id, nodeLabel: q.label, action: "Enqueued async search index event", timing: "t=16.03s", queueWait: `${maxLagB}s`, status: maxLagB > 3 ? "slow" : "ok" },
        { nodeId: worker.id, nodeLabel: worker.label, action: `Batched (${grouping === "by-shard" ? "isolated by shard" : "global FIFO batch"})`, timing: "+14 ms", status: grouping === "by-shard" ? "ok" : "error" },
        { nodeId: shardB.id, nodeLabel: shardB.label, action: "Indexed and searchable in Shard B", timing: `+${maxLagB}s`, status: shardBOk ? "slow" : "error" },
      ],
    },
    {
      id: "trace-ms-sharda",
      subjectId: "msg_ch2_1104",
      arrivalSec: 16,
      stateLabel: shardAOk ? "Searchable immediately" : `Stalled by Shard B (${maxLagA}s)`,
      status: shardAOk ? "ok" : "error",
      summary: shardAOk
        ? "By-shard batching isolated healthy Shard A so channel #2 stayed searchable in < 1s."
        : "Global batching caused slow Shard B to stall healthy Shard A.",
      hops: [
        { nodeId: api.id, nodeLabel: api.label, action: "POST /channels/2/messages accepted", timing: "t=16.00s (+8 ms)", status: "ok" },
        { nodeId: store.id, nodeLabel: store.label, action: "Message committed", timing: "+15 ms", status: "ok" },
        { nodeId: worker.id, nodeLabel: worker.label, action: shardAOk ? "Isolated Shard A batch flushed" : "Blocked behind slow Shard B batch", timing: shardAOk ? "+12 ms" : `+${maxLagA}s`, status: shardAOk ? "ok" : "error" },
        { nodeId: shardA.id, nodeLabel: shardA.label, action: "Indexed in Shard A", timing: shardAOk ? "+18 ms" : `+${maxLagA}s`, status: shardAOk ? "ok" : "error" },
      ],
    },
  ];

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "chat-write-p95",
      label: "Keep message write p95 <= 45 ms",
      passed: writeOk,
      measured: "24 ms write p95",
      expected: "<= 45 ms",
      howMeasured: "Peak p95 latency on synchronous Chat API → Message Store path.",
      explanation: "Decoupling indexing behind Indexing Queue kept live chat writes fast.",
      relevantEventId: "ev-ms-slow",
      relevantTraceId: "trace-ms-shardb",
    },
    {
      targetId: "shard-a-fresh",
      label: "Keep healthy Shard A lag <= 2.0s",
      passed: shardAOk,
      measured: `${maxLagA}s peak Shard A lag`,
      expected: "<= 2.0s",
      howMeasured: "Maximum indexing lag measured on healthy Search Shard A.",
      explanation: shardAOk
        ? "Grouping batches by destination shard isolated Shard A from Shard B's slowdown."
        : "Global batch grouping caused head-of-line blocking; switch Batch Workers to By Shard.",
      relevantEventId: shardAOk ? "ev-ms-slow" : "ev-ms-hol",
      relevantTraceId: "trace-ms-sharda",
    },
    {
      targetId: "shard-b-recover",
      label: "Recover Shard B within <= 10s (<= 4 workers)",
      passed: shardBOk,
      measured: `${recoverySecAfterIncident ?? ">17"}s recovery (${workersCount}/4 workers)`,
      expected: "<= 10s & <= 4 workers",
      howMeasured: "Seconds after t=22s until Shard B backlog returned to 0, within 4-worker budget.",
      explanation: shardBOk
        ? `Shard B caught up in ${recoverySecAfterIncident}s using ${workersCount} workers.`
        : !budgetOk
          ? `Using ${workersCount} workers exceeds the 4-worker budget.`
          : "Increase Batch Workers to 3–4 (within budget) and group by shard to drain Shard B within 10s.",
      relevantEventId: recoverySecAfterIncident !== null ? "ev-ms-recovered" : "ev-ms-shard-ok",
      relevantTraceId: "trace-ms-shardb",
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
      totalProcessed: totalIndexed,
      totalDropped: 0,
      peakQueueDepth: Math.max(...frames.map((f) => f.queueDepth)),
      maxOldestJobAgeSec: Math.max(maxLagA, maxLagB),
      drainSecondsAfterBurst: recoverySecAfterIncident,
      incidentStartSec: 10,
      incidentEndSec: 22,
      recoveredSec: recoverySecAfterIncident !== null ? incidentEndSec + recoverySecAfterIncident : null,
      spikeP95LatencyMs: 24,
      successRatePct: 100,
      duplicatePaidTotal: 0,
      workerBudgetUsed: workersCount,
      shardAMaxLagSec: maxLagA,
      shardBRecoverySec: recoverySecAfterIncident,
    },
  };
}

export function simulateRideDispatch(
  exercise: PracticeExercise,
  nodes: PracticeNode[]
): PracticeSimulationResult {
  const stream = nodes.find((n) => n.id === "loc-stream")!;
  const geo = nodes.find((n) => n.id === "geo-idx")!;
  const match = nodes.find((n) => n.id === "match-svc")!;
  const db = nodes.find((n) => n.id === "assign-db")!;
  const push = nodes.find((n) => n.id === "push-gw");

  const ttl = geo.config.staleLocationTtlSec ?? 30;
  const lockMode = db.config.lockMode ?? "none";

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let totalRides = 0;
  let doubleAssigns = 0;
  let staleMatches = 0;
  let loggedDouble = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalRides += incoming;
    const inRush = sec >= 10 && sec <= 22;

    if (sec === 10) {
      events.push({
        id: "ev-rd-rush",
        second: 10,
        severity: "warning",
        title: "Rush hour + 6s GPS lag started",
        detail: "320 rides/s arrived while mobile networks delayed driver GPS coordinates by 6s.",
        nodeIds: [stream.id, geo.id],
      });
    }

    const secDouble = inRush && lockMode === "none" ? Math.round(incoming * 0.04) : 0;
    const secStale = inRush && ttl > 5 ? Math.round(incoming * 0.14) : inRush ? Math.round(incoming * 0.01) : 0;
    doubleAssigns += secDouble;
    staleMatches += secStale;

    if (secDouble > 0 && !loggedDouble) {
      loggedDouble = true;
      events.push({
        id: "ev-rd-double",
        second: sec,
        severity: "error",
        title: "Double driver assignment occurred",
        detail: "Without atomic locking on Assignment Store, two riders claimed the same driver.",
        nodeIds: [match.id, db.id],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      const cap = n.config.capacityRps ?? 500;
      const u = Math.min(100, Math.round((incoming / cap) * 100));
      nodeSnapshots[n.id] = {
        load: incoming,
        capacity: cap,
        utilizationPct: u,
        downstreamImpact:
          n.id === geo.id && ttl > 5 && inRush
            ? "Serving 6s-stale driver coordinates to Matching Service"
            : n.id === db.id && secDouble > 0
              ? "Concurrent writes double-booking drivers"
              : undefined,
        status:
          (n.id === db.id && secDouble > 0) || (n.id === geo.id && ttl > 5 && inRush)
            ? "overloaded"
            : nodeStatus(u, n.config.offline),
      };
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: incoming,
      queueDepth: 0,
      secondaryValue: doubleAssigns,
      oldestJobAgeSec: inRush ? 6 : 0,
      workerUtilizationPct: Math.round((incoming / 500) * 100),
      p95LatencyMs: inRush ? 85 : 34,
      errorRatePct: 0,
      droppedTotal: 0,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const stalePct = Number(((staleMatches / Math.max(1, totalRides)) * 100).toFixed(1));
  const zeroDouble = doubleAssigns === 0;
  const staleOk = stalePct <= 2.0;

  const trace: PracticeSampleTrace = {
    id: "trace-rd-ride",
    subjectId: "ride_88412",
    arrivalSec: 14,
    stateLabel: zeroDouble && staleOk ? "Matched cleanly" : "Stale / Double match",
    status: zeroDouble && staleOk ? "ok" : "error",
    summary: zeroDouble && staleOk
      ? `Geo Index (TTL ${ttl}s) filtered stale GPS and ${lockMode} lock claimed driver atomically.`
      : "Late GPS coordinates or unlocked writes caused a stale/double dispatch.",
    hops: [
      { nodeId: geo.id, nodeLabel: geo.label, action: ttl <= 5 ? `Filtered stale GPS (TTL=${ttl}s)` : `Returned 6s-stale driver (TTL=${ttl}s)`, timing: "t=14.0s", status: ttl <= 5 ? "ok" : "error" },
      { nodeId: match.id, nodeLabel: match.label, action: "Selected nearest available driver", timing: "+14 ms", status: "ok" },
      { nodeId: db.id, nodeLabel: db.label, action: zeroDouble ? `Atomic ${lockMode} claim succeeded` : "Race: double-assigned driver", timing: "+18 ms", status: zeroDouble ? "ok" : "error" },
      ...(push ? [{ nodeId: push.id, nodeLabel: push.label, action: "Sent driver ETA push", timing: "+12 ms", status: "ok" as const }] : []),
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "zero-double-assign",
      label: "Zero double-assigned drivers",
      passed: zeroDouble,
      measured: `${doubleAssigns} double assignments`,
      expected: "0 double assignments",
      howMeasured: "Counted concurrent claims assigning the same driver to two riders.",
      explanation: zeroDouble ? `Assignment Store ${lockMode} lock prevented double-booking.` : "Enable Pessimistic or Optimistic locking on Assignment Store.",
      relevantEventId: zeroDouble ? "ev-rd-rush" : "ev-rd-double",
      relevantTraceId: trace.id,
    },
    {
      targetId: "low-stale-match",
      label: "Keep stale driver matches <= 2%",
      passed: staleOk,
      measured: `${stalePct}% stale matches`,
      expected: "<= 2.0%",
      howMeasured: "Matches dispatched using >5s old driver GPS coordinates divided by total rides.",
      explanation: staleOk ? `Geo Index TTL (${ttl}s) filtered stale coordinates cleanly.` : `Geo Index TTL (${ttl}s) admitted stale GPS; tighten Freshness TTL <= 5s.`,
      relevantEventId: "ev-rd-rush",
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
      totalArrived: totalRides,
      totalProcessed: totalRides,
      totalDropped: 0,
      peakQueueDepth: 0,
      maxOldestJobAgeSec: 6,
      drainSecondsAfterBurst: 0,
      burstStartSec: 10,
      burstEndSec: 22,
      recoveredSec: 23,
      spikeP95LatencyMs: 85,
      successRatePct: 100,
      duplicatePaidTotal: 0,
      doubleAssignmentsTotal: doubleAssigns,
      staleMatchPct: stalePct,
    },
  };
}

export function simulateVideoPremiere(
  exercise: PracticeExercise,
  nodes: PracticeNode[]
): PracticeSimulationResult {
  const players = nodes.find((n) => n.id === "players")!;
  const cache = nodes.find((n) => n.id === "edge-cache")!;
  const origin = nodes.find((n) => n.id === "origin-store")!;

  const prewarm = Boolean(cache.config.prewarmEnabled);
  const configuredHit = (cache.config.cacheHitPct ?? 88) / 100;
  const originCap = origin.config.capacityRps ?? 260;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let totalArrived = 0;
  let totalServed = 0;
  let maxP95 = 0;
  let originOverloadLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalArrived += incoming;
    const inDrop = sec >= 8 && sec <= 20;

    if (sec === 8) {
      events.push({
        id: "ev-vp-drop",
        second: 8,
        severity: "info",
        title: "Premiere surge started (800 starts/s)",
        detail: prewarm
          ? "Pre-warmed regional cache absorbed the premiere surge."
          : "Cold regional cache sent cold misses straight to Origin Store.",
        nodeIds: [players.id, cache.id],
      });
    }

    const warmProgress = prewarm ? 1 : Math.min(1, Math.max(0.15, (sec - 8) / 14));
    const effectiveHit = cache.config.offline ? 0 : inDrop ? configuredHit * warmProgress : configuredHit;
    const cacheHits = Math.round(incoming * effectiveHit);
    const originReqs = incoming - cacheHits;
    const originServed = Math.min(originReqs, originCap);
    const served = cacheHits + originServed;
    totalServed += served;

    const ratio = originCap > 0 ? originReqs / originCap : 3;
    const p95 =
      originReqs > originCap
        ? Math.min(1800, Math.round(420 + (ratio - 1) * 520))
        : Math.round(140 * effectiveHit + (1 - effectiveHit) * (280 + ratio * 110));
    if (p95 > maxP95) maxP95 = p95;

    if (originReqs > originCap && !originOverloadLogged) {
      originOverloadLogged = true;
      events.push({
        id: "ev-vp-origin",
        second: sec,
        severity: "error",
        title: "Origin Store overwhelmed by cold misses",
        detail: `${originReqs} req/s hit Origin Store (cap ${originCap}/s), spiking startup latency.`,
        nodeIds: [cache.id, origin.id],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === origin.id) {
        const u = Math.min(100, Math.round((originReqs / originCap) * 100));
        nodeSnapshots[n.id] = {
          load: originReqs,
          capacity: originCap,
          utilizationPct: u,
          downstreamImpact: originReqs > originCap ? "Video startup buffering across EU-West players" : undefined,
          status: originReqs > originCap ? "overloaded" : nodeStatus(u, n.config.offline),
        };
      } else if (n.id === cache.id) {
        nodeSnapshots[n.id] = {
          load: cacheHits,
          capacity: n.config.capacityRps ?? 1400,
          utilizationPct: Math.min(100, Math.round((cacheHits / 1400) * 100)),
          status: !prewarm && inDrop ? "warning" : nodeStatus(Math.round((cacheHits / 1400) * 100), n.config.offline),
        };
      } else {
        const cap = n.config.capacityRps ?? 1200;
        nodeSnapshots[n.id] = { load: incoming, capacity: cap, utilizationPct: Math.min(100, Math.round((incoming / cap) * 100)), status: "healthy" };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: served,
      queueDepth: 0,
      secondaryValue: p95,
      oldestJobAgeSec: 0,
      workerUtilizationPct: Math.min(100, Math.round(ratio * 100)),
      p95LatencyMs: p95,
      errorRatePct: Math.round(((incoming - served) / Math.max(1, incoming)) * 100),
      droppedTotal: totalArrived - totalServed,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const successPct = Number(((totalServed / Math.max(1, totalArrived)) * 100).toFixed(1));
  const p95Ok = maxP95 <= 400;
  const okRate = successPct >= 99;
  const trace: PracticeSampleTrace = {
    id: "trace-vp-play",
    subjectId: "play_ep01_eu9",
    arrivalSec: 10,
    stateLabel: p95Ok ? `Started in ${maxP95} ms` : `Rebuffered (${maxP95} ms)`,
    status: p95Ok ? "ok" : "error",
    summary: p95Ok ? "Pre-warmed regional edge cache served premiere opening chunk locally." : "Cold regional cache missed and waited on saturated US-East Origin Store.",
    hops: [
      { nodeId: players.id, nodeLabel: players.label, action: "Requested premiere opening segment", timing: "t=10.0s", status: "ok" },
      { nodeId: cache.id, nodeLabel: cache.label, action: prewarm ? "Edge Cache HIT (pre-warmed)" : "Edge Cache MISS (cold region)", timing: prewarm ? "+18 ms" : "+120 ms", status: prewarm ? "ok" : "slow" },
      ...(!prewarm ? [{ nodeId: origin.id, nodeLabel: origin.label, action: "Origin Store saturated (cold fill)", timing: `+${maxP95} ms`, status: "error" as const }] : []),
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "startup-p95",
      label: "Keep startup p95 <= 400 ms",
      passed: p95Ok,
      measured: `${maxP95} ms peak startup p95`,
      expected: "<= 400 ms",
      howMeasured: "Peak simulated playback startup p95 across t=8–20s premiere surge.",
      explanation: p95Ok ? "Pre-warmed edge cache kept startup times fast." : "Enable Pre-warm cache on Regional Cache so premiere chunks are cached before drop.",
      relevantEventId: p95Ok ? "ev-vp-drop" : "ev-vp-origin",
      relevantTraceId: trace.id,
    },
    {
      targetId: "origin-safe",
      label: "Keep playback success >= 99%",
      passed: okRate,
      measured: `${successPct}% served`,
      expected: ">= 99%",
      howMeasured: "Completed playback starts divided by total premiere start attempts.",
      explanation: okRate ? "Origin stayed well below its 260 req/s cap." : "Cold cache misses overwhelmed Origin Store and dropped starts.",
      relevantEventId: okRate ? "ev-vp-drop" : "ev-vp-origin",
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
      maxOldestJobAgeSec: 0,
      drainSecondsAfterBurst: 0,
      burstStartSec: 8,
      burstEndSec: 20,
      recoveredSec: 21,
      spikeP95LatencyMs: maxP95,
      successRatePct: successPct,
      duplicatePaidTotal: 0,
    },
  };
}

export function simulateLiveAnalytics(
  exercise: PracticeExercise,
  nodes: PracticeNode[]
): PracticeSimulationResult {
  const prod = nodes.find((n) => n.id === "producers")!;
  const log = nodes.find((n) => n.id === "event-log")!;
  const cons = nodes.find((n) => n.id === "consumers")!;
  const agg = nodes.find((n) => n.id === "aggregator")!;

  const pKey = log.config.partitionKey ?? "tenant_id";
  const watermark = agg.config.watermarkSec ?? 0;
  const perConsumerCap = cons.config.perWorkerRate ?? 120;

  const frames: SimFrame[] = [];
  const events: SimEvent[] = [];
  let hotBacklog = 0;
  let maxHotLag = 0;
  let totalEvents = 0;
  let countedEvents = 0;
  let skewLogged = false;

  for (let sec = 0; sec < exercise.durationSec; sec++) {
    const incoming = getRateAtSecond(exercise, sec);
    totalEvents += incoming;
    const inSkew = sec >= 8 && sec <= 22;

    const hotPartitionIn =
      pKey === "tenant_id" && inSkew
        ? Math.round(incoming * 0.7)
        : Math.round(incoming / 4);
    hotBacklog += hotPartitionIn;
    const hotConsumed = Math.min(hotBacklog, perConsumerCap);
    hotBacklog -= hotConsumed;

    const hotLag = Number((hotBacklog / Math.max(1, perConsumerCap)).toFixed(1));
    if (hotLag > maxHotLag) maxHotLag = hotLag;

    const lateEvents = inSkew ? Math.round(incoming * 0.12) : 0;
    const droppedLate = watermark >= 5 ? 0 : lateEvents;
    countedEvents += incoming - droppedLate;

    if (sec === 8 && !skewLogged) {
      skewLogged = true;
      events.push({
        id: "ev-la-skew",
        second: 8,
        severity: pKey === "tenant_id" ? "error" : "info",
        title:
          pKey === "tenant_id"
            ? "Hot Partition 0 overloaded (70% skew)"
            : "Salted partition key balanced celebrity traffic",
        detail:
          pKey === "tenant_id"
            ? `210 ev/s hit Partition 0 against a 120 ev/s consumer cap.`
            : `Traffic distributed evenly (~75 ev/s per partition) across 4 partitions.`,
        nodeIds: [log.id, cons.id],
      });
    }

    const nodeSnapshots: Record<string, SimNodeSnapshot> = {};
    for (const n of nodes) {
      if (n.id === log.id) {
        nodeSnapshots[n.id] = {
          load: incoming,
          capacity: 1000,
          utilizationPct: Math.round((incoming / 1000) * 100),
          lagSec: hotLag,
          downstreamImpact: pKey === "tenant_id" && inSkew ? "Partition 0 consumer falling behind" : undefined,
          status: hotLag > 2 ? "overloaded" : "healthy",
        };
      } else if (n.id === cons.id) {
        const u = Math.min(100, Math.round((hotPartitionIn / perConsumerCap) * 100));
        nodeSnapshots[n.id] = {
          load: hotConsumed * 4,
          capacity: perConsumerCap * 4,
          utilizationPct: u,
          lagSec: hotLag,
          status: hotLag > 2 ? "overloaded" : "healthy",
        };
      } else if (n.id === agg.id) {
        nodeSnapshots[n.id] = {
          load: incoming - droppedLate,
          capacity: 600,
          utilizationPct: Math.round((incoming / 600) * 100),
          downstreamImpact: droppedLate > 0 ? "Dropping 5s-late events from dashboard totals" : undefined,
          status: droppedLate > 0 ? "warning" : "healthy",
        };
      } else {
        nodeSnapshots[n.id] = { load: incoming, capacity: 1000, utilizationPct: Math.round((incoming / 1000) * 100), status: "healthy" };
      }
    }

    frames.push({
      second: sec,
      incomingRate: incoming,
      processedRate: incoming - droppedLate,
      queueDepth: hotBacklog,
      secondaryValue: hotLag,
      oldestJobAgeSec: hotLag,
      workerUtilizationPct: Math.min(100, Math.round((hotPartitionIn / perConsumerCap) * 100)),
      p95LatencyMs: Math.round(40 + hotLag * 1000),
      errorRatePct: Math.round((droppedLate / Math.max(1, incoming)) * 100),
      droppedTotal: totalEvents - countedEvents,
      duplicatePaidTotal: 0,
      nodeSnapshots,
    });
  }

  const accuracyPct = Number(((countedEvents / Math.max(1, totalEvents)) * 100).toFixed(1));
  const lagOk = maxHotLag <= 2.0;
  const accOk = accuracyPct >= 99;
  const trace: PracticeSampleTrace = {
    id: "trace-la-ev",
    subjectId: "evt_vip_9921",
    arrivalSec: 12,
    stateLabel: lagOk && accOk ? "Folded accurately" : "Delayed / Late-dropped",
    status: lagOk && accOk ? "ok" : "error",
    summary: lagOk && accOk
      ? `Salted key balanced partition load and ${watermark}s watermark included the 5s-late event.`
      : "Hot Partition 0 lag or 0s watermark dropped this late analytics event.",
    hops: [
      { nodeId: prod.id, nodeLabel: prod.label, action: "Emitted event (5s network delay)", timing: "t=12.0s", status: "slow" },
      { nodeId: log.id, nodeLabel: log.label, action: `Routed via key=${pKey}`, timing: "+4 ms", status: lagOk ? "ok" : "error" },
      { nodeId: cons.id, nodeLabel: cons.label, action: lagOk ? "Consumed immediately (0s lag)" : `Queued on Partition 0 (${maxHotLag}s lag)`, timing: lagOk ? "+8 ms" : `+${maxHotLag}s`, status: lagOk ? "ok" : "error" },
      { nodeId: agg.id, nodeLabel: agg.label, action: accOk ? `Folded into window (watermark=${watermark}s)` : "Dropped late event (watermark=0s)", timing: "+6 ms", status: accOk ? "ok" : "error" },
    ],
  };

  const evaluations: TargetEvaluation[] = [
    {
      targetId: "low-skew-lag",
      label: "Keep hot-partition lag <= 2.0s",
      passed: lagOk,
      measured: `${maxHotLag}s peak partition lag`,
      expected: "<= 2.0s",
      howMeasured: "Peak consumer lag on the busiest partition during t=8–22s.",
      explanation: lagOk ? "Salted partition key balanced load evenly across all 4 consumers." : "Switch Partitioned Log partition key from tenant_id to tenant_salted.",
      relevantEventId: "ev-la-skew",
      relevantTraceId: trace.id,
    },
    {
      targetId: "count-accuracy",
      label: "Keep windowed count accuracy >= 99%",
      passed: accOk,
      measured: `${accuracyPct}% accurate`,
      expected: ">= 99%",
      howMeasured: "Events folded into dashboard rollups divided by total emitted events.",
      explanation: accOk ? `Watermark (${watermark}s) captured 5s-late events accurately.` : "Raise Window Aggregator late-event watermark to >= 5s.",
      relevantEventId: "ev-la-skew",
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
      totalArrived: totalEvents,
      totalProcessed: countedEvents,
      totalDropped: totalEvents - countedEvents,
      peakQueueDepth: Math.max(...frames.map((f) => f.queueDepth)),
      maxOldestJobAgeSec: maxHotLag,
      drainSecondsAfterBurst: 0,
      burstStartSec: 8,
      burstEndSec: 22,
      recoveredSec: 23,
      spikeP95LatencyMs: Math.max(...frames.map((f) => f.p95LatencyMs)),
      successRatePct: accuracyPct,
      duplicatePaidTotal: 0,
      hotPartitionLagSec: maxHotLag,
      countAccuracyPct: accuracyPct,
    },
  };
}
