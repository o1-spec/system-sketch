import { execFileSync } from "node:child_process";
import fs from "node:fs";
import Module, { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

const root = process.cwd();
const outDir = path.join(os.tmpdir(), "system-sketch-test-build");
fs.rmSync(outDir, { recursive: true, force: true });

const tsconfigPath = path.join(outDir, "tsconfig.test.json");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  tsconfigPath,
  JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      module: "CommonJS",
      moduleResolution: "Node",
      esModuleInterop: true,
      strict: true,
      skipLibCheck: true,
      baseUrl: root,
      typeRoots: [path.join(root, "node_modules/@types")],
      paths: { "@/*": ["src/*"] },
      outDir,
    },
    include: [
      path.join(root, "src/types/curriculum.ts"),
      path.join(root, "src/types/practice.ts"),
      path.join(root, "src/types/whiteboard.ts"),
      path.join(root, "src/data/canonical-references.ts"),
      path.join(root, "src/data/worked-gallery.ts"),
      path.join(root, "src/data/curriculum-*.ts"),
      path.join(root, "src/data/practice-exercises*.ts"),
      path.join(root, "src/lib/walkthrough-failure-scenarios.ts"),
      path.join(root, "src/lib/whiteboard-geometry.ts"),
      path.join(root, "src/lib/whiteboard-selection-ops.ts"),
      path.join(root, "src/lib/mermaid-to-whiteboard.ts"),
      path.join(root, "src/lib/boards-storage.ts"),
      path.join(root, "src/lib/curriculum-board-sync.ts"),
      path.join(root, "src/lib/curriculum-incident-runner.ts"),
      path.join(root, "src/lib/curriculum-engine.ts"),
      path.join(root, "src/lib/practice-simulator*.ts"),
    ],
  })
);

execFileSync("npx", ["tsc", "-p", tsconfigPath], { stdio: "inherit" });

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, isMain, opts) {
  if (typeof req === "string" && req.startsWith("@/")) {
    return origResolve.call(this, path.join(outDir, req.slice(2)), parent, isMain, opts);
  }
  return origResolve.call(this, req, parent, isMain, opts);
};

const { CANONICAL_REFERENCES } = require(
  path.join(outDir, "data/canonical-references.js")
);
const { WORKED_GALLERY_DESIGNS } = require(
  path.join(outDir, "data/worked-gallery.js")
);
const {
  WALKTHROUGH_FAILURE_SCENARIOS,
  findScenarioAffectedElements,
} = require(path.join(outDir, "lib/walkthrough-failure-scenarios.js"));
const { ALL_CURRICULUM_CHALLENGES, getCurriculumChallenge } = require(
  path.join(outDir, "data/curriculum-index.js")
);
const { PRACTICE_EXERCISES } = require(
  path.join(outDir, "data/practice-exercises.js")
);
const {
  createInitialCurriculumState,
  evaluateBaselineBoard,
  evaluateIncidentOutcome,
  evaluateScaleEstimate,
  exportCurriculumMarkdown,
  exportCurriculumToWhiteboard,
} = require(path.join(outDir, "lib/curriculum-engine.js"));
const {
  hydrateCurriculumFromLinkedBoard,
  syncCurriculumToLinkedBoard,
} = require(path.join(outDir, "lib/curriculum-board-sync.js"));
const { runBoardIncidentSimulation } = require(
  path.join(outDir, "lib/curriculum-incident-runner.js")
);
const { getBoard, saveBoard } = require(
  path.join(outDir, "lib/boards-storage.js")
);
const { parseMermaidFlowchart } = require(
  path.join(outDir, "lib/mermaid-to-whiteboard.js")
);
const {
  duplicateElements,
  expandSelectionWithGroups,
  groupElements,
  ungroupElements,
} = require(path.join(outDir, "lib/whiteboard-selection-ops.js"));
const { runPracticeSimulation } = require(
  path.join(outDir, "lib/practice-simulator.js")
);

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures += 1;
    process.stderr.write(`FAIL: ${msg}\n`);
  }
}

