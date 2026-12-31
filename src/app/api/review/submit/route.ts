import { requireRouteAccess } from "@/server/auth/admin-auth";
import { submit, validateSubmit, type Action } from "../../../../server/review/store";

export async function POST(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/submit", "POST");
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const b = body as { report?: unknown; code?: unknown; occ?: unknown; field?: unknown; action?: unknown; value?: unknown; reason?: unknown };
  const occRaw = typeof b.occ === "number" ? b.occ : 0;
  const input = {
    report: typeof b.report === "string" ? b.report : "114-008",
    code: typeof b.code === "string" ? b.code : "",
    occ: occRaw,
    field: typeof b.field === "number" ? b.field : -1,
    action: (typeof b.action === "string" ? b.action : "") as Action,
    value: typeof b.value === "string" ? b.value : b.value === null ? null : undefined,
    reason: typeof b.reason === "string" ? b.reason : undefined,
  };
  const err = validateSubmit(input);
  if (err) return Response.json({ error: err.slice(0, 300) }, { status: 400 });
  try {
    const rec = submit(input);
    return Response.json({ record: rec });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: message.slice(0, 300) }, { status: 400 });
  }
}
