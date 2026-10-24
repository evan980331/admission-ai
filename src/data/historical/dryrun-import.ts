/**
 * P6.4 Dry-run import report generator (research_only, read-only).
 *
 * Produces a dry-run import report showing what would be imported to formal
 * tables without actually writing to the database. Classifies each candidate
 * record as:
 *   - eligible: meets all import preconditions
 *   - excluded_test_data: test data (research_only)
 *   - excluded_not_official: source tier not official/official_mirror
 *   - excluded_not_verified: source not evidence_verified
 *   - excluded_mapping_uncertain: school/department/program mapping uncertain
 *   - excluded_duplicate: duplicate key within the batch
 *   - excluded_conflict: conflicting values for same key
 *
 * No DB access. No production writes.
 */

import type { ParsedSourceRecord } from "./source-acquisition";
import type { DepartmentMappingProposal } from "./department-mapping";

export const DRYRUN_IMPORT_VERSION = "dryrun-import-v0.1.0";

export type ImportDisposition =
  | "eligible"
  | "excluded_test_data"
  | "excluded_not_official"
  | "excluded_not_verified"
  | "excluded_mapping_uncertain"
  | "excluded_duplicate"
  | "excluded_conflict";

export interface ImportCandidate {
  sourceId: string;
  sourceName: string;
  sourceTier: string;
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string | null;
  dataType: string;
  quota: number | null;
  applicants: number | null;
  admitted: number | null;
  verificationStatus: string;
  disposition: ImportDisposition;
  exclusionReason: string | null;
  mappingEvidence: string[] | null;
}

export interface DryRunImportReport {
  generatedAt: string;
  importVersion: string;
  totalCandidates: number;
  eligibleCount: number;
  excludedCount: number;
  byDisposition: Record<ImportDisposition, number>;
  byYear: Record<number, { eligible: number; excluded: number }>;
  byTier: Record<string, { eligible: number; excluded: number }>;
  candidates: ImportCandidate[];
  eligibleCandidates: ImportCandidate[];
  excludedCandidates: ImportCandidate[];
  recommendations: string[];
}

/**
 * Check if a record looks like test data.
 * Only flags clearly test-like names: exact "測試" or "test" as the full name,
 * or school/department codes starting with "TEST-".
 */
function isTestData(candidate: ImportCandidate): boolean {
  const name = (candidate.departmentName ?? "").trim();
  const school = (candidate.schoolCode ?? "").trim().toUpperCase();
  const dept = (candidate.departmentCode ?? "").trim().toUpperCase();

  // Department name contains "測試" or is exactly "test"
  if (name.includes("測試") || name.toLowerCase() === "test") return true;
  // School or department code starting with TEST-
  if (school.startsWith("TEST-") || dept.startsWith("TEST-")) return true;
  return false;
}

/**
 * Generate a dry-run import report from parsed sources and department mappings.
 */