assert(ALL_CURRICULUM_CHALLENGES.length === 24, `Expected 24 challenges, got ${ALL_CURRICULUM_CHALLENGES.length}`);
for (let i = 0; i < ALL_CURRICULUM_CHALLENGES.length; i += 1) {
  const c = ALL_CURRICULUM_CHALLENGES[i];
  assert(c.number === i + 1, `Challenge ${c.id} number mismatch`);
  assert(c.chapters.length === 7, `${c.id}: expected 7 chapters`);
  assert(c.sources.length > 0, `${c.id}: no learning sources`);
  for (const source of c.sources) {
    assert(source.url.startsWith("https://"), `${c.id}: source must use HTTPS (${source.label})`);
  }
  for (const chapter of c.chapters) {
    assert(chapter.learnerTask.trim().length >= 40, `${c.id} Ch ${chapter.number}: learner task is too short`);
    assert(chapter.evidenceSaved.trim().length > 0, `${c.id} Ch ${chapter.number}: missing saved evidence`);
    assert(chapter.referenceAnswer.trim().length > 0, `${c.id} Ch ${chapter.number}: missing worked answer`);
    assert(chapter.whyItWorks.trim().length > 0, `${c.id} Ch ${chapter.number}: missing rationale`);
    assert(chapter.whenSimplerIsValid.trim().length > 0, `${c.id} Ch ${chapter.number}: missing simpler-design boundary`);
    assert(chapter.advancedFollowUp.trim().length > 0, `${c.id} Ch ${chapter.number}: missing follow-up prompt`);
    assert(chapter.advancedModelAnswer.trim().length > 0, `${c.id} Ch ${chapter.number}: missing follow-up guidance`);
    assert(chapter.acceptableAlternatives.length > 0, `${c.id} Ch ${chapter.number}: missing acceptable alternatives`);
  }
  assert(c.chapters[0].learnerTask.includes("sensitive data"), `${c.id}: scope chapter lacks data-risk prompt`);
  assert(c.chapters[2].learnerTask.includes("authorization"), `${c.id}: contract chapter lacks authorization prompt`);
  assert(c.chapters[3].learnerTask.includes("trust boundaries"), `${c.id}: baseline chapter lacks trust-boundary prompt`);
  assert(c.chapters[5].learnerTask.includes("rollback or reconciliation"), `${c.id}: operation chapter lacks recovery verification`);
  assert(c.chapters[6].learnerTask.includes("security or privacy"), `${c.id}: defense chapter lacks security/privacy consideration`);
  assert(!c.chapters.some((chapter) => chapter.whyItWorks.includes("staff-level systems judgement")), `${c.id}: avoid generic seniority claims`);
  assert(c.normalTrace.steps.length >= 3, `${c.id}: normalTrace < 3 steps`);
  assert(c.failureTrace.steps.length >= 3, `${c.id}: failureTrace < 3 steps`);
  assert(c.chapters[4].advancedFollowUp !== c.chapters[6].advancedFollowUp, `${c.id}: Ch 5 and Ch 7 followUp duplicated`);
  const refIds = new Set(c.referenceNodes.map((n) => n.id));
  for (const tr of [c.normalTrace, c.failureTrace]) {
    for (const s of tr.steps) {
      assert(refIds.has(s.nodeId), `${c.id}: trace node ${s.nodeId} missing`);
    }
  }
  for (let a = 0; a < c.referenceNodes.length; a += 1) {
    for (let b = a + 1; b < c.referenceNodes.length; b += 1) {
      const na = c.referenceNodes[a];
      const nb = c.referenceNodes[b];
      const overlap =
        na.x < nb.x + nb.width &&
        na.x + na.width > nb.x &&
        na.y < nb.y + nb.height &&
        na.y + na.height > nb.y;
      assert(!overlap, `${c.id}: node overlap ${na.id}/${nb.id}`);
    }
  }
}

