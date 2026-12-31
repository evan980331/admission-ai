import { requireRouteAccess } from "@/server/auth/admin-auth";
import { buildP50Queue } from "../../../../server/review/p50";

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/p50-queue", "GET");
  if (denied) return denied;
  try {
    const q = buildP50Queue();
    return Response.json(q);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
