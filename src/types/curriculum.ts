export type CurriculumTier = "foundations" | "core" | "advanced";

export type CurriculumChapterNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type CurriculumPracticeMode = "guided" | "mock";

export type CurriculumCanvasView = "context" | "container" | "trace" | "deployment";

export type CurriculumNodeKind =
  | "actor"
  | "client"
  | "gateway"
  | "service"
  | "database"
  | "cache"
  | "queue"
  | "worker"
  | "storage"
  | "index"
  | "external"
  | "monitor";

export interface CurriculumNode {
  id: string;
  label: string;
  role: string;
  kind: CurriculumNodeKind;
  owner: string;
  external?: boolean;
  layer: "context" | "baseline" | "deepdive" | "ops";
  x: number;
  y: number;
  width: number;
  height: number;
  idempotencyEnabled?: boolean;
}

export interface CurriculumEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  kind: "sync" | "async" | "replication";
  layer: "context" | "baseline" | "deepdive" | "ops";
}

export interface CurriculumBoundary {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tone: "neutral" | "cobalt" | "amber" | "teal";
  deploymentOnly?: boolean;
}

export interface CurriculumTraceStep {
  nodeId: string;
  edgeId?: string;
  title: string;
  detail: string;
  timing?: string;
  status?: "ok" | "slow" | "error";
}

export interface CurriculumTrace {
  id: string;
  name: string;
  kind: "normal" | "failure";
  summary: string;
  steps: CurriculumTraceStep[];
}

export interface ClarifyingQA {
  id: string;
  question: string;
  interviewerAnswer: string;
  requirementUnlocked: string;
  category: "functional" | "non-functional" | "boundary";
}

export interface CurriculumWorkloadSpec {
  inputsSummary: string[];
  arithmeticSteps: string[];
  primaryMetricLabel: string;
  primaryExpected: number;
  primaryUnit: string;
  peakMetricLabel: string;
  peakExpected: number;
  peakUnit: string;
  designImpact: string;
}

export interface CurriculumScaleTier {
  tier: string;
  illustrativeWorkload: string;
  architecture: string;
  whySwitch: string;
}

export interface CurriculumContractSpec {
  dataOwners: string[];
  endpoints: {
    name: string;
    method: string;
    path: string;
    request: string;
    response: string;
  }[];
  schemaDdl?: string[];
  wireHeaders?: string[];
  identifiers: string[];
  states: string[];
  transitions: string[];
  invariants: string[];
  keyQuestion: string;
  keyQuestionOptions: { id: string; label: string; recommended?: boolean }[];
}

export interface CurriculumClaimCitation {
  refId?: string;
  claim: string;
  sourceLabel: string;
  url: string;
}

export interface CurriculumChapterContent {
  number: CurriculumChapterNumber;
  shortTitle: string;
  title: string;
  mockMinutes: number;
  learnerTask: string;
  evidenceSaved: string;
  definitions: { term: string; meaning: string }[];
  hints: string[];
  referenceAnswer: string;
  whyItWorks: string;
  whenSimplerIsValid: string;
  acceptableAlternatives: string[];
  citations?: CurriculumClaimCitation[];
  advancedFollowUp: string;
  advancedModelAnswer: string;
}

export interface CurriculumChallenge {
  number: number;
  id: string;
  title: string;
  shortTitle: string;
  tier: CurriculumTier;
  flagship?: boolean;
  hasDeploymentView?: boolean;
  simulatorExerciseId?: string;
  skill: string;
  roleContext: string;
  brief: string;
  sources: { label: string; url: string }[];
  interviewerTurn: {
    question: string;
    strongAnswerPoints: string[];
  };
  clarifyingQAs: ClarifyingQA[];
  workload: CurriculumWorkloadSpec;
  contracts: CurriculumContractSpec;
  scaleLadder?: CurriculumScaleTier[];
  deepDiveConstraint: {
    title: string;
    prompt: string;
    requiredKeywordsOrComponents: string[];
  };
  incident: {
    title: string;
    timeline: { time: string; event: string }[];
    expectedDivergence: string;
    alertOptions: { id: string; label: string; critical: boolean }[];
  };
  boundaries: CurriculumBoundary[];
  starterNodes: CurriculumNode[];
  starterEdges: CurriculumEdge[];
  referenceNodes: CurriculumNode[];
  referenceEdges: CurriculumEdge[];
  normalTrace: CurriculumTrace;
  failureTrace: CurriculumTrace;
  chapters: CurriculumChapterContent[];
}

export type RubricDimensionId =
  | "scope"
  | "workload"
  | "contracts"
  | "baseline"
  | "failure"
  | "tradeoffs";

export interface CurriculumOutcomeCheck {
  runAt: string;
  passed: boolean;
  designPattern: string;
  invariants: {
    label: string;
    passed: boolean;
    evidence: string;
  }[];
  summary: string;
}

export interface CurriculumLiveIncidentStep {
  nodeId: string;
  edgeId?: string;
  title: string;
  detail: string;
  status: "ok" | "slow" | "error" | "recovered";
}

export interface CurriculumLiveIncidentRun {
  incidentKey: "viral-cache-miss" | "duplicate-webhook" | "hot-partition" | "generic";
  incidentLabel: string;
  ranAt: string;
  outcome: "passed" | "failed" | "partial";
  affectedNodeId: string | null;
  stalledEdgeId: string | null;
  plainSummary: string;
  unsupportedNotes: string[];
  steps: CurriculumLiveIncidentStep[];
}

export interface CurriculumProgressState {
  challengeId: string;
  linkedBoardId?: string | null;
  lastSyncedAt?: string | null;
  mode: CurriculumPracticeMode;
  currentChapter: CurriculumChapterNumber;
  completedChapters: CurriculumChapterNumber[];
  revealedAnswers: CurriculumChapterNumber[];
  updatedAt: string;

  askedQuestionIds: string[];
  functionalReqs: string;
  nonFunctionalReqs: string;
  outOfScope: string;

  estPrimary: string;
  estPeak: string;
  estDesignDecision: string;

  contractsDraft: string;
  stateModelDraft: string;
  contractDecisionId: string;
  contractDecisionNote: string;

  learnerNodes: CurriculumNode[];
  learnerEdges: CurriculumEdge[];

  deepDivePrediction: string;
  deepDiveTradeoff: string;

  incidentPrediction: string;
  recoveryPlan: string;
  selectedAlerts: string[];
  outcomeCheck: CurriculumOutcomeCheck | null;

  interviewerTurnAnswer: string;
  guaranteesNote: string;
  breaksFirstNote: string;
  nextChangeNote: string;
  rubricScores: Record<RubricDimensionId, 0 | 1 | 2>;
  advancedNotes: Record<number, string>;
}
