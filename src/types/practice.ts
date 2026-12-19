export type PracticeExerciseId =
  | "order-queue"
  | "url-shortener"
  | "payment-checkout";

export type PracticeNodeKind =
  | "client"
  | "api"
  | "queue"
  | "worker"
  | "cache"
  | "database"
  | "replica"
  | "external"
  | "idempotency";

export interface PracticeNodeConfig {
  workers?: number;
  perWorkerRate?: number;
  capacityRps?: number;
  maxQueueDepth?: number;
  cacheHitPct?: number;
  idempotencyEnabled?: boolean;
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
  label: string;
  role: string;
  defaultConfig: PracticeNodeConfig;
}

export interface PracticeExercise {
  id: PracticeExerciseId;
  title: string;
  shortTitle: string;
  category: string;
  summary: string;
  brief: string;
  assumptions: string[];
  hints: string[];
  unitLabel: string;
  durationSec: number;
  phases: WorkloadPhase[];
  targets: PracticeTargetDef[];
  trayItems: PracticeTrayItem[];
  starterNodes: PracticeNode[];
  starterEdges: PracticeEdge[];
}

export interface SimNodeSnapshot {
  load: number;
  capacity: number;
  utilizationPct: number;
  queueDepth?: number;
  status: "healthy" | "warning" | "overloaded" | "offline";
}

export interface SimFrame {
  second: number;
  incomingRate: number;
  processedRate: number;
  queueDepth: number;
  oldestJobAgeSec: number;
  workerUtilizationPct: number;
  p95LatencyMs: number;
  errorRatePct: number;
  droppedTotal: number;
  duplicatePaidTotal: number;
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
  action: string;
  timing: string;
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
  explanation: string;
  relevantEventId?: string;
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
    recoveredSec?: number | null;
    spikeP95LatencyMs: number;
    successRatePct: number;
    duplicatePaidTotal: number;
  };
}
