/**
 * Analysis compute services (longterm lane A): placement / suitability /
 * evidence / essay-check as pure handlers with injected data providers, so
 * routes stay thin and tests need no database.
 *
 * Red lines (structural, not just copy):
 * - Each response carries its own `kind`; placement/suitability responses
 *   carry `probability: null`. Nothing here converts one concept into
 *   another (落點 != 機率 != 適合 != 推薦), and no accuracy is claimed —
 *   the probability gate (backtest-gate.ts) has not passed on current data.
 * - Insufficient data returns null + reason with HTTP 200; malformed input
 *   is a 400 ValidationError. Missing values are never filled with 0.
 * - Compute only: providers are SELECT-only, inputs are never persisted.
 */
import { analysePlacement, type PlacementResult } from "@/domain/placement/placement";
import type { HistoricalSieveStandard } from "@/domain/algorithm-ready/contracts";
import {
  assessSuitability, orderForDisplay,
  type DepartmentProfile, type SuitabilityResult,
} from "@/domain/suitability/assess";
import { organiseEvidence, type EvidenceReport, type ReviewRequirement } from "@/domain/portfolio-evidence/organise";
import { checkEssayStructure, type EssayResult } from "@/domain/essay/structure-check";
import {
  ValidationError, asRecord, deptCode, optInt, optString,
  parseArtifacts, parseRequirements, parseScores, reqString, stringArray,
} from "./validation";

export interface ServiceResult<T> {
  status: number;
  body: T;
}

// ---------------------------------------------------------------- placement
export interface PlacementDeps {
  loadHistory: (departmentCode: string) => Promise<HistoricalSieveStandard[]>;
}

export interface PlacementBody {
  ok: true;
  kind: "placement-non-probability";
  probability: null;
  data: PlacementResult;
  meta: {
    departmentCode: string;
    selection: { blockCategory: string | null; gender: string | null };
    availableSelections: Array<{ blockCategory: string; gender: string; years: number[] }>;
    warnings: string[];
  };
}

const OCR_BAN_WARNING =
  "OCR 分級解除（repairC+residual lane3，2026-12-31）：歷年篩選標準 chk/mul/tiebreak 已重驗可用（驗收殘餘 <5%）；sieve 格仍有 5,612 格未驗證（估計 60-100 格爛讀），本結果為 sieve 步驟描述性比對、非機率，不得作硬性篩選唯一依據。";
const IDENTITY_WARNING =
  "系碼跨年可能更名/重用（department_year_identity 對映未完整前），歷年比對以系碼為鍵，斷鏈年度可能比對到不同系所，請人工確認。";

export async function placementService(
  body: unknown,
  deps: PlacementDeps,
): Promise<ServiceResult<PlacementBody>> {
  const b = asRecord(body);
  const scores = parseScores(b.scores);
  const code = deptCode(b.departmentCode);
  const blockCategory = optString(b.blockCategory, "blockCategory", 32);
  const gender = optString(b.gender, "gender", 16);

  const history = await deps.loadHistory(code);
  const selections = new Map<string, { blockCategory: string; gender: string; years: number[] }>();
  for (const row of history) {
    const key = `${row.blockCategory}|${row.gender}`;
    const cur = selections.get(key) ?? { blockCategory: row.blockCategory, gender: row.gender, years: [] };
    if (!cur.years.includes(row.academicYear)) cur.years.push(row.academicYear);
    selections.set(key, cur);
  }
  const availableSelections = [...selections.values()]
    .map((s) => ({ ...s, years: s.years.sort((x, y) => x - y) }))
    .sort((a, c) => a.blockCategory.localeCompare(c.blockCategory) || a.gender.localeCompare(c.gender));

  const meta: PlacementBody["meta"] = {
    departmentCode: code,
    selection: { blockCategory, gender },
    availableSelections,
    warnings: [IDENTITY_WARNING, OCR_BAN_WARNING],
  };
  const wrap = (data: PlacementResult): ServiceResult<PlacementBody> => ({
    status: 200,
    body: { ok: true, kind: "placement-non-probability", probability: null, data, meta },
  });

  if (history.length === 0) {
    return wrap({ placement: null, reason: `資料不足：校系 ${code} 無歷年篩選標準資料（111-114 OCR）；不產出落點結論` });
  }
  // Ambiguity guard: several (block, gender) series exist and the caller did
  // not pick one — mixing series would silently compare unlike standards.
  if (availableSelections.length > 1 && blockCategory === null && gender === null) {
    const list = availableSelections.map((s) => `${s.blockCategory}/${s.gender}（${s.years.join(",")}）`).join("、");
    return wrap({
      placement: null,
      reason: `此校系有多組歷年標準（${list}），請以 blockCategory/gender 指定一組再比對；不混合不同組別標準`,
    });
  }
  const filtered = history.filter(
    (r) => (blockCategory === null || r.blockCategory === blockCategory)
      && (gender === null || r.gender === gender),
  );
  if (filtered.length === 0) {
    return wrap({ placement: null, reason: "資料不足：指定組別無歷年篩選標準資料；不產出落點結論" });
  }
  return wrap(analysePlacement(scores, filtered));
}

// -------------------------------------------------------------- suitability
export interface SuitabilityDeps {
  loadDepartments: (filter: {
    departmentCodes: string[]; schoolCode: string | null; year?: number | null;
  }) => Promise<{ profiles: DepartmentProfile[]; truncated: boolean }>;
}

export interface SuitabilityBody {
  ok: true;
  kind: "suitability-non-probability";
  probability: null;
  data: {
    results: SuitabilityResult[];
    totalAssessed: number;
    matchedCount: number;
    truncated: boolean;
  };
  warnings: string[];
}

