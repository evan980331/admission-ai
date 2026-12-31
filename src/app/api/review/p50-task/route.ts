import { requireRouteAccess } from "@/server/auth/admin-auth";
import { getP50Task } from "../../../../server/review/p50";

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/p50-task", "GET");
  if (denied) return denied;
  try {
    const key = new URL(req.url).searchParams.get("key") ?? "";
    const t = getP50Task(key);
    if ("error" in t) return Response.json(t, { status: 404 });
    return Response.json(t);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
