import { requireRouteAccess } from "@/server/auth/admin-auth";
import fs from "node:fs";
import { imageEntry } from "../../../../server/review/store";

/** GET /api/review/image?report=114-008 — streams the original PNG byte-identical (no re-encode). */
export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/image", "GET");
  if (denied) return denied;
  try {
    const report = new URL(req.url).searchParams.get("report") ?? "114-008";
    const ent = imageEntry(report);
    if (!ent) return Response.json({ error: `No image for report: ${report}` }, { status: 404 });
    const buf = fs.readFileSync(ent.path);
    return new Response(buf, {
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(buf.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
