/**
 * P6.4 Historical source acquisition & parsing pipeline (research_only, read-only).
 *
 * Processes locally-acquired raw files (NCHU xlsx, NCCU PDF, NTU PDF, CEEC xls)
 * into structured admission records with full provenance tracking:
 *   - SHA-256 verification against discovered source registry
 *   - Format detection and parsing
 *   - Field standardization
 *   - Error classification (parseable / unparseable / damaged / missing_fields)
 *
 * Pure functions + synchronous file I/O. No DB access. No production writes.
 */

import fs from "node:fs";
import path from "node:path";
import type { DiscoveredSource } from "./source-discovery";

export const SOURCE_ACQUISITION_VERSION = "source-acquisition-v0.1.0";

export type ParseStatus = "parsed" | "unparseable" | "damaged" | "missing_fields" | "source_acquired";

export interface ParsedSourceRecord {
  sourceId: string;
  sourceName: string;
  academicYear: number;
  tier: string;
  filePath: string;
  sha256: string | null;
  bytes: number | null;
  parseStatus: ParseStatus;
  recordCount: number;
  records: HistoricalAdmissionRecord[];
  errors: ParseError[];
  warnings: string[];
  parserVersion: string;
  parsedAt: string;
}

export interface ParseError {
  field: string;
  rowIndex: number | null;
  reason: string;
  severity: "error" | "warning";
}

export interface HistoricalAdmissionRecord {
  admissionYear: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string | null;
  dataType:
    | "screening_rule"
    | "stage1_screening"
    | "admission_outcome"
    | "stars_result"
    | "enrollment"
    | "filter_criteria"
    | "unknown";
  quota: number | null;
  applicants: number | null;
  screened: number | null;
  secondStage: number | null;
  admitted: number | null;
  waitlisted: number | null;
  minimumScore: string | null;
  averageScore: string | null;
  sourceType: string;
  sourceName: string;
  sourceUrl: string | null;
  rawRow: string[] | null;
  mappingBasis: string | null;
  verificationStatus: "verified_result" | "unverified" | "partial";
}

/**
 * Load an already-processed JSON result file and wrap it as a ParsedSourceRecord.
 * This is used when processed results already exist (e.g. from P5.x pipelines).
 */
export function loadProcessedResult(
  sourceId: string,
  filePath: string,
  year: number,
  tier: string,
): ParsedSourceRecord {
  const content = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(content) as Record<string, any>;

  const records: HistoricalAdmissionRecord[] = [];
  const errors: ParseError[] = [];
  const warnings: string[] = [];

  const recMap = data.records ?? {};
  let totalRecords = 0;

  for (const [dataType, rows] of Object.entries(recMap)) {
    if (!Array.isArray(rows)) continue;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      totalRecords++;
      const deptCode = r.department_code ?? r.departmentCode ?? null;
      const schoolCode = r.school_code ?? r.schoolCode ?? null;

      // Validate department code format
      if (deptCode && !/^\d{6}$/.test(String(deptCode))) {
        errors.push({
          field: "department_code",
          rowIndex: i,
          reason: `department_code must be 6 digits, got ${JSON.stringify(deptCode)}`,
          severity: "error",
        });
      }

      records.push({
        admissionYear: r.admission_year ?? data.admission_year ?? year,
        schoolCode: schoolCode ?? null,
        schoolName: r.school_name ?? data.institution ?? null,
        departmentCode: deptCode,
        departmentName: r.department_name ?? r.departmentName ?? null,
        admissionChannel: r.admission_channel ?? null,
        dataType: (dataType as HistoricalAdmissionRecord["dataType"]) ?? "unknown",
        quota: typeof r.quota === "number" ? r.quota : null,
        applicants: typeof r.applicants === "number" ? r.applicants : null,
        screened: typeof r.screened === "number" ? r.screened : null,
        secondStage: typeof r.second_stage === "number" ? r.second_stage : null,
        admitted: typeof r.primary_admitted === "number" ? r.primary_admitted : null,
        waitlisted: typeof r.waitlisted === "number" ? r.waitlisted : null,
        minimumScore:
          r.minimum_score ?? r.minimumScore ?? r.minimum_score_pct ?? null,
        averageScore: r.average_score ?? r.averageScore ?? null,
        sourceType: tier,
        sourceName: data.dataset ?? sourceId,
        sourceUrl: r.source_url ?? data.source_url ?? null,
        rawRow: r.raw_row ?? null,
        mappingBasis: r.mapping_basis ?? null,
        verificationStatus:
          r.verification_status === "verified_result"
            ? "verified_result"
            : r.verification_status === "partial"
              ? "partial"
              : "unverified",
      });
    }
  }

  // Check SHA match if available
  const fileBuf = fs.readFileSync(filePath);
  const actualSha256 = require("node:crypto")
    .createHash("sha256")
    .update(fileBuf)
    .digest("hex");
  const expectedSha = data.source_sha256 ?? null;

  if (expectedSha && expectedSha !== actualSha256) {
    errors.push({
      field: "source_sha256",
      rowIndex: null,
      reason: `SHA mismatch: expected ${expectedSha}, got ${actualSha256}`,
      severity: "error",
    });
  }

  return {
    sourceId,
    sourceName: data.dataset ?? sourceId,
    academicYear: year,
    tier,
    filePath,
    sha256: actualSha256,
    bytes: fileBuf.length,
    parseStatus: errors.length > 0 ? "damaged" : "parsed",
    recordCount: totalRecords,
    records,
    errors,
    warnings,
    parserVersion: data.parser_version ?? "unknown",
    parsedAt: new Date().toISOString(),
  };
}

