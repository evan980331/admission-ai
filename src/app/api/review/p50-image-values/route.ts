import { requireRouteAccess } from "@/server/auth/admin-auth";
import { previewImageValues } from "../../../../server/review/p50";

/** Read-only preview of a report-code image row (for mapping-amend summaries). */
export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/p50-image-values", "GET");
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams;
    const school = q.get("school") ?? "";
    const code = q.get("code") ?? "";
    const v = previewImageValues(school, code);
    if (!v) return Response.json({ found: false as const, school, code });
    return Response.json({ found: true as const, school, code, ...v });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
