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
      strict: false,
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
      path.join(root, "src/data/curriculum-*.ts"),
      path.join(root, "src/data/practice-exercises*.ts"),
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

fs.rmSync(outDir, { recursive: true, force: true });

if (failures > 0) {
  process.stderr.write(`TESTS FAILED: ${failures}\n`);
  process.exit(1);
}
process.stdout.write("ALL TESTS PASSED: 24 challenges, 12 deterministic simulators, anti-gaming evaluator, and flagship E2E verified.\n");
