import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { checkRateLimit, clearRateLimits, clientKey } from "@/server/auth/rate-limit";
import { audit, setAuditSink, type AuditEvent } from "@/server/auth/audit-log";
import { createAdminSession, requireRouteAccess, resolveAuth } from "@/server/auth/admin-auth";

const ADMIN = "test-admin-token-0123456789abcdef";
const ENV = { ADMISSION_ADMIN_TOKEN: ADMIN };
function req(path: string, init: RequestInit = {}): Request {
  return new Request(`http://localhost${path}`, init);
}

describe("rate limit", () => {
  beforeEach(() => clearRateLimits());
  it("allows up to limit then 429-decision with retry-after; window resets", () => {
    const t0 = 1_700_000_000_000;
    expect(checkRateLimit("compute", "k", 2, 60_000, t0).allowed).toBe(true);
    expect(checkRateLimit("compute", "k", 2, 60_000, t0 + 1).allowed).toBe(true);
    const d = checkRateLimit("compute", "k", 2, 60_000, t0 + 2);
    expect(d.allowed).toBe(false);
    expect(d.retryAfterSeconds).toBeGreaterThan(0);
    expect(checkRateLimit("compute", "other", 2, 60_000, t0 + 2).allowed).toBe(true);
    expect(checkRateLimit("compute", "k", 2, 60_000, t0 + 60_001).allowed).toBe(true);
  });
  it("x-forwarded-for ignored unless ADMISSION_TRUST_PROXY=1 (no bucket minting)", () => {
    const r = req("/x", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } });
    expect(clientKey(r, {})).toBe("direct");
    expect(clientKey(r, { ADMISSION_TRUST_PROXY: "1" })).toBe("1.2.3.4");
  });
});

describe("audit log", () => {
  const lines: string[] = []; const events: AuditEvent[] = [];
  beforeEach(() => { lines.length = 0; events.length = 0;
    setAuditSink((line, e) => { lines.push(line); events.push(e); }); });
  afterEach(() => setAuditSink(null));
  it("denial and admin-write events recorded; no token/body/raw IP in line", () => {
    expect(requireRouteAccess(req("/api/review/submit", { method: "POST" }),
      "/api/review/submit", "POST", ENV)?.status).toBe(401);
    expect(requireRouteAccess(req("/api/review/submit",
      { method: "POST", headers: { Authorization: `Bearer ${ADMIN}` } }),
      "/api/review/submit", "POST", ENV)).toBeNull();
    expect(events.map((e) => e.event)).toEqual(["auth.denied", "admin.write.allowed"]);
    expect(lines.join("\n")).not.toContain(ADMIN);
    expect(events[0].actorHash).toHaveLength(16);
  });
  it("admin write fails closed (503) when audit sink throws; GET unaffected", () => {
    setAuditSink(() => { throw new Error("sink down"); });
    const post = req("/api/review/submit", { method: "POST", headers: { Authorization: `Bearer ${ADMIN}` } });
    expect(requireRouteAccess(post, "/api/review/submit", "POST", ENV)?.status).toBe(503);
    const get = req("/api/review/queue", { headers: { Authorization: `Bearer ${ADMIN}` } });
    expect(requireRouteAccess(get, "/api/review/queue", "GET", ENV)).toBeNull();
    // denial still returns 401, not masked by sink failure
    expect(requireRouteAccess(req("/api/review/submit", { method: "POST" }),
      "/api/review/submit", "POST", ENV)?.status).toBe(401);
  });
  it("audit() emits structured JSON", () => {
    audit("auth.session.success", { path: "/api/admin/session", method: "post", role: "admin", via: "cookie", status: 200, clientKey: "direct" });
    const parsed = JSON.parse(lines[0]);
    expect(parsed.audit.event).toBe("auth.session.success");
    expect(parsed.audit.method).toBe("POST");
  });
});

describe("session v2 hardening", () => {
  it("cookie is v2 with iat; legacy/over-long/future-issued rejected", () => {
    const now = 1_700_000_000;
    const r = createAdminSession(ADMIN, ENV, now);
    if (!r.ok) throw new Error("session failed");
    const cookie = r.setCookie.split(";")[0];
    expect(cookie).toContain("=v2.");
    expect(resolveAuth(req("/x", { headers: { Cookie: cookie } }), ENV, now + 60).role).toBe("admin");
    // legacy v1 shape
    const legacy = `admission_admin=${now + 3600}.deadbeef`;
    expect(resolveAuth(req("/x", { headers: { Cookie: legacy } }), ENV, now).role).toBe("anonymous");
    // tamper exp to far future (signature also breaks; bounds checked first)
    const parts = cookie.split("=")[1].split(".");
    const forged = `admission_admin=v2.${now}.${now + 999 * 3600}.${parts[3]}`;
    expect(resolveAuth(req("/x", { headers: { Cookie: forged } }), ENV, now).role).toBe("anonymous");
    // issued in future
    const future = createAdminSession(ADMIN, ENV, now + 3600);
    if (!future.ok) throw new Error("session failed");
    const fc = future.setCookie.split(";")[0];
    expect(resolveAuth(req("/x", { headers: { Cookie: fc } }), ENV, now).role).toBe("anonymous");
  });
});
