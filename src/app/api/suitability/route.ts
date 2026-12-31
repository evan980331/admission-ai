import { handleCompute } from "@/server/analysis/http";
import { suitabilityService } from "@/server/analysis/services";
import { loadDepartmentProfiles } from "@/server/analysis/db-adapters";

/**
 * POST /api/suitability — 適合程度（非機率、非推薦）.
 * Body: { keywords: string[], excludeKeywords?, excludedRegions?,
 *         departmentCodes?, schoolCode?, limit? }
 * Keyword/synonym matching against department names with labelled match
 * types; coverage is null when no keywords are stated (never 0-filled).
 * Display ordering is not a recommendation. Compute only, nothing persisted.
 */
export async function POST(req: Request): Promise<Response> {
  return handleCompute(req, "/api/suitability", (body) =>
    suitabilityService(body, { loadDepartments: loadDepartmentProfiles }));
}

export const dynamic = "force-dynamic";
