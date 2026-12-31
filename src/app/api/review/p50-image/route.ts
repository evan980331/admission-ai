import { requireRouteAccess } from "@/server/auth/admin-auth";
import fs from "node:fs";
import path from "node:path";

const STRIP_DIRS = ["strips", "strips-002", "strips-002x"] as const;

/** GET /api/review/p50-image?strip=<dir>/<file>.png — serves P5.0 evidence strips only.
 *  dir must be a whitelisted strips dir; file must match [A-Za-z0-9_-].png.
 *  Anything else (incl. "..") -> 404. Never touches the field-review store.
 */
function resolveStrip(rel: string): string | null {
  const m = /^([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+\.png)$/.exec(rel);
  if (!m || !(STRIP_DIRS as readonly string[]).includes(m[1]!)) return null;
  const abs = path.join(process.cwd(), "data", "research", "p5r", m[1]!, m[2]!);
  if (!abs.startsWith(path.join(process.cwd(), "data", "research", "p5r") + path.sep)) return null;
  if (!fs.existsSync(abs)) return null;
  return abs;
}

export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/p50-image", "GET");
  if (denied) return denied;
  try {
    const rel = new URL(req.url).searchParams.get("strip") ?? "";
    const abs = resolveStrip(rel);
    if (!abs) return Response.json({ error: "unknown or forbidden strip (p5r strips only)" }, { status: 404 });
    const buf = fs.readFileSync(abs);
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
