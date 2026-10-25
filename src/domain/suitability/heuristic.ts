/**
 * Suitability heuristics (P1 MVP). STRUCTURALLY SEPARATE from eligibility:
 * this module accepts ONLY preference-side inputs (interests, regions) and
 * department descriptors. It MUST NEVER receive scores, MUST NEVER emit
 * probabilities, and every signal is labeled heuristic/unvalidated.
 */

export interface SuitabilityInput {
  interests: string[];
  regions: string[];
  excludedRegions: string[];
}

export interface DepartmentDescriptor {
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string;
  departmentName: string | null;
}

export interface SuitabilityNote {
  kind: "interest-overlap" | "region-note" | "unvalidated";
  text: string;
}

export interface SuitabilityVerdict {
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  /** Keyword overlap count only — NOT a score, NOT a probability. */
  overlapCount: number;
  matchedKeywords: string[];
  notes: SuitabilityNote[];
  warnings: string[];
}

const HEURISTIC_WARNING = "適合度為未驗證啟發式參考（關鍵字重疊），非錄取機率、非適配保證；與客觀門檻分開呈現";

function normalize(s: string): string {
  return s.replace(/[\s　()（）]/g, "").toLowerCase();
}

/** Thin, auditable overlap: user interest keywords found in dept/school names. */
export function suitabilityFor(
  input: SuitabilityInput,
  dept: DepartmentDescriptor,
  maxKeywords = 8,
): SuitabilityVerdict {
  const haystack = normalize(`${dept.schoolName ?? ""}${dept.departmentName ?? ""}`);
  const matched: string[] = [];
  for (const raw of input.interests.slice(0, maxKeywords)) {
    const kw = normalize(raw);
    if (kw.length >= 2 && haystack.includes(kw) && !matched.includes(raw)) matched.push(raw);
  }
  const notes: SuitabilityNote[] = matched.map((k) => ({ kind: "interest-overlap" as const, text: `興趣關鍵字「${k}」出現於校系名稱` }));
  if (input.excludedRegions.length > 0) {
    notes.push({ kind: "region-note" as const, text: `已排除地區：${input.excludedRegions.join("、")}（僅作列表篩選參考，不影響門檻判定）` });
  }
  notes.push({ kind: "unvalidated" as const, text: HEURISTIC_WARNING });
  return {
    schoolCode: dept.schoolCode,
    departmentCode: dept.departmentCode,
    departmentName: dept.departmentName,
    overlapCount: matched.length,
    matchedKeywords: matched,
    notes,
    warnings: [HEURISTIC_WARNING],
  };
}
