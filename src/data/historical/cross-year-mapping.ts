/**
 * P6.3 Cross-year mapping for historical admission data.
 *
 * Handles school/department code reuse across years (e.g., same 6-digit code
 * mapping to different departments in different years). Uses name + quota
 * matching to propose mappings, with human confirmation required for ambiguous
 * cases.
 *
 * Pure functions, no I/O side effects. No production schema changes.
 */

export const CROSS_YEAR_MAPPING_VERSION = "cross-year-mapping-v0.1.0";

export type MappingConfidence = "none" | "low" | "medium" | "high";
export type MappingStatus =
  | "confirmed"
  | "probable"
  | "unresolved"
  | "conflict"
  | "code_reuse_suspected";

export interface YearRow {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  quota: number | null;
  applicants: number | null;
  sourceId: string;
}

export interface MappingProposal {
  sourceYear: number;
  sourceCode: string;
  targetYear: number;
  targetCode: string | null;
  targetName: string | null;
  status: MappingStatus;
  confidence: MappingConfidence;
  basis: string[];
  needsHumanReview: boolean;
}

export interface CrossYearMappingReport {
  generatedAt: string;
  mappingVersion: string;
  proposals: MappingProposal[];
  summary: {
    totalProposals: number;
    confirmed: number;
    probable: number;
    unresolved: number;
    conflict: number;
    codeReuseSuspected: number;
    needsHumanReview: number;
  };
  codeReuseCases: Array<{
    code: string;
    schoolCode: string;
    years: number[];
    departments: Array<{ year: number; departmentName: string | null }>;
  }>;
}

/**
 * Normalize a department name for comparison.
 */
function normName(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "").toLowerCase();
  return t === "" ? null : t;
}

/**
 * Group rows by school code.
 */
function groupBySchool(rows: YearRow[]): Map<string, YearRow[]> {
  const map = new Map<string, YearRow[]>();
  for (const r of rows) {
    const arr = map.get(r.schoolCode) ?? [];
    arr.push(r);
    map.set(r.schoolCode, arr);
  }
  return map;
}

/**
 * Detect code reuse cases: same 6-digit code mapping to different departments
 * within the same school across different years.
 */
function detectCodeReuse(rows: YearRow[]): Array<{
  code: string;
  schoolCode: string;
  years: number[];
  departments: Array<{ year: number; departmentName: string | null }>;
}> {
  const bySchool = groupBySchool(rows);
  const cases: Array<{
    code: string;
    schoolCode: string;
    years: number[];
    departments: Array<{ year: number; departmentName: string | null }>;
  }> = [];

  for (const [schoolCode, schoolRows] of bySchool) {
    const byCode = new Map<string, YearRow[]>();
    for (const r of schoolRows) {
      const arr = byCode.get(r.departmentCode) ?? [];
      arr.push(r);
      byCode.set(r.departmentCode, arr);
    }
    for (const [code, codeRows] of byCode) {
      const names = new Set(codeRows.map((r) => normName(r.departmentName)));
      if (names.size > 1) {
        cases.push({
          code,
          schoolCode,
          years: [...new Set(codeRows.map((r) => r.year))].sort(),
          departments: codeRows.map((r) => ({ year: r.year, departmentName: r.departmentName })),
        });
      }
    }
  }

  return cases;
}

/**
 * Propose cross-year mappings for a school: match rows from source year to
 * target year by exact (normalized name, quota).
 */
