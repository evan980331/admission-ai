import {
  clearAdminSessionCookie, clearLoginFailures, createAdminSession,
  loginThrottled, recordLoginFailure,
} from "@/server/auth/admin-auth";
import { auditBestEffort } from "@/server/auth/audit-log";
import { checkLoginRateLimit, clientKey, rateLimitedResponse } from "@/server/auth/rate-limit";

/**
 * POST /api/admin/session { token } — exchange the env admin token for an
 * HttpOnly SameSite=Strict session cookie (see src/server/auth/admin-auth.ts).
 * DELETE /api/admin/session — clear the cookie.
 * Classified "auth-endpoint" in route-guard: reachable anonymously, but the
 * token itself is verified here; failures are throttled and return 401.
 */
export async function POST(req: Request): Promise<Response> {
  const throttleKey = clientKey(req); // x-forwarded-for only if ADMISSION_TRUST_PROXY=1
  const rl = checkLoginRateLimit(req);
  if (!rl.allowed) {
    auditBestEffort("auth.session.throttled", { path: "/api/admin/session", method: "POST", role: "anonymous", via: "none", status: 429, clientKey: throttleKey });
    return rateLimitedResponse(rl);
  }
  if (loginThrottled(throttleKey)) {
    auditBestEffort("auth.session.throttled", { path: "/api/admin/session", method: "POST", role: "anonymous", via: "none", status: 429, clientKey: throttleKey });
    return Response.json(
      { ok: false, error: "登入失敗次數過多，請稍後再試" },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { ok: false, error: "invalid JSON body" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const token = (body as { token?: unknown } | null)?.token;
  const result = createAdminSession(token);
  if (!result.ok) {
    if (result.status === 401) recordLoginFailure(throttleKey);
    auditBestEffort("auth.session.failure", { path: "/api/admin/session", method: "POST", role: "anonymous", via: "none", status: result.status, clientKey: throttleKey });
    return Response.json(
      { ok: false, error: result.error },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  clearLoginFailures(throttleKey);
  auditBestEffort("auth.session.success", { path: "/api/admin/session", method: "POST", role: "admin", via: "cookie", status: 200, clientKey: throttleKey });
  return Response.json(
    { ok: true, role: "admin" },
    { headers: { "Cache-Control": "no-store", "Set-Cookie": result.setCookie } },
  );
}

export async function DELETE(): Promise<Response> {
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store", "Set-Cookie": clearAdminSessionCookie() } },
  );
}

export const dynamic = "force-dynamic";
