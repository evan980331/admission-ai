import { describe, expect, it } from "vitest";
import {
  validateDataset,
  compareField,
  summarizeComparisons,
  secondReviewConsistency,
  type GroundTruthDataset,
  type GroundTruthField,
} from "../src/data/sieve/ground-truth";

function makeField(over: Partial<GroundTruthField> = {}): GroundTruthField {
  return {
    year: 114,
    schoolCode: "008",
    rowId: "008012",
    departmentCode: "008012",
    field: "quota",
    value: "68",
    status: "confirmed",
    provenance: {
      sourceSha256: "a".repeat(64),
      academicYear: 114,
      schoolCode: "008",
      imagePath: "data/raw/official/114/apply-sieve/report/114_008.png",
      capturedAt: null,
      parserVersion: "photo-standardize-v0.1.0",
      dataVersion: "p611-gt-v1",
    },
    notes: null,
    secondReviewBy: null,
    secondReviewAgreed: null,
    ...over,
  };
}

describe("P6.11 ground truth", () => {
  it("validates a clean dataset", () => {
    const ds: GroundTruthDataset = {
      version: "p611-gt-v1",
      generatedAt: "2026-10-27T00:00:00Z",
      researchOnly: true,
      records: [makeField()],
    };
    expect(validateDataset(ds).ok).toBe(true);
  });

  it("rejects missing research-only flag", () => {
    const ds = {
      version: "v",
      generatedAt: "x",
      researchOnly: false,
      records: [makeField()],
    } as unknown as GroundTruthDataset;
    expect(validateDataset(ds).ok).toBe(false);
  });

  it("rejects provenance year mismatch", () => {
    const f = makeField();
    f.provenance.academicYear = 113;
    const ds: GroundTruthDataset = { version: "v", generatedAt: "x", researchOnly: true, records: [f] };
    expect(validateDataset(ds).ok).toBe(false);
  });

  it("does not count unreadable fields as comparable", () => {
    const f = makeField({ status: "unreadable", value: null });
    const cmp = compareField(f, "68");
    expect(cmp.comparable).toBe(false);
    expect(cmp.correct).toBeNull();
    const s = summarizeComparisons([cmp]);
    expect(s.compared).toBe(0);
  });

  it("counts confirmed mismatch as incorrect", () => {
    const f = makeField();
    const cmp = compareField(f, "70");
    expect(cmp.comparable).toBe(true);
    expect(cmp.correct).toBe(false);
  });

  it("measures second review consistency", () => {
    const f1 = makeField({ secondReviewBy: "reviewer2", secondReviewAgreed: true });
    const f2 = makeField({ rowId: "008013", secondReviewBy: "reviewer2", secondReviewAgreed: false });
    const r = secondReviewConsistency([f1, f2]);
    expect(r.reviewed).toBe(2);
    expect(r.agreed).toBe(1);
    expect(r.consistency).toBe(0.5);
  });
});