const payments = getCurriculumChallenge("payment-integration");
const payInit = createInitialCurriculumState(payments);
assert(
  evaluateScaleEstimate(payments, {
    ...payInit,
    estPrimary: String(payments.workload.primaryExpected),
    estPeak: String(payments.workload.peakExpected),
  }).passed,
  "Payments scale estimate failed"
);
const payAlt = {
  ...payInit,
  learnerNodes: [
    ...payInit.learnerNodes,
    { id: "pay-db", label: "Payment DB (Outbox)", role: "database", kind: "database", owner: "Payments", layer: "baseline", x: 400, y: 180, width: 150, height: 64, idempotencyEnabled: true },
    { id: "reconciler", label: "Reconciliation Job", role: "worker", kind: "worker", owner: "Payments", layer: "ops", x: 600, y: 280, width: 150, height: 64 },
  ],
  learnerEdges: [
    { id: "e1", from: payInit.learnerNodes[0].id, to: "pay-db", label: "save", kind: "sync", layer: "baseline" },
    { id: "e2", from: "reconciler", to: "pay-db", label: "reconcile", kind: "async", layer: "ops" },
  ],
  incidentPrediction: "Duplicate webhooks could double-mark paid and order outage drops confirm.",
  recoveryPlan: "Use transactional outbox with unique provider_event_id and reconciliation poller.",
  selectedAlerts: payments.incident.alertOptions.filter((a) => a.critical).map((a) => a.id),
};
assert(evaluateBaselineBoard(payments, payAlt).passed, "Payments baseline check failed");
assert(evaluateIncidentOutcome(payments, payAlt).passed, "Payments alternative outcome failed");
assert(exportCurriculumMarkdown(payments, payAlt).includes("## 7. Design Defense"), "Payments export incomplete");
assert(
  exportCurriculumToWhiteboard(payments, payAlt, "learner").elements.length !==
    exportCurriculumToWhiteboard(payments, payAlt, "reference").elements.length,
  "Learner and reference whiteboard exports should differ"
);

const urlShortener = getCurriculumChallenge("url-shortener");
const urlInit = createInitialCurriculumState(urlShortener);
const proseOnlyAttempt = {
  ...urlInit,
  learnerNodes: [
    ...urlInit.learnerNodes,
    { id: "x1", label: "Misc Box A", role: "service", kind: "service", owner: "App", layer: "baseline", x: 300, y: 100, width: 120, height: 60 },
    { id: "x2", label: "Misc Box B", role: "service", kind: "service", owner: "App", layer: "baseline", x: 500, y: 100, width: 120, height: 60 },
  ],
  learnerEdges: [
    { id: "xe1", from: urlInit.learnerNodes[0].id, to: "x1", label: "a", kind: "sync", layer: "baseline" },
    { id: "xe2", from: "x1", to: "x2", label: "b", kind: "sync", layer: "baseline" },
  ],
  incidentPrediction: "Hot cache miss hits URL DB without Hot cache or Request coalescer.",
  recoveryPlan: "Add Hot cache and Request coalescer to protect URL DB.",
  selectedAlerts: urlShortener.incident.alertOptions.filter((a) => a.critical).map((a) => a.id),
};
assert(!evaluateIncidentOutcome(urlShortener, proseOnlyAttempt).passed, "Prose-only attempt should NOT pass without board resilience node");

assert(PRACTICE_EXERCISES.length === 12, `Expected 12 simulators, got ${PRACTICE_EXERCISES.length}`);
for (const ex of PRACTICE_EXERCISES) {
  const r1 = runPracticeSimulation(ex, ex.starterNodes, ex.starterEdges);
  const r2 = runPracticeSimulation(ex, ex.starterNodes, ex.starterEdges);
  assert(r1.allPassed === false, `Simulator ${ex.id} should not pass on starter design`);
  assert(JSON.stringify(r1.evaluations) === JSON.stringify(r2.evaluations), `Simulator ${ex.id} is non-deterministic`);
}

const memStore = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => {
      memStore.set(k, String(v));
    },
    removeItem: (k) => {
      memStore.delete(k);
    },
  },
};

