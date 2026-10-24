/**
 * P6.4 UTW-114 third-party vs official source cross-check.
 *
 * Compares UTW-114 TSV rows against official/university sources for year 114.
 * Classifies each row:
 *   - consistent: UTW value matches an official source
 *   - inconsistent: UTW value conflicts with an official source
 *   - unmatched: no official source covers this row
 *   - insufficient_evidence: official source exists but lacks needed fields
 *
 * Third-party data keeps third_party tier; never auto-promotes to official.
 */

import type { ParsedSourceRecord } from "./source-acquisition";

export const UTW114_CROSSCHECK_VERSION = "utw114-crosscheck-v0.1.0";

export type CrosscheckBucket =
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

export interface CrosscheckRecord {
  code: string;
  utwName: string | null;
  officialMatches: OfficialSourceRecord[];
  bucket: CrosscheckBucket;
  basis: string[];
  officialCount: number;
  consistentCount: number;
  inconsistentCount: number;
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

export interface Utw114CrosscheckReport {
  generatedAt: string;
  crosscheckVersion: string;
  totalUtwRows: number;
  totalOfficialRecords: number;
  byBucket: Record<CrosscheckBucket, number>;
  records: CrosscheckRecord[];
  consistentRows: CrosscheckRecord[];
  inconsistentRows: CrosscheckRecord[];
  unmatchedRows: CrosscheckRecord[];
  insufficientEvidenceRows: CrosscheckRecord[];
  recommendations: string[];
}

/**
 * Normalize a department code.
 */
function normCode(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.trim().toUpperCase();
  return t === "" ? null : t;
}

/**
 * Normalize a department name.
 */
function normName(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[\s　]+/g, "");
  return t === "" ? null : t;
}

/**
 * Normalize a numeric string.
 */
function normNumber(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const t = v.replace(/[,\s]/g, "");
  return t === "" ? null : t;
}

/**
 * Parse UTW-114 TSV lines into structured rows.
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
 * Load UTW-114 rows from a TSV file path (synchronous).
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
 * Extract official source records from parsed sources for year 114.
 * Only includes official and university tiers (not third_party).
 */
export function extractOfficialRecords(
  parsed: ParsedSourceRecord[],
): OfficialSourceRecord[] {
  const records: OfficialSourceRecord[] = [];

  for (const p of parsed) {
    if (p.academicYear !== 114) continue;
    if (p.tier === "third_party") continue; // UTW itself is third_party, don't compare against itself

    for (const r of p.records) {
      if (!r.departmentCode) continue;
      records.push({
        sourceId: p.sourceId,
        sourceName: p.sourceName,
        sourceTier: p.tier,
        schoolCode: r.schoolCode ?? "",
        departmentCode: r.departmentCode,
        departmentName: r.departmentName ?? null,
        quota: r.quota,
        applicants: r.applicants,
        admitted: r.admitted,
        admissionChannel: r.admissionChannel ?? null,
        dataType: r.dataType,
        verificationStatus: r.verificationStatus,
      });
    }
  }

  return records;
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
): CrosscheckRecord {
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

  let consistentCount = 0;
  let inconsistentCount = 0;

  for (const off of officialMatches) {
    // Name check
    if (utw.name && off.departmentName) {
      if (normName(utw.name) !== normName(off.departmentName)) {
        basis.push(
          `name mismatch for ${off.sourceId}: UTW="${utw.name}" vs official="${off.departmentName}"`,
        );
        inconsistentCount++;
        continue;
      }
      basis.push(`name agrees with ${off.sourceId} ("${off.departmentName}")`);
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
      basis.push(`enrollment agrees with ${off.sourceId} (${off.quota})`);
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
  // Mixed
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
): Utw114CrosscheckReport {
  const now = new Date().toISOString();
  const officialIndex = buildOfficialIndex(officialRecords);

  const records: CrosscheckRecord[] = [];
  for (const utw of utwRows) {
    records.push(compareUtwRow(utw, officialIndex));
  }

  const byBucket: Record<CrosscheckBucket, number> = {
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
    crosscheckVersion: UTW114_CROSSCHECK_VERSION,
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
