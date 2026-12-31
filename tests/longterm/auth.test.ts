import { describe, expect, it, beforeEach } from "vitest";
import {
  clearLoginFailures, createAdminSession, loginThrottled,
  recordLoginFailure, requireRouteAccess, resolveAuth,
} from "@/server/auth/admin-auth";
import { guard } from "@/server/auth/route-guard";

const ADMIN = "test-admin-token-0123456789abcdef";
const USER = "test-user-token-0123456789abcdef";
const ENV = { ADMISSION_ADMIN_TOKEN: ADMIN, ADMISSION_USER_TOKEN: USER, NODE_ENV: "test" };

function req(path: string, init: RequestInit = {}): Request {
  return new Request(`http://localhost${path}`, init);
}
function bearer(token: string): RequestInit {
  return { headers: { Authorization: `Bearer ${token}` } };
}

describe("route classification for new endpoints", () => {
  it("compute endpoints are anonymous-allowed but classified", () => {
    for (const p of ["/api/placement", "/api/suitability", "/api/evidence", "/api/essay-check"]) {
      expect(guard(p, "POST", "anonymous")).toEqual({ allow: true, routeClass: "compute" });
    }
  });
  it("admin session is auth-endpoint; unknown routes fail closed", () => {
    expect(guard("/api/admin/session", "POST", "anonymous").allow).toBe(true);
    const unknown = guard("/api/brand-new-write", "POST", "admin");
    expect(unknown.allow).toBe(false);
    if (!unknown.allow) expect(unknown.status).toBe(404);
  });
  it("review-requirements stays public-read (not swallowed by /api/review/*)", () => {
    expect(guard("/api/review-requirements", "GET", "anonymous"))
      .toEqual({ allow: true, routeClass: "public-read" });
  });
});

describe("requireRouteAccess on admin write endpoints", () => {
  const writes: Array<[string, string]> = [
    ["/api/review/submit", "POST"],
    ["/api/review/p50-submit", "POST"],
    ["/api/ocr-review/submit", "POST"],
    ["/api/review/queue", "GET"],
    ["/api/ocr-review/image", "GET"],
  ];
  it("anonymous -> 401, user -> 403, admin -> allowed", () => {
    for (const [path, method] of writes) {
      expect(requireRouteAccess(req(path), path, method, ENV)?.status, path).toBe(401);
      expect(requireRouteAccess(req(path, bearer(USER)), path, method, ENV)?.status, path).toBe(403);
      expect(requireRouteAccess(req(path, bearer(ADMIN)), path, method, ENV), path).toBeNull();
    }
  });
  it("wrong token -> 401", () => {
    expect(requireRouteAccess(req("/api/review/submit", bearer("wrong-token-0123456789")),
      "/api/review/submit", "POST", ENV)?.status).toBe(401);
  });
  it("fail-closed when token unset or too short: even the 'right' guess is denied", () => {
    for (const env of [{}, { ADMISSION_ADMIN_TOKEN: "short" }]) {
      expect(requireRouteAccess(req("/api/review/submit", bearer(ADMIN)),
        "/api/review/submit", "POST", env)?.status).toBe(401);
      expect(resolveAuth(req("/api/review/submit", bearer(ADMIN)), env).role).toBe("anonymous");
    }
  });
  it("public-read and compute pass anonymously", () => {
    expect(requireRouteAccess(req("/api/schools"), "/api/schools", "GET", {})).toBeNull();
    expect(requireRouteAccess(req("/api/placement"), "/api/placement", "POST", {})).toBeNull();
  });
});

describe("admin session cookie", () => {
  it("exchanges token for HttpOnly SameSite=Strict cookie without the raw token", () => {
    const r = createAdminSession(ADMIN, ENV, 1_700_000_000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.setCookie).toContain("HttpOnly");
    expect(r.setCookie).toContain("SameSite=Strict");
    expect(r.setCookie).not.toContain(ADMIN);
  });
  it("wrong token -> 401; unconfigured -> 503", () => {
    expect(createAdminSession("nope-nope-nope-nope", ENV)).toMatchObject({ ok: false, status: 401 });
    expect(createAdminSession(ADMIN, {})).toMatchObject({ ok: false, status: 503 });
    expect(createAdminSession(undefined, ENV)).toMatchObject({ ok: false, status: 401 });
  });
  it("cookie authenticates GET; writes also need the CSRF header", () => {
    const r = createAdminSession(ADMIN, ENV);
    if (!r.ok) throw new Error("session failed");
    const cookie = r.setCookie.split(";")[0];
    const get = req("/api/review/queue", { headers: { Cookie: cookie } });
    expect(resolveAuth(get, ENV)).toEqual({ role: "admin", via: "cookie" });
    expect(requireRouteAccess(get, "/api/review/queue", "GET", ENV)).toBeNull();

    const postNoHeader = req("/api/review/submit", { method: "POST", headers: { Cookie: cookie } });
    expect(requireRouteAccess(postNoHeader, "/api/review/submit", "POST", ENV)?.status).toBe(403);
    const postHeader = req("/api/review/submit", {
      method: "POST",
      headers: { Cookie: cookie, "x-admission-admin": "1" },
    });
    expect(requireRouteAccess(postHeader, "/api/review/submit", "POST", ENV)).toBeNull();
  });
  it("tampered or expired cookie is anonymous; token rotation invalidates", () => {
    const r = createAdminSession(ADMIN, ENV, 1_700_000_000);
    if (!r.ok) throw new Error("session failed");
    const cookie = r.setCookie.split(";")[0];
    const tampered = cookie.replace(/.$/, (c) => (c === "0" ? "1" : "0"));
    expect(resolveAuth(req("/x", { headers: { Cookie: tampered } }), ENV).role).toBe("anonymous");
    // expired relative to issue time + TTL
    expect(resolveAuth(req("/x", { headers: { Cookie: cookie } }), ENV, 1_700_000_000 + 9 * 3600).role)
      .toBe("anonymous");
    // rotated token
    expect(resolveAuth(req("/x", { headers: { Cookie: cookie } }),
      { ADMISSION_ADMIN_TOKEN: "rotated-token-0123456789abcdef" }).role).toBe("anonymous");
  });
});

describe("login throttling", () => {
  beforeEach(() => clearLoginFailures());
  it("throttles after 10 failures within the window", () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 10; i++) recordLoginFailure("1.2.3.4", t0 + i);
    expect(loginThrottled("1.2.3.4", t0 + 100)).toBe(true);
    expect(loginThrottled("5.6.7.8", t0 + 100)).toBe(false);
    expect(loginThrottled("1.2.3.4", t0 + 11 * 60 * 1000)).toBe(false);
  });
});
