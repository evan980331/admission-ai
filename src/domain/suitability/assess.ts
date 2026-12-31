// Integrated by longterm lane A from longterm/modules/06-suitability/suitability.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Stage 6 — 適合程度 (suitability), improved keyword/interest matching.
 *
 * Improvements over the repo heuristic (src/domain/suitability/heuristic.ts,
 * name-only substring overlap):
 * - synonym expansion （資訊 -> 資訊工程/資工/電腦科學...), each match labelled
 *   by type so the user sees WHY it matched;
 * - department tags/description as additional haystacks when present
 *   (null description = no evidence, never treated as negative evidence);
 * - coverage = matched interests / stated interests, null when the user
 *   stated no interests (not 0);
 * - explicit exclusion keywords reported as a flag, not a hidden penalty.
 *
 * Still NOT a probability, NOT a score of fit quality, NOT a recommendation.
 * Scores/eligibility must never enter this module (structural separation).
 */

export interface InterestInput {
  keywords: string[];
  excludeKeywords?: string[];
  regions?: string[];
  excludedRegions?: string[];
}

export interface DepartmentProfile {
  schoolCode: string;
  schoolName: string | null;
  deptCode: string;
  deptName: string | null;
  region: string | null;
  tags: string[] | null; // null = not collected
  description: string | null; // null = not collected
}

export type MatchType = "name-exact" | "name-synonym" | "tag" | "description";

export interface InterestMatch {
  keyword: string;
  matchedTerm: string;
  matchType: MatchType;
}

export interface SuitabilityResult {
  kind: "suitability-non-probability";
  probability: null;
  schoolCode: string;
  deptCode: string;
  matches: InterestMatch[];
  matchedKeywords: string[];
  unmatchedKeywords: string[];
  /** matched/stated interests in [0,1]; null when no interests stated. Descriptive only. */
  coverage: number | null;
  excludedByKeyword: string[];
  regionExcluded: boolean;
  evidenceGaps: string[];
  warnings: string[];
}

/** Curated synonym map; expansion is one-way and every hit is labelled. */
export const SYNONYMS: Record<string, string[]> = {
  "資訊": ["資訊工程", "資工", "電腦科學", "資訊管理", "資管"],
  "程式": ["資訊工程", "資工", "軟體"],
  "電機": ["電機工程", "電子工程"],
  "醫學": ["醫學系", "臨床醫學"],
  "生物": ["生命科學", "生物科技", "生科"],
  "商業": ["企業管理", "企管", "財務金融", "財金", "會計"],
  "法律": ["法律學", "法學", "財經法律"],
  "設計": ["工業設計", "視覺傳達", "建築"],
  "心理": ["心理學", "諮商"],
  "教育": ["教育學", "師資培育"],
  "機械": ["機械工程", "機電"],
  "化學": ["化學工程", "化工", "材料"],
  "外語": ["外國語文", "英文學", "應用外語"],
  "傳播": ["大眾傳播", "新聞", "廣播電視"],
};

const WARNING = "適合程度為關鍵字/興趣匹配的描述性參考，未經效度驗證；非錄取機率、非適配保證、非志願推薦，與客觀門檻（eligibility）分開呈現。";

function normalize(s: string): string {
  return s.replace(/[\s　()（）·・]/g, "").toLowerCase();
}

export function assessSuitability(input: InterestInput, dept: DepartmentProfile): SuitabilityResult {
  const keywords = [...new Set(input.keywords.map((k) => k.trim()).filter((k) => normalize(k).length >= 2))];
  const nameHay = normalize(`${dept.schoolName ?? ""}${dept.deptName ?? ""}`);
  const descHay = dept.description === null ? null : normalize(dept.description);
  const tagSet = dept.tags === null ? null : dept.tags.map(normalize);

  const evidenceGaps: string[] = [];
  if (dept.deptName === null) evidenceGaps.push("系名缺漏，名稱匹配證據不足");
  if (dept.tags === null) evidenceGaps.push("系所標籤未採集（null），不視為不匹配");
  if (dept.description === null) evidenceGaps.push("系所簡介未採集（null），不視為不匹配");
  if (dept.region === null && (input.excludedRegions?.length ?? 0) > 0) evidenceGaps.push("地區資料缺漏，無法判定地區排除");

  const matches: InterestMatch[] = [];
  for (const kw of keywords) {
    const nkw = normalize(kw);
    if (nameHay.includes(nkw)) { matches.push({ keyword: kw, matchedTerm: kw, matchType: "name-exact" }); continue; }
    const syn = (SYNONYMS[kw] ?? []).find((s) => nameHay.includes(normalize(s)));
    if (syn) { matches.push({ keyword: kw, matchedTerm: syn, matchType: "name-synonym" }); continue; }
    if (tagSet?.some((t) => t.includes(nkw) || nkw.includes(t))) { matches.push({ keyword: kw, matchedTerm: kw, matchType: "tag" }); continue; }
    if (descHay !== null && descHay.includes(nkw)) { matches.push({ keyword: kw, matchedTerm: kw, matchType: "description" }); continue; }
  }
  const matchedKeywords = matches.map((m) => m.keyword);
  const excludedByKeyword = (input.excludeKeywords ?? []).filter((k) => {
    const nk = normalize(k);
    return nk.length >= 2 && (nameHay.includes(nk) || (descHay?.includes(nk) ?? false));
  });

  return {
    kind: "suitability-non-probability",
    probability: null,
    schoolCode: dept.schoolCode,
    deptCode: dept.deptCode,
    matches,
    matchedKeywords,
    unmatchedKeywords: keywords.filter((k) => !matchedKeywords.includes(k)),
    coverage: keywords.length === 0 ? null : matchedKeywords.length / keywords.length,
    excludedByKeyword,
    regionExcluded: dept.region !== null && (input.excludedRegions ?? []).includes(dept.region),
    evidenceGaps,
    warnings: [WARNING],
  };
}

/**
 * Display ordering only: more matched interests first, then coverage.
 * Ordering is not a recommendation; excluded entries are kept (flagged)
 * so filtering stays a visible user choice, never silent removal.
 */
export function orderForDisplay(results: SuitabilityResult[]): SuitabilityResult[] {
  return [...results].sort((a, b) =>
    b.matchedKeywords.length - a.matchedKeywords.length
    || (b.coverage ?? -1) - (a.coverage ?? -1)
    || a.deptCode.localeCompare(b.deptCode));
}
