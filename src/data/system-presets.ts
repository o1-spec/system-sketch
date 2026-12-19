export type SimNodeKind =
  | "client"
  | "gateway"
  | "service"
  | "cache"
  | "queue"
  | "worker"
  | "database"
  | "external";

export interface SimNode {
  id: string;
  label: string;
  role: string;
  kind: SimNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  capacityRps: number;
  baseLatencyMs: number;
  canFail?: boolean;
}

export interface SimEdge {
  id: string;
  from: string;
  to: string;
  path: string;
  label: string;
  labelX: number;
  labelY: number;
  kind: "primary" | "cache-hit" | "cache-miss" | "async" | "response";
}

export interface SimPreset {
  id: "url-shortener" | "order-pipeline" | "payment-flow";
  name: string;
  tagline: string;
  defaultRps: number;
  maxRps: number;
  hasCacheControl?: boolean;
  hasWorkerControl?: boolean;
  defaultCacheHitPct: number;
  defaultWorkers: number;
  nodes: SimNode[];
  edges: SimEdge[];
  tip: string;
}

export const SYSTEM_PRESETS: SimPreset[] = [
  {
    id: "url-shortener",
    name: "URL Shortener + Cache",
    tagline: "Watch cache hits shield the database—or click Redis Cache to trigger a stampede.",
    defaultRps: 320,
    maxRps: 1000,
    hasCacheControl: true,
    defaultCacheHitPct: 82,
    defaultWorkers: 3,
    tip: "Try dragging Cache Hit Rate down or clicking Redis Cache to take it offline.",
    nodes: [
      {
        id: "clients",
        label: "Clients",
        role: "TRAFFIC",
        kind: "client",
        x: 34,
        y: 174,
        width: 136,
        height: 74,
        capacityRps: 2000,
        baseLatencyMs: 4,
        canFail: false,
      },
      {
        id: "gateway",
        label: "API Gateway",
        role: "EDGE",
        kind: "gateway",
        x: 224,
        y: 174,
        width: 146,
        height: 74,
        capacityRps: 1100,
        baseLatencyMs: 8,
        canFail: true,
      },
      {
        id: "link-svc",
        label: "Link Service",
        role: "SERVICE",
        kind: "service",
        x: 424,
        y: 174,
        width: 152,
        height: 74,
        capacityRps: 900,
        baseLatencyMs: 14,
        canFail: true,
      },
      {
        id: "redis",
        label: "Redis Cache",
        role: "MEMORY",
        kind: "cache",
        x: 654,
        y: 66,
        width: 164,
        height: 76,
        capacityRps: 1400,
        baseLatencyMs: 2,
        canFail: true,
      },
      {
        id: "primary-db",
        label: "Primary DB",
        role: "POSTGRES",
        kind: "database",
        x: 654,
        y: 288,
        width: 164,
        height: 76,
        capacityRps: 240,
        baseLatencyMs: 36,
        canFail: true,
      },
    ],
    edges: [
      {
        id: "e-c-gw",
        from: "clients",
        to: "gateway",
        path: "M 170 211 L 224 211",
        label: "GET /:code",
        labelX: 197,
        labelY: 196,
        kind: "primary",
      },
      {
        id: "e-gw-svc",
        from: "gateway",
        to: "link-svc",
        path: "M 370 211 L 424 211",
        label: "Route",
        labelX: 397,
        labelY: 196,
        kind: "primary",
      },
      {
        id: "e-svc-redis",
        from: "link-svc",
        to: "redis",
        path: "M 576 196 L 610 196 Q 618 196 618 188 L 618 112 Q 618 104 626 104 L 654 104",
        label: "Cache hit",
        labelX: 604,
        labelY: 84,
        kind: "cache-hit",
      },
      {
        id: "e-svc-db",
        from: "link-svc",
        to: "primary-db",
        path: "M 576 226 L 610 226 Q 618 226 618 234 L 618 318 Q 618 326 626 326 L 654 326",
        label: "Cache miss",
        labelX: 602,
        labelY: 348,
        kind: "cache-miss",
      },
    ],
  },
  {
    id: "order-pipeline",
    name: "Async Order Queue",
    tagline: "Absorb traffic spikes with a queue and scale workers to drain the backlog.",
    defaultRps: 280,
    maxRps: 900,
    hasWorkerControl: true,
    defaultCacheHitPct: 80,
    defaultWorkers: 3,
    tip: "Click Worker Pool to simulate a worker outage and watch the Event Queue buffer requests.",
    nodes: [
      {
        id: "checkout",
        label: "Checkout App",
        role: "CLIENT",
        kind: "client",
        x: 30,
        y: 174,
        width: 140,
        height: 74,
        capacityRps: 1500,
        baseLatencyMs: 5,
        canFail: false,
      },
      {
        id: "order-api",
        label: "Order API",
        role: "API",
        kind: "service",
        x: 214,
        y: 174,
        width: 140,
        height: 74,
        capacityRps: 850,
        baseLatencyMs: 12,
        canFail: true,
      },
      {
        id: "queue",
        label: "Event Queue",
        role: "BUFFER",
        kind: "queue",
        x: 398,
        y: 174,
        width: 146,
        height: 74,
        capacityRps: 1200,
        baseLatencyMs: 6,
        canFail: true,
      },
      {
        id: "workers",
        label: "Worker Pool",
        role: "WORKERS",
        kind: "worker",
        x: 590,
        y: 66,
        width: 156,
        height: 76,
        capacityRps: 140,
        baseLatencyMs: 28,
        canFail: true,
      },
      {
        id: "orders-db",
        label: "Orders DB",
        role: "POSTGRES",
        kind: "database",
        x: 684,
        y: 288,
        width: 146,
        height: 76,
        capacityRps: 600,
        baseLatencyMs: 18,
        canFail: true,
      },
      {
        id: "notify",
        label: "Email Service",
        role: "EXTERNAL",
        kind: "external",
        x: 494,
        y: 288,
        width: 152,
        height: 76,
        capacityRps: 500,
        baseLatencyMs: 42,
        canFail: true,
      },
    ],
    edges: [
      {
        id: "e-co-api",
        from: "checkout",
        to: "order-api",
        path: "M 170 211 L 214 211",
        label: "POST /order",
        labelX: 192,
        labelY: 196,
        kind: "primary",
      },
      {
        id: "e-api-q",
        from: "order-api",
        to: "queue",
        path: "M 354 211 L 398 211",
        label: "Enqueue",
        labelX: 376,
        labelY: 196,
        kind: "async",
      },
      {
        id: "e-q-w",
        from: "queue",
        to: "workers",
        path: "M 544 198 L 564 198 Q 572 198 572 190 L 572 112 Q 572 104 580 104 L 590 104",
        label: "Consume",
        labelX: 540,
        labelY: 100,
        kind: "async",
      },
      {
        id: "e-w-db",
        from: "workers",
        to: "orders-db",
        path: "M 746 104 L 757 104 Q 765 104 765 112 L 765 288",
        label: "Write",
        labelX: 794,
        labelY: 204,
        kind: "primary",
      },
      {
        id: "e-w-mail",
        from: "workers",
        to: "notify",
        path: "M 668 142 L 668 206 Q 668 214 660 214 L 580 214 Q 572 214 572 222 L 572 288",
        label: "Receipt",
        labelX: 620,
        labelY: 234,
        kind: "async",
      },
    ],
  },
  {
    id: "payment-flow",
    name: "Payment Checkout",
    tagline: "Trace synchronous checkout calls, ledger writes, and provider webhooks live.",
    defaultRps: 180,
    maxRps: 700,
    defaultCacheHitPct: 75,
    defaultWorkers: 3,
    tip: "Click Payment Provider to see how external outages affect checkout error rate.",
    nodes: [
      {
        id: "app",
        label: "Customer App",
        role: "CLIENT",
        kind: "client",
        x: 38,
        y: 174,
        width: 152,
        height: 74,
        capacityRps: 1200,
        baseLatencyMs: 6,
        canFail: false,
      },
      {
        id: "pay-svc",
        label: "Payment Service",
        role: "SERVICE",
        kind: "service",
        x: 320,
        y: 174,
        width: 168,
        height: 76,
        capacityRps: 600,
        baseLatencyMs: 18,
        canFail: true,
      },
      {
        id: "psp",
        label: "Payment Provider",
        role: "EXTERNAL PSP",
        kind: "external",
        x: 632,
        y: 64,
        width: 174,
        height: 76,
        capacityRps: 450,
        baseLatencyMs: 68,
        canFail: true,
      },
      {
        id: "pay-db",
        label: "Payment DB",
        role: "POSTGRES",
        kind: "database",
        x: 324,
        y: 318,
        width: 160,
        height: 74,
        capacityRps: 500,
        baseLatencyMs: 14,
        canFail: true,
      },
      {
        id: "ord-svc",
        label: "Order Service",
        role: "SERVICE",
        kind: "service",
        x: 636,
        y: 288,
        width: 166,
        height: 76,
        capacityRps: 650,
        baseLatencyMs: 15,
        canFail: true,
      },
    ],
    edges: [
      {
        id: "e-app-pay",
        from: "app",
        to: "pay-svc",
        path: "M 190 198 L 320 198",
        label: "POST /checkout",
        labelX: 255,
        labelY: 184,
        kind: "primary",
      },
      {
        id: "e-pay-app",
        from: "pay-svc",
        to: "app",
        path: "M 320 226 L 190 226",
        label: "checkout_url",
        labelX: 255,
        labelY: 246,
        kind: "response",
      },
      {
        id: "e-pay-db",
        from: "pay-svc",
        to: "pay-db",
        path: "M 404 250 L 404 318",
        label: "INSERT / UPDATE",
        labelX: 470,
        labelY: 286,
        kind: "primary",
      },
      {
        id: "e-pay-psp",
        from: "pay-svc",
        to: "psp",
        path: "M 488 196 L 544 196 Q 552 196 552 188 L 552 100 Q 552 92 560 92 L 632 92",
        label: "Create session",
        labelX: 560,
        labelY: 76,
        kind: "primary",
      },
      {
        id: "e-psp-pay",
        from: "psp",
        to: "pay-svc",
        path: "M 632 122 L 578 122 Q 570 122 570 130 L 570 206 Q 570 214 562 214 L 488 214",
        label: "Webhook",
        labelX: 604,
        labelY: 168,
        kind: "async",
      },
      {
        id: "e-pay-ord",
        from: "pay-svc",
        to: "ord-svc",
        path: "M 488 234 L 554 234 Q 562 234 562 242 L 562 318 Q 562 326 570 326 L 636 326",
        label: "Mark paid",
        labelX: 616,
        labelY: 274,
        kind: "async",
      },
    ],
  },
];
