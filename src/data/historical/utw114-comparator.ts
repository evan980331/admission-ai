/**
 * P6.3 UTW-114 comparator (third_party vs official sources).
 *
 * Compares UTW-114 third-party TSV data against available official/university
 * sources for year 114. Classifies each row as:
 *   - consistent: UTW value matches an official source
 *   - inconsistent: UTW value conflicts with an official source
 *   - unmatched: no official source covers this row
 *   - insufficient_evidence: official source exists but lacks needed fields
 *
 * Pure functions, no I/O side effects. Third-party data keeps third_party
 * tier; promotion rules live elsewhere and are NOT applied here.
 */

import type { SourceRecord } from "../evidence/source-registry";

export const UTW114_COMPARATOR_VERSION = "utw114-comparator-v0.1.0";

export type ComparisonBucket =
  | "consistent"
  | "inconsistent"
  | "unmatched"
  | "insufficient_evidence";

export interface Utw114Row {
  code: string;
  name: string | null;
  schoolCode: string | null;
  departmentCode: string | null;
  enrollment114: string | null;
  filter1: string | null;
  filter2: string | null;
  filter3: string | null;
  excess: string | null;
  rawRow: string[];
}

export interface OfficialSourceRecord {
  sourceId: string;
  sourceName: string;
  sourceTier: string;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  quota: number | null;
  applicants: number | null;
  admitted: number | null;
  admissionChannel: string | null;
  dataType: string;
  verificationStatus: string;
}

export interface ComparisonRecord {
  code: string;
  utwName: string | null;
  officialMatches: OfficialSourceRecord[];
  bucket: ComparisonBucket;
  basis: string[];
  officialCount: number;
  consistentCount: number;
  inconsistentCount: number;
}

export interface Utw114ComparisonReport {
  generatedAt: string;
  comparatorVersion: string;
  totalUtwRows: number;
  totalOfficialRecords: number;
  byBucket: Record<ComparisonBucket, number>;
  records: ComparisonRecord[];
  consistentRows: ComparisonRecord[];
  inconsistentRows: ComparisonRecord[];
  unmatchedRows: ComparisonRecord[];
  insufficientEvidenceRows: ComparisonRecord[];
  recommendations: string[];
}

/**
 * Normalize a department code (strip whitespace, uppercase).
 */
function normCode(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.trim().toUpperCase();
  return t === "" ? null : t;
}

/**
 * Normalize a department name (remove whitespace, full-width space).
 */
function normName(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "");
  return t === "" ? null : t;
}

/**
 * Normalize a numeric string (remove commas, whitespace).
 */
function normNumber(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[,\s]/g, "");
  return t === "" ? null : t;
}

/**
 * Parse UTW-114 TSV lines into structured rows.
 * Expected TSV columns (based on existing UTW-114 structure):
 *   code, name, schoolCode, departmentCode, enrollment114, filter1, filter2, filter3, excess, ...
 */
export function parseUtw114Tsv(lines: string[]): Utw114Row[] {
  const rows: Utw114Row[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "") continue;
    const cols = line.split("\t");
    if (cols.length < 2) continue;
    const code = normCode(cols[0]) ?? null;
    if (!code || !/^\d{6}$/.test(code)) continue;
    rows.push({
      code,
      name: normName(cols[1]) ?? null,
      schoolCode: normCode(cols[2]) ?? null,
      departmentCode: normCode(cols[3]) ?? null,
      enrollment114: normNumber(cols[4]) ?? null,
      filter1: normNumber(cols[5]) ?? null,
      filter2: normNumber(cols[6]) ?? null,
      filter3: normNumber(cols[7]) ?? null,
      excess: normNumber(cols[8]) ?? null,
      rawRow: cols,
    });
  }
  return rows;
}

/**
 * Load UTW-114 rows from a TSV file path (synchronous, for CLI use).
 * Returns empty array if file not found.
 */
export function loadUtw114TsvFile(filePath: string): Utw114Row[] {
  try {
    const content = require("node:fs").readFileSync(filePath, "utf8");
    const lines = content.split("\n");
    return parseUtw114Tsv(lines);
  } catch {
    return [];
  }
}

/**
 * Build an index of official source records by (schoolCode, departmentCode).
 */
function buildOfficialIndex(
  officialRecords: OfficialSourceRecord[],
): Map<string, OfficialSourceRecord[]> {
  const index = new Map<string, OfficialSourceRecord[]>();
  for (const rec of officialRecords) {
    const key = `${rec.schoolCode}|${rec.departmentCode}`;
    const arr = index.get(key) ?? [];
    arr.push(rec);
    index.set(key, arr);
  }
  return index;
}

/**
 * Compare a single UTW row against official sources.
 */