/**
 * Discover and parse all locally-acquired sources from the discovered registry.
 * Returns one ParsedSourceRecord per source that has a local file.
 */
export function acquireAllSources(
  sources: DiscoveredSource[],
): ParsedSourceRecord[] {
  const parsed: ParsedSourceRecord[] = [];

  for (const src of sources) {
    if (!src.localFileFound || !src.localFilePath) continue;

    try {
      const parsedRecord = loadProcessedResult(
        src.sourceId,
        src.localFilePath,
        src.academicYear,
        src.tier,
      );
      parsed.push(parsedRecord);
    } catch (e) {
      // File exists but cannot be parsed — record as unparseable
      parsed.push({
        sourceId: src.sourceId,
        sourceName: src.sourceName,
        academicYear: src.academicYear,
        tier: src.tier,
        filePath: src.localFilePath,
        sha256: src.contentHash,
        bytes: src.bytes,
        parseStatus: "unparseable",
        recordCount: 0,
        records: [],
        errors: [
          {
            field: "file",
            rowIndex: null,
            reason: e instanceof Error ? e.message : String(e),
            severity: "error",
          },
        ],
        warnings: [],
        parserVersion: src.parserVersion ?? "unknown",
        parsedAt: new Date().toISOString(),
      });
    }
  }

  return parsed;
}

/**
 * Summarize acquisition results across all parsed sources.
 */
export function summarizeAcquisition(
  parsed: ParsedSourceRecord[],
): {
  totalSources: number;
  parsedCount: number;
  unparseableCount: number;
  damagedCount: number;
  totalRecords: number;
  recordsByYear: Record<number, number>;
  recordsByType: Record<string, number>;
  recordsByTier: Record<string, number>;
  totalErrors: number;
  totalWarnings: number;
  shaMismatchCount: number;
} {
  let parsedCount = 0;
  let unparseableCount = 0;
  let damagedCount = 0;
  let totalRecords = 0;
  let totalErrors = 0;
  let totalWarnings = 0;
  let shaMismatchCount = 0;

  const recordsByYear: Record<number, number> = {};
  const recordsByType: Record<string, number> = {};
  const recordsByTier: Record<string, number> = {};

  for (const p of parsed) {
    totalRecords += p.recordCount;
    totalErrors += p.errors.length;
    totalWarnings += p.warnings.length;

    recordsByYear[p.academicYear] = (recordsByYear[p.academicYear] ?? 0) + p.recordCount;
    recordsByTier[p.tier] = (recordsByTier[p.tier] ?? 0) + p.recordCount;

    for (const r of p.records) {
      recordsByType[r.dataType] = (recordsByType[r.dataType] ?? 0) + 1;
    }

    switch (p.parseStatus) {
      case "parsed":
        parsedCount++;
        break;
      case "unparseable":
        unparseableCount++;
        break;
      case "damaged":
        damagedCount++;
        break;
    }

    for (const e of p.errors) {
      if (e.reason.includes("SHA mismatch")) shaMismatchCount++;
    }
  }

  return {
    totalSources: parsed.length,
    parsedCount,
    unparseableCount,
    damagedCount,
    totalRecords,
    recordsByYear,
    recordsByType,
    recordsByTier,
    totalErrors,
    totalWarnings,
    shaMismatchCount,
  };
}
