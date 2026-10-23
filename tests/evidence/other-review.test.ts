/**
 * P5.15 Other item review workflow tests.
 */
import { describe, expect, it } from "vitest";
import {
  createOtherReviewRecord,
  proposeClassification,
  finalizeClassification,
  markUnclassifiable,
  summarizeOtherReview,
  type OtherReviewRecord,
} from "../../src/data/evidence/other-review";

function mkRecord(overrides: Partial<OtherReviewRecord> = {}): OtherReviewRecord {
  return {
    itemId: "item-1",
    itemName: "APCS",
    sourceText: "APCS|--|40%",
    departmentCode: "058222",
    departmentName: "資訊工程學系(APCS組)",
    schoolCode: "058",
    academicYear: 115,
    currentType: "other",
    candidateType: null,
    candidateRuleId: null,
    candidateBasis: null,
    status: "pending",
    decidedBy: null,
    decidedAt: null,
    decisionNotes: null,
    ruleVersion: "v0.1.0",
    createdAt: "2026-10-23T00:00:00Z",
    updatedAt: "2026-10-23T00:00:00Z",
    ...overrides,
  };
}

describe("createOtherReviewRecord", () => {
  it("starts pending", () => {
    const r = createOtherReviewRecord({
      itemId: "i1", itemName: "APCS", sourceText: null, departmentCode: null,
      departmentName: null, schoolCode: null, academicYear: 115, ruleVersion: "v0.1.0",
    });
    expect(r.status).toBe("pending");
    expect(r.candidateType).toBeNull();
    expect(r.currentType).toBe("other");
  });
});

describe("proposeClassification", () => {
  it("moves to in_review with candidate", () => {
    const r = proposeClassification(mkRecord(), "practical", "IT-04", "contains 術科");
    expect(r.status).toBe("in_review");
    expect(r.candidateType).toBe("practical");
    expect(r.candidateRuleId).toBe("IT-04");
  });
});

describe("finalizeClassification", () => {
  it("moves to classified", () => {
    const proposed = proposeClassification(mkRecord(), "practical", "IT-04", "basis");
    const r = finalizeClassification(proposed, "human-1", "confirmed by source");
    expect(r.status).toBe("classified");
    expect(r.decidedBy).toBe("human-1");
    expect(r.decisionNotes).toBe("confirmed by source");
    expect(r.decidedAt).not.toBeNull();
  });
});

describe("markUnclassifiable", () => {
  it("moves to unclassifiable", () => {
    const r = markUnclassifiable(mkRecord(), "human-1", "insufficient evidence");
    expect(r.status).toBe("unclassifiable");
    expect(r.decisionNotes).toBe("insufficient evidence");
  });
});

describe("summarizeOtherReview", () => {
  it("counts by status", () => {
    const s = summarizeOtherReview([
      mkRecord({ status: "pending" }),
      mkRecord({ itemId: "i2", status: "classified" }),
      mkRecord({ itemId: "i3", status: "unclassifiable" }),
      mkRecord({ itemId: "i4", status: "pending" }),
    ]);
    expect(s.total).toBe(4);
    expect(s.pendingCount).toBe(2);
    expect(s.classifiedCount).toBe(1);
    expect(s.unclassifiableCount).toBe(1);
  });
});