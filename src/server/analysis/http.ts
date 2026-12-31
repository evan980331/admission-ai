/**
 * Shared HTTP shell for analysis compute routes: route-guard classification,
 * JSON body parsing with a size cap, no-store responses, and error mapping
 * that never leaks internals or echoes request content (inputs contain
 * personal scores / portfolio material / essay text; they are not logged
 * and not persisted).
 */
import { requireRouteAccess } from "@/server/auth/admin-auth";
import { checkComputeRateLimit, rateLimitedResponse } from "@/server/auth/rate-limit";
import { ValidationError } from "./validation";
import type { ServiceResult } from "./services";

const MAX_BODY_BYTES = 256 * 1024;

export async function handleCompute<T>(
  req: Request,
  path: string,
  run: (body: unknown) => Promise<ServiceResult<T>> | ServiceResult<T>,
): Promise<Response> {
  const denied = requireRouteAccess(req, path, "POST");
  if (denied) return denied;
  const rl = checkComputeRateLimit(req);
  if (!rl.allowed) return rateLimitedResponse(rl);
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return Response.json(
      { ok: false, error: "請求內容過大" },
      { status: 413, headers: { "Cache-Control": "no-store" } },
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
  try {
    const result = await run(body);
    return Response.json(result.body, {
      status: result.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return Response.json(
        { ok: false, error: err.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    const message = err instanceof Error ? err.message : "";
    const isDb = message === "database_unavailable" || /relation|column|connect|timeout/i.test(message);
    return Response.json(
      { ok: false, error: isDb ? "database_unavailable" : "internal_error" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
