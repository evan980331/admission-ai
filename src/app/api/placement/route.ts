import { handleCompute } from "@/server/analysis/http";
import { placementService } from "@/server/analysis/services";
import { loadPlacementHistory } from "@/server/analysis/db-adapters";

/**
 * POST /api/placement — 落點分析（非機率）.
 * Body: { scores: {chinese|english|math_a|math_b|social|science: 0-15|null},
 *         departmentCode: "001012", blockCategory?, gender? }
 * Compares personal levels with 111-114 historical 篩選標準 year by year.
 * Response probability is structurally null; insufficient data returns
 * { placement: null, reason } with 200. Compute only, nothing persisted.
 */
export async function POST(req: Request): Promise<Response> {
  return handleCompute(req, "/api/placement", (body) =>
    placementService(body, { loadHistory: loadPlacementHistory }));
}

export const dynamic = "force-dynamic";
