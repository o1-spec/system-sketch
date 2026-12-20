import type { JourneyDefinition, JourneyId } from "@/types/journey";

export const PRACTICE_JOURNEYS: JourneyDefinition[] = [
  {
    id: "payment-integration",
    title: "Payment Integration Service",
    shortTitle: "Payment Service",
    domain: "Reliability & Payments",
    difficulty: "Core",
    estimatedMinutes: 25,
    brief:
      "Design the payment integration service for a food delivery app that delegates card capture to an external payment provider.",
    businessContext:
      "Hungry customers place food orders from the mobile app. Your backend does not store card numbers—it creates a hosted checkout session with an external Payment Provider, records payment attempts, confirms payments via asynchronous webhooks, and notifies Order Service to dispatch the kitchen.",
    workload: {
      ordersPerHour: 18000,
      peakMultiplier: 4,
      retryRatePct: 20,
      expectedNormalRps: 5,
      expectedPeakRps: 20,
      expectedPeakWebhooks: 24,
      normalLabel: "Normal checkout traffic (req/s)",
      peakLabel: "Dinner peak checkout traffic (req/s)",
      asyncLabel: "Peak webhook volume incl. retries (events/s)",
    },
    clarifyQuestions: [
      {
        id: "who-starts",
        prompt: "Who initiates a payment attempt?",
        options: [
          {
            id: "customer-via-app",
            label: "Customer taps Pay in the mobile app, which calls Payment Service",
            recommended: true,
          },
          {
            id: "provider-pushes",
            label: "The external Payment Provider initiates checkout on its own",
          },
          {
            id: "kitchen-triggers",
            label: "The restaurant kitchen triggers card capture manually",
          },
        ],
      },
      {
        id: "leave-checkout",
        prompt: "What happens if a customer closes the app right after paying on the provider page?",
        options: [
          {
            id: "webhook-reconcile",
            label: "Payment still completes via server-to-server webhook or reconciliation—never rely only on client redirect",
            recommended: true,
          },
          {
            id: "lost-payment",
            label: "Mark the order abandoned because the client redirect never returned",
          },
        ],
      },
      {
        id: "when-mark-paid",
        prompt: "When should Order Service mark an order as paid?",
        options: [
          {
            id: "verified-webhook",
            label: "Only after Payment Service verifies the provider's confirmed payment event (or reconciliation check)",
            recommended: true,
          },
          {
            id: "on-checkout-click",
            label: "Immediately when the customer clicks Checkout",
          },
        ],
      },
    ],
    doubleAttemptQuestion: {
      prompt: "What should happen if the same order has two payment attempts (e.g., customer double-taps or retries after timeout)?",
      options: [
        {
          id: "idempotency-key",
          label: "Enforce an idempotency key per order/attempt and allow at most one succeeded payment attempt per order",
          recommended: true,
        },
        {
          id: "allow-both",
          label: "Charge both attempts and let customer support refund the extra charge later",
        },
        {
          id: "overwrite-row",
          label: "Overwrite the same database row without tracking attempt history",
        },
      ],
    },
    defaultApiContracts: {
      initiate: {
        method: "POST",
        path: "/v1/payments/checkout",
        request: '{ "orderId": "ord_492", "amountCents": 2450, "idempotencyKey": "chk_ord_492_1" }',
        response: '201 { "attemptId": "pay_881", "status": "pending", "checkoutUrl": "https://psp.example/s/881" }',
      },
      status: {
        method: "GET",
        path: "/v1/payments/{attemptId}",
        request: "Headers: Authorization: Bearer <session>",
        response: '200 { "attemptId": "pay_881", "orderId": "ord_492", "status": "paid", "updatedAt": "..." }',
      },
      webhook: {
        method: "POST",
        path: "/v1/webhooks/provider",
        request: 'Headers: X-Signature; Body: { "eventId": "evt_99", "attemptId": "pay_881", "type": "payment.succeeded" }',
        response: '200 { "received": true }',
      },
    },
    defaultStates: ["pending", "authorized", "paid", "failed", "expired"],
    defaultTransitions: [
      "pending → authorized | failed | expired",
      "authorized → paid | failed",
      "paid is terminal (no second paid transition)",
    ],
    alertOptions: [
      { id: "pending-age", label: "Orders stuck in pending > 5 min", metric: "payment_pending_older_than_5m", critical: true },
      { id: "webhook-fail", label: "Webhook processing / retry spike", metric: "webhook_delivery_retry_rate", critical: true },
      { id: "order-5xx", label: "Order Service confirmation 5xx rate", metric: "order_confirm_5xx_pct", critical: true },
      { id: "dup-events", label: "Duplicate webhook dedupe ratio", metric: "webhook_duplicate_deduped_total", critical: false },
      { id: "cpu-idle", label: "Static marketing page views", metric: "landing_page_views", critical: false },
    ],
    chapters: [
      {
        number: 1,
        shortTitle: "Clarify",
        title: "Clarify the Problem",
        taskSummary: "Answer the 3 product-boundary questions and record your requirements, assumptions, and scope.",
        definitions: [
          { term: "Hosted Checkout", meaning: "A payment page served by the external provider so sensitive card data never touches your servers." },
          { term: "Webhook", meaning: "An asynchronous HTTP callback sent by the external provider to notify your backend of a payment result." },
        ],
        hints: [
          "Mobile networks drop constantly—never assume the customer returns from the browser redirect.",
          "Only verified server-to-server provider confirmation should trigger food preparation.",
        ],
        workedExample:
          "Customer initiates via app → Payment Service creates pending attempt → Provider confirms via signed webhook → Order Service marks paid.",
        advancedFollowUp:
          "How would your scope change if the restaurant needed an authorization hold at checkout and final capture only after delivery?",
        referenceSummary:
          "Reference boundary: Customer initiates checkout through the app, client redirects are treated as UX hints only, and Order Service marks an order paid exclusively after server-side verified confirmation.",
      },
      {
        number: 2,
        shortTitle: "Estimate",
        title: "Estimate the Workload",
        taskSummary: "Calculate normal checkout req/s, dinner peak checkout req/s, and peak webhook events/s (including retries).",
        definitions: [
          { term: "Peak Multiplier", meaning: "The ratio of busiest-window traffic (e.g., Friday 7 PM dinner) to average hourly traffic." },
          { term: "Retry Amplification", meaning: "Extra webhook traffic caused by provider retries on timeouts or transient 5xx responses." },
        ],
        hints: [
          "18,000 orders/hour ÷ 3,600 seconds/hour = 5 orders/sec normal.",
          "Peak checkout = 5 × 4 = 20 req/s. Peak webhooks with 20% retries = 20 × 1.2 = 24 events/s.",
        ],
        workedExample:
          "Normal = 18,000 / 3,600 = 5 req/s. Dinner peak = 5 × 4 = 20 req/s. Webhook peak = 20 × (1 + 0.20) = 24 events/s.",
        advancedFollowUp:
          "If a major sporting event creates a 10× burst for 3 minutes, how large must your webhook queue buffer be to absorb 100% of events during a 60s downstream outage?",
        referenceSummary:
          "Reference estimates: 5 req/s normal checkout, 20 req/s dinner peak, and 24 events/s peak webhook volume. Your estimates are carried directly into Chapter 5's failure simulation.",
      },
      {
        number: 3,
        shortTitle: "API & Data",
        title: "Design the API and Data",
        taskSummary: "Review the 3 endpoints, payment attempt states, and decide how to handle two attempts for the same order.",
        definitions: [
          { term: "Idempotency Key", meaning: "A client- or server-generated unique key ensuring repeated requests produce the same result without duplicate side effects." },
          { term: "State Machine", meaning: "An explicit set of valid states and transitions (e.g., pending → paid) enforced in the database." },
        ],
        hints: [
          "Keep separate rows for each payment attempt linked to order_id, with a partial unique index ensuring at most one attempt per order can be paid.",
          "Always verify the provider's cryptographic webhook signature before parsing state changes.",
        ],
        workedExample:
          "Use idempotency_key on POST /v1/payments/checkout and UNIQUE(order_id) WHERE status = 'paid' in Payment DB.",
        advancedFollowUp:
          "How would you handle a late webhook arriving for attempt #1 after attempt #2 already paid the order (automatic void/refund workflow)?",
        referenceSummary:
          "Reference data model: Payment Service owns payment_attempts (with idempotency_key + state transitions) and webhook_events (deduped by provider event_id). At most one paid attempt is permitted per order.",
      },
      {
        number: 4,
        shortTitle: "Happy Path",
        title: "Draw the Happy Path",
        taskSummary: "Add Payment Service, Payment DB, and Order Service to the board and wire both Checkout Initiation and Payment Confirmation.",
        definitions: [
          { term: "Checkout Initiation (Sync)", meaning: "Customer App → Payment Service → Payment DB + Payment Provider to create a pending attempt and return checkoutUrl." },
          { term: "Payment Confirmation (Async)", meaning: "Payment Provider → Payment Service → Payment DB + Order Service once payment succeeds." },
        ],
        hints: [
          "Click + Payment Service, + Payment DB, and + Order Service in the palette, or click 'Auto-wire Happy Path' to see how they connect.",
          "Once wired, click 'Play Checkout' and 'Play Confirmation' above the canvas to verify both traces.",
        ],
        workedExample:
          "Sync: App → Payment Service → Payment DB (save pending) & Payment Provider (create session). Async: Provider → Payment Service → Order Service (mark paid).",
        advancedFollowUp:
          "Why should Payment Service return the checkoutUrl directly instead of calling Order Service synchronously during checkout initiation?",
        referenceSummary:
          "Reference happy path cleanly separates synchronous checkout creation from asynchronous provider confirmation, with clear data ownership (Payment Service owns Payment DB).",
      },
      {
        number: 5,
        shortTitle: "Failures",
        title: "Handle Async Work and Failures",
        taskSummary: "Predict what breaks under delayed webhooks, duplicate delivery, and an Order Service outage—then add reliability components and run the simulation.",
        definitions: [
          { term: "Durable Queue / Inbox", meaning: "Persists incoming webhook events immediately (returning 200 OK fast) so workers can retry safely." },
          { term: "Reconciliation Job", meaning: "A scheduled poller that queries the provider for orders stuck in pending beyond a threshold." },
          { term: "Transactional Outbox", meaning: "Writes the payment update and the 'order paid' event in one database transaction so Order Service is guaranteed to be notified." },
        ],
        hints: [
          "Multiple designs pass! You need (1) deduplication (Idempotency Store OR Payment Service Idempotency ON) AND (2) outage recovery (Durable Queue + Worker, Transactional Outbox, OR Reconciliation Job).",
          "Write a brief prediction first, add your chosen reliability components, explain why, and run the simulation.",
        ],
        workedExample:
          "Pattern A: Durable Inbox/Queue + Webhook Worker + Idempotency Store. Pattern B: Payment Service Idempotency + Transactional Outbox + Reconciliation Job.",
        advancedFollowUp:
          "Compare Transactional Outbox vs. direct Queue publish: what failure mode happens if the process crashes right between DB commit and queue publish?",
        referenceSummary:
          "Reference resilience: Deduplicate by provider event_id (zero duplicate paid transitions) and decouple Order Service updates via Durable Queue + Worker, Outbox, or Reconciliation so 100% of eligible orders reach paid.",
      },
      {
        number: 6,
        shortTitle: "Operate",
        title: "Operate and Defend the Design",
        taskSummary: "Define stuck-pending detection, retry policy, recovery verification, select alerts, run the recovery check, and export your Design Package.",
        definitions: [
          { term: "Stuck-Pending SLO", meaning: "Alerting when any payment attempt remains in pending longer than normal checkout completion time (e.g., > 5 minutes)." },
          { term: "Exponential Backoff + Jitter", meaning: "Spacing retries progressively with randomness so recovering downstream services aren't overwhelmed." },
        ],
        hints: [
          "Select at least 2 critical operational alerts (e.g. Orders stuck in pending > 5 min, Webhook retry spike, Order Service 5xx).",
          "After running the recovery check, export your complete Design Package as Markdown or open the final diagram in the Whiteboard Editor.",
        ],
        workedExample:
          "Detect stuck pending via scheduled SQL metric > 5m; retry 5xx/timeouts with exponential backoff up to 5 times; verify recovery when pending count returns to 0 and paid count matches provider ledger.",
        advancedFollowUp:
          "How would you run a daily financial reconciliation ledger diff between Payment DB and the provider's settlement report?",
        referenceSummary:
          "Reference operations: Monitor pending-order age, webhook retry rates, and Order Service 5xx; verify recovery by reconciling pending=0 and 1:1 ledger parity.",
      },
    ],
    boundaries: [
      { id: "jb-client", label: "Customer & Client Edge", x: 16, y: 20, width: 170, height: 320, tone: "neutral" },
      { id: "jb-pay", label: "Payment Service Boundary", x: 204, y: 20, width: 396, height: 320, tone: "cobalt" },
      { id: "jb-ext", label: "External & Downstream", x: 618, y: 20, width: 184, height: 320, tone: "teal" },
    ],
    starterNodes: [
      { id: "customer", label: "Customer", role: "ACTOR", kind: "user", owner: "External User", x: 30, y: 56, width: 140, height: 64, locked: true },
      { id: "customer-app", label: "Customer App", role: "MOBILE CLIENT", kind: "client", owner: "Client Team", x: 30, y: 164, width: 140, height: 68, locked: true },
      { id: "psp", label: "Payment Provider", role: "EXTERNAL PSP", kind: "external", owner: "Third-Party PSP", external: true, x: 634, y: 56, width: 152, height: 70, locked: true },
    ],
    starterEdges: [
      { id: "je-cust-app", from: "customer", to: "customer-app", label: "Tap Pay", kind: "sync", flow: "checkout" },
    ],
    paletteComponents: [
      {
        id: "payment-svc",
        label: "Payment Service",
        role: "API SERVICE",
        kind: "api",
        owner: "Payments Team",
        chapterUnlocked: 4,
        description: "Creates checkout sessions, verifies webhooks, and coordinates state.",
        defaultX: 224,
        defaultY: 56,
      },
      {
        id: "payment-db",
        label: "Payment DB",
        role: "POSTGRES (OWNED)",
        kind: "database",
        owner: "Payment Service",
        chapterUnlocked: 4,
        description: "Stores payment_attempts and webhook_events with unique constraints.",
        defaultX: 224,
        defaultY: 236,
      },
      {
        id: "order-svc",
        label: "Order Service",
        role: "DOWNSTREAM API",
        kind: "service",
        owner: "Orders Team",
        chapterUnlocked: 4,
        description: "Marks food orders as paid and dispatches to kitchen.",
        defaultX: 634,
        defaultY: 236,
      },
      {
        id: "webhook-queue",
        label: "Durable Queue / Inbox",
        role: "ASYNC BUFFER",
        kind: "queue",
        owner: "Payments Team",
        chapterUnlocked: 5,
        description: "Persists incoming webhooks immediately so workers can retry safely.",
        defaultX: 422,
        defaultY: 56,
      },
      {
        id: "webhook-worker",
        label: "Webhook Worker",
        role: "ASYNC WORKER",
        kind: "worker",
        owner: "Payments Team",
        chapterUnlocked: 5,
        description: "Consumes queued webhooks with backoff retries and calls Order Service.",
        defaultX: 422,
        defaultY: 150,
      },
      {
        id: "idemp-store",
        label: "Idempotency Store",
        role: "DEDUPE STORE",
        kind: "idempotency",
        owner: "Payments Team",
        chapterUnlocked: 5,
        description: "Tracks processed provider event_ids so duplicates never apply twice.",
        defaultX: 224,
        defaultY: 148,
      },
      {
        id: "reconciler",
        label: "Reconciliation Job",
        role: "SCHEDULED POLLER",
        kind: "reconciler",
        owner: "Payments Team",
        chapterUnlocked: 5,
        description: "Polls Payment Provider for orders stuck in pending and repairs state.",
        defaultX: 422,
        defaultY: 244,
      },
      {
        id: "outbox",
        label: "Transactional Outbox",
        role: "DB OUTBOX",
        kind: "outbox",
        owner: "Payment Service",
        chapterUnlocked: 5,
        description: "Atomically persists payment state + order-paid event in one DB tx.",
        defaultX: 422,
        defaultY: 244,
      },
    ],
  },
  {
    id: "realtime-chat",
    title: "Real-Time Chat & Search",
    shortTitle: "Real-Time Chat",
    domain: "Messaging & Scale",
    difficulty: "Intermediate",
    estimatedMinutes: 25,
    brief:
      "Design a real-time chat backend that keeps message delivery fast during reconnect storms and search indexing lag.",
    businessContext:
      "Team members exchange messages across channels over persistent WebSockets. Messages must be persisted reliably, fanned out to connected members, and indexed asynchronously for search without slowing live chat.",
    workload: {
      ordersPerHour: 72000,
      peakMultiplier: 3,
      retryRatePct: 15,
      expectedNormalRps: 20,
      expectedPeakRps: 60,
      expectedPeakWebhooks: 69,
      normalLabel: "Normal message write rate (msg/s)",
      peakLabel: "Peak message write rate (msg/s)",
      asyncLabel: "Peak async indexing + fanout events/s",
    },
    clarifyQuestions: [
      {
        id: "chat-order",
        prompt: "What is the primary source of truth for channel message ordering?",
        options: [
          { id: "server-seq", label: "Server-assigned monotonic ID/timestamp persisted in Message Store", recommended: true },
          { id: "client-clock", label: "Each sender's local device clock" },
        ],
      },
      {
        id: "chat-offline",
        prompt: "How should a client recover messages missed while offline?",
        options: [
          { id: "cursor-sync", label: "Fetch missed messages via cursor pagination from Message Store on reconnect", recommended: true },
          { id: "drop-missed", label: "Ignore messages sent while disconnected" },
        ],
      },
      {
        id: "chat-search",
        prompt: "Should full-text search indexing block the message send response?",
        options: [
          { id: "async-index", label: "No — commit the message first and index asynchronously via a durable queue", recommended: true },
          { id: "sync-index", label: "Yes — wait for all search shards before confirming message send" },
        ],
      },
    ],
    doubleAttemptQuestion: {
      prompt: "What should happen if a mobile client retries sending the exact same message after a brief Wi-Fi drop?",
      options: [
        { id: "client-nonce", label: "Deduplicate using a client-generated idempotency nonce so the message appears once", recommended: true },
        { id: "duplicate-msg", label: "Insert both copies into the channel history" },
      ],
    },
    defaultApiContracts: {
      initiate: {
        method: "POST",
        path: "/v1/channels/{id}/messages",
        request: '{ "clientNonce": "msg_771", "body": "Ship it!" }',
        response: '201 { "messageId": "90124", "createdAt": "..." }',
      },
      status: {
        method: "GET",
        path: "/v1/channels/{id}/messages?after=90100",
        request: "Headers: Authorization: Bearer <session>",
        response: '200 { "messages": [...], "nextCursor": "90124" }',
      },
      webhook: {
        method: "EVENT",
        path: "topic://chat.messages.created",
        request: '{ "channelId": "ch_9", "messageId": "90124", "shard": "shard-b" }',
        response: "ACK after fan-out & search index batch",
      },
    },
    defaultStates: ["sending", "persisted", "delivered", "indexed"],
    defaultTransitions: [
      "sending → persisted (sync write)",
      "persisted → delivered (WS fan-out)",
      "persisted → indexed (async search pipeline)",
    ],
    alertOptions: [
      { id: "ws-reconnect", label: "WebSocket reconnect storm rate", metric: "ws_reconnects_per_sec", critical: true },
      { id: "index-lag", label: "Search shard indexing lag > 5s", metric: "search_shard_lag_seconds", critical: true },
      { id: "msg-p95", label: "Message write p95 > 45 ms", metric: "chat_write_p95_ms", critical: true },
      { id: "typing-ind", label: "Typing indicator frequency", metric: "typing_events_total", critical: false },
    ],
    chapters: [
      {
        number: 1,
        shortTitle: "Clarify",
        title: "Clarify the Problem",
        taskSummary: "Clarify ordering, offline catch-up, and async search boundaries, then save your requirements.",
        definitions: [
          { term: "Cursor Sync", meaning: "Fetching messages after the last seen messageId instead of reloading entire channel history." },
        ],
        hints: ["Decouple live message writes from slow background search indexing."],
        workedExample: "Server assigns IDs, clients sync by cursor on reconnect, and search indexing runs asynchronously.",
        advancedFollowUp: "How would you handle edit/delete tombstones in both Message Store and Search Index?",
        referenceSummary: "Server-ordered persistence + cursor catch-up + async search indexing keeps live chat resilient.",
      },
      {
        number: 2,
        shortTitle: "Estimate",
        title: "Estimate the Workload",
        taskSummary: "Estimate normal msg/s, peak msg/s, and async indexing + fanout volume.",
        definitions: [{ term: "Fan-out", meaning: "Delivering one sent message to N online channel members." }],
        hints: ["72,000 / 3,600 = 20 msg/s normal; 20 × 3 = 60 msg/s peak; 60 × 1.15 = 69 events/s."],
        workedExample: "Normal = 20 msg/s, Peak = 60 msg/s, Async events = 69 events/s.",
        advancedFollowUp: "How does fan-out change for a 50,000-member announcement channel?",
        referenceSummary: "20 msg/s normal, 60 msg/s peak, 69 async events/s carried into failure simulation.",
      },
      {
        number: 3,
        shortTitle: "API & Data",
        title: "Design the API and Data",
        taskSummary: "Define send/sync APIs, message lifecycle states, and duplicate-retry handling.",
        definitions: [{ term: "Client Nonce", meaning: "A client-created UUID preventing duplicate sends on network retries." }],
        hints: ["Store client_nonce with a unique constraint per channel to deduplicate retries."],
        workedExample: "POST /v1/channels/{id}/messages with clientNonce; GET with ?after=cursor.",
        advancedFollowUp: "Should read receipts live in the same table as messages?",
        referenceSummary: "Client nonce deduplication + cursor pagination keeps chat history consistent.",
      },
      {
        number: 4,
        shortTitle: "Happy Path",
        title: "Draw the Happy Path",
        taskSummary: "Place Chat Gateway, Message Store, and Search Service and connect the write and delivery paths.",
        definitions: [{ term: "Write Path", meaning: "Client → Chat Gateway → Message Store (synchronous commit)." }],
        hints: ["Add Chat Gateway, Message Store, and Search Service, then test both traces."],
        workedExample: "Chat App → Chat Gateway → Message Store (sync) and Search Service (async).",
        advancedFollowUp: "Where should active WebSocket connection state live across multiple gateway pods?",
        referenceSummary: "Clean split between synchronous message persistence and downstream delivery/indexing.",
      },
      {
        number: 5,
        shortTitle: "Failures",
        title: "Handle Async Work and Failures",
        taskSummary: "Predict what happens during a reconnect storm and slow search shard, add async protection, and simulate.",
        definitions: [{ term: "Head-of-Line Blocking", meaning: "One slow downstream shard stalling healthy work in a shared queue." }],
        hints: ["Add Durable Queue + Indexing Worker + Idempotency Store (or Cache) to isolate slow search shards."],
        workedExample: "Durable Queue + Worker + Idempotency Store protects chat writes and deduplicates retries.",
        advancedFollowUp: "How does partitioning the indexing queue by shard eliminate head-of-line blocking?",
        referenceSummary: "Async queue + worker + deduplication keeps chat healthy when search slows down.",
      },
      {
        number: 6,
        shortTitle: "Operate",
        title: "Operate and Defend the Design",
        taskSummary: "Choose operational alerts, define recovery checks, and export your Chat Design Package.",
        definitions: [{ term: "Indexing Freshness", meaning: "Elapsed time between message commit and appearance in search results." }],
        hints: ["Monitor reconnect rate, search shard lag, and chat write p95."],
        workedExample: "Alert on shard lag > 5s and write p95 > 45 ms; verify catch-up by checking queue depth = 0.",
        advancedFollowUp: "How would you reindex a corrupted search shard without taking live chat offline?",
        referenceSummary: "Operational readiness verified with reconnect + search-lag alerts and recovery verification.",
      },
    ],
    boundaries: [
      { id: "jb-c-edge", label: "Clients", x: 16, y: 20, width: 170, height: 320, tone: "neutral" },
      { id: "jb-c-core", label: "Chat Service Boundary", x: 204, y: 20, width: 396, height: 320, tone: "cobalt" },
      { id: "jb-c-down", label: "Search & Delivery", x: 618, y: 20, width: 184, height: 320, tone: "amber" },
    ],
    starterNodes: [
      { id: "customer", label: "Member", role: "ACTOR", kind: "user", owner: "End User", x: 30, y: 56, width: 140, height: 64, locked: true },
      { id: "customer-app", label: "Chat Client", role: "WS CLIENT", kind: "client", owner: "Client Team", x: 30, y: 164, width: 140, height: 68, locked: true },
      { id: "psp", label: "Push Service", role: "EXTERNAL PUSH", kind: "external", owner: "APNs / FCM", external: true, x: 634, y: 56, width: 152, height: 70, locked: true },
    ],
    starterEdges: [
      { id: "jc-1", from: "customer", to: "customer-app", label: "Send message", kind: "sync", flow: "checkout" },
    ],
    paletteComponents: [
      { id: "payment-svc", label: "Chat Gateway", role: "WS / API", kind: "api", owner: "Chat Team", chapterUnlocked: 4, description: "Handles WebSockets and message writes.", defaultX: 224, defaultY: 56 },
      { id: "payment-db", label: "Message Store", role: "PRIMARY DB", kind: "database", owner: "Chat Team", chapterUnlocked: 4, description: "Stores ordered channel message history.", defaultX: 224, defaultY: 236 },
      { id: "order-svc", label: "Search Index", role: "SHARDED INDEX", kind: "service", owner: "Search Team", chapterUnlocked: 4, description: "Indexes messages for full-text search.", defaultX: 634, defaultY: 236 },
      { id: "webhook-queue", label: "Indexing Queue", role: "DURABLE QUEUE", kind: "queue", owner: "Chat Team", chapterUnlocked: 5, description: "Decouples chat writes from search indexing.", defaultX: 422, defaultY: 56 },
      { id: "webhook-worker", label: "Batch Worker", role: "INDEX WORKER", kind: "worker", owner: "Search Team", chapterUnlocked: 5, description: "Flushes message batches with retries.", defaultX: 422, defaultY: 150 },
      { id: "idemp-store", label: "Nonce Store", role: "DEDUPE STORE", kind: "idempotency", owner: "Chat Team", chapterUnlocked: 5, description: "Deduplicates retried client messages.", defaultX: 224, defaultY: 148 },
      { id: "reconciler", label: "Backfill Job", role: "RECONCILER", kind: "reconciler", owner: "Search Team", chapterUnlocked: 5, description: "Reindexes missed messages after shard recovery.", defaultX: 422, defaultY: 244 },
    ],
  },
  {
    id: "authentication-service",
    title: "Authentication & Sessions",
    shortTitle: "Auth Service",
    domain: "Security & Identity",
    difficulty: "Intermediate",
    estimatedMinutes: 25,
    brief:
      "Design an app-owned JWT + HttpOnly cookie authentication service with server-side session revocation and password rotation.",
    businessContext:
      "Users sign in with email and password, access protected APIs via HttpOnly cookies, and expect immediate session revocation when they sign out or change their password.",
    workload: {
      ordersPerHour: 36000,
      peakMultiplier: 3,
      retryRatePct: 10,
      expectedNormalRps: 10,
      expectedPeakRps: 30,
      expectedPeakWebhooks: 33,
      normalLabel: "Normal auth & session checks (req/s)",
      peakLabel: "Morning login peak (req/s)",
      asyncLabel: "Peak audit & revocation events/s",
    },
    clarifyQuestions: [
      {
        id: "auth-storage",
        prompt: "Where should the session token be stored in the browser?",
        options: [
          { id: "httponly-cookie", label: "Server-issued HttpOnly, Secure, SameSite cookie (never localStorage)", recommended: true },
          { id: "local-storage", label: "localStorage so any JavaScript snippet can read it" },
        ],
      },
      {
        id: "auth-revoke",
        prompt: "What must happen to existing sessions when a user changes their password?",
        options: [
          { id: "revoke-old", label: "Revoke all older server-side sessions immediately while keeping the active session valid", recommended: true },
          { id: "keep-old", label: "Leave old tokens valid until their expiry date" },
        ],
      },
      {
        id: "auth-hash",
        prompt: "How should user passwords be stored?",
        options: [
          { id: "salted-hash", label: "Salted slow password hash (bcrypt / Argon2) verified server-side", recommended: true },
          { id: "plain-sha", label: "Unsalted SHA-256 hash" },
        ],
      },
    ],
    doubleAttemptQuestion: {
      prompt: "What should happen if two registration requests arrive concurrently for the same email address?",
      options: [
        { id: "unique-email", label: "Enforce a case-insensitive UNIQUE index on email and return 409 Conflict to the second request", recommended: true },
        { id: "two-users", label: "Create two accounts with the same email" },
      ],
    },
    defaultApiContracts: {
      initiate: {
        method: "POST",
        path: "/api/auth/login",
        request: '{ "email": "ada@example.com", "password": "***" }',
        response: '200 Set-Cookie: ss_session=...; HttpOnly; SameSite=Lax; Body: { "user": { "id": "..." } }',
      },
      status: {
        method: "GET",
        path: "/api/auth/me",
        request: "Cookie: ss_session=<jwt>",
        response: '200 { "user": { "id": "...", "email": "ada@example.com" } }',
      },
      webhook: {
        method: "POST",
        path: "/api/auth/password",
        request: '{ "currentPassword": "***", "newPassword": "***" }',
        response: '200 { "ok": true, "revokedSessions": 2 }',
      },
    },
    defaultStates: ["active", "rotated", "revoked", "expired"],
    defaultTransitions: [
      "active → revoked (on sign-out or password change)",
      "active → expired (after TTL)",
    ],
    alertOptions: [
      { id: "login-fail", label: "Spike in failed login attempts (brute-force)", metric: "auth_login_401_rate", critical: true },
      { id: "revoked-hit", label: "Revoked session reuse attempts", metric: "auth_revoked_token_rejected", critical: true },
      { id: "db-latency", label: "Session lookup DB p95 > 50 ms", metric: "auth_session_db_p95_ms", critical: true },
      { id: "font-load", label: "Web font cache misses", metric: "font_cache_miss", critical: false },
    ],
    chapters: [
      {
        number: 1,
        shortTitle: "Clarify",
        title: "Clarify the Problem",
        taskSummary: "Clarify cookie storage, password hashing, and session revocation boundaries.",
        definitions: [{ term: "HttpOnly Cookie", meaning: "A cookie inaccessible to document.cookie, protecting sessions against XSS token theft." }],
        hints: ["Never store JWTs in localStorage; always track session revocation server-side."],
        workedExample: "HttpOnly cookie + bcrypt/Argon2 + server-side sessions table.",
        advancedFollowUp: "How does SameSite=Lax + Origin checking defend against CSRF on state-changing routes?",
        referenceSummary: "HttpOnly cookies, slow salted hashes, and immediate server-side revocation on password change.",
      },
      {
        number: 2,
        shortTitle: "Estimate",
        title: "Estimate the Workload",
        taskSummary: "Estimate normal auth req/s, morning login peak, and audit/revocation event rate.",
        definitions: [{ term: "Hash Cost", meaning: "CPU time spent in bcrypt/Argon2 deliberately slowing brute-force attacks." }],
        hints: ["36,000 / 3,600 = 10 req/s normal; 10 × 3 = 30 req/s peak; 30 × 1.1 = 33 events/s."],
        workedExample: "Normal = 10 req/s, Peak = 30 req/s, Audit/revocation = 33 events/s.",
        advancedFollowUp: "Why should session verification hit an indexed session lookup instead of re-running bcrypt?",
        referenceSummary: "10 req/s normal, 30 req/s peak, 33 audit events/s.",
      },
      {
        number: 3,
        shortTitle: "API & Data",
        title: "Design the API and Data",
        taskSummary: "Define login, session check, and password-change contracts plus concurrent signup protection.",
        definitions: [{ term: "jti Claim", meaning: "Unique JWT ID mapped to a row in user_sessions for instant revocation." }],
        hints: ["Use UNIQUE(LOWER(email)) on users and store jti + revoked_at in user_sessions."],
        workedExample: "POST /api/auth/login sets HttpOnly cookie; POST /api/auth/password revokes older jti rows.",
        advancedFollowUp: "Should you return different error messages for unknown email vs wrong password?",
        referenceSummary: "Unique normalized email + server-tracked jti session rows.",
      },
      {
        number: 4,
        shortTitle: "Happy Path",
        title: "Draw the Happy Path",
        taskSummary: "Add Auth Service, Auth DB, and Protected API and wire login and session verification.",
        definitions: [{ term: "Session Verification", meaning: "Checking JWT signature AND confirming the session row is not revoked." }],
        hints: ["Add Auth Service, Auth DB, and Protected API and play both traces."],
        workedExample: "Web App → Auth Service → Auth DB (verify hash & create session) → Protected API.",
        advancedFollowUp: "How would you share session verification across multiple backend services?",
        referenceSummary: "Auth Service owns Auth DB and issues HttpOnly session cookies verified on protected routes.",
      },
      {
        number: 5,
        shortTitle: "Failures",
        title: "Handle Async Work and Failures",
        taskSummary: "Predict what breaks under credential stuffing, duplicate requests, and audit sink outages, then harden the design.",
        definitions: [{ term: "Revocation Check", meaning: "Ensuring a stolen or signed-out token is rejected immediately." }],
        hints: ["Add Idempotency/Revocation Store + Audit Queue + Worker (or Reconciliation) and run the simulation."],
        workedExample: "Revocation Store + Async Audit Queue prevents token reuse and never blocks logins.",
        advancedFollowUp: "How do you avoid leaking timing differences during login rate limiting?",
        referenceSummary: "Immediate revocation store + async audit pipeline protects security without slowing logins.",
      },
      {
        number: 6,
        shortTitle: "Operate",
        title: "Operate and Defend the Design",
        taskSummary: "Select security alerts, define incident response, and export your Auth Design Package.",
        definitions: [{ term: "Credential Stuffing", meaning: "Automated login attempts using leaked password lists from other breaches." }],
        hints: ["Monitor 401 login spikes, revoked-token reuse, and session DB latency."],
        workedExample: "Alert on 401 spikes and revoked token hits; verify recovery by confirming zero revoked sessions succeed.",
        advancedFollowUp: "How would you rotate AUTH_JWT_SECRET with zero downtime using kid (Key ID) headers?",
        referenceSummary: "Security telemetry + instant revocation verified.",
      },
    ],
    boundaries: [
      { id: "jb-a-edge", label: "Browser & User", x: 16, y: 20, width: 170, height: 320, tone: "neutral" },
      { id: "jb-a-core", label: "Auth Service Boundary", x: 204, y: 20, width: 396, height: 320, tone: "cobalt" },
      { id: "jb-a-down", label: "Protected & External", x: 618, y: 20, width: 184, height: 320, tone: "teal" },
    ],
    starterNodes: [
      { id: "customer", label: "User", role: "ACTOR", kind: "user", owner: "End User", x: 30, y: 56, width: 140, height: 64, locked: true },
      { id: "customer-app", label: "Web Browser", role: "HTTPONLY COOKIE", kind: "client", owner: "Client App", x: 30, y: 164, width: 140, height: 68, locked: true },
      { id: "psp", label: "Email / Audit", role: "EXTERNAL SINK", kind: "external", owner: "Security Ops", external: true, x: 634, y: 56, width: 152, height: 70, locked: true },
    ],
    starterEdges: [
      { id: "ja-1", from: "customer", to: "customer-app", label: "Submit login", kind: "sync", flow: "checkout" },
    ],
    paletteComponents: [
      { id: "payment-svc", label: "Auth Service", role: "AUTH API", kind: "api", owner: "Identity Team", chapterUnlocked: 4, description: "Verifies passwords, signs JWTs, sets HttpOnly cookies.", defaultX: 224, defaultY: 56 },
      { id: "payment-db", label: "Auth DB", role: "POSTGRES (OWNED)", kind: "database", owner: "Auth Service", chapterUnlocked: 4, description: "Stores users, password hashes, and user_sessions.", defaultX: 224, defaultY: 236 },
      { id: "order-svc", label: "Protected API", role: "APP BACKEND", kind: "service", owner: "Core App", chapterUnlocked: 4, description: "Serves protected boards after verifying session.", defaultX: 634, defaultY: 236 },
      { id: "webhook-queue", label: "Audit Queue", role: "ASYNC BUFFER", kind: "queue", owner: "Identity Team", chapterUnlocked: 5, description: "Buffers security audit and email events.", defaultX: 422, defaultY: 56 },
      { id: "webhook-worker", label: "Audit Worker", role: "ASYNC WORKER", kind: "worker", owner: "Identity Team", chapterUnlocked: 5, description: "Delivers audit logs with retries.", defaultX: 422, defaultY: 150 },
      { id: "idemp-store", label: "Revocation Store", role: "SESSION GUARD", kind: "idempotency", owner: "Identity Team", chapterUnlocked: 5, description: "Tracks revoked session jtis for instant rejection.", defaultX: 224, defaultY: 148 },
      { id: "reconciler", label: "Session Sweeper", role: "CLEANUP JOB", kind: "reconciler", owner: "Identity Team", chapterUnlocked: 5, description: "Reconciles expired and orphaned sessions.", defaultX: 422, defaultY: 244 },
    ],
  },
];

export function getPracticeJourney(id: string): JourneyDefinition | undefined {
  return PRACTICE_JOURNEYS.find((j) => j.id === (id as JourneyId));
}
