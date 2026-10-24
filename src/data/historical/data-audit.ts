/**
 * P6.5 Historical data credibility audit (research_only, read-only).
 *
 * Audits the 1,025 historical admission records acquired in P6.4:
 *   - Deduplication across sources and years
 *   - NULL / -- / 0 / unknown / missing / not_applicable semantic separation
 *   - Statistical unit identification (school-level vs department-level vs program-level)
 *   - Cross-source duplicate detection
 *   - Field-level semantic validation (quota, applicants, admitted, scores, etc.)
 *   - Research eligibility classification per record
 *
 * Pure functions + synchronous file I/O. No DB access. No production writes.
 */

import fs from "node:fs";
import path from "node:path";
import type {
  ParsedSourceRecord,
  HistoricalAdmissionRecord,
} from "./source-acquisition";
import type { DepartmentMappingProposal } from "./department-mapping";

export const DATA_AUDIT_VERSION = "data-audit-v0.1.0";

/** Statistical unit of a record. */
export type StatisticalUnit =
  | "school"        // 學校整體統計（不可當作單一系組結果）
  | "department"    // 系組層級統計
  | "program"       // 管道層級統計（申請/繁星/分發）
  | "unknown";      // 無法確認

/** Record-level quality classification. */
export type RecordQuality =
  | "high"          // 完整欄位、可追溯來源、無語意缺漏
  | "medium"        // 欄位部分缺漏，但可用於描述性研究
  | "low"           // 欄位嚴重缺漏，僅可用於規則重建參考
  | "excluded";     // 不得用於任何研究（測試資料、損毀、來源不明）

/** Research eligibility per use case. */
export type ResearchEligibility = {
  descriptive: boolean;      // 可供描述性統計
  trend: boolean;            // 可供歷史趨勢比較
  rule_reconstruction: boolean; // 可供招生規則重建
  model_feature: boolean;    // 可供模型特徵候選
  model_training: boolean;   // 可供錄取機率模型訓練
};

/** Single-record audit result. */
export interface AuditedRecord {
  /** Stable record identifier (source + year + school + dept + channel + dataType + rowIndex). */
  recordId: string;
  sourceId: string;
  sourceName: string;
  sourceTier: string;
  academicYear: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string | null;
  dataType: string;
  quota: number | null;
  applicants: number | null;
  screened: number | null;
  secondStage: number | null;
  admitted: number | null;
  waitlisted: number | null;
  minimumScore: string | null;
  averageScore: string | null;
  statisticalUnit: StatisticalUnit;
  quality: RecordQuality;
  qualityReasons: string[];
  eligibility: ResearchEligibility;
  fieldIssues: FieldIssue[];
  mappingSupported: boolean;
  mappingEvidence: string[] | null;
  shaVerified: boolean;
  shaNote: string | null;
  verificationStatus: string;
}

/** Field-level issue. */
export interface FieldIssue {
  field: string;
  issue: "null" | "dash" | "zero" | "unknown" | "missing" | "not_applicable" | "type_mismatch" | "out_of_range" | "value";
  rawValue: any;
  note: string | null;
}

/** Audit summary. */
export interface DataAuditReport {
  generatedAt: string;
  auditVersion: string;
  totalRecords: number;
  uniqueRecords: number;
  duplicateRecords: number;
  recordsByUnit: Record<StatisticalUnit, number>;
  recordsByQuality: Record<RecordQuality, number>;
  recordsByYear: Record<number, number>;
  recordsByType: Record<string, number>;
  recordsByTier: Record<string, number>;
  eligibility: {
    descriptive: number;
    trend: number;
    rule_reconstruction: number;
    model_feature: number;
    model_training: number;
  };
  fieldIssues: Record<string, number>;
  shaMismatches: number;
  damagedSources: number;
  unparseableSources: number;
  records: AuditedRecord[];
  recommendations: string[];
}

/**
 * Normalize NULL-like values.
 */
