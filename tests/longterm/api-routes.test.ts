/**
 * Route-level tests (no DB): essay compute, admin session exchange, and the
 * guard actually wired into existing review/ocr-review write endpoints.
 * Authorized-but-invalid bodies are used so no write ever succeeds here.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as essayPost } from "@/app/api/essay-check/route";
import { DELETE as sessionDelete, POST as sessionPost } from "@/app/api/admin/session/route";
import { POST as reviewSubmit } from "@/app/api/review/submit/route";
import { POST as p50Submit } from "@/app/api/review/p50-submit/route";
import { POST as ocrSubmit } from "@/app/api/ocr-review/submit/route";
import { clearLoginFailures } from "@/server/auth/admin-auth";

const ADMIN = "test-admin-token-0123456789abcdef";
const USER = "test-user-token-0123456789abcdef";

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  process.env.ADMISSION_ADMIN_TOKEN = ADMIN;
  process.env.ADMISSION_USER_TOKEN = USER;
  clearLoginFailures();
});
afterEach(() => {
  delete process.env.ADMISSION_ADMIN_TOKEN;
  delete process.env.ADMISSION_USER_TOKEN;
});

describe("POST /api/essay-check (compute, anonymous)", () => {
  it("returns structure report with score null and no-store", async () => {
    const res = await essayPost(post("/api/essay-check", { text: "申請貴系的動機是專題課程。" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const j = await res.json();
    expect(j.kind).toBe("essay-structure-check-no-rewrite");
    expect(j.score).toBeNull();
  });
  it("invalid body -> 400 without echoing input", async () => {
    const res = await essayPost(post("/api/essay-check", { text: 42 }));
    expect(res.status).toBe(400);
  });
});

describe("POST/DELETE /api/admin/session", () => {
  it("correct token -> cookie; wrong -> 401; delete clears", async () => {
    const ok = await sessionPost(post("/api/admin/session", { token: ADMIN }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toContain("HttpOnly");
    const bad = await sessionPost(post("/api/admin/session", { token: "wrong-token-0123456789" }));
    expect(bad.status).toBe(401);
    const del = await sessionDelete();
    expect(del.headers.get("set-cookie")).toContain("Max-Age=0");
  });
  it("unconfigured token -> 503 fail-closed", async () => {
    delete process.env.ADMISSION_ADMIN_TOKEN;
    const res = await sessionPost(post("/api/admin/session", { token: ADMIN }));
    expect(res.status).toBe(503);
  });
});

describe("guard wired into existing write endpoints", () => {
  const cases: Array<[string, (r: Request) => Promise<Response>]> = [
    ["/api/review/submit", reviewSubmit],
    ["/api/review/p50-submit", p50Submit],
    ["/api/ocr-review/submit", ocrSubmit],
  ];
  it("anonymous -> 401, user -> 403 before any body handling", async () => {
    for (const [path, handler] of cases) {
      expect((await handler(post(path, {}))).status, path).toBe(401);
      expect((await handler(post(path, {}, { Authorization: `Bearer ${USER}` }))).status, path).toBe(403);
    }
  });
  it("admin passes the guard (invalid body then yields 400, no write)", async () => {
    for (const [path, handler] of cases) {
      const res = await handler(post(path, {}, { Authorization: `Bearer ${ADMIN}` }));
      expect(res.status, path).toBe(400);
    }
  });
  it("fail-closed when env token unset: admin bearer still 401", async () => {
    delete process.env.ADMISSION_ADMIN_TOKEN;
    const res = await reviewSubmit(post("/api/review/submit", {}, { Authorization: `Bearer ${ADMIN}` }));
    expect(res.status).toBe(401);
  });
});
