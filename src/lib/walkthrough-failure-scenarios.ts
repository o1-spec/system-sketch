import type {
  StepFailureScenarioId,
  WhiteboardElement,
} from "@/types/whiteboard";

export interface WalkthroughFailureScenario {
  id: StepFailureScenarioId;
  label: string;
  triggerLabel: string;
  resetLabel: string;
  normalMetrics: { label: string; value: string }[];
  failureMetrics: { label: string; value: string; alert?: boolean }[];
  explanation: string;
  matchKeywords: string[];
  badgeText: string;
}

export const WALKTHROUGH_FAILURE_SCENARIOS: Record<
  StepFailureScenarioId,
  WalkthroughFailureScenario
> = {
  "redis-outage": {
    id: "redis-outage",
    label: "Redis Cache Outage",
    triggerLabel: "Trigger Redis outage",
    resetLabel: "Restore Redis",
    normalMetrics: [
      { label: "Incoming", value: "320 req/s" },
      { label: "Successful", value: "320 req/s" },
      { label: "Errors", value: "0%" },
      { label: "p95", value: "24 ms" },
    ],
    failureMetrics: [
      { label: "Incoming", value: "320 req/s" },
      { label: "Successful", value: "240 req/s", alert: true },
      { label: "Errors", value: "25% (80/s)", alert: true },
      { label: "p95", value: "181 ms", alert: true },
    ],
    explanation:
      "Redis drops offline → all 320 req/s miss cache and hit Primary DB (capacity 240 req/s). 80 req/s fail and p95 latency spikes 7.5×.",
    matchKeywords: ["redis", "cache", "primary db", "database", "db"],
    badgeText: "OVERLOAD",
  },
  "duplicate-webhook": {
    id: "duplicate-webhook",
    label: "Duplicate Payment Webhook",
    triggerLabel: "Send duplicate webhook",
    resetLabel: "Reset webhook",
    normalMetrics: [
      { label: "Webhooks", value: "1 received" },
      { label: "Paid transitions", value: "1" },
      { label: "Duplicates", value: "0" },
      { label: "Order state", value: "Paid" },
    ],
    failureMetrics: [
      { label: "Webhooks", value: "2 received", alert: true },
      { label: "Paid transitions", value: "1 (idempotent)" },
      { label: "Deduped", value: "1 blocked", alert: true },
      { label: "Order state", value: "Paid once" },
    ],
    explanation:
      "The external PSP retries the same payment_succeeded webhook after a timeout. Idempotency keys in the Payment DB ensure the order is marked paid exactly once.",
    matchKeywords: ["webhook", "payment", "worker", "queue", "order"],
    badgeText: "RETRY",
  },
  "hot-partition": {
    id: "hot-partition",
    label: "Hot Partition / Burst Storm",
    triggerLabel: "Trigger burst storm",
    resetLabel: "Reset burst",
    normalMetrics: [
      { label: "Load", value: "120 msg/s" },
      { label: "Throttled", value: "0%" },
      { label: "p95", value: "18 ms" },
      { label: "Lag", value: "0s" },
    ],
    failureMetrics: [
      { label: "Load", value: "480 msg/s", alert: true },
      { label: "Throttled", value: "14%", alert: true },
      { label: "p95", value: "210 ms", alert: true },
      { label: "Lag", value: "6.4s", alert: true },
    ],
    explanation:
      "Traffic spikes 4× into a single hot shard/cell or reconnect wave. Jittered backoff, cursor deltas, and atomic locks keep state consistent while shedding overload.",
    matchKeywords: [
      "queue",
      "stream",
      "gateway",
      "ws",
      "store",
      "assign",
      "match",
      "geo",
      "catchup",
      "cursor",
    ],
    badgeText: "HOT SPOT",
  },
  "rate-limit-store-outage": {
    id: "rate-limit-store-outage",
    label: "Redis Quota Store Outage",
    triggerLabel: "Simulate Redis store outage",
    resetLabel: "Restore quota store",
    normalMetrics: [
      { label: "Checks", value: "50k/s" },
      { label: "Check p99", value: "2.1 ms" },
      { label: "Fallback", value: "0%" },
      { label: "429s", value: "1.2%" },
    ],
    failureMetrics: [
      { label: "Store timeout", value: "5 ms cap", alert: true },
      { label: "Reads", value: "Local fallback" },
      { label: "Billing APIs", value: "Fail-closed", alert: true },
      { label: "429s", value: "8.4%", alert: true },
    ],
    explanation:
      "The shared Redis bucket store times out after 5 ms. Gateways apply per-route outage policy—bounded local token buckets on normal APIs and fail-closed on sensitive writes—preventing a limiter outage from stalling upstreams.",
    matchKeywords: ["redis", "bucket", "quota", "gateway", "lua"],
    badgeText: "FALLBACK",
  },
  "session-revocation-lag": {
    id: "session-revocation-lag",
    label: "Password Change & Token Replay",
    triggerLabel: "Replay revoked session",
    resetLabel: "Reset replay",
    normalMetrics: [
      { label: "Active devices", value: "5" },
      { label: "Check p95", value: "4 ms" },
      { label: "Revoked hits", value: "0" },
      { label: "Auth state", value: "Valid" },
    ],
    failureMetrics: [
      { label: "Cred version", value: "v2 (bumped)", alert: true },
      { label: "Online check", value: "401 Blocked", alert: true },
      { label: "Stateless JWT", value: "≤5m lag trade-off" },
      { label: "Audit log", value: "Recorded" },
    ],
    explanation:
      "Device 1 changes the password while Device 2 replays an older token. Immediate revocation succeeds because Protected API performs an online check against authoritative session state; purely stateless short-lived tokens avoid that check but leave a bounded revocation delay.",
    matchKeywords: ["session", "auth", "revocation", "protected", "audit"],
    badgeText: "REVOKED",
  },
};

export const FAILURE_SCENARIO_OPTIONS: WalkthroughFailureScenario[] =
  Object.values(WALKTHROUGH_FAILURE_SCENARIOS);

export function findScenarioAffectedElements(
  scenarioId: StepFailureScenarioId,
  elements: WhiteboardElement[]
): WhiteboardElement[] {
  const scenario = WALKTHROUGH_FAILURE_SCENARIOS[scenarioId];
  if (!scenario) return [];
  return elements.filter((el) => {
    if (el.type === "freehand" || el.type === "arrow" || el.type === "frame") {
      return false;
    }
    const text =
      el.type === "text"
        ? el.text
        : el.type === "image"
          ? el.alt ?? ""
          : el.label ?? "";
    const lower = text.toLowerCase();
    return scenario.matchKeywords.some((kw) => lower.includes(kw));
  });
}