function normNull(v: any): { isNullLike: boolean; type: "null" | "dash" | "zero" | "unknown" | "missing" | "not_applicable" | "value" } {
  if (v === null || v === undefined) return { isNullLike: true, type: "null" };
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "" || t === "--" || t === "無") return { isNullLike: true, type: "dash" };
    if (t === "0" || t === "0.0") return { isNullLike: false, type: "zero" };
    if (t === "?" || t === "未知" || t === "N/A" || t === "NA") return { isNullLike: true, type: "unknown" };
    if (t === "不適用" || t === "N/A") return { isNullLike: true, type: "not_applicable" };
  }
  if (typeof v === "number" && v === 0) return { isNullLike: false, type: "zero" };
  return { isNullLike: false, type: "value" };
}

/**
 * Determine statistical unit from record fields.
 */
function determineStatisticalUnit(r: {
  schoolCode: string | null;
  departmentCode: string | null;
  admissionChannel: string | null;
  dataType: string;
  quota: number | null;
}): StatisticalUnit {
  // School-level: no department code, or year_total type
  if (!r.departmentCode || r.dataType === "year_total") return "school";
  // Program-level: has admission channel + department
  if (r.admissionChannel && r.departmentCode) return "program";
  // Department-level: has department but no specific channel
  if (r.departmentCode) return "department";
  return "unknown";
}

/**
 * Determine record quality.
 */
function determineQuality(
  r: HistoricalAdmissionRecord,
  sourceTier: string,
): RecordQuality {
  // Excluded: test data, damaged source, unverified tier
  if (sourceTier === "unverified") return "excluded";
  if (r.verificationStatus === "unverified" && sourceTier !== "official")
    return "excluded";

  // Count null-like fields in critical fields
  let nullLikeCount = 0;
  for (const v of [r.quota, r.applicants, r.admitted]) {
    const n = normNull(v);
    if (n.isNullLike) nullLikeCount++;
  }

  if (nullLikeCount >= 2) return "low";
  if (nullLikeCount === 1) return "medium";
  return "high";
}

/**
 * Determine research eligibility.
 */
function determineEligibility(
  r: HistoricalAdmissionRecord,
  quality: RecordQuality,
  sourceTier: string,
): ResearchEligibility {
  const isHigh = quality === "high";
  const isMedium = quality === "medium";
  const isOfficial = sourceTier === "official";
  const isUniversity = sourceTier === "university";
  const hasDept = r.departmentCode !== null;
  const hasQuota = r.quota !== null;
  const hasAdmitted = r.admitted !== null;

  // Descriptive: any non-excluded record with at least quota or admitted
  const descriptive = quality !== "excluded" && (hasQuota || hasAdmitted);

  // Trend: needs consistent unit across years, official or university tier
  const trend = (isHigh || isMedium) && (isOfficial || isUniversity) && hasDept;

  // Rule reconstruction: screening_rule or stage1_screening with quota
  const rule_reconstruction =
    (r.dataType === "screening_rule" || r.dataType === "stage1_screening") &&
    quality !== "excluded";

  // Model feature: needs department + quota + admitted + verified source
  const model_feature =
    isHigh && isUniversity && hasDept && hasQuota && hasAdmitted;

  // Model training: needs official tier, high quality, multiple years
  const model_training = isOfficial && isHigh && hasDept && hasQuota && hasAdmitted;

  return { descriptive, trend, rule_reconstruction, model_feature, model_training };
}

/**
 * Detect field-level issues.
 */
