import type { NextRequest } from "next/server";

interface Bucket {
  timestamps: number[];
}

declare global {
  var __systemSketchRateLimits: Map<string, Bucket> | undefined;
}

function getStore(): Map<string, Bucket> {
  if (!globalThis.__systemSketchRateLimits) {
    globalThis.__systemSketchRateLimits = new Map();
  }
  return globalThis.__systemSketchRateLimits;
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function checkRateLimit(
  request: NextRequest,
  options: {
    scope: string;
    limit: number;
    windowMs: number;
  }
): { allowed: boolean; retryAfterSeconds: number } {
  const store = getStore();
  const now = Date.now();
  const cutoff = now - options.windowMs;
  const key = `${options.scope}:${getClientIp(request)}`;

  if (store.size > 5000) {
    for (const [k, b] of store.entries()) {
      if (b.timestamps.every((t) => t <= cutoff)) {
        store.delete(k);
      }
    }
  }

  const existing = store.get(key);
  const recent = existing
    ? existing.timestamps.filter((t) => t > cutoff)
    : [];

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + options.windowMs - now) / 1000)
    );
    store.set(key, { timestamps: recent });
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  store.set(key, { timestamps: recent });
  return { allowed: true, retryAfterSeconds: 0 };
}
