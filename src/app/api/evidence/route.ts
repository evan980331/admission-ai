import { handleCompute } from "@/server/analysis/http";
import { evidenceService } from "@/server/analysis/services";
import { loadEvidenceRequirements } from "@/server/analysis/db-adapters";

/**
 * POST /api/evidence — 學習歷程證據整理（不評分）.
 * Body: { artifacts: [{id?, title, type, tags, date, description}],
 *         requirements?: [{name, requirementText, weightText}]
 *         | year + departmentCode + programType (DB lookup) }
 * Maps existing artifacts to published 審查資料項目; score is structurally
 * null and review outcomes are never predicted. Nothing persisted.
 */
export async function POST(req: Request): Promise<Response> {
  return handleCompute(req, "/api/evidence", (body) =>
    evidenceService(body, { loadRequirements: loadEvidenceRequirements }));
}

export const dynamic = "force-dynamic";