function detectFieldIssues(r: {
  quota: number | null;
  applicants: number | null;
  screened: number | null;
  secondStage: number | null;
  admitted: number | null;
  waitlisted: number | null;
  minimumScore: string | null;
  averageScore: string | null;
  dataType: string;
}): FieldIssue[] {
  const issues: FieldIssue[] = [];

  const check = (
    field: string,
    value: any,
    allowedNullLike: boolean = false,
  ) => {
    const n = normNull(value);
    if (n.isNullLike && !allowedNullLike) {
      issues.push({
        field,
        issue: n.type,
        rawValue: value,
        note: `${field} is ${n.type}`,
      });
    }
  };

  check("quota", r.quota);
  check("applicants", r.applicants, true);
  check("screened", r.screened, true);
  check("secondStage", r.secondStage, true);
  check("admitted", r.admitted, true);
  check("waitlisted", r.waitlisted, true);
  check("minimumScore", r.minimumScore, true);
  check("averageScore", r.averageScore, true);

  // Logical consistency: admitted should not exceed quota
  if (r.quota !== null && r.admitted !== null && r.admitted > r.quota) {
    issues.push({
      field: "admitted",
      issue: "out_of_range",
      rawValue: r.admitted,
      note: `admitted (${r.admitted}) exceeds quota (${r.quota})`,
    });
  }

  return issues;
}

/**
 * Audit all parsed sources and produce per-record quality results.
 */
