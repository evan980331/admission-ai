import { requireRouteAccess } from "@/server/auth/admin-auth";
import { reportQuality, deptQuality, fieldQuality } from "../../../../server/review/quality";

/**
 * GET /api/review/quality?report=114-008&code=008012&occ=0
 * Full recomputable quality summary (report / dept / field levels).
 * Universe total is always "unknown"; no overall coverage percent is reported.
 */
export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/quality", "GET");
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams;
    const report = q.get("report") ?? undefined;
    const code = q.get("code") ?? undefined;
    const occ = Number(q.get("occ") ?? 0);
    const reports = reportQuality();
    if (report && code) {
      return Response.json({
        universeTotal: reports.universeTotal,
        fields: fieldQuality(report, code, Number.isInteger(occ) ? occ : 0),
      });
    }
    if (report) {
      return Response.json({
        universeTotal: reports.universeTotal,
        report: reports.reports.find((r) => r.key === report) ?? null,
        depts: deptQuality(report),
      });
    }
    return Response.json(reports);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
