import { requireRouteAccess } from "@/server/auth/admin-auth";
import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

/**
 * GET /api/ocr-review/image?path=<relative-or-absolute image path>
 *
 * Serves the original OCR source image so the human-review page can display
 * and zoom it. Research-only; never writes to formal admission tables.
 *
 * The `path` may be:
 *  - an absolute path (e.g. D:\落點\data\raw\official\111\apply-sieve\report\111_001.png)
 *  - a path relative to the workspace root (e.g. data/raw/official/111/...)
 *
 * Only files under the workspace data/raw tree are served.
 */
export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/ocr-review/image", "GET");
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const rawPath = searchParams.get("path") || "";
  if (!rawPath) {
    return NextResponse.json({ ok: false, error: "path is required" }, { status: 400 });
  }

  const candidate = path.isAbsolute(rawPath)
    ? rawPath
    : path.join(process.cwd(), rawPath);
  const resolved = path.resolve(candidate);

  // Guard: only serve images inside data/raw (prevent path traversal outside the repo).
  const rawRoot = path.resolve(process.cwd(), "data", "raw");
  const rel = path.relative(rawRoot, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return NextResponse.json({ ok: false, error: "image outside data/raw" }, { status: 403 });
  }

  try {
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      return NextResponse.json({ ok: false, error: "image not found" }, { status: 404 });
    }
    const ext = path.extname(resolved).toLowerCase();
    const type =
      ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : "application/octet-stream";
    const buf = fs.readFileSync(resolved);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=3600",
        "Content-Length": String(buf.length),
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "image read failed" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