const syncUrlCh = getCurriculumChallenge("url-shortener");
const syncInit = createInitialCurriculumState(syncUrlCh);
const syncState1 = {
  ...syncInit,
  learnerNodes: [
    ...syncInit.learnerNodes,
    { id: "gw", label: "Gateway", role: "EDGE", kind: "gateway", owner: "Edge", layer: "baseline", x: 240, y: 120, width: 140, height: 64 },
    { id: "cache", label: "Hot-link cache", role: "REDIS", kind: "cache", owner: "Core", layer: "baseline", x: 460, y: 80, width: 140, height: 64 },
  ],
  learnerEdges: [
    { id: "e-vg", from: syncInit.learnerNodes[0].id, to: "gw", label: "GET /code", kind: "sync", layer: "baseline" },
    { id: "e-gc", from: "gw", to: "cache", label: "lookup", kind: "sync", layer: "baseline" },
  ],
};
const syncRes1 = syncCurriculumToLinkedBoard(syncUrlCh, syncState1);
assert(syncRes1.ok && Boolean(syncRes1.boardId), "Initial sync to Whiteboard should create linked board");
const syncStateLinked = { ...syncState1, linkedBoardId: syncRes1.boardId };
const syncRes2 = syncCurriculumToLinkedBoard(syncUrlCh, syncStateLinked);
assert(syncRes2.ok && syncRes2.boardId === syncRes1.boardId, "Re-sync should reuse the same linkedBoardId");

const wbBefore = getBoard(syncRes1.boardId);
assert(Boolean(wbBefore), "Linked board must exist in storage");
const renamedElements = wbBefore.elements.map((el) =>
  el.id === "ss-node-gw" ? { ...el, x: 310, label: "Edge Gateway v2\n(EDGE)" } : el
);
renamedElements.push({
  id: "wb-freehand-1",
  type: "freehand",
  stroke: "cobalt",
  points: [{ x: 20, y: 20 }, { x: 80, y: 40 }],
});
saveBoard({
  ...wbBefore,
  elements: renamedElements,
  updatedAt: new Date().toISOString(),
});

const hydrated = hydrateCurriculumFromLinkedBoard(syncUrlCh, syncStateLinked);
assert(hydrated.found && hydrated.changed, "Hydrating after Whiteboard edits should detect changes");
assert(hydrated.annotationCount === 1, "Hydrating should count preserved Whiteboard freehand annotation");
const updatedGw = hydrated.nodes.find((n) => n.id === "gw");
assert(updatedGw && updatedGw.label === "Edge Gateway v2" && updatedGw.x === 310, "Renamed & moved node should reflect in Practice");

const syncBack = syncCurriculumToLinkedBoard(syncUrlCh, {
  ...syncStateLinked,
  learnerNodes: hydrated.nodes,
  learnerEdges: hydrated.edges,
});
assert(syncBack.ok && syncBack.boardId === syncRes1.boardId, "Syncing back from Practice keeps same boardId");
const wbAfter = getBoard(syncRes1.boardId);
assert(wbAfter.elements.some((el) => el.id === "wb-freehand-1"), "Whiteboard freehand annotation must be preserved after Practice re-sync");

const urlFail1 = runBoardIncidentSimulation(syncUrlCh, syncInit);
assert(urlFail1.outcome === "failed", "Viral cache miss with no cache should fail");
const urlPass = runBoardIncidentSimulation(syncUrlCh, {
  ...syncState1,
  learnerNodes: [
    ...syncState1.learnerNodes,
    { id: "coal", label: "Miss coalescer", role: "SINGLEFLIGHT", kind: "service", owner: "Core", layer: "deepdive", x: 460, y: 180, width: 140, height: 64 },
    { id: "db", label: "Link database", role: "PRIMARY DB", kind: "database", owner: "Core", layer: "baseline", x: 460, y: 280, width: 140, height: 64 },
  ],
  learnerEdges: [
    ...syncState1.learnerEdges,
    { id: "e-cc", from: "cache", to: "coal", label: "coalesce", kind: "sync", layer: "deepdive" },
    { id: "e-cd", from: "coal", to: "db", label: "read once", kind: "sync", layer: "deepdive" },
  ],
});
assert(urlPass.outcome === "passed", `Viral cache miss with Cache + Coalescer should pass, got ${urlPass.outcome}`);

const payIncFail = runBoardIncidentSimulation(payments, payInit);
assert(payIncFail.outcome === "failed", "Duplicate webhook without idempotency should fail");
const pspNode = payAlt.learnerNodes.find((n) => n.kind === "external") ?? payAlt.learnerNodes[0];
const payIncPass = runBoardIncidentSimulation(payments, {
  ...payAlt,
  learnerEdges: [
    ...payAlt.learnerEdges,
    { id: "e-psp-db", from: pspNode.id, to: "pay-db", label: "webhook", kind: "async", layer: "deepdive" },
  ],
});
assert(payIncPass.outcome === "passed", `Duplicate webhook with idempotency + reconciler should pass, got ${payIncPass.outcome}`);

