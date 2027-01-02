import type {
  CurriculumChapterNumber,
  CurriculumClaimCitation,
} from "@/types/curriculum";

export type CanonicalReferenceId =
  | "ddia"
  | "google-sre"
  | "google-sre-overload"
  | "aws-builders-retries"
  | "aws-builders-idempotency"
  | "aws-builders-overload"
  | "stripe-webhooks"
  | "stripe-idempotency"
  | "rfc-9110"
  | "rfc-6585"
  | "owasp-session"
  | "postgres-mvcc"
  | "postgres-constraints"
  | "redis-lua"
  | "redis-streams";

export interface CanonicalReference {
  id: CanonicalReferenceId;
  title: string;
  publisher: string;
  url: string;
  topics: string[];
}

/**
 * Verified canonical references (all URLs live-checked 200 OK).
 * Used to attach claim-level citations beside the specific architectural claims
 * they support across the System Design Practice curriculum.
 */
export const CANONICAL_REFERENCES: Record<
  CanonicalReferenceId,
  CanonicalReference
> = {
  ddia: {
    id: "ddia",
    title: "Designing Data-Intensive Applications",
    publisher: "Martin Kleppmann",
    url: "https://dataintensive.net/",
    topics: [
      "replication",
      "partitioning",
      "transactions",
      "consensus",
      "outbox",
      "idempotency",
      "stream processing",
    ],
  },
  "google-sre": {
    id: "google-sre",
    title: "Site Reliability Engineering (SRE Book)",
    publisher: "Google",
    url: "https://sre.google/sre-book/table-of-contents/",
    topics: ["SLOs", "error budgets", "monitoring", "alerting", "incident response"],
  },
  "google-sre-overload": {
    id: "google-sre-overload",
    title: "SRE Book — Handling Overload",
    publisher: "Google",
    url: "https://sre.google/sre-book/handling-overload/",
    topics: ["overload", "load shedding", "criticality", "graceful degradation"],
  },
  "aws-builders-retries": {
    id: "aws-builders-retries",
    title: "Timeouts, Retries, and Backoff with Jitter",
    publisher: "Amazon Builders' Library",
    url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/",
    topics: ["retries", "jitter", "backoff", "retry storms", "timeouts"],
  },
  "aws-builders-idempotency": {
    id: "aws-builders-idempotency",
    title: "Making Retries Safe with Idempotent APIs",
    publisher: "Amazon Builders' Library",
    url: "https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/",
    topics: ["idempotency", "client tokens", "duplicate prevention", "mutating APIs"],
  },
  "aws-builders-overload": {
    id: "aws-builders-overload",
    title: "Using Load Shedding to Avoid Overload",
    publisher: "Amazon Builders' Library",
    url: "https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/",
    topics: ["load shedding", "backpressure", "queueing", "priority"],
  },
  "stripe-webhooks": {
    id: "stripe-webhooks",
    title: "Webhooks & Event Delivery Best Practices",
    publisher: "Stripe Docs",
    url: "https://docs.stripe.com/webhooks",
    topics: ["webhooks", "signature verification", "at-least-once delivery", "async intake"],
  },
  "stripe-idempotency": {
    id: "stripe-idempotency",
    title: "Idempotent Requests",
    publisher: "Stripe Docs",
    url: "https://docs.stripe.com/api/idempotent_requests",
    topics: ["idempotency keys", "payment retries", "atomic recovery"],
  },
  "rfc-9110": {
    id: "rfc-9110",
    title: "RFC 9110 — HTTP Semantics",
    publisher: "IETF HTTPWG",
    url: "https://httpwg.org/specs/rfc9110.html",
    topics: ["HTTP semantics", "301 vs 302 redirects", "caching", "conditional requests"],
  },
  "rfc-6585": {
    id: "rfc-6585",
    title: "RFC 6585 — Additional HTTP Status Codes (429 Too Many Requests)",
    publisher: "IETF",
    url: "https://datatracker.ietf.org/doc/html/rfc6585",
    topics: ["429 Too Many Requests", "Retry-After", "rate limiting"],
  },
  "owasp-session": {
    id: "owasp-session",
    title: "Session Management Cheat Sheet",
    publisher: "OWASP",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html",
    topics: ["session rotation", "revocation", "HttpOnly cookies", "token expiry"],
  },
  "postgres-mvcc": {
    id: "postgres-mvcc",
    title: "Concurrency Control (MVCC & Locking)",
    publisher: "PostgreSQL Docs",
    url: "https://www.postgresql.org/docs/current/mvcc-intro.html",
    topics: ["MVCC", "row locking", "isolation", "optimistic vs pessimistic concurrency"],
  },
  "postgres-constraints": {
    id: "postgres-constraints",
    title: "Constraints & Unique Indexes",
    publisher: "PostgreSQL Docs",
    url: "https://www.postgresql.org/docs/current/ddl-constraints.html",
    topics: ["unique constraints", "invariants", "check constraints", "primary keys"],
  },
  "redis-lua": {
    id: "redis-lua",
    title: "Scripting with Lua (Atomic Execution)",
    publisher: "Redis Docs",
    url: "https://redis.io/docs/latest/develop/programmability/eval-intro/",
    topics: ["atomic counters", "token bucket", "Lua scripts", "race-free updates"],
  },
  "redis-streams": {
    id: "redis-streams",
    title: "Redis Streams & Consumer Groups",
    publisher: "Redis Docs",
    url: "https://redis.io/docs/latest/develop/data-types/streams/",
    topics: ["ordered logs", "consumer groups", "cursor catch-up", "fan-out"],
  },
};

