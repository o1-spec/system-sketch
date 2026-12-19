export type PracticeExerciseId =
  | "message-search"
  | "payment-checkout"
  | "order-queue"
  | "url-shortener"
  | "flash-sale"
  | "chat-reconnect"
  | "image-pipeline"
  | "db-failover"
  | "notification-fanout"
  | "ride-dispatch"
  | "video-premiere"
  | "live-analytics";

export type PracticeDomainFilter = "traffic" | "data" | "reliability";

export type PracticeDifficulty = "Core" | "Intermediate" | "Advanced";

export type PracticeTrayGroup =
  | "Traffic"
  | "Compute"
  | "Data"
  | "Messaging"
  | "Reliability";

export type PracticeNodeKind =
  | "client"
  | "load-balancer"
  | "rate-limiter"
  | "api"
  | "worker"
  | "reconciler"
  | "cache"
  | "database"
  | "replica"
  | "storage"
  | "queue"
  | "partitioned-log"
  | "dlq"
  | "idempotency"
  | "geo-index"
  | "search-index"
  | "external";

export type PracticeEdgeKind = "sync" | "async" | "replication";

export type PracticeFlowGroup = "checkout" | "webhook" | "confirm" | "default";

export interface PracticeBoundary {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tone?: "neutral" | "cobalt" | "amber" | "teal";
  deploymentOnly?: boolean;
}

export interface PracticeNodeConfig {
  workers?: number;
  perWorkerRate?: number;
  instances?: number;
  capacityRps?: number;
  rateLimitRps?: number;
  priorityUrgent?: boolean;
  maxQueueDepth?: number;
  cacheHitPct?: number;
  prewarmEnabled?: boolean;
  replicaLagSec?: number;
  retryLimit?: number;
  lockMode?: "none" | "pessimistic" | "optimistic";
  jitterEnabled?: boolean;
  idempotencyEnabled?: boolean;
  batchGrouping?: "global" | "by-shard";
  shardSlowdown?: boolean;
  staleLocationTtlSec?: number;
  partitionKey?: "tenant_id" | "tenant_salted";
  watermarkSec?: number;
  offline?: boolean;
}

export interface PracticeNode {
  id: string;
  label: string;
  role: string;
  kind: PracticeNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  locked?: boolean;
  config: PracticeNodeConfig;
}

export interface PracticeEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  kind?: PracticeEdgeKind;
  flowGroup?: PracticeFlowGroup;
}

export interface WorkloadPhase {
  label: string;
  startSec: number;
  endSec: number;
  rate: number;
  note?: string;
}

export interface PracticeTargetDef {
  id: string;
  label: string;
  targetText: string;
}

export interface PracticeTrayItem {
  kind: PracticeNodeKind;
  group: PracticeTrayGroup;
  label: string;
  role: string;
  description: string;
  defaultConfig: PracticeNodeConfig;
}

export interface PracticeExercise {
  id: PracticeExerciseId;
  title: string;
  shortTitle: string;
  featured?: boolean;
  hasDeploymentView?: boolean;
  domain: PracticeDomainFilter;
  difficulty: PracticeDifficulty;
  skill: string;
  category: string;
  summary: string;
  brief: string;
  sourceLabel: string;
  sourceUrl: string;
  constraints: string[];
  assumptions: string[];
  hints: string[];
  unitLabel: string;
  secondaryMetricLabel: string;
  durationSec: number;
  phases: WorkloadPhase[];
  targets: PracticeTargetDef[];
  boundaries: PracticeBoundary[];
  trayItems: PracticeTrayItem[];
  starterNodes: PracticeNode[];
  starterEdges: PracticeEdge[];
}

export interface SimNodeSnapshot {
  load: number;
  capacity: number;
  utilizationPct: number;
  queueDepth?: number;
  staleReadPct?: number;
  dlqCount?: number;
  lagSec?: number;
  downstreamImpact?: string;
  status: "healthy" | "warning" | "overloaded" | "offline";
}

export interface SimFrame {
  second: number;
  incomingRate: number;
  processedRate: number;
  queueDepth: number;
  secondaryValue: number;
  oldestJobAgeSec: number;
  workerUtilizationPct: number;
  p95LatencyMs: number;
  errorRatePct: number;
  droppedTotal: number;
  duplicatePaidTotal: number;
  pendingOrders?: number;
  retriesTotal?: number;
  paidOrdersTotal?: number;
  dlqTotal?: number;
  oversoldTotal?: number;
  staleReadsTotal?: number;
  shardALagSec?: number;
  shardBLagSec?: number;
  nodeSnapshots: Record<string, SimNodeSnapshot>;
}

export interface SimEvent {
  id: string;
  second: number;
  severity: "info" | "warning" | "error" | "success";
  title: string;
  detail: string;
  nodeIds: string[];
}

export interface SampleTraceHop {
  nodeId: string;
  nodeLabel: string;
  flowGroup?: PracticeFlowGroup;
  action: string;
  timing: string;
  queueWait?: string;
  retries?: number;
  status: "ok" | "slow" | "error";
}

export interface PracticeSampleTrace {
  id: string;
  subjectId: string;
  arrivalSec: number;
  stateLabel: string;
  status: "ok" | "slow" | "error";
  summary: string;
  hops: SampleTraceHop[];
}

export interface TargetEvaluation {
  targetId: string;
  label: string;
  passed: boolean;
  measured: string;
  expected: string;
  howMeasured: string;
  explanation: string;
  relevantEventId?: string;
  relevantTraceId?: string;
}

export interface PracticeSimulationResult {
  valid: boolean;
  validationErrors: string[];
  frames: SimFrame[];
  events: SimEvent[];
  sampleTrace: {
    subjectId: string;
    summary: string;
    hops: SampleTraceHop[];
  };
  sampleTraces: PracticeSampleTrace[];
  evaluations: TargetEvaluation[];
  allPassed: boolean;
  summaryMetrics: {
    totalArrived: number;
    totalProcessed: number;
    totalDropped: number;
    peakQueueDepth: number;
    maxOldestJobAgeSec: number;
    drainSecondsAfterBurst: number | null;
    burstStartSec?: number;
    burstEndSec?: number;
    incidentStartSec?: number;
    incidentEndSec?: number;
    recoveredSec?: number | null;
    spikeP95LatencyMs: number;
    successRatePct: number;
    duplicatePaidTotal: number;
    pendingOrdersFinal?: number;
    retriesTotal?: number;
    paidOrdersTotal?: number;
    dlqTotal?: number;
    oversoldTotal?: number;
    staleReadsTotal?: number;
    workerBudgetUsed?: number;
    shardAMaxLagSec?: number;
    shardBRecoverySec?: number | null;
    doubleAssignmentsTotal?: number;
    staleMatchPct?: number;
    hotPartitionLagSec?: number;
    countAccuracyPct?: number;
  };
}
