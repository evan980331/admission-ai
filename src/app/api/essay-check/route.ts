import { handleCompute } from "@/server/analysis/http";
import { essayService } from "@/server/analysis/services";

/**
 * POST /api/essay-check — 申請文章結構檢查（不代寫、不評分）.
 * Body: { text, departmentName?, minChars?, maxChars? }
 * Structure findings only; no rewrite, no generated text, score null.
 * The essay text is processed in memory and never persisted or logged.
 */
export async function POST(req: Request): Promise<Response> {
  return handleCompute(req, "/api/essay-check", (body) => essayService(body));
}

export const dynamic = "force-dynamic";
