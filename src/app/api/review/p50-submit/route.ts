import { requireRouteAccess } from "@/server/auth/admin-auth";
import { submitDecision, validateDecision, type P50Action, type P50MappingInput } from "../../../../server/review/p50";

function asMapping(v: unknown): P50MappingInput | undefined {
  if (v === null || v === undefined) return undefined;
  const m = v as Record<string, unknown>;
  if (typeof m.systemCode !== "string" || typeof m.oldReportCode !== "string" || typeof m.newReportCode !== "string") return undefined;
  return {
    systemCode: m.systemCode,
    oldReportCode: m.oldReportCode,
    newReportCode: m.newReportCode,
    reason: typeof m.reason === "string" ? m.reason : undefined,
  };
}

export async function POST(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/p50-submit", "POST");
  if (denied) return denied;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const b = body as { key?: unknown; action?: unknown; value?: unknown; reason?: unknown; evidence?: unknown; imageSha?: unknown; mapping?: unknown };
  const err = validateDecision({ key: b.key, action: b.action, value: b.value, reason: b.reason, mapping: b.mapping });
  if (err) return Response.json({ error: err.slice(0, 300) }, { status: 400 });
  try {
    const rec = submitDecision({
      key: b.key as string,
      action: b.action as P50Action,
      value: typeof b.value === "string" ? b.value : b.value === null ? null : undefined,
      reason: typeof b.reason === "string" ? b.reason : undefined,
      evidence: Array.isArray(b.evidence) ? b.evidence.filter((x): x is string => typeof x === "string") : undefined,
      imageSha: typeof b.imageSha === "string" ? b.imageSha : undefined,
      mapping: asMapping(b.mapping),
    });
    return Response.json({ record: rec });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: message.slice(0, 300) }, { status: 400 });
  }
}
