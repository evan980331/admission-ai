import { describe, expect, it } from "vitest";
import {
  GroundTruthDataset,
  GroundTruthField,
  GroundTruthStatus,
  GROUND_TRUTH_VERSION,
  validateDataset,
  validateField,
  compareField,
  summarizeComparisons,
  secondReviewConsistency,
} from "@/data/sieve/ground-truth";

describe("ground-truth schema", () => {
  const baseField: GroundTruthField = {
    year: 114,
    schoolCode: "001",
    rowId: "001032",
    departmentCode: "001032",
    field: "quota",
    value: "23",
    status: "confirmed",
    provenance: {
      sourceSha256: "a".repeat(64),
      academicYear: 114,
      schoolCode: "001",
      imagePath: "data/raw/official/114/apply-sieve/report/114_001.png",
      capturedAt: "2026-10-27T00:00:00Z",
      parserVersion: "v1",
      dataVersion: "p611-gt-v1",
    },
    notes: null,
    secondReviewBy: null,
    secondReviewAgreed: null,
  };

  it("validates a clean field", () => {
    const errors = validateField(baseField);
    expect(errors).toHaveLength(0);
  });

  it("rejects invalid SHA-256", () => {
    const f = { ...baseField, provenance: { ...baseField.provenance, sourceSha256: "invalid" } };
    const errors: string[] = validateField(f);
    expect(errors.some((e: string) => e.includes("invalid-sha256"))).toBe(true);
  });

  it("rejects provenance year mismatch", () => {
    const f = { ...baseField, provenance: { ...baseField.provenance, academicYear: 113 } };
    const errors: string[] = validateField(f);
    expect(errors.some((e: string) => e.includes("provenance-year-mismatch"))).toBe(true);
  });

  it("rejects invalid status", () => {
    const f = { ...baseField, status: "unknown" as GroundTruthStatus };
    const errors: string[] = validateField(f);
    expect(errors.some((e: string) => e.includes("invalid-status"))).toBe(true);
  });

  it("validates a clean dataset", () => {
    const ds: GroundTruthDataset = {
      version: GROUND_TRUTH_VERSION,
      generatedAt: "2026-10-27T00:00:00Z",
      researchOnly: true,
      records: [baseField],
    };
    const result = validateDataset(ds);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects missing researchOnly flag", () => {
    const ds = {
      version: GROUND_TRUTH_VERSION,
      generatedAt: "2026-10-27T00:00:00Z",
      researchOnly: false,
      records: [baseField],
    } as unknown as GroundTruthDataset;
    const result = validateDataset(ds);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("research-only-required"))).toBe(true);
  });

  it("compareField: unreadable is not comparable", () => {
    const f = { ...baseField, status: "unreadable" as GroundTruthStatus, value: null };
    const cmp = compareField(f, "23");
    expect(cmp.comparable).toBe(false);
    expect(cmp.correct).toBeNull();
  });

  it("compareField: confirmed match is correct", () => {
    const cmp = compareField(baseField, "23");
    expect(cmp.comparable).toBe(true);
    expect(cmp.correct).toBe(true);
  });

  it("compareField: confirmed mismatch is incorrect", () => {
    const cmp = compareField(baseField, "99");
    expect(cmp.comparable).toBe(true);
    expect(cmp.correct).toBe(false);
  });

  it("summarizeComparisons excludes unreadable from denominator", () => {
    const cmp1 = compareField(baseField, "23");
    const f2 = { ...baseField, rowId: "001033", status: "unreadable" as GroundTruthStatus, value: null };
    const cmp2 = compareField(f2, "99");
    const summary = summarizeComparisons([cmp1, cmp2]);
    expect(summary.compared).toBe(1);
    expect(summary.correct).toBe(1);
    expect(summary.notComparable).toBe(1);
    expect(summary.accuracy).toBe(1.0);
  });

  it("secondReviewConsistency calculates agreement", () => {
    const f1 = { ...baseField, rowId: "001032", secondReviewBy: "reviewer2", secondReviewAgreed: true };
    const f2 = { ...baseField, rowId: "001033", secondReviewBy: "reviewer2", secondReviewAgreed: false };
    const result = secondReviewConsistency([f1, f2]);
    expect(result.reviewed).toBe(2);
    expect(result.agreed).toBe(1);
    expect(result.consistency).toBe(0.5);
  });

  it("secondReviewConsistency returns null when no reviews", () => {
    const result = secondReviewConsistency([baseField]);
    expect(result.reviewed).toBe(0);
    expect(result.consistency).toBeNull();
  });
});
