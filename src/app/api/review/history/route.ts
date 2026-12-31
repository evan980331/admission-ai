import { requireRouteAccess } from "@/server/auth/admin-auth";
import { loadRecords } from "../../../../server/review/store";

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/history", "GET");
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams;
    const code = q.get("code") ?? "";
    const report = q.get("report") ?? "";
    const occ = q.get("occ") ?? "";
    if (!code) return Response.json({ error: "code required" }, { status: 400 });
    const records = loadRecords();
    const out = Object.entries(records)
      .filter(([k]) => {
        if (report && occ !== "") return k.startsWith(`${report}:${code}#${occ}:`);
        if (report) return k.startsWith(`${report}:${code}#`) || k.startsWith(`${report}:${code}:`);
        return k === code || k.startsWith(`${code}:`) || k.includes(`:${code}#`) || k.includes(`:${code}:`);
      })
      .map(([, v]) => v);
    return Response.json({ records: out });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
