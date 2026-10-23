/**
 * P5.15 Classification evidence verification tests.
 */
import { describe, expect, it } from "vitest";
import {
  createUnverifiedEvidence,
  markSourcePresent,
  markRuleMatched,
  verifyEvidence,
  markNeedsReview,
  isEvidenceEligibleForBackfill,
  summarizeEvidence,
  type ClassificationEvidence,
} from "../../src/data/evidence/classification-evidence";

function mkEvidence(overrides: Partial<ClassificationEvidence> = {}): ClassificationEvidence {
  return {
    itemId: "item-1",
    itemName: "面試",
    sourceText: "面試",
    predictedType: "interview",
    ruleId: "IT-01",
    ruleVersion: "v0.1.0",
    status: "unverified",
    verifiedAt: null,
    verifier: null,
    verificationMethod: null,
    sourceHash: null,
    notes: null,
    createdAt: "2026-10-23T00:00:00Z",
    updatedAt: "2026-10-23T00:00:00Z",
    ...overrides,
  };
}

describe("createUnverifiedEvidence", () => {
  it("starts unverified even with sourceText", () => {
    const e = createUnverifiedEvidence("i1", "面試", "面試", "interview", "IT-01", "v0.1.0");
    expect(e.status).toBe("unverified");
    expect(e.verifier).toBeNull();
  });
});

describe("markSourcePresent", () => {
  it("sets source_present when text exists", () => {
    const e = markSourcePresent(mkEvidence());
    expect(e.status).toBe("source_present");
    expect(e.status).not.toBe("evidence_verified");
  });
  it("stays unverified when no text", () => {
    const e = markSourcePresent(mkEvidence({ sourceText: null }));
    expect(e.status).toBe("unverified");
  });
});

describe("markRuleMatched", () => {
  it("sets rule_matched", () => {
    const e = markRuleMatched(mkEvidence());
    expect(e.status).toBe("rule_matched");
  });
});

describe("verifyEvidence", () => {
  it("sets evidence_verified with required fields", () => {
    const e = verifyEvidence(mkEvidence(), {
      itemId: "i1",
      itemName: "面試",
      sourceText: "面試",
      predictedType: "interview",
      ruleId: "IT-01",
      ruleVersion: "v0.1.0",
      verificationMethod: "source_cross_check",
      verifier: "human-1",
      sourceHash: "abc123",
    });
    expect(e.status).toBe("evidence_verified");
    expect(e.verifier).toBe("human-1");
    expect(e.sourceHash).toBe("abc123");
    expect(e.verifiedAt).not.toBeNull();
  });
  it("throws when missing verifier", () => {
    expect(() => verifyEvidence(mkEvidence(), {
      itemId: "i1", itemName: "x", sourceText: null, predictedType: null, ruleId: null, ruleVersion: "v",
      verificationMethod: "", verifier: "", sourceHash: "",
    })).toThrow(/verifier/);
  });
});

describe("markNeedsReview", () => {
  it("sets needs_review", () => {
    const e = markNeedsReview(mkEvidence(), "unclear name");
    expect(e.status).toBe("needs_review");
    expect(e.notes).toBe("unclear name");
  });
});

describe("isEvidenceEligibleForBackfill", () => {
  it("only evidence_verified passes", () => {
    expect(isEvidenceEligibleForBackfill(mkEvidence({ status: "evidence_verified" }))).toBe(true);
    expect(isEvidenceEligibleForBackfill(mkEvidence({ status: "rule_matched" }))).toBe(false);
    expect(isEvidenceEligibleForBackfill(mkEvidence({ status: "source_present" }))).toBe(false);
    expect(isEvidenceEligibleForBackfill(mkEvidence({ status: "unverified" }))).toBe(false);
  });
});

describe("summarizeEvidence", () => {
  it("counts statuses", () => {
    const s = summarizeEvidence([
      mkEvidence({ status: "evidence_verified" }),
      mkEvidence({ status: "unverified" }),
      mkEvidence({ status: "evidence_verified" }),
    ]);
    expect(s.evidence_verified).toBe(2);
    expect(s.unverified).toBe(1);
    expect(s.needs_review).toBe(0);
  });
});