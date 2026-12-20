export type JourneyId =
  | "payment-integration"
  | "realtime-chat"
  | "authentication-service";

export type JourneyChapterNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type JourneyNodeKind =
  | "user"
  | "client"
  | "api"
  | "database"
  | "external"
  | "service"
  | "queue"
  | "worker"
  | "reconciler"
  | "outbox"
  | "idempotency"
  | "cache";

export interface JourneyNode {
  id: string;
  label: string;
  role: string;
  kind: JourneyNodeKind;
  owner?: string;
  external?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  locked?: boolean;
  idempotencyEnabled?: boolean;
  retryLimit?: number;
}

export interface JourneyEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  kind: "sync" | "async";
  flow: "checkout" | "confirm" | "recovery";
}

export interface JourneyBoundary {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tone: "cobalt" | "amber" | "teal" | "neutral";
}

export interface JourneyTraceStep {
  nodeId: string;
  edgeId?: string;
  title: string;
  detail: string;
}

export interface JourneyTrace {
  id: string;
  name: string;
  flow: "checkout" | "confirm" | "recovery";
  steps: JourneyTraceStep[];
}

export interface JourneyChapterMeta {
  number: JourneyChapterNumber;
  shortTitle: string;
  title: string;
  taskSummary: string;
  definitions: { term: string; meaning: string }[];
  hints: string[];
  workedExample: string;
  advancedFollowUp: string;
  referenceSummary: string;
}

export interface JourneyOptionComponent {
  id: string;
  label: string;
  role: string;
  kind: JourneyNodeKind;
  owner: string;
  chapterUnlocked: 4 | 5;
  description: string;
  defaultX: number;
  defaultY: number;
}

export interface JourneyWorkloadSpec {
  ordersPerHour: number;
  peakMultiplier: number;
  retryRatePct: number;
  expectedNormalRps: number;
  expectedPeakRps: number;
  expectedPeakWebhooks: number;
  normalLabel: string;
  peakLabel: string;
  asyncLabel: string;
}

export interface JourneyDefinition {
  id: JourneyId;
  title: string;
  shortTitle: string;
  domain: string;
  difficulty: "Core" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  brief: string;
  businessContext: string;
  workload: JourneyWorkloadSpec;
  clarifyQuestions: {
    id: string;
    prompt: string;
    options: { id: string; label: string; recommended?: boolean }[];
  }[];
  doubleAttemptQuestion: {
    prompt: string;
    options: { id: string; label: string; recommended?: boolean }[];
  };
  defaultApiContracts: {
    initiate: { method: string; path: string; request: string; response: string };
    status: { method: string; path: string; request: string; response: string };
    webhook: { method: string; path: string; request: string; response: string };
  };
  defaultStates: string[];
  defaultTransitions: string[];
  alertOptions: { id: string; label: string; metric: string; critical: boolean }[];
  chapters: JourneyChapterMeta[];
  boundaries: JourneyBoundary[];
  starterNodes: JourneyNode[];
  starterEdges: JourneyEdge[];
  paletteComponents: JourneyOptionComponent[];
}

export interface JourneySimulationReport {
  runAt: string;
  peakRpsUsed: number;
  peakWebhooksUsed: number;
  eligibleOrders: number;
  paidOrders: number;
  pendingOrders: number;
  duplicatePaidTransitions: number;
  retriesExecuted: number;
  incidents: {
    id: string;
    title: string;
    passed: boolean;
    outcome: string;
  }[];
  passedAll: boolean;
  designPatternDetected: string;
  evidenceSummary: string;
}

export interface JourneyProgressState {
  journeyId: JourneyId;
  currentChapter: JourneyChapterNumber;
  completedChapters: JourneyChapterNumber[];
  revealedReferenceChapters: JourneyChapterNumber[];
  updatedAt: string;

  clarifyAnswers: Record<string, string>;
  requirementsNote: string;
  assumptionsNote: string;
  scopeNote: string;

  estNormalRps: string;
  estPeakRps: string;
  estPeakWebhooks: string;
  estimatesChecked: boolean;

  apiInitiate: string;
  apiStatus: string;
  apiWebhook: string;
  stateModelNote: string;
  doubleAttemptChoice: string;
  doubleAttemptRationale: string;

  nodes: JourneyNode[];
  edges: JourneyEdge[];

  failurePrediction: string;
  failureDesignRationale: string;
  lastSimulation: JourneySimulationReport | null;

  stuckDetectionPlan: string;
  retryPolicyPlan: string;
  recoveryVerifyPlan: string;
  selectedAlerts: string[];
  recoveryChecked: boolean;
  advancedNotes: Record<number, string>;
}
