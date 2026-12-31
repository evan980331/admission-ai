/**
 * In-memory fixed-window rate limiting (longterm2 lane C).
 *
 * Scope/limits (do not over-claim): single process only — counters reset on
 * restart and do not span instances. This is a defence-in-depth layer for
 * compute + login endpoints; a public deployment still needs platform-level
 * rate limiting (see docs/longterm/auth-and-deploy.md). Keys are client
 * identifiers; raw IPs are never logged (audit log hashes them).
 *
 * Proxy trust: `x-forwarded-for` is honoured ONLY when
 * ADMISSION_TRUST_PROXY=1 (deployment sits behind a trusted proxy that sets
 * it). Otherwise all clients share the "direct" bucket — spoofed headers
 * cannot mint fresh buckets to bypass login throttling.
 */
export interface RateLimitEnv {
  ADMISSION_TRUST_PROXY?: string;
  ADMISSION_COMPUTE_RATE_PER_MIN?: string;
  ADMISSION_LOGIN_RATE_PER_MIN?: string;
}

export function clientKey(req: Request, env?: RateLimitEnv): string {
  const e = env ?? (process.env as RateLimitEnv);
  if (e.ADMISSION_TRUST_PROXY === "1") {
    const xff = req.headers.get("x-forwarded-for");
    if (xff) return xff.split(",")[0].trim() || "direct";
    const real = req.headers.get("x-real-ip");
    if (real) return real.trim();
  }
  return "direct";
}

interface Bucket { count: number; windowStartMs: number }
const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000; // memory bound; oldest evicted when exceeded

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  scope: string, key: string, limit: number, windowMs: number, nowMs = Date.now(),
): RateLimitDecision {
  const id = `${scope}:${key}`;
  let b = buckets.get(id);
  if (!b || nowMs - b.windowStartMs >= windowMs) {
    if (buckets.size >= MAX_BUCKETS && !buckets.has(id)) {
      // Evict oldest-inserted bucket to bound memory under key-spraying.
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
    b = { count: 0, windowStartMs: nowMs };
    buckets.set(id, b);
  }
  b.count += 1;
  const allowed = b.count <= limit;
  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - b.count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((b.windowStartMs + windowMs - nowMs) / 1000)),
  };
}

function envLimit(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= 100_000 ? n : fallback;
}

/** Compute endpoints (placement/suitability/evidence/essay-check/fit-check). */
export function checkComputeRateLimit(req: Request, env?: RateLimitEnv, nowMs = Date.now()): RateLimitDecision {
  const e = env ?? (process.env as RateLimitEnv);
  return checkRateLimit("compute", clientKey(req, e), envLimit(e.ADMISSION_COMPUTE_RATE_PER_MIN, 60), 60_000, nowMs);
}

/** Login attempts (in addition to failure throttling in admin-auth). */
export function checkLoginRateLimit(req: Request, env?: RateLimitEnv, nowMs = Date.now()): RateLimitDecision {
  const e = env ?? (process.env as RateLimitEnv);
  return checkRateLimit("login", clientKey(req, e), envLimit(e.ADMISSION_LOGIN_RATE_PER_MIN, 30), 60_000, nowMs);
}

export function rateLimitedResponse(d: RateLimitDecision): Response {
  return Response.json(
    { ok: false, error: "請求過於頻繁，請稍後再試" },
    { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(d.retryAfterSeconds) } },
  );
}

export function clearRateLimits(): void { buckets.clear(); }
