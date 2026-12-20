import type {
  JourneyDefinition,
  JourneyId,
  JourneyProgressState,
} from "@/types/journey";

const KEY_PREFIX = "ss_practice_journey_v1_";

export function createInitialJourneyState(
  def: JourneyDefinition
): JourneyProgressState {
  return {
    journeyId: def.id,
    currentChapter: 1,
    completedChapters: [],
    revealedReferenceChapters: [],
    updatedAt: new Date().toISOString(),

    clarifyAnswers: {},
    requirementsNote:
      def.id === "payment-integration"
        ? "Every paid order must be marked paid exactly once; never lose customer payment status if they close the app."
        : def.id === "realtime-chat"
          ? "Deliver messages in order with low latency and resume sessions cleanly after network drops."
          : "Authenticate users with HttpOnly sessions, revoke sessions on sign-out or password change, and prevent token theft.",
    assumptionsNote:
      def.id === "payment-integration"
        ? "External payment provider hosts card capture and sends asynchronous webhooks with at-least-once delivery."
        : def.id === "realtime-chat"
          ? "Clients maintain persistent WebSocket connections and fetch missed messages via cursor pagination."
          : "PostgreSQL stores user credentials and server-side session records; HTTPS is enforced in production.",
    scopeNote:
      def.id === "payment-integration"
        ? "In scope: checkout initiation, webhook confirmation, retries, reconciliation. Out of scope: refunds and multi-currency FX."
        : def.id === "realtime-chat"
          ? "In scope: 1:1 and group messaging, reconnect recovery, async indexing. Out of scope: voice/video calls."
          : "In scope: email/password sign-in, session refresh, revocation. Out of scope: SAML SSO and hardware keys.",

    estNormalRps: "",
    estPeakRps: "",
    estPeakWebhooks: "",
    estimatesChecked: false,

    apiInitiate: `${def.defaultApiContracts.initiate.method} ${def.defaultApiContracts.initiate.path}\nReq: ${def.defaultApiContracts.initiate.request}\nRes: ${def.defaultApiContracts.initiate.response}`,
    apiStatus: `${def.defaultApiContracts.status.method} ${def.defaultApiContracts.status.path}\nReq: ${def.defaultApiContracts.status.request}\nRes: ${def.defaultApiContracts.status.response}`,
    apiWebhook: `${def.defaultApiContracts.webhook.method} ${def.defaultApiContracts.webhook.path}\nReq: ${def.defaultApiContracts.webhook.request}\nRes: ${def.defaultApiContracts.webhook.response}`,
    stateModelNote: `${def.defaultStates.join(" → ")}\nTransitions: ${def.defaultTransitions.join("; ")}`,
    doubleAttemptChoice: "",
    doubleAttemptRationale: "",

    nodes: def.starterNodes.map((n) => ({ ...n })),
    edges: def.starterEdges.map((e) => ({ ...e })),

    failurePrediction: "",
    failureDesignRationale: "",
    lastSimulation: null,

    stuckDetectionPlan: "",
    retryPolicyPlan: "",
    recoveryVerifyPlan: "",
    selectedAlerts: [],
    recoveryChecked: false,
    advancedNotes: {},
  };
}

export function loadJourneyProgress(
  def: JourneyDefinition
): JourneyProgressState {
  const fallback = createInitialJourneyState(def);
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${def.id}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<JourneyProgressState>;
    return {
      ...fallback,
      ...parsed,
      journeyId: def.id,
      nodes:
        Array.isArray(parsed.nodes) && parsed.nodes.length > 0
          ? parsed.nodes
          : fallback.nodes,
      edges: Array.isArray(parsed.edges) ? parsed.edges : fallback.edges,
      completedChapters: Array.isArray(parsed.completedChapters)
        ? parsed.completedChapters
        : [],
      revealedReferenceChapters: Array.isArray(parsed.revealedReferenceChapters)
        ? parsed.revealedReferenceChapters
        : [],
      selectedAlerts: Array.isArray(parsed.selectedAlerts)
        ? parsed.selectedAlerts
        : [],
      clarifyAnswers: parsed.clarifyAnswers ?? {},
      advancedNotes: parsed.advancedNotes ?? {},
    };
  } catch {
    return fallback;
  }
}

export function saveJourneyProgress(state: JourneyProgressState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${KEY_PREFIX}${state.journeyId}`,
      JSON.stringify({ ...state, updatedAt: new Date().toISOString() })
    );
  } catch {}
}

export function readJourneySummaryProgress(
  journeyId: JourneyId
): { started: boolean; completedCount: number; currentChapter: number } {
  if (typeof window === "undefined") {
    return { started: false, completedCount: 0, currentChapter: 1 };
  }
  try {
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${journeyId}`);
    if (!raw) return { started: false, completedCount: 0, currentChapter: 1 };
    const parsed = JSON.parse(raw) as Partial<JourneyProgressState>;
    const count = Array.isArray(parsed.completedChapters)
      ? parsed.completedChapters.length
      : 0;
    return {
      started: true,
      completedCount: count,
      currentChapter: parsed.currentChapter ?? 1,
    };
  } catch {
    return { started: false, completedCount: 0, currentChapter: 1 };
  }
}