export function cite(
  refId: CanonicalReferenceId,
  claim: string
): CurriculumClaimCitation {
  const ref = CANONICAL_REFERENCES[refId];
  return {
    refId: ref.id,
    claim,
    sourceLabel: `${ref.publisher} · ${ref.title}`,
    url: ref.url,
  };
}

/**
 * Bespoke claim-level citations for the six focus challenges.
 * Every citation pairs a specific technical claim in that chapter with the
 * canonical reference that supports it.
 */
const CHALLENGE_CHAPTER_CITATIONS: Record<
  string,
  Partial<Record<CurriculumChapterNumber, CurriculumClaimCitation[]>>
> = {
  "url-shortener": {
    3: [
      cite(
        "rfc-9110",
        "301 (Permanent) vs. 302/307 (Temporary) redirect semantics govern whether browsers/CDNs cache the target URL or re-hit the redirect service for analytics and updates."
      ),
      cite(
        "postgres-constraints",
        "A database UNIQUE constraint on short_code enforces collision-free alias ownership even under concurrent create requests."
      ),
    ],
    5: [
      cite(
        "google-sre-overload",
        "Coalescing concurrent misses (singleflight) and shedding excess traffic protect the primary database from cache-stampede overload."
      ),
      cite(
        "ddia",
        "Read replicas absorb read-heavy failover traffic while trading bounded asynchronous replication lag on freshly created links."
      ),
    ],
    6: [
      cite(
        "google-sre",
        "Alerting on user-facing redirect error rate and p95 latency alongside cache hit-rate drop surfaces Redis outages before DB saturation cascades."
      ),
      cite(
        "aws-builders-overload",
        "Shedding non-critical traffic and serving bounded stale cache entries keeps core redirects available while the cache warms."
      ),
    ],
  },
  "rate-limiter": {
    3: [
      cite(
        "rfc-6585",
        "HTTP 429 Too Many Requests paired with Retry-After gives callers a standard, machine-readable signal to back off."
      ),
      cite(
        "redis-lua",
        "Executing token-bucket refill and decrement inside an atomic server-side script avoids check-then-act races across multiple API gateways."
      ),
    ],
    5: [
      cite(
        "aws-builders-retries",
        "Uncoordinated client retries after a burst amplify load; jittered backoff spreads retry waves so quotas recover cleanly."
      ),
      cite(
        "google-sre-overload",
        "Explicit fail-open vs. fail-closed outage policy (with bounded local fallback) prevents a rate-limiter store outage from becoming a global outage."
      ),
    ],
    6: [
      cite(
        "google-sre",
        "Track quota-store latency, fallback activation rate, and false-reject (429) spikes to distinguish real abuse from limiter infrastructure failure."
      ),
    ],
  },
  "payment-integration": {
    3: [
      cite(
        "stripe-idempotency",
        "Client-supplied Idempotency-Key values let the payment service safely replay checkout initiation without creating duplicate provider charges."
      ),
      cite(
        "postgres-constraints",
        "A UNIQUE constraint on (provider, provider_event_id) in the payment database enforces exactly-once paid transitions under at-least-once webhook delivery."
      ),
    ],
    5: [
      cite(
        "stripe-webhooks",
        "External providers deliver webhooks at-least-once and out of order; fast verified intake into durable storage decouples acknowledgement from downstream processing."
      ),
      cite(
        "ddia",
        "Writing payment state and an outbound event in the same database transaction (transactional outbox) eliminates dual-write drift between the DB and message queue."
      ),
    ],
    6: [
      cite(
        "aws-builders-retries",
        "Bounded retries with exponential backoff and jitter prevent webhook workers from hammering a recovering Order Service during an outage."
      ),
      cite(
        "google-sre",
        "Alerting on pending-payment age and DLQ depth detects stuck orders that require scheduled provider reconciliation."
      ),
    ],
  },
  "realtime-chat": {
    3: [
      cite(
        "postgres-constraints",
        "A unique per-conversation (conversation_id, client_msg_id) key deduplicates sender retries while monotonic per-conversation sequence numbers establish total message order."
      ),
      cite(
        "redis-streams",
        "Cursor-based catch-up from a durable ordered log lets reconnecting clients fetch missed messages without relying on ephemeral WebSocket delivery."
      ),
    ],
    5: [
      cite(
        "aws-builders-retries",
        "Reconnect waves after a gateway drop must use exponential backoff with jitter to avoid a thundering-herd storm on presence and history APIs."
      ),
      cite(
        "ddia",
        "Partitioning conversations by conversation_id preserves per-room ordering while isolating hot rooms from unrelated traffic."
      ),
    ],
    6: [
      cite(
        "google-sre-overload",
        "Degrading non-critical presence/typing broadcasts under gateway saturation preserves core message send and history catch-up SLOs."
      ),
    ],
  },
  "auth-sessions": {
    3: [
      cite(
        "owasp-session",
        "HttpOnly, Secure, SameSite session cookies paired with refresh-token rotation limit token theft and detect replay of rotated tokens."
      ),
      cite(
        "postgres-constraints",
        "Persisting session family state and revocation timestamps in an authoritative store enforces single-use refresh rotation."
      ),
    ],
    5: [
      cite(
        "owasp-session",
        "Immediate revocation requires an online check against shared revocation/session state; purely stateless short-lived tokens reduce that dependency at the cost of a bounded revocation delay."
      ),
      cite(
        "ddia",
        "Cross-region replication lag creates a brief window where a revoked session could validate against a stale replica unless critical checks route to authoritative state."
      ),
    ],
    6: [
      cite(
        "google-sre",
        "Monitoring refresh-reuse detections, auth 5xx spikes, and revocation-store latency surfaces credential stuffing or session-store degradation immediately."
      ),
    ],
  },
  "ride-dispatch": {
    3: [
      cite(
        "postgres-mvcc",
        "Atomic state transitions with row-level locking or optimistic version checks prevent two riders from being assigned the same driver concurrently."
      ),
      cite(
        "aws-builders-idempotency",
        "Idempotent ride-request and driver-accept endpoints prevent duplicate dispatches when mobile clients retry over flaky cellular networks."
      ),
    ],
    5: [
      cite(
        "ddia",
        "Partitioning geospatial driver indexes by spatial cell isolates citywide lookups, while surge hot-cells require backpressure and candidate-pool bounding."
      ),
      cite(
        "google-sre-overload",
        "Bounding per-request dispatch search radius and shedding stale location updates keeps matching latency within SLO during rush-hour spikes."
      ),
    ],
    6: [
      cite(
        "google-sre",
        "Tracking match p95 latency, driver-offer expiry rate, and location freshness lag detects geospatial index staleness before rider cancellations spike."
      ),
    ],
  },
};