function proposeMappingsForSchool(
  schoolCode: string,
  sourceRows: YearRow[],
  targetRows: YearRow[],
): MappingProposal[] {
  const proposals: MappingProposal[] = [];
  const usedTarget = new Set<string>();

  // Index target rows by (normalized name, quota)
  const targetIndex = new Map<string, YearRow[]>();
  for (const tr of targetRows) {
    const key = `${normName(tr.departmentName)}|${tr.quota ?? null}`;
    const arr = targetIndex.get(key) ?? [];
    arr.push(tr);
    targetIndex.set(key, arr);
  }

  for (const sr of sourceRows) {
    const key = `${normName(sr.departmentName)}|${sr.quota ?? null}`;
    const hits = targetIndex.get(key) ?? [];

    if (hits.length === 0) {
      proposals.push({
        sourceYear: sr.year,
        sourceCode: sr.departmentCode,
        targetYear: targetRows[0]?.year ?? sr.year + 1,
        targetCode: null,
        targetName: null,
        status: "unresolved",
        confidence: "none",
        basis: ["no target row matches (name, quota)"],
        needsHumanReview: true,
      });
      continue;
    }

    if (hits.length === 1) {
      const hit = hits[0]!;
      const sameCode = hit.departmentCode === sr.departmentCode;
      let status: MappingStatus;
      let confidence: MappingConfidence;
      let needsHumanReview: boolean;
      let basis: string[];

      if (sameCode) {
        status = "confirmed";
        confidence = "high";
        needsHumanReview = false;
        basis = [
          `same code ${sr.departmentCode} in ${sr.year} and ${hit.year}`,
          `name+quota agree`,
        ];
      } else {
        status = "code_reuse_suspected";
        confidence = "medium";
        needsHumanReview = true;
        basis = [
          `CROSS-YEAR CODE REUSE suspected: ${sr.departmentCode} in ${sr.year} (${sr.departmentName}) maps to ${hit.departmentCode} in ${hit.year} (${hit.departmentName})`,
          "name+quota agree but code differs",
          "human confirmation required before use",
        ];
      }

      proposals.push({
        sourceYear: sr.year,
        sourceCode: sr.departmentCode,
        targetYear: hit.year,
        targetCode: hit.departmentCode,
        targetName: hit.departmentName,
        status,
        confidence,
        basis,
        needsHumanReview,
      });
      usedTarget.add(`${hit.year}|${hit.departmentCode}`);
      continue;
    }

    // Ambiguous: multiple target rows match
    proposals.push({
      sourceYear: sr.year,
      sourceCode: sr.departmentCode,
      targetYear: targetRows[0]?.year ?? sr.year + 1,
      targetCode: null,
      targetName: null,
      status: "unresolved",
      confidence: "low",
      basis: [
        `ambiguous: ${hits.length} target rows match (name, quota)`,
        `candidates: ${hits.map((h) => `${h.departmentCode}(${h.year})`).join(", ")}`,
        "human disambiguation required",
      ],
      needsHumanReview: true,
    });
  }

  return proposals;
}

/**
 * Build cross-year mapping proposals across consecutive historical years.
 * For each school, compares year N rows to year N+1 rows.
 */
export function buildCrossYearMapping(
  rows: YearRow[],
  yearPairs: Array<[number, number]> = [
    [111, 112],
    [112, 113],
    [113, 114],
  ],
): CrossYearMappingReport {
  const now = new Date().toISOString();
  const proposals: MappingProposal[] = [];

  const byYear = new Map<number, YearRow[]>();
  for (const r of rows) {
    const arr = byYear.get(r.year) ?? [];
    arr.push(r);
    byYear.set(r.year, arr);
  }

  for (const [srcYear, tgtYear] of yearPairs) {
    const sourceRows = byYear.get(srcYear) ?? [];
    const targetRows = byYear.get(tgtYear) ?? [];

    // Group by school
    const srcBySchool = groupBySchool(sourceRows);
    const tgtBySchool = groupBySchool(targetRows);

    for (const [schoolCode, srcSchoolRows] of srcBySchool) {
      const tgtSchoolRows = tgtBySchool.get(schoolCode) ?? [];
      if (tgtSchoolRows.length === 0) continue;
      proposals.push(
        ...proposeMappingsForSchool(schoolCode, srcSchoolRows, tgtSchoolRows),
      );
    }
  }

  const codeReuseCases = detectCodeReuse(rows);

  const summary = {
    totalProposals: proposals.length,
    confirmed: proposals.filter((p) => p.status === "confirmed").length,
    probable: proposals.filter((p) => p.status === "probable").length,
    unresolved: proposals.filter((p) => p.status === "unresolved").length,
    conflict: proposals.filter((p) => p.status === "conflict").length,
    codeReuseSuspected: proposals.filter(
      (p) => p.status === "code_reuse_suspected",
    ).length,
    needsHumanReview: proposals.filter((p) => p.needsHumanReview).length,
  };

  return {
    generatedAt: now,
    mappingVersion: CROSS_YEAR_MAPPING_VERSION,
    proposals,
    summary,
    codeReuseCases,
  };
}

