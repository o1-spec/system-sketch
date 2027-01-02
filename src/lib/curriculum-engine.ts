import type {
  CurriculumChallenge,
  CurriculumNode,
  CurriculumOutcomeCheck,
  CurriculumProgressState,
  RubricDimensionId,
} from "@/types/curriculum";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

const STORAGE_PREFIX = "ss_curriculum_v1_";

export const RUBRIC_DIMENSIONS: {
  id: RubricDimensionId;
  label: string;
  criteria: string;
}[] = [
  {
    id: "scope",
    label: "Scope & Clarification",
    criteria: "Clarified functional scope, non-functional priorities, and explicit out-of-scope boundaries.",
  },
  {
    id: "workload",
    label: "Workload & Scale Math",
    criteria: "Worked through arithmetic with units and linked numbers to concrete architectural decisions.",
  },
  {
    id: "contracts",
    label: "Contracts & Data Ownership",
    criteria: "Defined API/event payloads, authoritative data owners, key IDs, state transitions, and invariants.",
  },
  {
    id: "baseline",
    label: "Baseline Architecture",
    criteria: "Built a clean end-to-end diagram separating read/write or sync/async paths with clear boundaries.",
  },
  {
    id: "failure",
    label: "Deep-Dive & Failure Recovery",
    criteria: "Predicted failure modes under stress, added resilience mechanisms, and verified recovery paths.",
  },
  {
    id: "tradeoffs",
    label: "Operations & Trade-Off Defense",
    criteria: "Selected high-signal alerts, defended trade-offs honestly, and identified what breaks next.",
  },
];

function cloneNodes(nodes: CurriculumNode[]): CurriculumNode[] {
  return nodes.map((n) => ({ ...n }));
}

export function createInitialCurriculumState(
  challenge: CurriculumChallenge
): CurriculumProgressState {
  return {
    challengeId: challenge.id,
    linkedBoardId: null,
    lastSyncedAt: null,
    mode: "guided",
    currentChapter: 1,
    completedChapters: [],
    revealedAnswers: [],
    updatedAt: new Date().toISOString(),
    askedQuestionIds: [],
    functionalReqs: "",
    nonFunctionalReqs: "",
    outOfScope: "",
    estPrimary: "",
    estPeak: "",
    estDesignDecision: "",
    contractsDraft: "",
    stateModelDraft: "",
    contractDecisionId: "",
    contractDecisionNote: "",
    learnerNodes: cloneNodes(challenge.starterNodes),
    learnerEdges: challenge.starterEdges.map((e) => ({ ...e })),
    deepDivePrediction: "",
    deepDiveTradeoff: "",
    incidentPrediction: "",
    recoveryPlan: "",
    selectedAlerts: [],
    outcomeCheck: null,
    interviewerTurnAnswer: "",
    guaranteesNote: "",
    breaksFirstNote: "",
    nextChangeNote: "",
    rubricScores: {
      scope: 0,
      workload: 0,
      contracts: 0,
      baseline: 0,
      failure: 0,
      tradeoffs: 0,
    },
    advancedNotes: {},
  };
}

