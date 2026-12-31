import {
  clearAdminSessionCookie, clearLoginFailures, createAdminSession,
  loginThrottled, recordLoginFailure,
} from "@/server/auth/admin-auth";

/**
 * POST /api/admin/session { token } — exchange the env admin token for an
 * HttpOnly SameSite=Strict session cookie (see src/server/auth/admin-auth.ts).
 * DELETE /api/admin/session — clear the cookie.
 * Classified "auth-endpoint" in route-guard: reachable anonymously, but the
 * token itself is verified here; failures are throttled and return 401.
 */
export async function POST(req: Request): Promise<Response> {
  const throttleKey = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (loginThrottled(throttleKey)) {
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
    return Response.json(
      { ok: false, error: result.error },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  clearLoginFailures(throttleKey);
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
