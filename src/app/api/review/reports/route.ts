import { requireRouteAccess } from "@/server/auth/admin-auth";
import { buildQueue, listReports, type QueueItem, type ReportInfo } from "../../../../server/review/store";

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/reports", "GET");
  if (denied) return denied;
  try {
    const reports = listReports().map((r: ReportInfo) => {
      const items: QueueItem[] = buildQueue(r.key);
      const counts: Record<string, number> = {};
      for (const i of items) counts[i.status] = (counts[i.status] ?? 0) + 1;
      const undetermined = items.filter((i) => i.status === "undetermined").length;
      return { ...r, loadedRows: items.length, counts, undetermined };
    });
    return Response.json({ reports });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
