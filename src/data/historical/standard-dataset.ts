/**
 * P6.5 Standard historical dataset builder (research_only, read-only).
 *
 * Builds a standard historical dataset from audited records with:
 *   - Clear statistical unit labels
 *   - Source provenance and verification status
 *   - Research eligibility per use case
 *   - Quality flags
 *
 * Output is a machine-readable JSON dataset plus a human-readable Markdown
 * report. No DB access. No production writes.
 */

import type { AuditedRecord, RecordQuality, StatisticalUnit } from "./data-audit";
import type { AuditedMapping } from "./mapping-audit";

export const STANDARD_DATASET_VERSION = "standard-dataset-v0.1.0";

/** Research use-case qualification. */
export type ResearchQualification =
  | "descriptive"      // 可供描述性統計
  | "trend"            // 可供歷史趨勢比較
  | "rule_reconstruction" // 可供招生規則重建
  | "model_feature"    // 可供模型特徵候選
  | "model_training"   // 可供錄取機率模型訓練
  | "excluded";        // 禁止使用

/** Standard dataset record. */
export interface StandardRecord {
  recordId: string;
  academicYear: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string | null;
  dataType: string;
  statisticalUnit: StatisticalUnit;
  quota: number | null;
  applicants: number | null;
  screened: number | null;
  secondStage: number | null;
  admitted: number | null;
  waitlisted: number | null;
  minimumScore: string | null;
  averageScore: string | null;
  sourceId: string;
  sourceName: string;
  sourceTier: string;
  verificationStatus: string;
  shaVerified: boolean;
  quality: RecordQuality;
  qualification: ResearchQualification;
  fieldIssuesCount: number;
  mappingSupported: boolean;
  notes: string[];
}

/** Dataset summary. */
export interface StandardDatasetSummary {
  totalRecords: number;
  recordsByUnit: Record<StatisticalUnit, number>;
  recordsByQualification: Record<ResearchQualification, number>;
  recordsByYear: Record<number, number>;
  recordsByType: Record<string, number>;
  recordsByTier: Record<string, number>;
  modelTrainingRecords: number;
  modelFeatureRecords: number;
  trendRecords: number;
  descriptiveRecords: number;
  excludedRecords: number;
}

/** Standard dataset. */
export interface StandardDataset {
  generatedAt: string;
  datasetVersion: string;
  summary: StandardDatasetSummary;
  records: StandardRecord[];
  excludedReasons: Record<string, number>;
  recommendations: string[];
}

/**
 * Determine research qualification for a record.
 */
function determineQualification(r: AuditedRecord): ResearchQualification {
  if (r.eligibility.model_training) return "model_training";
  if (r.eligibility.model_feature) return "model_feature";
  if (r.eligibility.trend) return "trend";
  if (r.eligibility.rule_reconstruction) return "rule_reconstruction";
  if (r.eligibility.descriptive) return "descriptive";
  return "excluded";
}

/**
 * Build standard dataset from audited records.
 */
export function buildStandardDataset(
  audited: AuditedRecord[],
  mappings?: AuditedMapping[],
): StandardDataset {
  const now = new Date().toISOString();

  // Build mapping lookup
  const mappingLookup = new Map<string, boolean>();
  if (mappings) {
    for (const m of mappings) {
      if (m.researchUsable) {
        const key = `${m.sourceYear}|${m.schoolCode}|${m.sourceDept.departmentCode ?? ""}`;
        mappingLookup.set(key, true);
      }
    }
  }

  const records: StandardRecord[] = [];
  const excludedReasons: Record<string, number> = {};

  for (const r of audited) {
    const qualification = determineQualification(r);

    if (qualification === "excluded") {
      const reason = r.qualityReasons.join("; ") || "low quality";
      excludedReasons[reason] = (excludedReasons[reason] ?? 0) + 1;
    }

    records.push({
      recordId: r.recordId,
      academicYear: r.academicYear,
      schoolCode: r.schoolCode,
      schoolName: r.schoolName,
      departmentCode: r.departmentCode,
      departmentName: r.departmentName,
      admissionChannel: r.admissionChannel,
      dataType: r.dataType,
      statisticalUnit: r.statisticalUnit,
      quota: r.quota,
      applicants: r.applicants,
      screened: r.screened,
      secondStage: r.secondStage,
      admitted: r.admitted,
      waitlisted: r.waitlisted,
      minimumScore: r.minimumScore,
      averageScore: r.averageScore,
      sourceId: r.sourceId,
      sourceName: r.sourceName,
      sourceTier: r.sourceTier,
      verificationStatus: r.verificationStatus,
      shaVerified: r.shaVerified,
      quality: r.quality,
      qualification,
      fieldIssuesCount: r.fieldIssues.length,
      mappingSupported: r.mappingSupported,
      notes: [...r.qualityReasons],
    });
  }

  // Compute summary
  const recordsByUnit: Record<StatisticalUnit, number> = {
    school: 0, department: 0, program: 0, unknown: 0,
  };
  const recordsByQualification: Record<ResearchQualification, number> = {
    descriptive: 0, trend: 0, rule_reconstruction: 0, model_feature: 0, model_training: 0, excluded: 0,
  };
  const recordsByYear: Record<number, number> = {};
  const recordsByType: Record<string, number> = {};
  const recordsByTier: Record<string, number> = {};

  let modelTrainingRecords = 0;
  let modelFeatureRecords = 0;
  let trendRecords = 0;
  let descriptiveRecords = 0;
  let excludedRecords = 0;

  for (const r of records) {
    recordsByUnit[r.statisticalUnit]++;
    recordsByQualification[r.qualification]++;
    recordsByYear[r.academicYear] = (recordsByYear[r.academicYear] ?? 0) + 1;
    recordsByType[r.dataType] = (recordsByType[r.dataType] ?? 0) + 1;
    recordsByTier[r.sourceTier] = (recordsByTier[r.sourceTier] ?? 0) + 1;

    if (r.qualification === "model_training") modelTrainingRecords++;
    if (r.qualification === "model_feature") modelFeatureRecords++;
    if (r.qualification === "trend") trendRecords++;
    if (r.qualification === "descriptive") descriptiveRecords++;
    if (r.qualification === "excluded") excludedRecords++;
  }

  const summary: StandardDatasetSummary = {
    totalRecords: records.length,
    recordsByUnit,
    recordsByQualification,
    recordsByYear,
    recordsByType,
    recordsByTier,
    modelTrainingRecords,
    modelFeatureRecords,
    trendRecords,
    descriptiveRecords,
    excludedRecords,
  };

  const recommendations: string[] = [];
  if (modelTrainingRecords === 0) {
    recommendations.push(
      "0 records qualify for model training: historical data lacks official-tier verified records with complete quota/admitted fields",
    );
  }
  if (modelFeatureRecords > 0) {
    recommendations.push(
      `${modelFeatureRecords} records qualify as model features but lack label completeness for supervised training`,
    );
  }
  if (trendRecords > 0) {
    recommendations.push(
      `${trendRecords} records qualify for historical trend analysis (department-level with confirmed mappings)`,
    );
  }
  if (excludedRecords > 0) {
    recommendations.push(
      `${excludedRecords} records are excluded from all research uses; review exclusion reasons`,
    );
  }
  recommendations.push(
    "School-level records must not be aggregated with department-level records for trend analysis",
  );
  recommendations.push(
    "Model training requires official-tier sources with evidence_verified status; currently 0 records qualify",
  );

  return {
    generatedAt: now,
    datasetVersion: STANDARD_DATASET_VERSION,
    summary,
    records,
    excludedReasons,
    recommendations,
  };
}