const analyticsCh = getCurriculumChallenge("live-analytics");
const anInit = createInitialCurriculumState(analyticsCh);
const anHot = runBoardIncidentSimulation(analyticsCh, {
  ...anInit,
  learnerNodes: [
    ...anInit.learnerNodes,
    { id: "log", label: "Partitioned Log", role: "4 PARTITIONS", kind: "queue", owner: "Stream", layer: "baseline", x: 300, y: 140, width: 150, height: 64 },
    { id: "cons", label: "Consumer Group", role: "WORKERS", kind: "worker", owner: "Stream", layer: "baseline", x: 520, y: 140, width: 150, height: 64 },
  ],
  learnerEdges: [
    { id: "ae1", from: anInit.learnerNodes[0].id, to: "log", label: "tenant_id", kind: "async", layer: "baseline" },
    { id: "ae2", from: "log", to: "cons", label: "poll", kind: "async", layer: "baseline" },
  ],
});
assert(anHot.outcome === "partial", `Unsalted hot partition should report partial, got ${anHot.outcome}`);
const anSalted = runBoardIncidentSimulation(analyticsCh, {
  ...anInit,
  learnerNodes: [
    ...anInit.learnerNodes,
    { id: "log", label: "Partitioned Log", role: "4 PARTITIONS", kind: "queue", owner: "Stream", layer: "baseline", x: 300, y: 140, width: 150, height: 64, idempotencyEnabled: true },
    { id: "cons", label: "Consumer Group", role: "WORKERS", kind: "worker", owner: "Stream", layer: "baseline", x: 520, y: 140, width: 150, height: 64 },
  ],
  learnerEdges: [
    { id: "ae1", from: anInit.learnerNodes[0].id, to: "log", label: "tenant_salted", kind: "async", layer: "baseline" },
    { id: "ae2", from: "log", to: "cons", label: "poll", kind: "async", layer: "baseline" },
  ],
});
assert(anSalted.outcome === "passed", `Salted hot partition should pass, got ${anSalted.outcome}`);

const paymentMermaid = `flowchart TB
  Customer["Customer app"]
  PSP["External payment provider"]
  subgraph App["Food delivery platform"]
    API["Checkout and status API"]
    Pay["Payment service"]
    Intake["Webhook intake"]
    DB["Payment DB: attempts, inbox, outbox"]
    Worker["Payment worker"]
    Reconcile["Reconciliation job"]
    Orders["Order Service and order store"]
  end
  Customer -->|"Create checkout / read status"| API
  API --> Pay
  Pay -->|"Create provider session"| PSP
  Pay -->|"Save attempt"| DB
  PSP -.->|"Deliver event"| Intake
  Intake -->|"Persist verified event"| DB
  DB -.->|"Read inbox and dispatch outbox"| Worker
  Worker -.->|"Apply idempotent paid transition"| Orders
  Reconcile -->|"Query payment status"| PSP
  Reconcile -->|"Record reconciliation result"| DB`;

const existingBoardEls = [
  { id: "existing-1", type: "rectangle", x: 40, y: 40, width: 140, height: 64, label: "Existing Note", stroke: "ink", fill: "sheet" },
];
const payParsed = parseMermaidFlowchart(paymentMermaid, existingBoardEls);
assert(payParsed.ok, `Payment Mermaid should parse: ${payParsed.ok ? "" : payParsed.error}`);
if (payParsed.ok) {
  assert(payParsed.stats.nodes === 9, `Payment expected 9 nodes, got ${payParsed.stats.nodes}`);
  assert(payParsed.stats.edges === 10, `Payment expected 10 edges, got ${payParsed.stats.edges}`);
  assert(payParsed.stats.subgraphs === 1, `Payment expected 1 subgraph, got ${payParsed.stats.subgraphs}`);
  const dashedArrows = payParsed.elements.filter((e) => e.type === "arrow" && e.dashed);
  assert(dashedArrows.length === 3, `Payment expected 3 dashed arrows, got ${dashedArrows.length}`);
  const minImportedX = Math.min(...payParsed.elements.filter((e) => e.type !== "arrow").map((e) => e.x));
  assert(minImportedX > 180, "Imported diagram should be offset clear of existing board content");
}

