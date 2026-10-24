/**
 * P6.4 Cross-year department mapping with evidence tracking.
 *
 * Maps school/department codes across historical years using:
 *   - Stable 6-digit department code (when consistent across years)
 *   - Department name matching (normalized)
 *   - Quota matching (as corroborating evidence)
 *   - Source provenance (which source supports each mapping)
 *
 * Classification:
 *   - confirmed: stable code + name + quota across years, multiple sources agree
 *   - probable: code + name match, quota differs (annual variation)
 *   - code_reuse_suspected: same code, different department name across years
 *   - unresolved: insufficient evidence to map
 *
 * No production schema changes. All mappings remain research_only.
 */

import type { ParsedSourceRecord } from "./source-acquisition";

export const DEPARTMENT_MAPPING_VERSION = "department-mapping-v0.1.0";

export type MappingClassification =
  | "confirmed"
  | "probable"
  | "code_reuse_suspected"
  | "unresolved";

export interface DepartmentIdentity {
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  year: number;
  quota: number | null;
  sourceId: string;
  sourceName: string;
}

export interface MappingEvidence {
  sourceId: string;
  sourceName: string;
  year: number;
  departmentCode: string | null;
  departmentName: string | null;
  quota: number | null;
}

export interface DepartmentMappingProposal {
  schoolCode: string;
  sourceDept: DepartmentIdentity;
  targetDept: DepartmentIdentity | null;
  classification: MappingClassification;
  confidence: "high" | "medium" | "low" | "none";
  evidence: MappingEvidence[];
  conflicts: MappingEvidence[];
  basis: string[];
  needsHumanReview: boolean;
}