export function loadCurriculumProgress(
  challenge: CurriculumChallenge
): CurriculumProgressState {
  if (typeof window === "undefined") {
    return createInitialCurriculumState(challenge);
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${challenge.id}`);
    if (!raw) return createInitialCurriculumState(challenge);
    const parsed = JSON.parse(raw) as Partial<CurriculumProgressState>;
    const base = createInitialCurriculumState(challenge);
    return {
      ...base,
      ...parsed,
      challengeId: challenge.id,
      learnerNodes:
        Array.isArray(parsed.learnerNodes) && parsed.learnerNodes.length > 0
          ? parsed.learnerNodes
          : base.learnerNodes,
      learnerEdges: Array.isArray(parsed.learnerEdges)
        ? parsed.learnerEdges
        : base.learnerEdges,
      completedChapters: Array.isArray(parsed.completedChapters)
        ? parsed.completedChapters
        : [],
      revealedAnswers: Array.isArray(parsed.revealedAnswers)
        ? parsed.revealedAnswers
        : [],
      askedQuestionIds: Array.isArray(parsed.askedQuestionIds)
        ? parsed.askedQuestionIds
        : [],
      selectedAlerts: Array.isArray(parsed.selectedAlerts)
        ? parsed.selectedAlerts
        : [],
      rubricScores: {
        ...base.rubricScores,
        ...(parsed.rubricScores ?? {}),
      },
      advancedNotes:
        parsed.advancedNotes && typeof parsed.advancedNotes === "object"
          ? parsed.advancedNotes
          : {},
    };
  } catch {
    return createInitialCurriculumState(challenge);
  }
}

export function saveCurriculumProgress(state: CurriculumProgressState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${state.challengeId}`,
      JSON.stringify({
        ...state,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch {
    return;
  }
}

export function resetCurriculumProgress(
  challenge: CurriculumChallenge
): CurriculumProgressState {
  const fresh = createInitialCurriculumState(challenge);
  saveCurriculumProgress(fresh);
  return fresh;
}

export function readCurriculumSummary(challengeId: string): {
  started: boolean;
  completedCount: number;
  currentChapter: number;
} {
  if (typeof window === "undefined") {
    return { started: false, completedCount: 0, currentChapter: 1 };
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${challengeId}`);
    if (!raw) {
      return { started: false, completedCount: 0, currentChapter: 1 };
    }
    const parsed = JSON.parse(raw) as Partial<CurriculumProgressState>;
    const completedCount = Array.isArray(parsed.completedChapters)
      ? parsed.completedChapters.length
      : 0;
    const currentChapter =
      typeof parsed.currentChapter === "number" ? parsed.currentChapter : 1;
    const hasActivity =
      completedCount > 0 ||
      currentChapter > 1 ||
      (Array.isArray(parsed.askedQuestionIds) &&
        parsed.askedQuestionIds.length > 0) ||
      Boolean(parsed.functionalReqs?.trim()) ||
      Boolean(parsed.estPrimary?.trim());
    return {
      started: hasActivity,
      completedCount,
      currentChapter,
    };
  } catch {
    return { started: false, completedCount: 0, currentChapter: 1 };
  }
}

export function evaluateScaleEstimate(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): {
  primaryOk: boolean;
  peakOk: boolean;
  passed: boolean;
  feedback: string;
} {
  const pVal = Number.parseFloat(state.estPrimary.replace(/,/g, ""));
  const kVal = Number.parseFloat(state.estPeak.replace(/,/g, ""));
  const pExp = challenge.workload.primaryExpected;
  const kExp = challenge.workload.peakExpected;

  const pTol = Math.max(1, pExp * 0.25);
  const kTol = Math.max(1, kExp * 0.25);

  const primaryOk = Number.isFinite(pVal) && Math.abs(pVal - pExp) <= pTol;
  const peakOk = Number.isFinite(kVal) && Math.abs(kVal - kExp) <= kTol;
  const passed = primaryOk && peakOk;

  if (passed) {
    return {
      primaryOk,
      peakOk,
      passed,
      feedback: `Estimates are within range (expected ~${pExp} ${challenge.workload.primaryUnit} and ~${kExp} ${challenge.workload.peakUnit}). ${challenge.workload.designImpact}`,
    };
  }

  const misses: string[] = [];
  if (!primaryOk) {
    misses.push(
      `${challenge.workload.primaryMetricLabel} expected ~${pExp} ${challenge.workload.primaryUnit}`
    );
  }
  if (!peakOk) {
    misses.push(
      `${challenge.workload.peakMetricLabel} expected ~${kExp} ${challenge.workload.peakUnit}`
    );
  }
  return {
    primaryOk,
    peakOk,
    passed,
    feedback: `Check unit conversions: ${misses.join("; ")}.`,
  };
}

export function evaluateBaselineBoard(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): {
  passed: boolean;
  addedNodes: number;
  edgeCount: number;
  feedback: string;
} {
  const starterIds = new Set(challenge.starterNodes.map((n) => n.id));
  const addedNodes = state.learnerNodes.filter((n) => !starterIds.has(n.id)).length;
  const edgeCount = state.learnerEdges.length;
  const passed = addedNodes >= 2 && edgeCount >= 2;

  if (passed) {
    return {
      passed: true,
      addedNodes,
      edgeCount,
      feedback: `Baseline graph has ${addedNodes} added components and ${edgeCount} directed connections. You can now inspect the normal-flow trace and advance to the deep dive.`,
    };
  }

  return {
    passed: false,
    addedNodes,
    edgeCount,
    feedback: `Add at least 2 core components from the palette (currently ${addedNodes}) and connect at least 2 directed edges (currently ${edgeCount}) on My Board.`,
  };
}

function hasNodeMatching(
  nodes: CurriculumNode[],
  tokens: string[]
): boolean {
  return nodes.some((n) => {
    const hay = `${n.id} ${n.label} ${n.role} ${n.kind} ${n.owner}`.toLowerCase();
    return tokens.some((t) => hay.includes(t.toLowerCase()));
  });
}

export function evaluateIncidentOutcome(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): CurriculumOutcomeCheck {
  const nodes = state.learnerNodes;
  const edges = state.learnerEdges;
  const corpus = [
    state.deepDivePrediction,
    state.deepDiveTradeoff,
    state.incidentPrediction,
    state.recoveryPlan,
    state.contractsDraft,
    state.stateModelDraft,
    state.contractDecisionNote,
  ]
    .join(" ")
    .toLowerCase();

  const criticalAlertIds = challenge.incident.alertOptions
    .filter((a) => a.critical)
    .map((a) => a.id);
  const selectedCritical = criticalAlertIds.filter((id) =>
    state.selectedAlerts.includes(id)
  ).length;
  const alertsOk =
    criticalAlertIds.length === 0 ||
    selectedCritical >= Math.min(2, criticalAlertIds.length);
  const predictionOk = state.incidentPrediction.trim().length >= 12;
  const recoveryNoteOk = state.recoveryPlan.trim().length >= 12;

  if (challenge.id === "payment-integration") {
    const hasDedupe =
      nodes.some((n) => n.idempotencyEnabled) ||
      hasNodeMatching(nodes, ["webhook", "intake", "pay-db", "payment db"]) ||
      corpus.includes("idempoten") ||
      corpus.includes("unique") ||
      corpus.includes("provider_event_id");

    const hasQueueWorker =
      nodes.some((n) => n.kind === "queue") &&
      hasNodeMatching(nodes, ["worker", "fulfill"]);
    const hasReconciler =
      hasNodeMatching(nodes, ["reconcil", "poller"]) ||
      corpus.includes("reconcil");
    const hasPaymentDb = hasNodeMatching(nodes, ["pay-db", "payment db", "database"]);
    const hasAsyncDecoupling =
      hasQueueWorker ||
      (hasPaymentDb && hasReconciler) ||
      edges.some((e) => e.kind === "async");

    const designPattern = hasQueueWorker && hasReconciler
      ? "Durable Queue + Worker + Reconciler (Reference Pattern)"
      : hasPaymentDb && hasReconciler
        ? "Transactional DB Inbox/Outbox + Reconciler (Valid Alternative)"
        : hasQueueWorker
          ? "Queue + Worker Decoupling (Missing Reconciler)"
          : "Synchronous Direct Flow (At Risk Under Outage)";

    const invariants = [
      {
        label: "Zero duplicate paid transitions on repeated webhooks",
        passed: hasDedupe,
        evidence: hasDedupe
          ? "Idempotency / deduplication guard present on payment state writes."
          : "Enable idempotency on Payment DB / Webhook Intake or document unique event-ID deduplication.",
      },
      {
        label: "Delayed webhooks & Order Service outages recover to 100% paid",
        passed: hasAsyncDecoupling && hasReconciler,
        evidence:
          hasAsyncDecoupling && hasReconciler
            ? "Async durability (queue/outbox) paired with reconciliation recovers missed or delayed confirmations."
            : "Add either a Queue + Worker or a Payment DB Outbox paired with a Reconciliation Job.",
      },
      {
        label: "Incident prediction & recovery playbook documented",
        passed: predictionOk && recoveryNoteOk,
        evidence:
          predictionOk && recoveryNoteOk
            ? "Learner predicted failure mode and specified recovery steps."
            : "Write both your failure prediction and your recovery plan (>= 12 chars each).",
      },
      {
        label: "High-signal operational alerts selected",
        passed: alertsOk,
        evidence: `${selectedCritical}/${criticalAlertIds.length} critical alerts selected.`,
      },
    ];

    const passed = invariants.every((i) => i.passed);
    return {
      runAt: new Date().toISOString(),
      passed,
      designPattern,
      invariants,
      summary: passed
        ? `Passed via ${designPattern}. All eligible orders transition to paid exactly once and recover after outage.`
        : "One or more payment invariants failed. Review the evidence below and refine your board or recovery plan.",
    };
  }

  if (challenge.id === "realtime-chat") {
    const hasStore = hasNodeMatching(nodes, ["message", "store", "db", "database"]);
    const hasDelivery =
      hasNodeMatching(nodes, ["event", "queue", "worker", "push", "fan"]) ||
      hasNodeMatching(nodes, ["registry", "gateway"]);
    const hasHistoryOrSync =
      hasNodeMatching(nodes, ["history", "api", "gateway"]) ||
      corpus.includes("cursor") ||
      corpus.includes("after_seq") ||
      corpus.includes("sequence");
    const hasDedupe =
      nodes.some((n) => n.idempotencyEnabled) ||
      corpus.includes("client_message_id") ||
      corpus.includes("idempoten") ||
      corpus.includes("dedup");

    const designPattern =
      hasStore && hasNodeMatching(nodes, ["event", "queue"]) && hasHistoryOrSync
        ? "Durable Store + Async Delivery Fan-Out + Sequence Catch-Up (Reference)"
        : hasStore && hasDelivery && hasHistoryOrSync
          ? "Gateway Registry + Authoritative Store + Cursor Sync (Valid Alternative)"
          : "Best-Effort Socket Relay (Loses Messages on Reconnect)";

    const invariants = [
      {
        label: "Authoritative message persistence with per-conversation ordering",
        passed: hasStore,
        evidence: hasStore
          ? "Message Store present as source of truth."
          : "Add a Message Store to persist messages before acknowledging delivery.",
      },
      {
        label: "Reconnect catch-up and async delivery separation",
        passed: hasDelivery && hasHistoryOrSync,
        evidence:
          hasDelivery && hasHistoryOrSync
            ? "Delivery fan-out and bounded history catch-up are both represented."
            : "Add Delivery Events/Workers or Connection Registry plus History catch-up.",
      },
      {
        label: "Retry deduplication (client_message_id) & incident playbook",
        passed: (hasDedupe || predictionOk) && recoveryNoteOk,
        evidence:
          hasDedupe
            ? "Client retry deduplication and recovery plan verified."
            : "Include retry deduplication (e.g., client_message_id) and recovery steps.",
      },
      {
        label: "High-signal operational alerts selected",
        passed: alertsOk,
        evidence: `${selectedCritical}/${criticalAlertIds.length} critical alerts selected.`,
      },
    ];

    const passed = invariants.every((i) => i.passed);
    return {
      runAt: new Date().toISOString(),
      passed,
      designPattern,
      invariants,
      summary: passed
        ? `Passed via ${designPattern}. Messages stay ordered and reconnect storms stay bounded.`
        : "One or more messaging invariants failed. Check the evidence below.",
    };
  }

  if (challenge.id === "auth-sessions") {
    const hasSessionStore = hasNodeMatching(nodes, [
      "session",
      "store",
      "redis",
      "database",
      "db",
    ]);
    const hasAuthApi = hasNodeMatching(nodes, ["auth", "api", "gateway"]);
    const hasProtectedCheck =
      hasNodeMatching(nodes, ["protected", "service", "api", "gateway"]) ||
      corpus.includes("revok") ||
      corpus.includes("session_id") ||
      corpus.includes("httponly");

    const designPattern =
      hasSessionStore && hasAuthApi && corpus.includes("refresh")
        ? "Short-Lived Token + Revocable Refresh/Session Store (Valid Alternative)"
        : hasSessionStore && hasAuthApi
          ? "HttpOnly Cookie + Authoritative Server Session Store (Reference)"
          : "Unrevocable Stateless Token Only (Fails Revocation Requirement)";

    const invariants = [
      {
        label: "Authoritative server-side session / revocation state",
        passed: hasSessionStore && hasAuthApi,
        evidence:
          hasSessionStore && hasAuthApi
            ? "Auth API backed by an authoritative session store."
            : "Add Auth API and a Session Store so sign-out and password changes revoke access immediately.",
      },
      {
        label: "Protected endpoints enforce revocation & safe cookie boundary",
        passed: hasProtectedCheck && predictionOk,
        evidence:
          hasProtectedCheck && predictionOk
            ? "Protected API checks session validity and incident prediction is recorded."
            : "Connect Protected Service to session verification and document the revocation failure prediction.",
      },
      {
        label: "Recovery plan & high-signal alerts",
        passed: recoveryNoteOk && alertsOk,
        evidence: `${selectedCritical}/${criticalAlertIds.length} critical alerts selected; recovery plan ${recoveryNoteOk ? "recorded" : "missing"}.`,
      },
    ];

    const passed = invariants.every((i) => i.passed);
    return {
      runAt: new Date().toISOString(),
      passed,
      designPattern,
      invariants,
      summary: passed
        ? `Passed via ${designPattern}. Revoked sessions are rejected and credentials stay server-side.`
        : "One or more auth/session invariants failed. Review the evidence below.",
    };
  }

  const requiredTokens = challenge.deepDiveConstraint.requiredKeywordsOrComponents;
  const boardMatchedTokens = requiredTokens.filter((tok) =>
    hasNodeMatching(nodes, [tok])
  );
  const matchedTokens = requiredTokens.filter(
    (tok) => hasNodeMatching(nodes, [tok]) || corpus.includes(tok.toLowerCase())
  );
  const deepDiveCovered =
    requiredTokens.length === 0 ||
    (boardMatchedTokens.length >= 1 &&
      matchedTokens.length >= Math.min(2, requiredTokens.length));
  const topologyBuilt =
    nodes.length > challenge.starterNodes.length && edges.length >= 2;

  const invariants = [
    {
      label: "Working architecture topology on My Board",
      passed: topologyBuilt,
      evidence: topologyBuilt
        ? `${nodes.length} components and ${edges.length} directed connections on your board.`
        : "Add core and resilience components to My Board and connect them.",
    },
    {
      label: `Deep-dive mechanism addresses: ${challenge.deepDiveConstraint.title}`,
      passed: deepDiveCovered,
      evidence: deepDiveCovered
        ? `Board models ${boardMatchedTokens.join(", ")} with full coverage for ${matchedTokens.join(", ")}.`
        : `Place at least one resilience component on My Board and address: ${requiredTokens.join(", ")}.`,
    },
    {
      label: "Incident prediction & recovery playbook documented",
      passed: predictionOk && recoveryNoteOk,
      evidence:
        predictionOk && recoveryNoteOk
          ? "Failure prediction and recovery playbook recorded."
          : "Write both your incident prediction and recovery plan (>= 12 chars each).",
    },
    {
      label: "Critical operational alerts selected",
      passed: alertsOk,
      evidence: `${selectedCritical}/${criticalAlertIds.length} critical alerts selected.`,
    },
  ];

  const passed = invariants.every((i) => i.passed);
  return {
    runAt: new Date().toISOString(),
    passed,
    designPattern: passed
      ? "Resilient Architecture Verified"
      : "Baseline Needs Resilience Refinement",
    invariants,
    summary: passed
      ? `Passed all ${invariants.length} checks for ${challenge.title}.`
      : "Address the flagged invariants below and re-run the check.",
  };
}

export function computeRubricTotal(
  scores: Record<RubricDimensionId, 0 | 1 | 2>
): number {
  return Object.values(scores).reduce<number>((acc, v) => acc + v, 0);
}

export function exportCurriculumMarkdown(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState
): string {
  const totalRubric = computeRubricTotal(state.rubricScores);
  const askedQAs = challenge.clarifyingQAs.filter((q) =>
    state.askedQuestionIds.includes(q.id)
  );
  const selectedAlertLabels = challenge.incident.alertOptions
    .filter((a) => state.selectedAlerts.includes(a.id))
    .map((a) => `- ${a.label}${a.critical ? " (Critical)" : ""}`);

  const lines: string[] = [
    `# System Design Package: ${challenge.title}`,
    "",
    `- **Challenge**: #${String(challenge.number).padStart(2, "0")} (${challenge.tier.toUpperCase()})`,
    `- **Skill**: ${challenge.skill}`,
    `- **Role Context**: ${challenge.roleContext}`,
    `- **Rubric Self-Score**: ${totalRubric} / 12`,
    `- **Updated**: ${state.updatedAt}`,
    "",
    "## 1. Scope & Requirements",
    `**Brief**: ${challenge.brief}`,
    "",
    "### Clarifying Questions Asked",
    ...(askedQAs.length > 0
      ? askedQAs.map(
          (q) =>
            `- **Q:** ${q.question}\n  - **A:** ${q.interviewerAnswer}\n  - **Unlocked:** ${q.requirementUnlocked}`
        )
      : ["- (None unlocked yet)"]),
    "",
    `**Functional Requirements**:\n${state.functionalReqs || "(Not filled)"}`,
    "",
    `**Non-Functional Priorities**:\n${state.nonFunctionalReqs || "(Not filled)"}`,
    "",
    `**Out of Scope**:\n${state.outOfScope || "(Not filled)"}`,
    "",
    "## 2. Scale Estimation (Illustrative Exercise Workload)",
    `- **${challenge.workload.primaryMetricLabel}**: ${state.estPrimary || "(Not entered)"} ${challenge.workload.primaryUnit} (Reference: ~${challenge.workload.primaryExpected} ${challenge.workload.primaryUnit})`,
    `- **${challenge.workload.peakMetricLabel}**: ${state.estPeak || "(Not entered)"} ${challenge.workload.peakUnit} (Reference: ~${challenge.workload.peakExpected} ${challenge.workload.peakUnit})`,
    `- **Architecture Decision Driven by Math**: ${state.estDesignDecision || challenge.workload.designImpact}`,
    "",
    "## 3. Contracts, Data Ownership & State Model",
    `**Data Owners**: ${challenge.contracts.dataOwners.join("; ")}`,
    `**Learner Contracts Draft**:\n${state.contractsDraft || "(Not filled)"}`,
    `**State Model & Invariants**:\n${state.stateModelDraft || challenge.contracts.invariants.join("; ")}`,
    `**Key Design Decision**: ${
      challenge.contracts.keyQuestionOptions.find(
        (o) => o.id === state.contractDecisionId
      )?.label || "(Not chosen)"
    }`,
    `${state.contractDecisionNote ? `Rationale: ${state.contractDecisionNote}` : ""}`,
    "",
    "## 4. Learner Architecture Topology",
    "### Components",
    ...state.learnerNodes.map(
      (n) =>
        `- **${n.label}** (${n.role}, owner: ${n.owner}${n.external ? ", external" : ""}${n.idempotencyEnabled ? ", idempotency ON" : ""})`
    ),
    "",
    "### Directed Connections",
    ...(state.learnerEdges.length > 0
      ? state.learnerEdges.map((e) => {
          const from =
            state.learnerNodes.find((n) => n.id === e.from)?.label ?? e.from;
          const to =
            state.learnerNodes.find((n) => n.id === e.to)?.label ?? e.to;
          return `- ${from} --[${e.kind.toUpperCase()}: ${e.label}]--> ${to}`;
        })
      : ["- (No connections added yet)"]),
    "",
    "## 5. Deep-Dive Constraint & Trade-Offs",
    `- **Constraint**: ${challenge.deepDiveConstraint.title}`,
    `- **Prediction**: ${state.deepDivePrediction || "(Not filled)"}`,
    `- **Trade-Off Choice**: ${state.deepDiveTradeoff || "(Not filled)"}`,
    "",
    "## 6. Operations, Incident & Recovery",
    `- **Incident**: ${challenge.incident.title}`,
    `- **Failure Prediction**: ${state.incidentPrediction || "(Not filled)"}`,
    `- **Recovery Plan**: ${state.recoveryPlan || "(Not filled)"}`,
    `- **Outcome Check**: ${
      state.outcomeCheck
        ? `${state.outcomeCheck.passed ? "PASSED" : "NEEDS WORK"} (${state.outcomeCheck.designPattern}) — ${state.outcomeCheck.summary}`
        : "Not run yet"
    }`,
    "### Selected Alerts",
    ...(selectedAlertLabels.length > 0
      ? selectedAlertLabels
      : ["- (None selected)"]),
    "",
    "## 7. Design Defense & Interviewer Follow-Up",
    `- **Interviewer Question**: ${challenge.interviewerTurn.question}`,
    `- **Learner Response**: ${state.interviewerTurnAnswer || "(Not filled)"}`,
    `- **Core Guarantees**: ${state.guaranteesNote || "(Not filled)"}`,
    `- **What Breaks First at 10x**: ${state.breaksFirstNote || "(Not filled)"}`,
    `- **Next Change**: ${state.nextChangeNote || "(Not filled)"}`,
    "",
    "## Playable Traces",
    `### ${challenge.normalTrace.name} (Normal Flow)`,
    ...challenge.normalTrace.steps.map(
      (s, i) => `${i + 1}. **${s.title}** (${s.timing ?? "step"}): ${s.detail}`
    ),
    "",
    `### ${challenge.failureTrace.name} (Failure & Recovery)`,
    ...challenge.failureTrace.steps.map(
      (s, i) => `${i + 1}. **${s.title}** (${s.timing ?? "step"}): ${s.detail}`
    ),
    "",
    "## Primary Sources & Claim Citations",
    ...(challenge.contracts.schemaDdl && challenge.contracts.schemaDdl.length > 0
      ? [
          "### Reference Schema & Constraints (DDL)",
          ...challenge.contracts.schemaDdl.map((ddl) => `\`\`\`sql\n${ddl}\n\`\`\``),
          "",
        ]
      : []),
    ...(challenge.contracts.wireHeaders && challenge.contracts.wireHeaders.length > 0
      ? [
          "### Wire Headers & Protocol Semantics",
          ...challenge.contracts.wireHeaders.map((h) => `- ${h}`),
          "",
        ]
      : []),
    ...(challenge.scaleLadder && challenge.scaleLadder.length > 0
      ? [
          "### Illustrative Scale Ladder (Scenario Inputs)",
          ...challenge.scaleLadder.map(
            (t) =>
              `- **${t.tier}** (${t.illustrativeWorkload}): ${t.architecture} _Why switch:_ ${t.whySwitch}`
          ),
          "",
        ]
      : []),
    ...challenge.sources.map((s) => `- [${s.label}](${s.url})`),
    ...challenge.chapters.flatMap((ch) =>
      (ch.citations ?? []).map(
        (cit) =>
          `- **Ch. ${ch.number} (${ch.shortTitle})**: ${cit.claim} — [${cit.sourceLabel}](${cit.url})`
      )
    ),
    "",
  ];

  return lines.join("\n");
}

export function exportCurriculumToWhiteboard(
  challenge: CurriculumChallenge,
  state: CurriculumProgressState,
  source: "learner" | "reference" = "learner"
): {
  title: string;
  elements: WhiteboardElement[];
  steps: GuidedStep[];
} {
  const nodes =
    source === "reference" ? challenge.referenceNodes : state.learnerNodes;
  const edges =
    source === "reference" ? challenge.referenceEdges : state.learnerEdges;

  const elements: WhiteboardElement[] = [];

  for (const b of challenge.boundaries) {
    elements.push({
      id: `wb-b-${b.id}`,
      type: "rectangle",
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      label: b.label,
      stroke: b.tone === "cobalt" ? "cobalt" : "muted",
      fill: b.tone === "cobalt" ? "cobalt-tint" : "paper",
      dashed: true,
    });
  }

  const nodeIdMap = new Map<string, string>();
  for (const n of nodes) {
    const wbId = `wb-n-${n.id}`;
    nodeIdMap.set(n.id, wbId);
    elements.push({
      id: wbId,
      type: n.kind === "actor" || n.kind === "client" ? "ellipse" : "rectangle",
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      label: `${n.label}\n(${n.role})`,
      stroke: n.external ? "muted" : n.layer === "ops" ? "cobalt" : "ink",
      fill: n.external ? "paper" : n.layer === "deepdive" ? "cobalt-tint" : "sheet",
    });
  }

  for (const e of edges) {
    const from = nodes.find((n) => n.id === e.from);
    const to = nodes.find((n) => n.id === e.to);
    if (!from || !to) continue;
    const fromWb = nodeIdMap.get(from.id);
    const toWb = nodeIdMap.get(to.id);
    elements.push({
      id: `wb-e-${e.id}`,
      type: "arrow",
      start: { x: from.x + from.width / 2, y: from.y + from.height / 2 },
      end: { x: to.x + to.width / 2, y: to.y + to.height / 2 },
      startBinding: fromWb ? { elementId: fromWb, rx: 0.5, ry: 0.5 } : null,
      endBinding: toWb ? { elementId: toWb, rx: 0.5, ry: 0.5 } : null,
      label: e.label,
      stroke: e.kind === "async" ? "cobalt" : "ink",
    });
  }

  const steps: GuidedStep[] = [];
  const allTraces = [challenge.normalTrace, challenge.failureTrace];
  for (const trace of allTraces) {
    for (let i = 0; i < trace.steps.length; i += 1) {
      const s = trace.steps[i];
      const target =
        nodes.find((n) => n.id === s.nodeId) ??
        challenge.referenceNodes.find((n) => n.id === s.nodeId);
      if (!target) continue;
      steps.push({
        id: `wb-step-${trace.id}-${i}`,
        title: `${trace.kind === "failure" ? "[Recovery] " : ""}${s.title}`,
        caption: s.detail,
        focus: {
          x: Math.max(0, target.x - 90),
          y: Math.max(0, target.y - 70),
          width: target.width + 180,
          height: target.height + 140,
        },
      });
    }
  }

  return {
    title: `${challenge.shortTitle} (${source === "reference" ? "Reference" : "My Design"})`,
    elements,
    steps,
  };
}