const searchMermaid = `flowchart TB
  N1["Chat clients"]
  N2["Search clients"]
  subgraph System["System boundary"]
    N3["Message API"]
    N4["Message store and outbox"]
    N5["Index queue"]
    N6["Destination batcher"]
    N7["Index workers"]
    N8["Search shards"]
    N9["Search API"]
  end
  N1 -->|"Send message"| N3
  N3 -->|"Commit message and outbox"| N4
  N4 -.->|"Publish index job"| N5
  N5 -.->|"Group by destination"| N6
  N6 -.->|"Send isolated batch"| N7
  N7 -->|"Upsert message IDs"| N8
  N2 -->|"Query messages"| N9
  N9 -->|"Read shards"| N8`;

const searchParsed = parseMermaidFlowchart(searchMermaid, existingBoardEls);
assert(searchParsed.ok, `Message Search Mermaid should parse: ${searchParsed.ok ? "" : searchParsed.error}`);
if (searchParsed.ok) {
  assert(searchParsed.stats.nodes === 9, `Message Search expected 9 nodes, got ${searchParsed.stats.nodes}`);
  assert(searchParsed.stats.edges === 8, `Message Search expected 8 edges, got ${searchParsed.stats.edges}`);
  assert(searchParsed.stats.subgraphs === 1, `Message Search expected 1 subgraph, got ${searchParsed.stats.subgraphs}`);
}

const badSeq = parseMermaidFlowchart("sequenceDiagram\n  A->>B: hi");
assert(!badSeq.ok && badSeq.error.includes("flowcharts"), "Unsupported sequenceDiagram should return clear error");
const badUnclosed = parseMermaidFlowchart("flowchart LR\n  subgraph S[Box]\n    A --> B");
assert(!badUnclosed.ok && badUnclosed.error.includes("end"), "Unclosed subgraph should return clear error");

if (searchParsed.ok) {
  const allIds = new Set(searchParsed.elements.map((e) => e.id));
  const grouped = groupElements(searchParsed.elements, allIds);
  assert(Boolean(grouped.groupId), "Group should assign a groupId");
  const singleSeed = new Set([searchParsed.elements[0].id]);
  const expanded = expandSelectionWithGroups(grouped.nextElements, singleSeed);
  assert(expanded.size === searchParsed.elements.length, "Selecting one member of group should expand to all members");

  const dup = duplicateElements(grouped.nextElements, expanded);
  assert(dup.newSelectedIds.size === searchParsed.elements.length, "Duplicate should clone all selected elements");
  const dupArrows = dup.nextElements.filter((e) => dup.newSelectedIds.has(e.id) && e.type === "arrow");
  assert(dupArrows.length === 8, "Duplicate should clone all 8 arrows");
  for (const a of dupArrows) {
    assert(
      a.startBinding && dup.newSelectedIds.has(a.startBinding.elementId) &&
      a.endBinding && dup.newSelectedIds.has(a.endBinding.elementId),
      "Duplicated arrows must bind to duplicated node copies, not originals"
    );
  }
  const ungrouped = ungroupElements(dup.nextElements, dup.newSelectedIds);
  assert(ungrouped.filter((e) => dup.newSelectedIds.has(e.id) && e.groupId).length === 0, "Ungroup should clear groupId on selection");
}