function compareUtwRow(
  utw: Utw114Row,
  officialIndex: Map<string, OfficialSourceRecord[]>,
): ComparisonRecord {
  const basis: string[] = [];
  const key = `${utw.schoolCode ?? ""}|${utw.departmentCode ?? ""}`;
  const officialMatches = officialIndex.get(key) ?? [];

  if (officialMatches.length === 0) {
    basis.push(
      `no official source record for school=${utw.schoolCode ?? "null"} dept=${utw.departmentCode ?? "null"}`,
    );
    return {
      code: utw.code,
      utwName: utw.name,
      officialMatches: [],
      bucket: "unmatched",
      basis,
      officialCount: 0,
      consistentCount: 0,
      inconsistentCount: 0,
    };
  }

  // Check each official record for consistency
  let consistentCount = 0;
  let inconsistentCount = 0;

  for (const off of officialMatches) {
    // Name check if both sides have names
    if (utw.name && off.departmentName) {
      if (normName(utw.name) !== normName(off.departmentName)) {
        basis.push(
          `name mismatch for ${off.sourceId}: UTW="${utw.name}" vs official="${off.departmentName}"`,
        );
        inconsistentCount++;
        continue;
      }
    }

    // Quota/enrollment check
    if (utw.enrollment114 !== null && off.quota !== null) {
      if (utw.enrollment114 !== String(off.quota)) {
        basis.push(
          `enrollment mismatch for ${off.sourceId}: UTW="${utw.enrollment114}" vs official quota=${off.quota}`,
        );
        inconsistentCount++;
        continue;
      }
      consistentCount++;
      basis.push(
        `enrollment agrees with ${off.sourceId} (${off.quota})`,
      );
    } else if (utw.enrollment114 === null && off.quota !== null) {
      basis.push(
        `UTW enrollment blank; official ${off.sourceId} quota=${off.quota} (insufficient UTW data)`,
      );
    } else if (utw.enrollment114 !== null && off.quota === null) {
      basis.push(
        `official ${off.sourceId} quota blank; UTW enrollment=${utw.enrollment114} (insufficient official data)`,
      );
    }
  }

  if (inconsistentCount > 0 && consistentCount === 0) {
    return {
      code: utw.code,
      utwName: utw.name,
      officialMatches,
      bucket: "inconsistent",
      basis,
      officialCount: officialMatches.length,
      consistentCount: 0,
      inconsistentCount,
    };
  }
  if (consistentCount > 0 && inconsistentCount === 0) {
    return {
      code: utw.code,
      utwName: utw.name,
      officialMatches,
      bucket: "consistent",
      basis,
      officialCount: officialMatches.length,
      consistentCount,
      inconsistentCount: 0,
    };
  }
  if (consistentCount === 0 && inconsistentCount === 0) {
    return {
      code: utw.code,
      utwName: utw.name,
      officialMatches,
      bucket: "insufficient_evidence",
      basis,
      officialCount: officialMatches.length,
      consistentCount: 0,
      inconsistentCount: 0,
    };
  }
  // Mixed consistent/inconsistent - treat as inconsistent
  return {
    code: utw.code,
    utwName: utw.name,
    officialMatches,
    bucket: "inconsistent",
    basis,
    officialCount: officialMatches.length,
    consistentCount,
    inconsistentCount,
  };
}

/**
 * Compare all UTW rows against official sources.
 */
export function compareUtw114AgainstOfficial(
  utwRows: Utw114Row[],
  officialRecords: OfficialSourceRecord[],
): Utw114ComparisonReport {
  const now = new Date().toISOString();
  const officialIndex = buildOfficialIndex(officialRecords);

  const records: ComparisonRecord[] = [];
  for (const utw of utwRows) {
    records.push(compareUtwRow(utw, officialIndex));
  }

  const byBucket: Record<ComparisonBucket, number> = {
    consistent: 0,
    inconsistent: 0,
    unmatched: 0,
    insufficient_evidence: 0,
  };
  for (const r of records) byBucket[r.bucket]++;

  const consistentRows = records.filter((r) => r.bucket === "consistent");
  const inconsistentRows = records.filter((r) => r.bucket === "inconsistent");
  const unmatchedRows = records.filter((r) => r.bucket === "unmatched");
  const insufficientEvidenceRows = records.filter(
    (r) => r.bucket === "insufficient_evidence",
  );

  const recommendations: string[] = [];
  if (byBucket.consistent > 0) {
    recommendations.push(
      `${byBucket.consistent} UTW rows consistent with official sources; third_party tier retained, no promotion`,
    );
  }
  if (byBucket.inconsistent > 0) {
    recommendations.push(
      `${byBucket.inconsistent} UTW rows inconsistent with official sources; investigate source data quality`,
    );
  }
  if (byBucket.unmatched > 0) {
    recommendations.push(
      `${byBucket.unmatched} UTW rows have no official coverage; cannot verify, do not import`,
    );
  }
  if (byBucket.insufficient_evidence > 0) {
    recommendations.push(
      `${byBucket.insufficient_evidence} UTW rows have insufficient evidence; official source lacks needed fields`,
    );
  }
  recommendations.push(
    "UTW-114 remains third_party; no row is promoted to official regardless of comparison result",
  );

  return {
    generatedAt: now,
    comparatorVersion: UTW114_COMPARATOR_VERSION,
    totalUtwRows: utwRows.length,
    totalOfficialRecords: officialRecords.length,
    byBucket,
    records,
    consistentRows,
    inconsistentRows,
    unmatchedRows,
    insufficientEvidenceRows,
    recommendations,
  };
}

