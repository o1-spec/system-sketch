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

  const chapters: CurriculumChapterContent[] = [
    {
      number: 1,
      shortTitle: "Scope",
      title: "Scope and clarify",
      mockMinutes: 5,
      learnerTask:
        "Ask the interviewer clarifying questions to uncover hidden constraints, then record functional requirements, non-functional goals, and explicit out-of-scope boundaries.",
      evidenceSaved: "Requirements, assumptions, and system boundary",
      definitions: spec.definitions.slice(0, 2),
      hints: [
        "Start by asking who initiates the primary action and what durability or freshness guarantee users expect.",
        "Explicitly state what is out of scope so your architecture stays focused on the core invariant.",
      ],
      referenceAnswer: spec.clarifyingQAs
        .map((qa) => `${qa.question} → ${qa.requirementUnlocked}`)
        .join(" "),
      whyItWorks:
        "Clarifying ownership and invariants upfront prevents over-engineering secondary features while missing the primary failure mode.",
      whenSimplerIsValid:
        "If traffic is low and single-region downtime is acceptable, you can defer multi-region failover and complex caching until load justifies it.",
      acceptableAlternatives: [
        "Tightening or relaxing consistency windows is acceptable as long as you state the user-visible trade-off explicitly.",
      ],
      advancedFollowUp: `In ${spec.title}, which non-functional requirement would change your storage engine choice first if it tightened by 10×?`,
      advancedModelAnswer:
        "Tightening durability or strict consistency by 10× shifts you toward synchronous consensus/transactions and stronger fencing; tightening read latency shifts you toward edge/in-memory read projections.",
    },
    {
      number: 2,
      shortTitle: "Quantify",
      title: "Estimate scale",
      mockMinutes: 4,
      learnerTask: `Work through the illustrative exercise inputs (${spec.workload.inputsSummary.join("; ")}) with units, distinguish average from peak, and state one design decision the numbers change.`,
      evidenceSaved: "Calculations and one resulting design decision",
      definitions: [
        {
          term: "Illustrative Exercise Assumption",
          meaning:
            "A synthetic workload number used to reason about bottlenecks—never a company's published production metric.",
        },
        {
          term: "Peak-to-Average Ratio",
          meaning:
            "Multiplier capturing bursty real-world traffic (premieres, dinner rush, flash drops) that actually determines capacity.",
        },
      ],
      hints: spec.workload.arithmeticSteps,
      referenceAnswer: `${spec.workload.arithmeticSteps.join(" ")} Design impact: ${spec.workload.designImpact}`,
      whyItWorks:
        "Sizing peak rate and skew separately from daily averages immediately reveals whether a single database or unbuffered sync path will saturate.",
      whenSimplerIsValid:
        "If peak traffic stays well within one well-indexed database's capacity, avoid premature sharding or extra caches.",
      acceptableAlternatives: [
        "Any estimate within ~20% of the arithmetic is valid when units and peak multipliers are shown clearly.",
      ],
      advancedFollowUp:
        "Which grows faster in your design under a 5× traffic spike: CPU/connection count, storage bytes, or downstream fan-out?",
      advancedModelAnswer: spec.workload.designImpact,
    },
    {
      number: 3,
      shortTitle: "Contracts",
      title: "Design contracts and data",
      mockMinutes: 7,
      learnerTask:
        "Name the data owners, review/edit the API or event contracts, verify identifiers and state transitions, and answer the core concurrency/idempotency contract question.",
      evidenceSaved: "API examples, event contracts, state model, and invariants",
      definitions: [
        {
          term: "Data Owner",
          meaning:
            "The single service allowed to mutate a table or authoritative log; other services read via APIs or projections.",
        },
        {
          term: "Invariant",
          meaning:
            "A property that must remain true under retries, races, and crashes (e.g., stock >= 0, one paid transition per order).",
        },
      ],
      hints: [
        `Authoritative data owners: ${spec.contracts.dataOwners.join(", ")}.`,
        `Key invariants: ${spec.contracts.invariants.join("; ")}.`,
      ],
      referenceAnswer: `Owners: ${spec.contracts.dataOwners.join(", ")}. Identifiers: ${spec.contracts.identifiers.join(", ")}. States: ${spec.contracts.states.join(" → ")}. Invariants: ${spec.contracts.invariants.join("; ")}.`,
      whyItWorks:
        "Explicit idempotency keys, version tokens, and state machines turn distributed retries from data-corruption bugs into safe no-ops.",
      whenSimplerIsValid:
        "Internal read-only queries do not need idempotency keys; reserve strict state machines and uniqueness constraints for state-mutating paths.",
      acceptableAlternatives: [
        "REST, gRPC, or durable event envelopes are all valid if they carry stable identity keys and explicit conflict/retry semantics.",
      ],
      advancedFollowUp:
        "What HTTP status or event handling should occur when a client reuses the same idempotency key with a materially different payload?",
      advancedModelAnswer:
        "Reject the request with 409 Conflict (or 422) rather than silently returning the old response, preventing accidental parameter mismatches from being masked.",
    },
    {
      number: 4,
      shortTitle: "Baseline",
      title: "Draw the baseline",
      mockMinutes: 12,
      learnerTask:
        "Build a working baseline architecture on your canvas connecting actors, APIs, services, and authoritative stores, then play the normal-flow trace.",
      evidenceSaved: "Container diagram and numbered normal-flow trace",
      definitions: [
        {
          term: "Container View (C4)",
          meaning:
            "Shows deployable services, queues, caches, and databases, who owns which store, and whether arrows are sync or async.",
        },
      ],
      hints: [
        "Add the core service and authoritative data store first, then wire the synchronous write/read path.",
        "Use solid arrows for synchronous calls and dashed arrows for asynchronous events.",
      ],
      referenceAnswer: spec.referenceSummary,
      whyItWorks: spec.whyItWorks,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp:
        "Which arrow in your baseline diagram is the first single point of failure or synchronous latency bottleneck?",
      advancedModelAnswer:
        "Any synchronous call from a user-facing API to an external provider or unbuffered slow dependency is the first latency and availability bottleneck.",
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
        `Think about how ${spec.deepDiveConstraint.title.toLowerCase()} stresses your baseline store or workers.`,
        `Consider adding: ${spec.deepDiveConstraint.requiredKeywordsOrComponents.join(", ")}.`,
      ],
      referenceAnswer: `${spec.referenceSummary} Specifically for ${spec.deepDiveConstraint.title}: ${spec.whyItWorks}`,
      whyItWorks: spec.whyItWorks,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: spec.followUpQuestion,
      advancedModelAnswer: spec.followUpModelAnswer,
    },
    {
      number: 6,
      shortTitle: "Operate",
      title: "Operate and recover",
      mockMinutes: 5,
      learnerTask: `Walk through the scripted incident (${spec.incident.title}), predict the outcome, run the check/trace to inspect the first divergence, and choose alerts and a recovery plan.`,
      evidenceSaved: "Failure trace, alerts, and recovery decision",
      definitions: [
        {
          term: "First Divergence",
          meaning:
            "The exact timestamp in an incident timeline where system behaviour first departs from normal expectations.",
        },
      ],
      hints: [
        `Watch for the first divergence: ${spec.incident.expectedDivergence}`,
        "Pick alerts tied to user-visible SLOs and queue/backlog age rather than raw CPU alone.",
      ],
      referenceAnswer: `Incident divergence: ${spec.incident.expectedDivergence}. Recovery relies on durable handoff, bounded retries with jitter, idempotent replay, and monitoring user-facing SLOs.`,
      whyItWorks:
        "Observing queue age, retry rates, and invariant violations lets operators detect silent degradation before customers report missing data.",
      whenSimplerIsValid:
        "Early-stage systems can start with structured logs, basic SLO alerts, and a manual replay script before building automated self-healing.",
      acceptableAlternatives: [
        "Polling reconciliation, transactional outbox relay, or dead-letter replay are all valid recovery mechanisms when their freshness lag is stated.",
      ],
      advancedFollowUp:
        "How do you verify that recovery is complete without accidentally re-triggering side effects on already-completed records?",
      advancedModelAnswer:
        "Verify invariants against authoritative state (e.g., pending/backlog = 0, ledger/index parity restored) while relying on idempotency keys so replayed jobs are safe no-ops.",
    },
    {
      number: 7,
      shortTitle: "Defend",
      title: "Defend and export",
      mockMinutes: 4,
      learnerTask:
        "Answer the interviewer follow-up question, score your design on the 0–2 rubric, state what breaks first, and export your complete Design Package.",
      evidenceSaved: "Final diagram, API/data sheets, traces, rubric, and review notes",
      definitions: [
        {
          term: "0–2 Assessment Rubric",
          meaning:
            "0 = missing, 1 = plausible but incomplete, 2 = justified with concrete evidence and trade-offs.",
        },
      ],
      hints: spec.interviewerTurn.strongAnswerPoints,
      referenceAnswer: `Strong defense covers: ${spec.interviewerTurn.strongAnswerPoints.join(" • ")}`,
      whyItWorks:
        "Articulating guarantees, failure modes, and what breaks first demonstrates senior-level systems judgement.",
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: spec.followUpQuestion,
      advancedModelAnswer: spec.followUpModelAnswer,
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
