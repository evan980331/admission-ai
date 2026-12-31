import { requireRouteAccess } from "@/server/auth/admin-auth";
import fs from "node:fs";
import path from "node:path";

/** GET /api/review/blocks — serves the acquisition block list (read-only). */
export async function GET(req: Request): Promise<Response> {
  const denied = requireRouteAccess(req, "/api/review/blocks", "GET");
  if (denied) return denied;
  try {
    const md = fs.readFileSync(
      path.join(process.cwd(), "data", "research", "acquisition", "blocks.md"),
      "utf8",
    );
    return Response.json({
      research_only: true,
      policy: [
        "不使用 direct fetch、curl、wget 取得官方網站內容",
        "不更改 User-Agent；不使用代理或規避存取限制",
        "不把 dry-run 規劃結果當成實際取得",
        "不把瀏覽器重編碼圖片標記成已驗證原始位元組",
      ],
      universeTotal: "unknown",
      body: md,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 300) }, { status: 500 });
  }
}