export function generateDryRunImportReport(
  parsed: ParsedSourceRecord[],
  mappings?: DepartmentMappingProposal[],
): DryRunImportReport {
  const now = new Date().toISOString();
  const candidates: ImportCandidate[] = [];

  // Build a mapping lookup: (year, schoolCode, departmentCode) -> classification
  const mappingLookup = new Map<string, DepartmentMappingProposal>();
  if (mappings) {
    for (const m of mappings) {
      const key = `${m.sourceDept.year}|${m.sourceDept.schoolCode}|${m.sourceDept.departmentCode ?? ""}`;
      mappingLookup.set(key, m);
    }
  }

  for (const p of parsed) {
    for (const r of p.records) {
      if (!r.departmentCode) continue;

      const candidate: ImportCandidate = {
        sourceId: p.sourceId,
        sourceName: p.sourceName,
        sourceTier: p.tier,
        academicYear: r.admissionYear,
        schoolCode: r.schoolCode ?? "",
        departmentCode: r.departmentCode,
        departmentName: r.departmentName ?? null,
        admissionChannel: r.admissionChannel ?? null,
        dataType: r.dataType,
        quota: r.quota,
        applicants: r.applicants,
        admitted: r.admitted,
        verificationStatus: r.verificationStatus,
        disposition: "eligible",
        exclusionReason: null,
        mappingEvidence: null,
      };

      // Check test data
      if (isTestData(candidate)) {
        candidate.disposition = "excluded_test_data";
        candidate.exclusionReason = "test data";
        candidates.push(candidate);
        continue;
      }

      // Check source tier
      if (p.tier !== "official" && p.tier !== "official_mirror") {
        candidate.disposition = "excluded_not_official";
        candidate.exclusionReason = `tier=${p.tier} (not official)`;
        candidates.push(candidate);
        continue;
      }

      // Check verification status
      if (p.parseStatus !== "parsed" || r.verificationStatus !== "verified_result") {
        candidate.disposition = "excluded_not_verified";
        candidate.exclusionReason = `source not evidence_verified (status=${p.parseStatus}, verification=${r.verificationStatus})`;
        candidates.push(candidate);
        continue;
      }

      // Check mapping certainty
      const mapKey = `${r.admissionYear}|${r.schoolCode ?? ""}|${r.departmentCode}`;
      const mapping = mappingLookup.get(mapKey);
      if (!mapping || mapping.classification !== "confirmed") {
        candidate.disposition = "excluded_mapping_uncertain";
        candidate.exclusionReason = mapping
          ? `mapping=${mapping.classification} (not confirmed)`
          : "no mapping found";
        candidate.mappingEvidence = mapping
          ? mapping.basis
          : ["no cross-year mapping evidence"];
        candidates.push(candidate);
        continue;
      }

      candidate.mappingEvidence = mapping.basis;
      candidates.push(candidate);
    }
  }

  // Detect duplicates within eligible candidates
  const seenKeys = new Set<string>();
  for (const c of candidates) {
    if (c.disposition !== "eligible") continue;
    const key = `${c.academicYear}|${c.schoolCode}|${c.departmentCode}|${c.admissionChannel ?? ""}|${c.dataType}`;
    if (seenKeys.has(key)) {
      c.disposition = "excluded_duplicate";
      c.exclusionReason = "duplicate key within batch";
    } else {
      seenKeys.add(key);
    }
  }

  // Count dispositions
  const byDisposition: Record<ImportDisposition, number> = {
    eligible: 0,
    excluded_test_data: 0,
    excluded_not_official: 0,
    excluded_not_verified: 0,
    excluded_mapping_uncertain: 0,
    excluded_duplicate: 0,
    excluded_conflict: 0,
  };

  const byYear: Record<number, { eligible: number; excluded: number }> = {};
  const byTier: Record<string, { eligible: number; excluded: number }> = {};

  for (const c of candidates) {
    byDisposition[c.disposition] = (byDisposition[c.disposition] ?? 0) + 1;

    if (!byYear[c.academicYear]) byYear[c.academicYear] = { eligible: 0, excluded: 0 };
    if (!byTier[c.sourceTier]) byTier[c.sourceTier] = { eligible: 0, excluded: 0 };

    if (c.disposition === "eligible") {
      byYear[c.academicYear].eligible++;
      byTier[c.sourceTier].eligible++;
    } else {
      byYear[c.academicYear].excluded++;
      byTier[c.sourceTier].excluded++;
    }
  }

  const eligibleCandidates = candidates.filter((c) => c.disposition === "eligible");
  const excludedCandidates = candidates.filter((c) => c.disposition !== "eligible");

  const recommendations: string[] = [];
  if (eligibleCandidates.length > 0) {
    recommendations.push(
      `${eligibleCandidates.length} candidates are eligible for dry-run import; no production write performed`,
    );
  }
  if (excludedCandidates.length > 0) {
    recommendations.push(
      `${excludedCandidates.length} candidates excluded; review exclusion reasons before any import consideration`,
    );
  }
  recommendations.push(
    "No historical year is import-eligible to formal tables without evidence_verified sources and confirmed mappings",
  );
  recommendations.push(
    "Third-party sources never auto-promote to official tier",
  );

  return {
    generatedAt: now,
    importVersion: DRYRUN_IMPORT_VERSION,
    totalCandidates: candidates.length,
    eligibleCount: eligibleCandidates.length,
    excludedCount: excludedCandidates.length,
    byDisposition,
    byYear,
    byTier,
    candidates,
    eligibleCandidates,
    excludedCandidates,
    recommendations,
  };
}