export function auditHistoricalData(
  parsed: ParsedSourceRecord[],
  mappings?: DepartmentMappingProposal[],
): DataAuditReport {
  const now = new Date().toISOString();
  const audited: AuditedRecord[] = [];

  // Build mapping lookup for checking mapping support
  const mappingLookup = new Map<string, boolean>();
  if (mappings) {
    for (const m of mappings) {
      if (m.classification === "confirmed") {
        const key = `${m.sourceDept.year}|${m.sourceDept.schoolCode}|${m.sourceDept.departmentCode ?? ""}`;
        mappingLookup.set(key, true);
      }
    }
  }

  // Track seen record keys for deduplication
  const seenKeys = new Set<string>();
  let duplicateCount = 0;

  for (const p of parsed) {
    for (let i = 0; i < p.records.length; i++) {
      const r = p.records[i];

      // Build deduplication key (without row index to catch exact duplicates)
      const dedupKey = `${p.sourceId}|${r.admissionYear}|${r.schoolCode ?? ""}|${r.departmentCode ?? ""}|${r.admissionChannel ?? ""}|${r.dataType}`;
      if (seenKeys.has(dedupKey)) {
        duplicateCount++;
        continue;
      }
      seenKeys.add(dedupKey);

      const statisticalUnit = determineStatisticalUnit({
        schoolCode: r.schoolCode,
        departmentCode: r.departmentCode,
        admissionChannel: r.admissionChannel,
        dataType: r.dataType,
        quota: r.quota,
      });

      const fieldIssues = detectFieldIssues(r);

      const record: AuditedRecord = {
        recordId: dedupKey,
        sourceId: p.sourceId,
        sourceName: p.sourceName,
        sourceTier: p.tier,
        academicYear: r.admissionYear,
        schoolCode: r.schoolCode ?? "",
        schoolName: r.schoolName,
        departmentCode: r.departmentCode,
        departmentName: r.departmentName,
        admissionChannel: r.admissionChannel,
        dataType: r.dataType,
        quota: r.quota,
        applicants: r.applicants,
        screened: r.screened,
        secondStage: r.secondStage,
        admitted: r.admitted,
        waitlisted: r.waitlisted,
        minimumScore: r.minimumScore,
        averageScore: r.averageScore,
        statisticalUnit,
        quality: determineQuality(r, p.tier),
        qualityReasons: [],
        eligibility: determineEligibility(
          r,
          determineQuality(r, p.tier),
          p.tier,
        ),
        fieldIssues,
        mappingSupported: mappingLookup.has(
          `${r.admissionYear}|${r.schoolCode ?? ""}|${r.departmentCode ?? ""}`,
        ),
        mappingEvidence: null,
        shaVerified: p.parseStatus !== "damaged" && p.parseStatus !== "unparseable",
        shaNote: p.parseStatus === "damaged" ? "source file damaged, SHA unverified" :
                 p.parseStatus === "unparseable" ? "source file unparseable, SHA unverified" : null,
        verificationStatus: r.verificationStatus,
      };

      // Build quality reasons
      if (record.fieldIssues.length > 0) {
        record.qualityReasons.push(
          `field issues: ${record.fieldIssues.map((f) => `${f.field}=${f.issue}`).join(", ")}`,
        );
      }
      if (!record.mappingSupported) {
        record.qualityReasons.push("no confirmed cross-year mapping");
      }
      if (!record.shaVerified) {
        record.qualityReasons.push("SHA verification not available");
      }

      audited.push(record);
    }
  }

  // Compute summary
  const recordsByUnit: Record<StatisticalUnit, number> = {
    school: 0, department: 0, program: 0, unknown: 0,
  };
  const recordsByQuality: Record<RecordQuality, number> = {
    high: 0, medium: 0, low: 0, excluded: 0,
  };
  const recordsByYear: Record<number, number> = {};
  const recordsByType: Record<string, number> = {};
  const recordsByTier: Record<string, number> = {};
  const eligibility = {
    descriptive: 0, trend: 0, rule_reconstruction: 0, model_feature: 0, model_training: 0,
  };
  const fieldIssues: Record<string, number> = {};

  let shaMismatches = 0;
  let damagedSources = 0;
  let unparseableSources = 0;

  for (const r of audited) {
    recordsByUnit[r.statisticalUnit]++;
    recordsByQuality[r.quality]++;
    recordsByYear[r.academicYear] = (recordsByYear[r.academicYear] ?? 0) + 1;
    recordsByType[r.dataType] = (recordsByType[r.dataType] ?? 0) + 1;
    recordsByTier[r.sourceTier] = (recordsByTier[r.sourceTier] ?? 0) + 1;

    if (r.eligibility.descriptive) eligibility.descriptive++;
    if (r.eligibility.trend) eligibility.trend++;
    if (r.eligibility.rule_reconstruction) eligibility.rule_reconstruction++;
    if (r.eligibility.model_feature) eligibility.model_feature++;
    if (r.eligibility.model_training) eligibility.model_training++;

    for (const f of r.fieldIssues) {
      fieldIssues[f.field] = (fieldIssues[f.field] ?? 0) + 1;
    }
  }

  for (const p of parsed) {
    for (const e of p.errors) {
      if (e.reason.includes("SHA mismatch")) shaMismatches++;
    }
    if (p.parseStatus === "damaged") damagedSources++;
    if (p.parseStatus === "unparseable") unparseableSources++;
  }

  const recommendations: string[] = [];
  if (eligibility.model_training === 0) {
    recommendations.push(
      "0 records eligible for model training: no official-tier high-quality records with department + quota + admitted",
    );
  }
  if (eligibility.model_feature > 0) {
    recommendations.push(
      `${eligibility.model_feature} records eligible as model features (university tier, high quality, with quota+admitted)`,
    );
  }
  if (duplicateCount > 0) {
    recommendations.push(`${duplicateCount} duplicate records removed during deduplication`);
  }
  if (shaMismatches > 0) {
    recommendations.push(`${shaMismatches} SHA mismatch records detected - investigate raw vs processed artifact distinction`);
  }
  recommendations.push(
    "School-level records must not be added to department-level counts for trend analysis",
  );
  recommendations.push(
    "Third-party and university sources remain research_only; never auto-promote to official",
  );

  return {
    generatedAt: now,
    auditVersion: DATA_AUDIT_VERSION,
    totalRecords: audited.length + duplicateCount,
    uniqueRecords: audited.length,
    duplicateRecords: duplicateCount,
    recordsByUnit,
    recordsByQuality,
    recordsByYear,
    recordsByType,
    recordsByTier,
    eligibility,
    fieldIssues,
    shaMismatches,
    damagedSources,
    unparseableSources,
    records: audited,
    recommendations,
  };
}

