/**
 * P6.11 獨立標準答案 schema 與驗證輔助 (research_only, pure functions, no I/O).
 *
 * 標準答案必須與被評估 OCR 輸出分離保存。每個欄位記錄來源照片 SHA-256、
 * 年份、學校代碼、資料列位置、欄位名稱、人工確認值及確認狀態。
 * 看不清楚的欄位標記 unreadable / unresolved，不可猜值。
 */

export const GROUND_TRUTH_VERSION = "p611-ground-truth-v0.1.0";

export type GroundTruthStatus = "confirmed" | "unreadable" | "unresolved" | "cross-validated";

export interface GroundTruthProvenance {
  sourceSha256: string;
  academicYear: number;
  schoolCode: string;
  imagePath: string;
  capturedAt: string | null;
  parserVersion: string | null;
  dataVersion: string;
}

export interface GroundTruthField {
  year: number;
  schoolCode: string;
  rowId: string;
  departmentCode: string | null;
  field: string;
  value: string | null;
  status: GroundTruthStatus;
  provenance: GroundTruthProvenance;
  notes: string | null;
  secondReviewBy: string | null;
  secondReviewAgreed: boolean | null;
}

export interface GroundTruthDataset {
  version: string;
  generatedAt: string;
  researchOnly: true;
  records: GroundTruthField[];
}

export function validateProvenance(p: GroundTruthProvenance): string[] {
  const errors: string[] = [];
  if (!/^[0-9a-f]{64}$/i.test(p.sourceSha256)) errors.push("invalid-sha256");
  if (!Number.isInteger(p.academicYear) || p.academicYear < 100) errors.push("invalid-academic-year");
  if (!/^\d{3}$/.test(p.schoolCode)) errors.push("invalid-school-code");
  if (!p.imagePath) errors.push("missing-image-path");
  if (!p.dataVersion) errors.push("missing-data-version");
  return errors;
}

export function validateField(f: GroundTruthField): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(f.year) || f.year < 100) errors.push("invalid-year");
  if (!/^\d{3}$/.test(f.schoolCode)) errors.push("invalid-school-code");
  if (!f.rowId) errors.push("missing-row-id");
  if (!f.field) errors.push("missing-field");
  if (f.status !== "confirmed" && f.status !== "unreadable" && f.status !== "unresolved" && f.status !== "cross-validated") {
    errors.push("invalid-status");
  }
  if (f.status === "confirmed" && f.value === null && f.field !== "genderRequirement") {
    // null is allowed only as missing; confirmed null must be explicit missing, still ok but flagged
  }
  errors.push(...validateProvenance(f.provenance).map((e) => `provenance:${e}`));
  if (f.provenance.academicYear !== f.year) errors.push("provenance-year-mismatch");
  if (f.provenance.schoolCode !== f.schoolCode) errors.push("provenance-school-mismatch");
  return errors;
}

export function validateDataset(d: GroundTruthDataset): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!d.researchOnly) errors.push("research-only-required");
  if (!d.version) errors.push("missing-version");
  if (!Array.isArray(d.records)) errors.push("records-not-array");
  const seen = new Set<string>();
  for (const r of d.records ?? []) {
    const e = validateField(r);
    if (e.length) errors.push(`${r.rowId ?? "?"}/${r.field ?? "?"}: ${e.join(",")}`);
    const key = `${r.year}|${r.schoolCode}|${r.rowId}|${r.field}`;
    if (seen.has(key)) errors.push(`duplicate-ground-truth-key:${key}`);
    seen.add(key);
  }
  return { ok: errors.length === 0, errors };
}

/**
 * 比較候選值與標準答案。標準答案為 unreadable/unresolved 時不計入分母。
 */
export interface FieldComparison {
  year: number;
  schoolCode: string;
  rowId: string;
  field: string;
  candidate: string | null;
  groundTruth: string | null;
  gtStatus: GroundTruthStatus;
  comparable: boolean;
  correct: boolean | null;
}

export function compareField(
  gt: GroundTruthField,
  candidateValue: string | null,
): FieldComparison {
  const comparable = gt.status === "confirmed" || gt.status === "cross-validated";
  let correct: boolean | null = null;
  if (comparable) {
    correct = normalizeForCompare(gt.value) === normalizeForCompare(candidateValue);
  }
  return {
    year: gt.year,
    schoolCode: gt.schoolCode,
    rowId: gt.rowId,
    field: gt.field,
    candidate: candidateValue,
    groundTruth: gt.value,
    gtStatus: gt.status,
    comparable,
    correct,
  };
}

function normalizeForCompare(v: string | null): string {
  if (v === null) return "__NULL__";
  return v.trim();
}

export function summarizeComparisons(comparisons: FieldComparison[]): {
  compared: number;
  correct: number;
  notComparable: number;
  accuracy: number | null;
} {
  const comparable = comparisons.filter((c) => c.comparable);
  const correct = comparable.filter((c) => c.correct === true).length;
  return {
    compared: comparable.length,
    correct,
    notComparable: comparisons.length - comparable.length,
    accuracy: comparable.length > 0 ? correct / comparable.length : null,
  };
}

export function secondReviewConsistency(fields: GroundTruthField[]): {
  reviewed: number;
  agreed: number;
  consistency: number | null;
} {
  const reviewed = fields.filter((f) => f.secondReviewBy !== null);
  const agreed = reviewed.filter((f) => f.secondReviewAgreed === true).length;
  return {
    reviewed: reviewed.length,
    agreed,
    consistency: reviewed.length > 0 ? agreed / reviewed.length : null,
  };
}