/**
 * Returns claim-level citations for a given challenge and chapter.
 * Uses bespoke challenge-specific citations when defined, and falls back to
 * accurate domain-matched canonical citations for Ch. 3, Ch. 5, and Ch. 6.
 */
export function getChapterClaimCitations(
  challengeId: string,
  chapterNumber: CurriculumChapterNumber,
  context: {
    primaryInvariant: string;
    deepDiveTitle: string;
    incidentTitle: string;
    challengeSources: { label: string; url: string }[];
  }
): CurriculumClaimCitation[] {
  const custom = CHALLENGE_CHAPTER_CITATIONS[challengeId]?.[chapterNumber];
  if (custom && custom.length > 0) {
    return custom;
  }

  const primarySource = context.challengeSources[0];

  if (chapterNumber === 3) {
    return [
      cite(
        "aws-builders-idempotency",
        `Carrying stable operation identifiers in mutating contracts lets the authoritative owner safely handle retries while upholding "${context.primaryInvariant}".`
      ),
      cite(
        "postgres-constraints",
        "Enforcing uniqueness and valid state transitions at the authoritative write boundary prevents race-induced corruption."
      ),
    ];
  }

  if (chapterNumber === 5) {
    const out: CurriculumClaimCitation[] = [
      cite(
        "ddia",
        `Addressing "${context.deepDiveTitle}" requires explicit trade-offs across replication lag, partitioning, and consistency guarantees.`
      ),
      cite(
        "google-sre-overload",
        "Bounded queues, backpressure, and graceful degradation prevent localized hot spots or slow dependencies from causing cascading overload."
      ),
    ];
    if (primarySource) {
      out.push({
        claim: `Challenge-specific engineering context for ${context.deepDiveTitle}.`,
        sourceLabel: primarySource.label,
        url: primarySource.url,
      });
    }
    return out;
  }

  if (chapterNumber === 6) {
    return [
      cite(
        "google-sre",
        `Alerting on user-facing SLO symptoms and recovery backlog surfaces "${context.incidentTitle}" earlier than host-level metrics alone.`
      ),
      cite(
        "aws-builders-retries",
        "Pairing bounded retries with exponential backoff and jitter avoids retry storms during incident recovery."
      ),
    ];
  }

  return [];
}
