/**
 * Interim admin authentication (longterm lane A, stage 10).
 *
 * This is the guard-first step from docs/longterm/auth-and-deploy.md, NOT a
 * full identity system: a single shared admin token from the environment
 * (ADMISSION_ADMIN_TOKEN) protects /api/review/* and /api/ocr-review/*.
 * Long-term direction remains a mature IdP (Auth.js / hosted) with per-user
 * accounts; this module is the seam where that replaces token resolution
 * without touching route handlers (they only call requireRouteAccess).
 *
 * Fail-closed properties:
 * - ADMISSION_ADMIN_TOKEN unset or shorter than 16 chars => nobody is admin;
 *   admin endpoints return 401 for everyone (never silently open).
 * - Unclassified routes are denied by route-guard (404).
 * - Token comparison is constant-time (SHA-256 digest + timingSafeEqual).
 *
 * Browser flow: POST /api/admin/session { token } exchanges the token for an
 * HttpOnly, SameSite=Strict cookie (HMAC-signed expiry; the raw token is
 * never stored in the cookie, and rotating the token invalidates cookies).
 * Cookie-authenticated writes additionally require the custom header
 * `x-admission-admin: 1` (CSRF defence; see src/lib/admin-fetch.ts).
 * API clients may instead send `Authorization: Bearer <token>`.
 * Optional ADMISSION_USER_TOKEN identifies a non-admin "user" role so admin
 * endpoints answer 403 (authenticated, insufficient) instead of 401.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { guard, type Role } from "./route-guard";

export const ADMIN_COOKIE = "admission_admin";
export const CSRF_HEADER = "x-admission-admin";
const MIN_TOKEN_LEN = 16;
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface AuthEnv {
  ADMISSION_ADMIN_TOKEN?: string;
  ADMISSION_USER_TOKEN?: string;
  NODE_ENV?: string;
}

function envOf(env?: AuthEnv): AuthEnv {
  return env ?? (process.env as AuthEnv);
}

function usableToken(v: string | undefined): string | null {
  return typeof v === "string" && v.length >= MIN_TOKEN_LEN ? v : null;
}

function constantTimeEqual(a: string, b: string): boolean {
  const da = createHash("sha256").update(a).digest();
  const db = createHash("sha256").update(b).digest();
  return timingSafeEqual(da, db);
}

function signSession(adminToken: string, exp: number): string {
  return createHmac("sha256", adminToken).update(`admin-session:${exp}`).digest("hex");
}

function cookieValue(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return null;
}

function validSessionCookie(req: Request, adminToken: string, nowSeconds: number): boolean {
  const raw = cookieValue(req, ADMIN_COOKIE);
  if (!raw) return false;
  const dot = raw.indexOf(".");
  if (dot <= 0) return false;
  const exp = Number(raw.slice(0, dot));
  if (!Number.isInteger(exp) || exp <= nowSeconds) return false;
  return constantTimeEqual(raw.slice(dot + 1), signSession(adminToken, exp));
}

export interface ResolvedAuth {
  role: Role;
  via: "bearer" | "cookie" | "none";
}

export function resolveAuth(req: Request, env?: AuthEnv, nowSeconds = Math.floor(Date.now() / 1000)): ResolvedAuth {
  const e = envOf(env);
  const adminToken = usableToken(e.ADMISSION_ADMIN_TOKEN);
  const userToken = usableToken(e.ADMISSION_USER_TOKEN);
  const authz = req.headers.get("authorization") ?? "";
  const bearer = authz.startsWith("Bearer ") ? authz.slice("Bearer ".length).trim() : null;
  if (bearer) {
    if (adminToken && constantTimeEqual(bearer, adminToken)) return { role: "admin", via: "bearer" };
    if (userToken && constantTimeEqual(bearer, userToken)) return { role: "user", via: "bearer" };
    return { role: "anonymous", via: "none" };
  }
  if (adminToken && validSessionCookie(req, adminToken, nowSeconds)) {
    return { role: "admin", via: "cookie" };
  }
  return { role: "anonymous", via: "none" };
}

function deny(status: number, error: string): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (status === 401) headers["WWW-Authenticate"] = "Bearer";
  return Response.json({ ok: false, error }, { status, headers });
}

/**
 * Route-handler entry guard. Returns null when access is allowed, otherwise
 * the denial Response to return immediately (401/403/404, fail-closed).
 */
export function requireRouteAccess(
  req: Request,
  path: string,
  method: string,
  env?: AuthEnv,
): Response | null {
  const auth = resolveAuth(req, env);
  const decision = guard(path, method, auth.role);
  if (!decision.allow) return deny(decision.status, decision.reason);
  const m = method.toUpperCase();
  if (
    auth.via === "cookie" &&
    m !== "GET" && m !== "HEAD" &&
    (decision.routeClass === "admin" || decision.routeClass === "auth-write") &&
    req.headers.get(CSRF_HEADER) !== "1"
  ) {
    return deny(403, `cookie 認證的寫入請求須帶 ${CSRF_HEADER}: 1 header（CSRF 防護）`);
  }
  return null;
}

export type SessionResult =
  | { ok: true; setCookie: string }
  | { ok: false; status: 401 | 503; error: string };

/** Exchange the admin token for a signed HttpOnly session cookie. */
export function createAdminSession(
  presentedToken: unknown,
  env?: AuthEnv,
  nowSeconds = Math.floor(Date.now() / 1000),
): SessionResult {
  const e = envOf(env);
  const adminToken = usableToken(e.ADMISSION_ADMIN_TOKEN);
  if (!adminToken) {
    return { ok: false, status: 503, error: "auth_not_configured：ADMISSION_ADMIN_TOKEN 未設定或過短，管理端點維持 fail-closed" };
  }
  if (typeof presentedToken !== "string" || !constantTimeEqual(presentedToken, adminToken)) {
    return { ok: false, status: 401, error: "管理員 token 不正確" };
  }
  const exp = nowSeconds + SESSION_TTL_SECONDS;
  const value = `${exp}.${signSession(adminToken, exp)}`;
  const secure = e.NODE_ENV === "production" ? "; Secure" : "";
  return {
    ok: true,
    setCookie: `${ADMIN_COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`,
  };
}

export function clearAdminSessionCookie(env?: AuthEnv): string {
  const secure = envOf(env).NODE_ENV === "production" ? "; Secure" : "";
  return `${ADMIN_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

/**
 * Best-effort login throttling (in-memory; resets on restart and does not
 * span instances — a real deployment still needs platform rate limiting).
 */
const failures = new Map<string, { count: number; windowStart: number }>();
const MAX_FAILURES = 10;
const WINDOW_MS = 10 * 60 * 1000;

export function loginThrottled(key: string, nowMs = Date.now()): boolean {
  const rec = failures.get(key);
  if (!rec || nowMs - rec.windowStart > WINDOW_MS) return false;
  return rec.count >= MAX_FAILURES;
}

export function recordLoginFailure(key: string, nowMs = Date.now()): void {
  const rec = failures.get(key);
  if (!rec || nowMs - rec.windowStart > WINDOW_MS) {
    failures.set(key, { count: 1, windowStart: nowMs });
  } else {
    rec.count += 1;
  }
}

export function clearLoginFailures(key?: string): void {
  if (key === undefined) failures.clear();
  else failures.delete(key);
}
