import { requireRouteAccess } from "@/server/auth/admin-auth";
import { buildQueue } from "../../../../server/review/store";

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/queue", "GET");
  if (denied) return denied;
  try {
    const report = new URL(req.url).searchParams.get("report") ?? undefined;
    const items = buildQueue(report);
    const counts: Record<string, number> = {};
    for (const i of items) counts[i.status] = (counts[i.status] ?? 0) + 1;
    return Response.json({ items, counts });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
