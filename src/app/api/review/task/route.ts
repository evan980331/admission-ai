import { requireRouteAccess } from "@/server/auth/admin-auth";
import { getTask } from "../../../../server/review/store";
import { auditFor, deriveAxes } from "../../../../server/review/audit";

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/task", "GET");
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams;
    const code = q.get("code") ?? "";
    const report = q.get("report") ?? "114-008";
    const occ = Number(q.get("occ") ?? 0);
    const t = getTask(report, code, Number.isInteger(occ) ? occ : -1);
    if (!t) return Response.json({ error: `unknown task: ${report}/${code}#${q.get("occ") ?? 0}` }, { status: 404 });
    const fields = t.entry.row.map((v: string | null, i: number) => {
      const rec = t.records[`${report}:${t.entry.code}#${t.entry.occ}:${i}`]
        ?? t.records[`${report}:${t.entry.code}:${i}`]
        ?? t.records[`${t.entry.code}:${i}`] ?? null;
      const field = `col${i}`;
      const audit = auditFor(report, t.entry.code, field);
      const axes = deriveAxes({
        report, code: t.entry.code, field, ocrRaw: v ?? null,
        recordStatus: rec?.status ?? null, hasHistory: (rec?.history.length ?? 0) > 0,
      });
      return {
        index: i,
        label: t.entry.labels[i] ?? field,
        raw: v,
        record: rec,
        audit: audit ?? { state: "unknown", rules: [], coverage: "unknown", basis: "audit CSV 無對應（未知≠通過）" },
        axes,
      };
    });
    const rg = t.regions[t.entry.code] ?? null;
    return Response.json({
      report,
      school: t.entry.school,
      year: "114",
      code: t.entry.code,
      occ: t.entry.occ,
      table: t.entry.table,
      coords: rg ? { ...rg, source: `P5-E review-${t.entry.school} region_hint (row strip, approximate)` } : null,
      fields,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
