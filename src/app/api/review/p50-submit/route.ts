import { submitDecision, validateDecision, type P50Action } from "../../../../server/review/p50";

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const b = body as { key?: unknown; action?: unknown; value?: unknown; reason?: unknown; evidence?: unknown; imageSha?: unknown };
  const err = validateDecision({ key: b.key, action: b.action, value: b.value, reason: b.reason });
  if (err) return Response.json({ error: err.slice(0, 300) }, { status: 400 });
  try {
    const rec = submitDecision({
      key: b.key as string,
      action: b.action as P50Action,
      value: typeof b.value === "string" ? b.value : b.value === null ? null : undefined,
      reason: typeof b.reason === "string" ? b.reason : undefined,
      evidence: Array.isArray(b.evidence) ? b.evidence.filter((x): x is string => typeof x === "string") : undefined,
      imageSha: typeof b.imageSha === "string" ? b.imageSha : undefined,
    });
    return Response.json({ record: rec });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: message.slice(0, 300) }, { status: 400 });
  }
}
