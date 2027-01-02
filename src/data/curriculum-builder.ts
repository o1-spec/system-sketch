import type {
  ClarifyingQA,
  CurriculumBoundary,
  CurriculumChallenge,
  CurriculumChapterContent,
  CurriculumChapterNumber,
  CurriculumClaimCitation,
  CurriculumContractSpec,
  CurriculumEdge,
  CurriculumNode,
  CurriculumScaleTier,
  CurriculumTier,
  CurriculumTrace,
  CurriculumWorkloadSpec,
} from "@/types/curriculum";
import { getChapterClaimCitations } from "@/data/canonical-references";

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
  chapterCitations?: Partial<
    Record<CurriculumChapterNumber, CurriculumClaimCitation[]>
  >;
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
      learnerTask: `Clarify who uses ${spec.title}, the core user journey, and the failure or scale constraints that shape it. Record functional requirements, measurable service goals, assumptions, sensitive data or abuse cases that affect the design, and explicit out-of-scope items before drawing components.`,
      evidenceSaved: "Prioritized requirements, measurable goals, assumptions, risk notes, and system boundary",
      definitions: spec.definitions.slice(0, 2),
      hints: [
        `Probe the key non-functional constraint: ${nfrQA?.question ?? "What latency or durability guarantee is required?"}`,
        `Draw a crisp boundary around scope: ${boundaryQA?.requirementUnlocked ?? "Explicitly defer secondary features."}`,
      ],
      referenceAnswer: spec.clarifyingQAs
        .map((qa) => `${qa.question} → ${qa.requirementUnlocked}`)
        .join(" "),
      whyItWorks: `Agreeing on ${nfrQA?.requirementUnlocked ?? spec.skill} first gives the design a testable target. It also makes the boundary explicit: ${primaryInvariant} is a must-preserve property, while deferred features can be revisited when the scope changes.`,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: [
        `In ${spec.title}, tightening or relaxing the boundary (${boundaryQA?.requirementUnlocked ?? "initial scope"}) is valid when you state the exact user-visible trade-off.`,
        ...spec.acceptableAlternatives.slice(0, 1),
      ],
      advancedFollowUp: `For ${spec.title}, which assumption would you revisit first if ${nfrQA?.requirementUnlocked ?? primaryInvariant} became substantially stricter? Name the user-visible benefit, added cost, and the measurement that would justify the change.`,
      advancedModelAnswer: `Start with the path that enforces "${primaryInvariant}" in ${primaryOwner}. State the new target and its scope, identify the coordination or capacity cost it introduces, and validate the change with a workload or failure test. A stricter target does not automatically require a particular storage or consistency technology.`,
    },
    {
      number: 2,
      shortTitle: "Quantify",
      title: "Estimate scale",
      mockMinutes: 4,
      learnerTask: `Treat these as exercise assumptions, not claims about a real company's production system: ${spec.workload.inputsSummary.join("; ")}. Show units and intermediate steps for ${spec.workload.primaryMetricLabel} and ${spec.workload.peakMetricLabel}. Then explain which design decision the estimate supports and what it does not prove.`,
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
      whyItWorks: `Keeping the average (${spec.workload.primaryExpected} ${spec.workload.primaryUnit}) separate from the peak (${spec.workload.peakExpected} ${spec.workload.peakUnit}) exposes the capacity gap. The estimate supports this decision: ${spec.workload.designImpact} It is a sizing input, not proof that a particular implementation will meet its target; validate that with a representative load test.`,
      whenSimplerIsValid: `If ${spec.workload.peakMetricLabel} stayed 10× lower than ${spec.workload.peakExpected} ${spec.workload.peakUnit}, ${spec.whenSimplerIsValid}`,
      acceptableAlternatives: [
        `Different results are reasonable when the learner states a different workload assumption and carries it consistently through the units, arithmetic, capacity estimate, and resulting design choice.`,
      ],
      advancedFollowUp: `If ${spec.workload.peakMetricLabel} doubled from the exercise estimate, identify the first likely bottleneck in your proposed design. What metric and load test would confirm it, and what fallback would protect users?`,
      advancedModelAnswer: `Use the components in this design rather than assuming a universal bottleneck. Compare projected load with measured capacity for each hot-path dependency, then test the likely constraint under the doubled peak. ${spec.workload.designImpact}`,
    },
    {
      number: 3,
      shortTitle: "Contracts",
      title: "Design contracts and data",
      mockMinutes: 7,
      learnerTask: `Review the data owners (${spec.contracts.dataOwners.join(", ")}). Define the API or event payloads, caller authorization, validation, retry behavior, and state transitions (${spec.contracts.states.join(" → ")}). Then answer the contract design question and say which data must be retained or deleted.`,
      evidenceSaved: "API/event examples, authorization assumptions, state model, retention notes, and invariants",
      definitions: [
        {
          term: "Data Owner",
          meaning: `The component responsible for accepting and validating writes to a particular data set. For this exercise: ${spec.contracts.dataOwners.join("; ")}. A system may still use replicas or multiple stores for other data.`,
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
      whyItWorks: `The contract gives ${primaryOwner} enough identity and state to distinguish a retry from a new operation. The implementation should enforce the relevant invariant at the authoritative write boundary: ${primaryInvariant}.`,
      whenSimplerIsValid: `For read-only paths in ${spec.title}, skip heavy idempotency ledgers and reserve strict state-transition guards (${spec.contracts.states.join(" → ")}) for mutating writes.`,
      acceptableAlternatives: [
        `REST, gRPC, or event envelopes are all valid for ${spec.title} provided they carry ${spec.contracts.identifiers.join(", ")} and uphold "${primaryInvariant}".`,
      ],
      advancedFollowUp: `In ${spec.title}, a client reuses ${spec.contracts.identifiers[0] ?? "an operation identifier"} with a different payload or invalid state transition. What should the contract do, and how will clients distinguish a safe retry from a real conflict?`,
      advancedModelAnswer: `Define this explicitly for the operation: return the original result for an identical idempotent retry, and reject a conflicting payload or invalid transition with a documented error. Include a stable error code and enough context for safe client recovery. The exact HTTP status is an API choice; preserving "${primaryInvariant}" is the requirement.`,
    },
    {
      number: 4,
      shortTitle: "Baseline",
      title: "Draw the baseline",
      mockMinutes: 12,
      learnerTask: `Draw the smallest architecture that satisfies the agreed requirements for ${spec.title}. Label system and trust boundaries, data ownership, and synchronous versus asynchronous calls. Then trace "${spec.normalTrace.name}" and explain what each hop guarantees and what it leaves to another component.`,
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
        "Label each connection with the operation and its delivery semantics. Do not imply a durable handoff unless the design actually persists the message or event.",
      ],
      referenceAnswer: spec.referenceSummary,
      whyItWorks: `In the happy path (${spec.normalTrace.name}), ${spec.whyItWorks}`,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: `During "${spec.normalTrace.name}", one dependency becomes 10× slower. Which user-visible operation is affected first, what timeout or fallback applies, and where would you measure the impact?`,
      advancedModelAnswer: `Trace the dependency on the synchronous critical path for ${spec.title}; asynchronous work may instead increase lag or backlog. Bound waits, define a user-safe fallback where possible, and monitor the relevant latency or queue-age signal. Then use the Chapter 5 constraint (${spec.deepDiveConstraint.title}) to refine the baseline.`,
    },
    {
      number: 5,
      shortTitle: "Deep-dive",
      title: `Deep-dive: ${spec.deepDiveConstraint.title}`,
      mockMinutes: 8,
      learnerTask: `${spec.deepDiveConstraint.prompt} First state what the baseline does under this condition. Then add only the components needed to meet the requirement. Explain the new failure modes, access or data exposure concerns, operational burden, and cost trade-offs they introduce.`,
      evidenceSaved: "Revised diagram, prediction, and trade-off note",
      definitions: spec.definitions.slice(-2),
      hints: [
        `Think about how ${spec.deepDiveConstraint.title.toLowerCase()} threatens "${primaryInvariant}".`,
        `Consider modeling: ${spec.deepDiveConstraint.requiredKeywordsOrComponents.join(", ")}.`,
      ],
      referenceAnswer: `${spec.referenceSummary} Specifically for ${spec.deepDiveConstraint.title}: ${spec.whyItWorks}`,
      whyItWorks: `The proposed mechanisms (${spec.deepDiveConstraint.requiredKeywordsOrComponents.join(", ")}) address the specific failure pressure in ${spec.deepDiveConstraint.title}. Check that they preserve "${primaryInvariant}" and state their limits; no mechanism removes every failure mode.`,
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
      learnerTask: `Walk through "${spec.incident.title}" and identify the first observable divergence from healthy behavior. Play "${spec.failureTrace.name}", select alerts tied to user impact or recovery progress, and describe a safe mitigation, recovery, rollback or reconciliation, and verification step.`,
      evidenceSaved: "Failure trace, user-impact alerts, mitigation, recovery, and verification plan",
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
      whyItWorks: `The selected signals (${criticalAlerts.slice(0, 2).join(" and ")}) can reveal the incident and its user impact. Pair detection with a mitigation and a check that confirms recovery; an alert alone does not prevent user-visible failure. ${spec.failureTrace.summary}`,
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
        "Defend one important design decision with evidence from your requirements, estimates, contracts, diagram, and failure exercise. Score the design on the 0–2 rubric, name a security or privacy consideration, a cost or operational limitation, and a plausible alternative, then export your Design Package.",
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
      whyItWorks: `A defensible ${spec.title} design connects the assumed peak (${spec.workload.peakExpected} ${spec.workload.peakUnit}) to a capacity decision, protects "${primaryInvariant}", and explains recovery for "${spec.incident.title}". It should also name what the evidence does not establish.`,
      whenSimplerIsValid: spec.whenSimplerIsValid,
      acceptableAlternatives: spec.acceptableAlternatives,
      advancedFollowUp: `If ${spec.title} grows 10× and expands to another region, which assumption in your design becomes questionable first? Explain the user or operational impact, a candidate change, and the consistency or cost trade-off.`,
      advancedModelAnswer: `Re-evaluate the actual bottlenecks in this design: capacity, cross-region latency, data placement, and failure isolation. A regional partition may help when workload and ownership boundaries support it, but it adds routing and consistency complexity. Choose a change only after identifying the measured constraint and the invariant that must remain true: "${primaryInvariant}".`,
    },
  ];

  const chaptersWithCitations: CurriculumChapterContent[] = chapters.map(
    (ch) => {
      const override = spec.chapterCitations?.[ch.number];
      const citations =
        override && override.length > 0
          ? override
          : getChapterClaimCitations(spec.id, ch.number, {
              primaryInvariant,
              deepDiveTitle: spec.deepDiveConstraint.title,
              incidentTitle: spec.incident.title,
              challengeSources: spec.sources,
            });
      return citations.length > 0 ? { ...ch, citations } : ch;
    }
  );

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
    ...(spec.scaleLadder ? { scaleLadder: spec.scaleLadder } : {}),
    deepDiveConstraint: spec.deepDiveConstraint,
    incident: spec.incident,
    boundaries: spec.boundaries,
    starterNodes,
    starterEdges,
    referenceNodes: spec.referenceNodes,
    referenceEdges: spec.referenceEdges,
    normalTrace: spec.normalTrace,
    failureTrace: spec.failureTrace,
    chapters: chaptersWithCitations,
  };
}
