import type {
  ClarifyingQA,
  CurriculumBoundary,
  CurriculumChallenge,
  CurriculumChapterContent,
  CurriculumContractSpec,
  CurriculumEdge,
  CurriculumNode,
  CurriculumTier,
  CurriculumTrace,
  CurriculumWorkloadSpec,
} from "@/types/curriculum";

export interface RawChallengeSpec {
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
  referenceNodes: CurriculumNode[];
  referenceEdges: CurriculumEdge[];
  normalTrace: CurriculumTrace;
  failureTrace: CurriculumTrace;
  referenceSummary: string;
  whyItWorks: string;
  whenSimplerIsValid: string;
  acceptableAlternatives: string[];
  followUpQuestion: string;
  followUpModelAnswer: string;
  definitions: { term: string; meaning: string }[];
}

export function buildCurriculumChallenge(
  spec: RawChallengeSpec
): CurriculumChallenge {
  const starterNodes = spec.referenceNodes.filter((n) => n.layer === "context");
  const starterNodeIds = new Set(starterNodes.map((n) => n.id));
  const starterEdges = spec.referenceEdges.filter(
    (e) => starterNodeIds.has(e.from) && starterNodeIds.has(e.to)
  );

  const primaryOwner = spec.contracts.dataOwners[0] ?? `${spec.shortTitle} core service`;
  const primaryInvariant = spec.contracts.invariants[0] ?? `${spec.title} consistency invariant`;
  const primaryEndpoint = spec.contracts.endpoints[0];
  const criticalAlerts = spec.incident.alertOptions
    .filter((a) => a.critical)
    .map((a) => a.label);
  const boundaryQA =
    spec.clarifyingQAs.find((q) => q.category === "boundary") ??
    spec.clarifyingQAs[spec.clarifyingQAs.length - 1];
  const nfrQA =
    spec.clarifyingQAs.find((q) => q.category === "non-functional") ??
    spec.clarifyingQAs[0];

  const chapters: CurriculumChapterContent[] = [
    {
      number: 1,
      shortTitle: "Scope",
      title: "Scope and clarify",
      mockMinutes: 5,
      learnerTask: `Ask the interviewer clarifying questions for ${spec.title} to uncover hidden constraints, then record functional requirements, non-functional goals, and explicit out-of-scope boundaries.`,
      evidenceSaved: "Requirements, assumptions, and system boundary",
      definitions: spec.definitions.slice(0, 2),
      hints: [
        `Probe the key non-functional constraint: ${nfrQA?.question ?? "What latency or durability guarantee is required?"}`,
        `Draw a crisp boundary around scope: ${boundaryQA?.requirementUnlocked ?? "Explicitly defer secondary features."}`,
      ],
      referenceAnswer: spec.clarifyingQAs
        .map((qa) => `${qa.question} → ${qa.requirementUnlocked}`)
        .join(" "),
      whyItWorks: `Locking down ${nfrQA?.requirementUnlocked ?? spec.skill} before drawing components ensures ${spec.title} protects its primary invariant (${primaryInvariant}) instead of over-building deferred features.`,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: [
        `In ${spec.title}, tightening or relaxing the boundary (${boundaryQA?.requirementUnlocked ?? "initial scope"}) is valid when you state the exact user-visible trade-off.`,
        ...spec.acceptableAlternatives.slice(0, 1),
      ],
      advancedFollowUp: `In ${spec.title}, how would your boundary or consistency model shift if "${nfrQA?.requirementUnlocked ?? primaryInvariant}" became 10× stricter?`,
      advancedModelAnswer: `Enforcing "${primaryInvariant}" at 10× stricter latency or consistency forces tighter coordination on ${primaryOwner} and shifts the design toward ${spec.whyItWorks}`,
    },
    {
      number: 2,
      shortTitle: "Quantify",
      title: "Estimate scale",
      mockMinutes: 4,
      learnerTask: `Work through the illustrative exercise inputs (${spec.workload.inputsSummary.join("; ")}) with units, calculate ${spec.workload.primaryMetricLabel} and ${spec.workload.peakMetricLabel}, and state which architecture choice the numbers force.`,
      evidenceSaved: "Calculations and one resulting design decision",
      definitions: [
        {
          term: "Illustrative Exercise Assumption",
          meaning:
            "A synthetic workload number used to reason about bottlenecks—never a company's published production metric.",
        },
        {
          term: spec.workload.peakMetricLabel,
          meaning: `Peak sizing target (~${spec.workload.peakExpected} ${spec.workload.peakUnit}) that governs capacity and backpressure in ${spec.title}.`,
        },
      ],
      hints: spec.workload.arithmeticSteps,
      referenceAnswer: `${spec.workload.arithmeticSteps.join(" ")} Design impact: ${spec.workload.designImpact}`,
      whyItWorks: `Separating ${spec.workload.primaryMetricLabel} (${spec.workload.primaryExpected} ${spec.workload.primaryUnit}) from ${spec.workload.peakMetricLabel} (${spec.workload.peakExpected} ${spec.workload.peakUnit}) directly proves why ${spec.workload.designImpact}`,
      whenSimplerIsValid: `If ${spec.workload.peakMetricLabel} stayed 10× lower than ${spec.workload.peakExpected} ${spec.workload.peakUnit}, ${spec.whenSimplerIsValid}`,
      acceptableAlternatives: [
        `Any arithmetic within ±25% of ${spec.workload.primaryExpected} ${spec.workload.primaryUnit} and ${spec.workload.peakExpected} ${spec.workload.peakUnit} passes when units and peak assumptions are explicit.`,
      ],
      advancedFollowUp: `In ${spec.title}, if ${spec.workload.peakMetricLabel} doubles beyond ${spec.workload.peakExpected} ${spec.workload.peakUnit}, which component saturates first: ${spec.deepDiveConstraint.requiredKeywordsOrComponents.join(" or ")}?`,
      advancedModelAnswer: spec.workload.designImpact,
    },
    {
      number: 3,
      shortTitle: "Contracts",
      title: "Design contracts and data",
      mockMinutes: 7,
      learnerTask: `Review the data owners (${spec.contracts.dataOwners.join(", ")}), define the API/event payloads and state transitions (${spec.contracts.states.join(" → ")}), and answer the contract design question.`,
      evidenceSaved: "API examples, event contracts, state model, and invariants",
      definitions: [
        {
          term: "Data Owner",
          meaning: `Single authoritative writer for a store. Here: ${spec.contracts.dataOwners.join("; ")}.`,
        },
        {
          term: "Core Invariant",
          meaning: `${primaryInvariant} — must remain true under retries, races, and crashes.`,
        },
      ],
      hints: [
        `Key identifiers to include in contracts: ${spec.contracts.identifiers.join(", ")}.`,
        `Allowed state transitions: ${spec.contracts.transitions.join("; ")}.`,
      ],
      referenceAnswer: `Owners: ${spec.contracts.dataOwners.join(", ")}. ${
        primaryEndpoint
          ? `Primary contract: ${primaryEndpoint.method} ${primaryEndpoint.path} (${primaryEndpoint.request} → ${primaryEndpoint.response}). `
          : ""
      }States: ${spec.contracts.states.join(" → ")}. Invariants: ${spec.contracts.invariants.join("; ")}.`,
      whyItWorks: `Making ${primaryOwner} enforce ${spec.contracts.identifiers.join(" & ")} turns retries in ${spec.title} into safe no-ops and guarantees: ${primaryInvariant}.`,
      whenSimplerIsValid: `For read-only paths in ${spec.title}, skip heavy idempotency ledgers and reserve strict state-transition guards (${spec.contracts.states.join(" → ")}) for mutating writes.`,
      acceptableAlternatives: [
        `REST, gRPC, or event envelopes are all valid for ${spec.title} provided they carry ${spec.contracts.identifiers.join(", ")} and uphold "${primaryInvariant}".`,
      ],
      advancedFollowUp: `In ${spec.title}, what should ${primaryEndpoint ? `${primaryEndpoint.method} ${primaryEndpoint.path}` : "your write API"} return if a client reuses an existing identifier (${spec.contracts.identifiers[0] ?? "idempotency key"}) with a conflicting payload or out-of-order state?`,
      advancedModelAnswer: `Return an explicit 409 Conflict (or reject the invalid transition outside "${spec.contracts.transitions[0] ?? spec.contracts.states.join(" → ")}") so silent corruption never violates "${primaryInvariant}".`,
    },
    {
      number: 4,
      shortTitle: "Baseline",
      title: "Draw the baseline",
      mockMinutes: 12,
      learnerTask: `Build a working baseline architecture for ${spec.title} on My Board connecting actors, APIs, services, and authoritative stores, then play "${spec.normalTrace.name}".`,
      evidenceSaved: "Container diagram and numbered normal-flow trace",
      definitions: [
        {
          term: "Container View (C4)",
          meaning:
            "Shows deployable services, queues, caches, and databases, who owns which store, and whether arrows are sync or async.",
        },
      ],
      hints: [
        `Start with ${primaryOwner} and wire the normal path: ${spec.normalTrace.summary}`,
        "Use solid arrows for synchronous calls and dashed cobalt arrows for asynchronous handoffs.",
      ],
      referenceAnswer: spec.referenceSummary,
      whyItWorks: `In the happy path (${spec.normalTrace.name}), ${spec.whyItWorks}`,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: `Tracing "${spec.normalTrace.name}" step by step, which synchronous hop becomes the first availability bottleneck if its downstream slows by 10×?`,
      advancedModelAnswer: `Any synchronous hop on the hot path of ${spec.title} without buffering, coalescing, or bounded timeouts propagates tail latency directly back to callers—setting up the Chapter 5 deep dive (${spec.deepDiveConstraint.title}).`,
    },
    {
      number: 5,
      shortTitle: "Deep-dive",
      title: `Deep-dive: ${spec.deepDiveConstraint.title}`,
      mockMinutes: 8,
      learnerTask: `${spec.deepDiveConstraint.prompt} Predict what breaks in your baseline before adding deep-dive components and recording the trade-off.`,
      evidenceSaved: "Revised diagram, prediction, and trade-off note",
      definitions: spec.definitions.slice(-2),
      hints: [
        `Think about how ${spec.deepDiveConstraint.title.toLowerCase()} threatens "${primaryInvariant}".`,
        `Consider modeling: ${spec.deepDiveConstraint.requiredKeywordsOrComponents.join(", ")}.`,
      ],
      referenceAnswer: `${spec.referenceSummary} Specifically for ${spec.deepDiveConstraint.title}: ${spec.whyItWorks}`,
      whyItWorks: `Adding ${spec.deepDiveConstraint.requiredKeywordsOrComponents.join(" + ")} directly neutralizes ${spec.deepDiveConstraint.title.toLowerCase()} while preserving "${primaryInvariant}".`,
      whenSimplerIsValid: `Before reaching ${spec.workload.peakExpected} ${spec.workload.peakUnit}, ${spec.whenSimplerIsValid}`,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: spec.followUpQuestion,
      advancedModelAnswer: spec.followUpModelAnswer,
    },
    {
      number: 6,
      shortTitle: "Operate",
      title: "Operate and recover",
      mockMinutes: 5,
      learnerTask: `Walk through the scripted incident (${spec.incident.title}), predict the outcome, play "${spec.failureTrace.name}", run the outcome check, and choose critical alerts and a recovery plan.`,
      evidenceSaved: "Failure trace, alerts, and recovery decision",
      definitions: [
        {
          term: "First Divergence",
          meaning: `Exact point where ${spec.title} departs from healthy behaviour: ${spec.incident.expectedDivergence}`,
        },
      ],
      hints: [
        `First divergence to watch: ${spec.incident.expectedDivergence}`,
        `High-signal alerts for this incident: ${criticalAlerts.slice(0, 2).join("; ")}.`,
      ],
      referenceAnswer: `Incident (${spec.incident.title}): ${spec.incident.expectedDivergence} Recovery trace (${spec.failureTrace.name}): ${spec.failureTrace.summary} Monitor: ${criticalAlerts.join("; ")}.`,
      whyItWorks: `Alerting on ${criticalAlerts.slice(0, 2).join(" and ")} catches "${spec.incident.title}" before users report broken state, while ${spec.failureTrace.summary}`,
      whenSimplerIsValid: `An early launch of ${spec.title} can pair structured audit logs with a manual idempotent replay script before automating self-healing workers, as long as "${primaryInvariant}" is still enforced.`,
      acceptableAlternatives: [
        `Any recovery loop that restores "${primaryInvariant}" and exposes ${criticalAlerts[0] ?? "backlog age"} on a dashboard is valid.`,
        ...spec.acceptableAlternatives.slice(-1),
      ],
      advancedFollowUp: `After recovering from "${spec.incident.title}", how do you prove "${primaryInvariant}" holds across every affected record without re-triggering duplicate side effects?`,
      advancedModelAnswer: `Audit authoritative state in ${primaryOwner} to verify zero stuck/divergent records, relying on ${spec.contracts.identifiers.join(" / ")} so any replay during verification is an idempotent no-op.`,
    },
    {
      number: 7,
      shortTitle: "Defend",
      title: "Defend and export",
      mockMinutes: 4,
      learnerTask:
        "Answer the interviewer follow-up question, score your design on the 0–2 rubric, state what breaks first at 10× scale, and export your complete Design Package.",
      evidenceSaved: "Final diagram, API/data sheets, traces, rubric, and review notes",
      definitions: [
        {
          term: "0–2 Assessment Rubric",
          meaning:
            "0 = missing, 1 = plausible but incomplete, 2 = justified with concrete evidence and trade-offs.",
        },
      ],
      hints: spec.interviewerTurn.strongAnswerPoints,
      referenceAnswer: `Strong defense for "${spec.interviewerTurn.question}": ${spec.interviewerTurn.strongAnswerPoints.join(" • ")}`,
      whyItWorks: `Defending ${spec.title} by linking ${spec.workload.peakExpected} ${spec.workload.peakUnit} scale math, "${primaryInvariant}", and "${spec.incident.title}" recovery shows staff-level systems judgement.`,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: `If ${spec.title} grows 10× beyond ${spec.workload.peakExpected} ${spec.workload.peakUnit} across multiple regions, what is the first architectural assumption you must replace?`,
      advancedModelAnswer: `At 10× multi-region scale, single-region coordination on ${primaryOwner} becomes the latency and blast-radius bottleneck; partition by tenant/region boundary while explicitly stating any relaxed consistency window for "${primaryInvariant}".`,
    },
  ];

  return {
    number: spec.number,
    id: spec.id,
    title: spec.title,
    shortTitle: spec.shortTitle,
    tier: spec.tier,
    flagship: spec.flagship,
    hasDeploymentView: spec.hasDeploymentView,
    simulatorExerciseId: spec.simulatorExerciseId,
    skill: spec.skill,
    roleContext: spec.roleContext,
    brief: spec.brief,
    sources: spec.sources,
    interviewerTurn: spec.interviewerTurn,
    clarifyingQAs: spec.clarifyingQAs,
    workload: spec.workload,
    contracts: spec.contracts,
    deepDiveConstraint: spec.deepDiveConstraint,
    incident: spec.incident,
    boundaries: spec.boundaries,
    starterNodes,
    starterEdges,
    referenceNodes: spec.referenceNodes,
    referenceEdges: spec.referenceEdges,
    normalTrace: spec.normalTrace,
    failureTrace: spec.failureTrace,
    chapters,
  };
}