export interface DepartmentMappingReport {
  generatedAt: string;
  mappingVersion: string;
  proposals: DepartmentMappingProposal[];
  summary: {
    totalProposals: number;
    confirmed: number;
    probable: number;
    codeReuseSuspected: number;
    unresolved: number;
    needsHumanReview: number;
    schoolsCovered: number;
    yearsCovered: number[];
  };
  codeReuseCases: Array<{
    schoolCode: string;
    departmentCode: string;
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
 * Build department identities from parsed source records.
 */
function buildIdentities(parsed: ParsedSourceRecord[]): DepartmentIdentity[] {
  const identities: DepartmentIdentity[] = [];
  const seen = new Set<string>();

  for (const p of parsed) {
    for (const r of p.records) {
      if (!r.departmentCode && !r.departmentName) continue;
      const key = `${r.admissionYear}|${r.schoolCode ?? ""}|${r.departmentCode ?? ""}|${r.departmentName ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);

      identities.push({
        schoolCode: r.schoolCode ?? "",
        departmentCode: r.departmentCode ?? null,
        departmentName: r.departmentName ?? null,
        year: r.admissionYear,
        quota: r.quota,
        sourceId: p.sourceId,
        sourceName: p.sourceName,
      });
    }
  }

  return identities;
}

/**
 * Group identities by school code.
 */
function groupBySchool(
  identities: DepartmentIdentity[],
): Map<string, DepartmentIdentity[]> {
  const map = new Map<string, DepartmentIdentity[]>();
  for (const id of identities) {
    const arr = map.get(id.schoolCode) ?? [];
    arr.push(id);
    map.set(id.schoolCode, arr);
  }
  return map;
}

/**
 * Detect code reuse: same 6-digit code mapping to different departments
 * within the same school across different years.
 */
function detectCodeReuse(identities: DepartmentIdentity[]): DepartmentMappingReport["codeReuseCases"] {
  const bySchool = groupBySchool(identities);
  const cases: DepartmentMappingReport["codeReuseCases"] = [];

  for (const [schoolCode, schoolIdents] of bySchool) {
    const byCode = new Map<string, DepartmentIdentity[]>();
    for (const id of schoolIdents) {
      if (!id.departmentCode) continue;
      const arr = byCode.get(id.departmentCode) ?? [];
      arr.push(id);
      byCode.set(id.departmentCode, arr);
    }

    for (const [code, idents] of byCode) {
      const names = new Set(idents.map((i) => normName(i.departmentName)));
      if (names.size > 1) {
        cases.push({
          schoolCode,
          departmentCode: code,
          years: [...new Set(idents.map((i) => i.year))].sort(),
          departments: idents.map((i) => ({
            year: i.year,
            departmentName: i.departmentName,
          })),
        });
      }
    }
  }

  return cases;
}

/**
 * Propose mappings between consecutive years for each school.
 */
export function buildDepartmentMappings(
  parsed: ParsedSourceRecord[],
): DepartmentMappingReport {
  const now = new Date().toISOString();
  const identities = buildIdentities(parsed);
  const bySchool = groupBySchool(identities);
  const proposals: DepartmentMappingProposal[] = [];

  const yearPairs: [number, number][] = [
    [111, 112],
    [112, 113],
    [113, 114],
  ];

  for (const [srcYear, tgtYear] of yearPairs) {
    for (const [schoolCode, schoolIdents] of bySchool) {
      const srcIdents = schoolIdents.filter((i) => i.year === srcYear);
      const tgtIdents = schoolIdents.filter((i) => i.year === tgtYear);
      if (srcIdents.length === 0) continue;

      // If no target records exist for this year, all source records are unresolved
      if (tgtIdents.length === 0) {
        for (const s of srcIdents) {
          proposals.push({
            schoolCode,
            sourceDept: s,
            targetDept: null,
            classification: "unresolved",
            confidence: "none",
            evidence: [
              {
                sourceId: s.sourceId,
                sourceName: s.sourceName,
                year: s.year,
                departmentCode: s.departmentCode,
                departmentName: s.departmentName,
                quota: s.quota,
              },
            ],
            conflicts: [],
            basis: [
              `no target records for year ${tgtYear} in school ${schoolCode}`,
              "human review required to establish cross-year mapping",
            ],
            needsHumanReview: true,
          });
        }
        continue;
      }

      // Index target by (normalized name, quota)
      const tgtIndex = new Map<string, DepartmentIdentity[]>();
      for (const t of tgtIdents) {
        const key = `${normName(t.departmentName)}|${t.quota ?? null}`;
        const arr = tgtIndex.get(key) ?? [];
        arr.push(t);
        tgtIndex.set(key, arr);
      }

      const usedTgt = new Set<string>();

      for (const s of srcIdents) {
        const key = `${normName(s.departmentName)}|${s.quota ?? null}`;
        const hits = tgtIndex.get(key) ?? [];

        if (hits.length === 0) {
          proposals.push({
            schoolCode,
            sourceDept: s,
            targetDept: null,
            classification: "unresolved",
            confidence: "none",
            evidence: [
              {
                sourceId: s.sourceId,
                sourceName: s.sourceName,
                year: s.year,
                departmentCode: s.departmentCode,
                departmentName: s.departmentName,
                quota: s.quota,
              },
            ],
            conflicts: [],
            basis: ["no target row matches (name, quota)"],
            needsHumanReview: true,
          });
          continue;
        }

        if (hits.length === 1) {
          const t = hits[0]!;
          const sameCode = s.departmentCode === t.departmentCode;
          let classification: MappingClassification;
          let confidence: "high" | "medium" | "low" | "none";
          let needsHumanReview: boolean;
          let basis: string[];

          if (sameCode && s.departmentCode && t.departmentCode) {
            classification = "confirmed";
            confidence = "high";
            needsHumanReview = false;
            basis = [
              `same code ${s.departmentCode} in ${srcYear} and ${tgtYear}`,
              `name+quota agree`,
              `sources: ${s.sourceName}, ${t.sourceName}`,
            ];
          } else {
            classification = "code_reuse_suspected";
            confidence = "medium";
            needsHumanReview = true;
            basis = [
              `CROSS-YEAR CODE REUSE suspected: ${s.departmentCode ?? "null"} in ${srcYear} (${
                s.departmentName ?? "null"
              }) maps to ${t.departmentCode ?? "null"} in ${tgtYear} (${
                t.departmentName ?? "null"
              })`,
              "name+quota agree but code differs",
              `sources: ${s.sourceName}, ${t.sourceName}`,
              "human confirmation required before use",
            ];
          }

          proposals.push({
            schoolCode,
            sourceDept: s,
            targetDept: t,
            classification,
            confidence,
            evidence: [
              {
                sourceId: s.sourceId,
                sourceName: s.sourceName,
                year: s.year,
                departmentCode: s.departmentCode,
                departmentName: s.departmentName,
                quota: s.quota,
              },
              {
                sourceId: t.sourceId,
                sourceName: t.sourceName,
                year: t.year,
                departmentCode: t.departmentCode,
                departmentName: t.departmentName,
                quota: t.quota,
              },
            ],
            conflicts: [],
            basis,
            needsHumanReview,
          });
          usedTgt.add(`${tgtYear}|${t.departmentCode ?? ""}`);
          continue;
        }

        // Ambiguous: multiple target rows match
        proposals.push({
          schoolCode,
          sourceDept: s,
          targetDept: null,
          classification: "unresolved",
          confidence: "low",
          evidence: [
            {
              sourceId: s.sourceId,
              sourceName: s.sourceName,
              year: s.year,
              departmentCode: s.departmentCode,
              departmentName: s.departmentName,
              quota: s.quota,
            },
            ...hits.map((h) => ({
              sourceId: h.sourceId,
              sourceName: h.sourceName,
              year: h.year,
              departmentCode: h.departmentCode,
              departmentName: h.departmentName,
              quota: h.quota,
            })),
          ],
          conflicts: [],
          basis: [
            `ambiguous: ${hits.length} target rows match (name, quota)`,
            `candidates: ${hits
              .map((h) => `${h.departmentCode ?? "null"}(${h.year})`)
              .join(", ")}`,
            "human disambiguation required",
          ],
          needsHumanReview: true,
        });
      }
    }
  }

  const codeReuseCases = detectCodeReuse(identities);

  // Add code_reuse_suspected proposals for detected code reuse cases
  const processedCodes = new Set<string>();
  for (const c of codeReuseCases) {
    const caseKey = `${c.schoolCode}|${c.departmentCode}`;
    if (processedCodes.has(caseKey)) continue;
    processedCodes.add(caseKey);

    // Find the source identity for this code reuse case
    const srcIdentity = identities.find(
      (i) =>
        i.schoolCode === c.schoolCode &&
        i.departmentCode === c.departmentCode &&
        i.year === c.years[0],
    );
    const tgtIdentity = identities.find(
      (i) =>
        i.schoolCode === c.schoolCode &&
        i.departmentCode === c.departmentCode &&
        i.year === c.years[c.years.length - 1],
    );

    if (srcIdentity && tgtIdentity) {
      proposals.push({
        schoolCode: c.schoolCode,
        sourceDept: srcIdentity,
        targetDept: tgtIdentity,
        classification: "code_reuse_suspected",
        confidence: "medium",
        evidence: [
          {
            sourceId: srcIdentity.sourceId,
            sourceName: srcIdentity.sourceName,
            year: srcIdentity.year,
            departmentCode: srcIdentity.departmentCode,
            departmentName: srcIdentity.departmentName,
            quota: srcIdentity.quota,
          },
          {
            sourceId: tgtIdentity.sourceId,
            sourceName: tgtIdentity.sourceName,
            year: tgtIdentity.year,
            departmentCode: tgtIdentity.departmentCode,
            departmentName: tgtIdentity.departmentName,
            quota: tgtIdentity.quota,
          },
        ],
        conflicts: [],
        basis: [
          `CROSS-YEAR CODE REUSE suspected: ${c.departmentCode} in ${c.years[0]} (${
            srcIdentity.departmentName ?? "null"
          }) maps to ${c.departmentCode} in ${c.years[c.years.length - 1]} (${
            tgtIdentity.departmentName ?? "null"
          })`,
          "same code, different department name across years",
          "human confirmation required before use",
        ],
        needsHumanReview: true,
      });
    }
  }

  const summary = {
    totalProposals: proposals.length,
    confirmed: proposals.filter((p) => p.classification === "confirmed").length,
    probable: proposals.filter((p) => p.classification === "probable").length,
    codeReuseSuspected: proposals.filter(
      (p) => p.classification === "code_reuse_suspected",
    ).length,
    unresolved: proposals.filter((p) => p.classification === "unresolved").length,
    needsHumanReview: proposals.filter((p) => p.needsHumanReview).length,
    schoolsCovered: bySchool.size,
    yearsCovered: [111, 112, 113, 114].filter((y) =>
      identities.some((i) => i.year === y),
    ),
  };

  return {
    generatedAt: now,
    mappingVersion: DEPARTMENT_MAPPING_VERSION,
    proposals,
    summary,
    codeReuseCases,
  };
}