export async function suitabilityService(
  body: unknown,
  deps: SuitabilityDeps,
): Promise<ServiceResult<SuitabilityBody>> {
  const b = asRecord(body);
  const keywords = stringArray(b.keywords, "keywords", 20, 50);
  const excludeKeywords = stringArray(b.excludeKeywords, "excludeKeywords", 20, 50);
  const excludedRegions = stringArray(b.excludedRegions, "excludedRegions", 10, 20);
  const departmentCodes = stringArray(b.departmentCodes, "departmentCodes", 200, 6)
    .map((c) => deptCode(c, "departmentCodes[]"));
  const schoolCodeRaw = optString(b.schoolCode, "schoolCode", 3);
  if (schoolCodeRaw !== null && !/^[0-9]{3}$/.test(schoolCodeRaw)) {
    throw new ValidationError("schoolCode 須為 3 碼數字");
  }
  const limit = optInt(b.limit, "limit", 1, 200) ?? 50;
  const year = optInt(b.year, "year", 100, 200);

  const { profiles, truncated } = await deps.loadDepartments({
    departmentCodes, schoolCode: schoolCodeRaw, year,
  });
  const assessed = profiles.map((p) =>
    assessSuitability({ keywords, excludeKeywords, excludedRegions }, p));
  const ordered = orderForDisplay(assessed);
  const warnings = [
    "適合程度為關鍵字/興趣匹配的描述性參考，未經效度驗證；非錄取機率、非適配保證、非志願推薦。",
    "顯示順序僅依匹配關鍵字數與 coverage 排列，不構成推薦；被排除關鍵字/地區命中的校系保留並標旗，不靜默移除。",
  ];
  if (year === null) {
    warnings.push("未指定 year：系名為 115 主檔名（departments.name），116 系名可能不同（1,112/2,240 列）；指定 year 以逐年官方系名比對。");
  }
  if (truncated) warnings.push("校系母體超過查詢上限，結果僅涵蓋部分校系（truncated=true）。");
  if (profiles.length === 0) warnings.push("查無符合條件的校系資料。");
  return {
    status: 200,
    body: {
      ok: true,
      kind: "suitability-non-probability",
      probability: null,
      data: {
        results: ordered.slice(0, limit),
        totalAssessed: assessed.length,
        matchedCount: assessed.filter((r) => r.matchedKeywords.length > 0).length,
        truncated,
      },
      warnings,
    },
  };
}

// ----------------------------------------------------------------- evidence
export interface EvidenceDeps {
  loadRequirements: (q: { year: number; departmentCode: string; programType: string }) =>
    Promise<ReviewRequirement[]>;
}

export interface EvidenceBody {
  ok: true;
  kind: "evidence-organisation-no-scoring";
  score: null;
  data: EvidenceReport;
  meta: { requirementSource: "request" | "database"; requirementCount: number };
  warnings: string[];
}

const PROGRAM_TYPES = ["application", "stars", "distribution", "tech_application"];

export async function evidenceService(
  body: unknown,
  deps: EvidenceDeps,
): Promise<ServiceResult<EvidenceBody>> {
  const b = asRecord(body);
  const artifacts = parseArtifacts(b.artifacts);
  let requirements: ReviewRequirement[];
  let requirementSource: "request" | "database";
  if (b.requirements !== undefined && b.requirements !== null) {
    requirements = parseRequirements(b.requirements);
    requirementSource = "request";
  } else {
    const year = optInt(b.year, "year", 100, 200);
    if (year === null) throw new ValidationError("未提供 requirements 時，year 為必填（100-200）");
    const code = deptCode(b.departmentCode);
    const programType = reqString(b.programType, "programType", 32);
    if (!PROGRAM_TYPES.includes(programType)) {
      throw new ValidationError(`programType 須為 ${PROGRAM_TYPES.join(" | ")}`);
    }
    requirements = await deps.loadRequirements({ year, departmentCode: code, programType });
    requirementSource = "database";
  }
  const warnings: string[] = [];
  if (requirements.length === 0) {
    warnings.push("查無審查資料項目（可能為明細未採集的 PARTIAL 列）；整理結果不代表不需準備審查資料。");
  }
  return {
    status: 200,
    body: {
      ok: true,
      kind: "evidence-organisation-no-scoring",
      score: null,
      data: organiseEvidence(requirements, artifacts),
      meta: { requirementSource, requirementCount: requirements.length },
      warnings,
    },
  };
}

// -------------------------------------------------------------------- essay
export interface EssayBody {
  ok: true;
  kind: "essay-structure-check-no-rewrite";
  score: null;
  data: EssayResult;
}

const MAX_ESSAY_CHARS = 20000;

export function essayService(body: unknown): ServiceResult<EssayBody> {
  const b = asRecord(body);
  if (typeof b.text !== "string") throw new ValidationError("text 為必填字串");
  if (b.text.length > MAX_ESSAY_CHARS) {
    throw new ValidationError(`text 過長（上限 ${MAX_ESSAY_CHARS} 字）`);
  }
  const data = checkEssayStructure(b.text, {
    departmentName: optString(b.departmentName, "departmentName", 100),
    minChars: optInt(b.minChars, "minChars", 0, MAX_ESSAY_CHARS) ?? undefined,
    maxChars: optInt(b.maxChars, "maxChars", 0, MAX_ESSAY_CHARS) ?? undefined,
  });
  return {
    status: 200,
    body: { ok: true, kind: "essay-structure-check-no-rewrite", score: null, data },
  };
}