// Verify canonical reference registry & claim-level citations across all 24 challenges
const canonicalRefs = Object.values(CANONICAL_REFERENCES);
assert(canonicalRefs.length >= 12, `Expected >= 12 canonical references, got ${canonicalRefs.length}`);
for (const ref of canonicalRefs) {
  assert(Boolean(ref.id && ref.title && ref.publisher), `Canonical ref ${ref.id} missing metadata`);
  assert(Array.isArray(ref.topics) && ref.topics.length >= 2, `Canonical ref ${ref.id} needs >= 2 topics`);
  assert(typeof ref.url === "string" && ref.url.startsWith("https://"), `Canonical ref ${ref.id} invalid URL: ${ref.url}`);
}
for (const ch of ALL_CURRICULUM_CHALLENGES) {
  for (const chNum of [3, 5, 6]) {
    const chapter = ch.chapters.find((c) => c.number === chNum);
    assert(
      chapter && Array.isArray(chapter.citations) && chapter.citations.length >= 1,
      `${ch.id} Ch. ${chNum} must include at least 1 claim-level citation`
    );
    for (const cit of chapter?.citations ?? []) {
      assert(cit.claim && cit.claim.length >= 20, `${ch.id} Ch. ${chNum} citation claim too short`);
      assert(cit.sourceLabel && cit.sourceLabel.length >= 4, `${ch.id} Ch. ${chNum} citation missing sourceLabel`);
      assert(typeof cit.url === "string" && cit.url.startsWith("https://"), `${ch.id} Ch. ${chNum} citation invalid URL: ${cit.url}`);
    }
  }
}

// Verify the 6 focus challenges have concrete DDL, wire headers, and 3-tier illustrative scale ladders
const FOCUS_CHALLENGE_IDS = [
  "url-shortener",
  "rate-limiter",
  "payment-integration",
  "realtime-chat",
  "auth-sessions",
  "ride-dispatch",
];
for (const focusId of FOCUS_CHALLENGE_IDS) {
  const ch = getCurriculumChallenge(focusId);
  assert(Boolean(ch), `Focus challenge ${focusId} must exist`);
  if (!ch) continue;
  assert(
    Array.isArray(ch.contracts.schemaDdl) && ch.contracts.schemaDdl.length >= 2,
    `${focusId} must define >= 2 schemaDdl entries`
  );
  assert(
    Array.isArray(ch.contracts.wireHeaders) && ch.contracts.wireHeaders.length >= 3,
    `${focusId} must define >= 3 wireHeaders entries`
  );
  assert(
    Array.isArray(ch.scaleLadder) && ch.scaleLadder.length === 3,
    `${focusId} must define a 3-tier illustrative scaleLadder`
  );
  for (const tier of ch.scaleLadder ?? []) {
    assert(
      tier.tier && tier.illustrativeWorkload && tier.architecture && tier.whySwitch,
      `${focusId} scaleLadder tier "${tier.tier}" missing required fields`
    );
  }
  const nodeIds = new Set(ch.referenceNodes.map((n) => n.id));
  for (const trace of [ch.normalTrace, ch.failureTrace]) {
    for (const step of trace.steps) {
      assert(
        nodeIds.has(step.nodeId),
        `${focusId} trace "${trace.id}" references unknown nodeId "${step.nodeId}"`
      );
    }
  }
}

// Verify all 6 Worked Gallery designs and their attached failure scenarios
assert(
  WORKED_GALLERY_DESIGNS.length === 6,
  `Expected 6 worked gallery designs, got ${WORKED_GALLERY_DESIGNS.length}`
);
for (const gd of WORKED_GALLERY_DESIGNS) {
  assert(gd.elements.length >= 6, `Gallery ${gd.id} needs >= 6 elements`);
  assert(gd.steps.length >= 4, `Gallery ${gd.id} needs >= 4 steps`);
  const failSteps = gd.steps.filter((s) => Boolean(s.failureScenarioId));
  assert(failSteps.length >= 1, `Gallery ${gd.id} must have >= 1 interactive failure step`);
  for (const fsStep of failSteps) {
    const scenario = WALKTHROUGH_FAILURE_SCENARIOS[fsStep.failureScenarioId];
    assert(Boolean(scenario), `Gallery ${gd.id} unknown failureScenarioId: ${fsStep.failureScenarioId}`);
    const affected = findScenarioAffectedElements(fsStep.failureScenarioId, gd.elements);
    assert(
      affected.length >= 1,
      `Gallery ${gd.id} scenario ${fsStep.failureScenarioId} must match >= 1 diagram element`
    );
  }
}

fs.rmSync(outDir, { recursive: true, force: true });

if (failures > 0) {
  process.stderr.write(`TESTS FAILED: ${failures}\n`);
  process.exit(1);
}
process.stdout.write("ALL TESTS PASSED: 24 challenges, 7-chapter editorial coverage, source URL format, 12 deterministic simulators, anti-gaming evaluator, and flagship E2E verified.\n");
