/**
 * P7.7 Human Review Store — unit tests.
 *
 * Covers:
 *   - Same anomaly re-imported does not create duplicate review IDs.
 *   - Items from different sources are not merged.
 *   - Multiple candidates for the same department do not auto-select first.
 *   - Missing (null) name is not treated as sufficient evidence of a
 *     different department.
 *   - OCR format differences (abbreviation vs full name, half/full-width)
 *     are not classified as OCR errors.
 *   - Cross-year rule changes are not auto-classified as data errors.
 *   - Review status transitions follow the allowed lifecycle.
 *   - Review history is not lost when the queue is regenerated.
 *   - Disposition suggestions are stored separately from formal data.
 *   - Report statistics match the detail counts.
 *   - Output is reproducible for the same input.
 *   - Missing path / source SHA / anomalyId is explicitly flagged.
 */

import {
  buildP77Queue,
  buildPhotoIndex,
  validateP77Decision,
  submitP77Decision,
  loadP77Decisions,
  countByStatus,
  countByIssueType,
  pendingReview,
  confirmedIssues,
  hasDecision,
  findP77SourceAnomaly,
  type P77Action,
  type P77SubmitInput,
  type P77ReviewRecord,
  type P75Anomaly,
} from "../src/data/historical/p77-review-store";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeEach, afterEach } from "vitest";

const originalResearchRoot = process.env.REVIEW_RESEARCH_ROOT;
let testResearchRoot: string | null = null;

function anomaly(overrides: Partial<P75Anomaly> = {}): P75Anomaly {
  return {
    anomalyId: overrides.anomalyId ?? "p75:test-anomaly-1",
    year: overrides.year ?? 114,
    schoolCode: overrides.schoolCode ?? "001",
    schoolName: overrides.schoolName ?? "國立臺灣大學",
    departmentCode: overrides.departmentCode ?? "001012",
    departmentName: overrides.departmentName ?? "中國文學系",
    admissionChannel: overrides.admissionChannel ?? "application",
    variantIndex: overrides.variantIndex ?? null,
    field: overrides.field ?? "quota",
    category: overrides.category ?? "identity_mapping_issue",
    priority: overrides.priority ?? "medium",
    matchConfidence: overrides.matchConfidence ?? "high",
    matchStatus: overrides.matchStatus ?? "matched",
    historicValue: overrides.historicValue ?? null,
    ref115Value: overrides.ref115Value ?? null,
    diff: overrides.diff ?? null,
    mappingBasis: overrides.mappingBasis ?? ["same code in 115 and history"],
    sourceFile: overrides.sourceFile ?? "data/processed/rules/application-rules-114.json",
    sourceUrl: overrides.sourceUrl ?? null,
    sourceSha256: overrides.sourceSha256 ?? null,
    ocrRaw: overrides.ocrRaw ?? null,
    structuredValue: overrides.structuredValue ?? null,
    ruleTriggered: overrides.ruleTriggered ?? "test rule",
    supportingEvidence: overrides.supportingEvidence ?? [],
    contradictingEvidence: overrides.contradictingEvidence ?? [],
    verificationStatus: overrides.verificationStatus ?? "unconfirmed",
    needsHumanReview: overrides.needsHumanReview ?? true,
    reviewerNotes: overrides.reviewerNotes ?? null,
    ...overrides,
  };
}

function clearStore(): void {
  if (testResearchRoot) fs.rmSync(testResearchRoot, { recursive: true, force: true });
  testResearchRoot = fs.mkdtempSync(path.join(os.tmpdir(), "admission-ai-p77-review-"));
  process.env.REVIEW_RESEARCH_ROOT = testResearchRoot!;
}

afterEach(() => {
  if (testResearchRoot) fs.rmSync(testResearchRoot, { recursive: true, force: true });
  testResearchRoot = null;
  if (originalResearchRoot === undefined) delete process.env.REVIEW_RESEARCH_ROOT;
  else process.env.REVIEW_RESEARCH_ROOT = originalResearchRoot;
});

/** ------------------------------------------------------------------ */
/* Deduplication                                                        */
/** ------------------------------------------------------------------ */

describe("P7.7 deduplication", () => {
  beforeEach(clearStore);

  it("same anomalyId re-imported does not create duplicate review IDs", () => {
    const a = anomaly({ anomalyId: "p75:dup-1" });
    const result = buildP77Queue([a, a, a]);
    expect(result.totalAnomalies).toBe(3);
    expect(result.uniqueAnomalies).toBe(1);
    const ids = result.queueItems.map((q) => q.reviewId);
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toBe("p75:dup-1");
  });

  it("distinct anomalyIds stay distinct even with identical year/school/dept", () => {
    const a1 = anomaly({ anomalyId: "p75:distinct-1", departmentCode: "001012" });
    const a2 = anomaly({ anomalyId: "p75:distinct-2", departmentCode: "001012" });
    const result = buildP77Queue([a1, a2]);
    expect(result.uniqueAnomalies).toBe(2);
    expect(result.queueItems.map((q) => q.reviewId)).toEqual(["p75:distinct-1", "p75:distinct-2"]);
  });

  it("duplicates are legitimate multi-row occurrences sharing one review item", () => {
    const a1 = anomaly({ anomalyId: "p75:shared-1", departmentCode: "001012", field: "quota", variantIndex: 1 });
    const a2 = anomaly({ anomalyId: "p75:shared-1", departmentCode: "001012", field: "quota", variantIndex: 2 });
    const result = buildP77Queue([a1, a2]);
    expect(result.uniqueAnomalies).toBe(1);
    expect(result.queueItems[0].diff).toBeNull();
  });

  it("splits one anomalyId reused with changed source or difference content", () => {
    const a1 = anomaly({ anomalyId: "p75:changed-content", sourceSha256: "a".repeat(64), diff: "old value" });
    const a2 = anomaly({ anomalyId: "p75:changed-content", sourceSha256: "b".repeat(64), diff: "new value" });
    const result = buildP77Queue([a1, a2]);
    expect(result.uniqueAnomalies).toBe(2);
    expect(result.queueItems[0].reviewId).not.toBe(result.queueItems[1].reviewId);
    expect(result.queueItems.map((item) => item.sourceAnomalyId)).toEqual([
      "p75:changed-content",
      "p75:changed-content",
    ]);
  });

  it("keeps a prior decision attached to the matching evidence variant", () => {
    const first = anomaly({
      anomalyId: "p75:variant-history",
      category: "ocr_suspected_error",
      historicValue: "A",
      structuredValue: "A",
      diff: "A vs B",
    });
    const second = anomaly({
      anomalyId: "p75:variant-history",
      category: "ocr_suspected_error",
      historicValue: "C",
      structuredValue: "C",
      diff: "C vs D",
    });
    const sourceFingerprint = buildP77Queue([first]).queueItems[0].sourceFingerprint;
    submitP77Decision({
      reviewId: first.anomalyId,
      sourceAnomalyId: first.anomalyId,
      action: "start_review",
      reviewContext: first,
      sourceFingerprint,
    });
    submitP77Decision({
      reviewId: first.anomalyId,
      sourceAnomalyId: first.anomalyId,
      action: "needs_evidence",
      reviewContext: first,
      sourceFingerprint,
      reason: "photo unavailable",
    });

    const result = buildP77Queue([first, second], loadP77Decisions());
    const preserved = result.queueItems.find((item) => item.sourceFingerprint === sourceFingerprint)!;
    const newVariant = result.queueItems.find((item) => item.sourceFingerprint !== sourceFingerprint)!;
    expect(preserved.reviewId).toBe(first.anomalyId);
    expect(preserved.status).toBe("needs_more_evidence");
    expect(newVariant.reviewId).toContain(":variant:");
    expect(newVariant.status).toBe("pending");
  });
});

/** ------------------------------------------------------------------ */
/* Source separation                                                    */
/** ------------------------------------------------------------------ */

describe("P7.7 source separation", () => {
  beforeEach(clearStore);

  it("items from different sources are not merged", () => {
    const a1 = anomaly({
      anomalyId: "p75:src-1",
      departmentCode: "001012",
      sourceFile: "data/processed/rules/application-rules-114.json",
      sourceSha256: "sha-114",
    });
    const a2 = anomaly({
      anomalyId: "p75:src-2",
      departmentCode: "001012",
      sourceFile: "data/processed/rules/application-rules-115.json",
      sourceSha256: "sha-115",
    });
    const result = buildP77Queue([a1, a2]);
    expect(result.uniqueAnomalies).toBe(2);
    const q1 = result.queueItems.find((q) => q.reviewId === "p75:src-1")!;
    const q2 = result.queueItems.find((q) => q.reviewId === "p75:src-2")!;
    expect(q1.sourceSha256).toBe("sha-114");
    expect(q2.sourceSha256).toBe("sha-115");
  });
});

/** ------------------------------------------------------------------ */
/* Multiple candidates do not auto-select first                         */
/** ------------------------------------------------------------------ */

describe("P7.7 multiple candidates", () => {
  beforeEach(clearStore);

  it("same department with two different fields keeps both as separate reviews", () => {
    const a1 = anomaly({ anomalyId: "p75:cand-1", departmentCode: "001012", field: "quota" });
    const a2 = anomaly({ anomalyId: "p75:cand-2", departmentCode: "001012", field: "screening_subjects" });
    // Both reference same dept code but are different anomalies (different fields).
    const result = buildP77Queue([a1, a2]);
    expect(result.uniqueAnomalies).toBe(2);
    // Neither is auto-selected as "the" candidate; both remain pending for review.
    for (const q of result.queueItems) expect(q.status).toBe("pending");
  });
});

/** ------------------------------------------------------------------ */
/* Missing name is not sufficient evidence                              */
/** ------------------------------------------------------------------ */

describe("P7.7 missing name semantics", () => {
  beforeEach(clearStore);

  it("null history name with matching 115 name is NOT flagged as identifier_conflict", () => {
    const a = anomaly({
      anomalyId: "p75:null-name",
      category: "identity_mapping_issue",
      matchStatus: "matched",
      diff: "history department name missing (null) for code 001012; treat as insufficient_evidence not code reuse",
      priority: "medium",
    });
    const result = buildP77Queue([a]);
    expect(result.uniqueAnomalies).toBe(1);
    const q = result.queueItems[0];
    expect(q.status).toBe("pending");
    expect(q.priority).toBe("medium");
    expect(q.diff).toContain("insufficient_evidence not code reuse");
  });

  it("genuine non-null name difference is flagged as identifier_conflict high priority", () => {
    const a = anomaly({
      anomalyId: "p75:genuine-conflict",
      category: "identity_mapping_issue",
      matchStatus: "identifier_conflict",
      priority: "high",
      diff: "code reuse suspected: department code 002452 maps to different non-null names across years",
    });
    const result = buildP77Queue([a]);
    const q = result.queueItems[0];
    expect(q.priority).toBe("high");
    expect(q.status).toBe("pending");
    expect(q.needsHumanReview).toBe(true);
  });
});

/** ------------------------------------------------------------------ */
/* OCR format differences                                               */
/** ------------------------------------------------------------------ */

describe("P7.7 OCR format differences", () => {
  beforeEach(clearStore);

  it("abbreviation vs full name is NOT classified as OCR error", () => {
    const a = anomaly({
      anomalyId: "p75:ocr-norm",
      category: "insufficient_evidence",
      field: "raw_fields.filter_1 vs ocr_filter_1",
      diff: 'filter_1="社=11" vs ocr_filter_1="社會11"',
      ruleTriggered: "parser normalized form vs OCR raw text: abbreviation / full-width-symbol normalization difference, not a confirmed OCR error",
      priority: "low",
    });
    const result = buildP77Queue([a]);
    const q = result.queueItems[0];
    expect(q.issueType).toBe("other"); // insufficient_evidence maps to 'other'
    expect(q.priority).toBe("low");
    expect(q.ruleTriggered).toContain("not a confirmed OCR error");
  });

  it("genuine OCR discrepancy remains ocr_suspected_error", () => {
    const a = anomaly({
      anomalyId: "p75:ocr-real",
      category: "ocr_suspected_error",
      field: "raw_fields.filter_1 vs ocr_filter_1",
      diff: 'filter_1="社=11" vs ocr_filter_1="數學A=11"',
      priority: "medium",
    });
    const result = buildP77Queue([a]);
    const q = result.queueItems[0];
    expect(q.issueType).toBe("ocr_suspected_error");
    expect(q.priority).toBe("medium");
    expect(q.needsHumanReview).toBe(true);
  });
});

/** ------------------------------------------------------------------ */
/* Cross-year rule changes                                              */
/** ------------------------------------------------------------------ */

describe("P7.7 cross-year rule changes", () => {
  beforeEach(clearStore);

  it("cross-year rule change is NOT auto-classified as a data error", () => {
    const a = anomaly({
      anomalyId: "p75:rule-change",
      category: "cross_year_rule_change",
      field: "screening_subjects",
      diff: "subject 數學A: requirement 114=null vs 115=均標",
      priority: "medium",
      verificationStatus: "needs_human_review",
    });
    const result = buildP77Queue([a]);
    const q = result.queueItems[0];
    expect(q.issueType).toBe("cross_year_rule_change");
    expect(q.priority).toBe("medium");
    expect(q.needsHumanReview).toBe(true);
    // The diff is preserved for human review; not auto-marked as error.
    expect(q.diff).toContain("114=null vs 115=均標");
  });
});

/** ------------------------------------------------------------------ */
/* Status transitions                                                   */
/** ------------------------------------------------------------------ */

describe("P7.7 status transitions", () => {
  beforeEach(clearStore);

  it("pending -> in_review via start_review", () => {
    const rec = submitP77Decision({
      reviewId: "p75:trans-1",
      action: "start_review",
      reason: "開始人工複核",
      reviewer: "reviewer1",
    });
    expect(rec.status).toBe("in_review");
    expect(rec.history.length).toBe(1);
    expect(rec.history[0].action).toBe("start_review");
    expect(rec.history[0].from).toBeNull();
    expect(rec.history[0].to).toBe("in_review");
  });

  it("in_review -> confirmed_issue via confirm_issue", () => {
    submitP77Decision({ reviewId: "p75:trans-2", action: "start_review", reason: "start", reviewer: "r1" });
    const rec = submitP77Decision({
      reviewId: "p75:trans-2",
      action: "confirm_issue",
      reason: "證據支持存在問題",
      reviewer: "r1",
      reviewerConclusion: "code reuse suspected",
    });
    expect(rec.status).toBe("confirmed_issue");
    expect(rec.reviewerConclusion).toBe("code reuse suspected");
    expect(rec.history.length).toBe(2);
  });

  it("in_review -> confirmed_valid via confirm_valid", () => {
    submitP77Decision({ reviewId: "p75:trans-3", action: "start_review", reason: "start", reviewer: "r1" });
    const rec = submitP77Decision({
      reviewId: "p75:trans-3",
      action: "confirm_valid",
      reason: "年度規則合理變動，非錯誤",
      reviewer: "r1",
      reviewerConclusion: "data is sound",
    });
    expect(rec.status).toBe("confirmed_valid");
  });

  it("in_review -> needs_more_evidence via needs_evidence", () => {
    submitP77Decision({ reviewId: "p75:trans-4", action: "start_review", reason: "start", reviewer: "r1" });
    const rec = submitP77Decision({
      reviewId: "p75:trans-4",
      action: "needs_evidence",
      reason: "來源不足，無法判定",
      reviewer: "r1",
    });
    expect(rec.status).toBe("needs_more_evidence");
  });

  it("retains the replacement link when an item is superseded", () => {
    submitP77Decision({ reviewId: "p75:trans-5", action: "start_review", reason: "start", reviewer: "r1" });
    submitP77Decision({ reviewId: "p75:trans-5", action: "confirm_issue", reason: "x", reviewer: "r1" });
    const rec = submitP77Decision({
      reviewId: "p75:trans-5",
      action: "mark_superseded",
      reason: "replaced by newer review p75:new-1",
      reviewer: "r1",
      supersededByReviewId: "p75:new-1",
    });
    expect(rec.status).toBe("superseded");
    expect(rec.supersededByReviewId).toBe("p75:new-1");
    expect(rec.history[2].supersededByReviewId).toBe("p75:new-1");
  });

  it("rejects invalid transitions without appending history", () => {
    submitP77Decision({ reviewId: "p75:trans-6", action: "start_review", reason: "start", reviewer: "r1" });
    submitP77Decision({
      reviewId: "p75:trans-6",
      action: "confirm_valid",
      reason: "first confirm",
      reviewer: "r1",
    });
    const before = loadP77Decisions()["p75:trans-6"];
    expect(() => submitP77Decision({
      reviewId: "p75:trans-6",
      action: "confirm_issue",
      reason: "then try confirm_issue",
      reviewer: "r1",
    })).toThrow(/Invalid P7\.7 status transition/);
    const after = loadP77Decisions()["p75:trans-6"];
    expect(after.status).toBe("confirmed_valid");
    expect(after.history).toHaveLength(before.history.length);
  });

  it("confirm_issue requires a non-empty reason", () => {
    const err = validateP77Decision({ reviewId: "p75:val-1", action: "confirm_issue" } as P77SubmitInput);
    expect(err).toContain("requires a non-empty reason");
  });

  it("unknown action is rejected", () => {
    const err = validateP77Decision({ reviewId: "p75:val-2", action: "approve" as P77Action } as P77SubmitInput);
    expect(err).toContain("unknown action");
  });

  it("empty reviewId is rejected", () => {
    const err = validateP77Decision({ reviewId: "", action: "start_review" } as P77SubmitInput);
    expect(err).toContain("reviewId is required");
  });
});

/** ------------------------------------------------------------------ */
/* History persistence                                                  */
/** ------------------------------------------------------------------ */

describe("P7.7 history persistence", () => {
  beforeEach(clearStore);

  it("review history is not lost across multiple decisions", () => {
    submitP77Decision({ reviewId: "p75:hist-1", action: "start_review", reason: "s1", reviewer: "r1" });
    submitP77Decision({ reviewId: "p75:hist-1", action: "confirm_issue", reason: "s2", reviewer: "r2" });
    submitP77Decision({
      reviewId: "p75:hist-1",
      action: "mark_superseded",
      reason: "s3",
      reviewer: "r1",
      supersededByReviewId: "p75:hist-2",
    });
    const rec = submitP77Decision({ reviewId: "p75:hist-1", action: "start_review", reason: "s4", reviewer: "r3" });
    expect(rec.history.length).toBe(4);
    expect(rec.history.map((h) => h.action)).toEqual(["start_review", "confirm_issue", "mark_superseded", "start_review"]);
    expect(rec.status).toBe("in_review");
  });

  it("decisions persist across load calls", () => {
    submitP77Decision({ reviewId: "p75:persist-1", action: "start_review", reason: "start", reviewer: "r1" });
    submitP77Decision({ reviewId: "p75:persist-1", action: "confirm_valid", reason: "persist", reviewer: "r1" });
    const records = loadP77Decisions();
    expect(records["p75:persist-1"]?.status).toBe("confirmed_valid");
    expect(records["p75:persist-1"]?.history.length).toBe(2);
  });

  it("does not overwrite a damaged decision file", () => {
    const file = path.join(testResearchRoot!, "p77", "review-decisions.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{ damaged", "utf8");
    expect(() => submitP77Decision({ reviewId: "p75:corrupt", action: "start_review" }))
      .toThrow(/Failed to parse review decisions/);
    expect(fs.readFileSync(file, "utf8")).toBe("{ damaged");
  });
});

/** ------------------------------------------------------------------ */
/* Disposition separate from formal data                                */
/** ------------------------------------------------------------------ */

describe("P7.7 disposition separation", () => {
  beforeEach(clearStore);

  it("disposition suggestion is stored but separate from formal data", () => {
    submitP77Decision({ reviewId: "p75:disp-1", action: "start_review", reason: "start", reviewer: "r1" });
    const rec = submitP77Decision({
      reviewId: "p75:disp-1",
      action: "confirm_issue",
      reason: "conflict confirmed",
      reviewer: "r1",
      dispositionSuggestion: "update department mapping 001012 -> 001013",
      needsSecondReview: true,
    });
    expect(rec.dispositionSuggestion).toBe("update department mapping 001012 -> 001013");
    expect(rec.needsSecondReview).toBe(true);
    // reviewId is derived from anomalyId, not from any formal table key.
    expect(rec.reviewId).toBe("p75:disp-1");
  });
});

/** ------------------------------------------------------------------ */
/* Statistics consistency                                               */
/** ------------------------------------------------------------------ */

describe("P7.7 statistics consistency", () => {
  beforeEach(clearStore);

  it("category + priority + status counts sum to total queue items", () => {
    const a1 = anomaly({ anomalyId: "p75:stat-1", category: "identity_mapping_issue", priority: "high", matchStatus: "identifier_conflict" });
    const a2 = anomaly({ anomalyId: "p75:stat-2", category: "ocr_suspected_error", priority: "medium" });
    const result = buildP77Queue([a1, a2]);
    const catSum = Object.values(result.byCategory).reduce((s, n) => s + n, 0);
    const priSum = Object.values(result.byPriority).reduce((s, n) => s + n, 0);
    const stSum = Object.values(result.byStatus).reduce((s, n) => s + n, 0);
    expect(catSum).toBe(result.uniqueAnomalies);
    expect(priSum).toBe(result.uniqueAnomalies);
    expect(stSum).toBe(result.uniqueAnomalies);
  });
});

/** ------------------------------------------------------------------ */
/* Reproducibility                                                      */
/** ------------------------------------------------------------------ */

describe("P7.7 reproducibility", () => {
  beforeEach(clearStore);

  it("same input produces identical queue (order, ids, counts)", () => {
    const input = [
      anomaly({ anomalyId: "p75:rep-1", category: "identity_mapping_issue", priority: "high", matchStatus: "identifier_conflict" }),
      anomaly({ anomalyId: "p75:rep-2", category: "ocr_suspected_error", priority: "medium" }),
      anomaly({ anomalyId: "p75:rep-3", category: "cross_year_rule_change", priority: "medium" }),
    ];
    const r1 = buildP77Queue([...input]);
    const r2 = buildP77Queue([...input]);
    expect(r1.queueItems.map((q) => q.reviewId)).toEqual(r2.queueItems.map((q) => q.reviewId));
    expect(r1.byCategory).toEqual(r2.byCategory);
    expect(r1.byPriority).toEqual(r2.byPriority);
    expect(r1.byStatus).toEqual(r2.byStatus);
    expect(r1.needsReviewCount).toBe(r2.needsReviewCount);
  });
});

/** ------------------------------------------------------------------ */
/* Missing info flagging                                                */
/** ------------------------------------------------------------------ */

describe("P7.7 missing info flagging", () => {
  beforeEach(clearStore);

  it("missing sourceSha256 is explicitly null, not fabricated", () => {
    const a = anomaly({ anomalyId: "p75:missing-sha", sourceSha256: null, sourceUrl: null });
    const result = buildP77Queue([a]);
    const q = result.queueItems[0];
    expect(q.sourceSha256).toBeNull();
    expect(q.sourceSha256).not.toBe("");
  });

  it("missing anomalyId would be preserved as-is (caller must ensure IDs)", () => {
    // The anomalyId is the reviewId; if missing it would be undefined.
    const a = { ...anomaly(), anomalyId: undefined as any };
    const result = buildP77Queue([a]);
    // Should not crash; reviewId would be undefined (flagged for caller).
    expect(result.queueItems[0].reviewId).toBeUndefined();
  });
});

/** ------------------------------------------------------------------ */
/* Validation helpers                                                   */
/** ------------------------------------------------------------------ */

describe("P7.7 validation helpers", () => {
  it("validateP77Decision rejects missing reviewId", () => {
    expect(validateP77Decision({ reviewId: "", action: "start_review" } as P77SubmitInput)).toContain("reviewId is required");
  });

  it("validateP77Decision rejects missing reason for confirm_issue", () => {
    expect(validateP77Decision({ reviewId: "p75:val", action: "confirm_issue" } as P77SubmitInput)).toContain("requires a non-empty reason");
  });

  it("validateP77Decision accepts valid start_review", () => {
    expect(validateP77Decision({ reviewId: "p75:val", action: "start_review", reason: "ok", reviewer: "r1" } as P77SubmitInput)).toBeNull();
  });
});

/** ------------------------------------------------------------------ */
/* P7.8 Decision persistence & photo availability                     */
/** ------------------------------------------------------------------ */

describe("P7.8 decision persistence across queue rebuild", () => {
  beforeEach(clearStore);

  it("rebuilding queue preserves existing decision status (not reset to pending)", () => {
    // Submit a decision first: start_review then confirm_issue
    submitP77Decision({
      reviewId: "p75:persist-1",
      action: "start_review",
      reason: "開始複核",
      reviewer: "r1",
    });
    submitP77Decision({
      reviewId: "p75:persist-1",
      action: "confirm_issue",
      reason: "證據支持存在問題",
      reviewer: "r1",
    });
    // Rebuild queue with existing decisions
    const a = anomaly({ anomalyId: "p75:persist-1", category: "identity_mapping_issue", priority: "high", matchStatus: "identifier_conflict" });
    const result = buildP77Queue([a], loadP77Decisions());
    const q = result.queueItems[0];
    expect(q.status).toBe("confirmed_issue");
    expect(q.reviewId).toBe("p75:persist-1");
  });

  it("adds a new anomaly without changing an existing decision", () => {
    const reviewed = anomaly({ anomalyId: "p75:retained", category: "ocr_suspected_error" });
    const firstQueueItem = buildP77Queue([reviewed]).queueItems[0];
    submitP77Decision({
      reviewId: reviewed.anomalyId,
      action: "start_review",
      sourceFingerprint: firstQueueItem.sourceFingerprint,
    });
    submitP77Decision({
      reviewId: reviewed.anomalyId,
      action: "needs_evidence",
      sourceFingerprint: firstQueueItem.sourceFingerprint,
      reason: "pending source evidence",
    });

    const added = anomaly({ anomalyId: "p75:new-anomaly", category: "ocr_suspected_error" });
    const result = buildP77Queue([reviewed, added], loadP77Decisions());
    expect(result.uniqueAnomalies).toBe(2);
    expect(result.queueItems.find((item) => item.reviewId === reviewed.anomalyId)?.status).toBe("needs_more_evidence");
    expect(result.queueItems.find((item) => item.reviewId === added.anomalyId)?.status).toBe("pending");
    expect(loadP77Decisions()[reviewed.anomalyId].history).toHaveLength(2);
  });

  it("rebuilding queue does not reset confirmed_valid to pending", () => {
    submitP77Decision({
      reviewId: "p75:persist-2",
      action: "start_review",
      reason: "start",
      reviewer: "r1",
    });
    submitP77Decision({
      reviewId: "p75:persist-2",
      action: "confirm_valid",
      reason: "data is sound",
      reviewer: "r1",
    });
    const a = anomaly({ anomalyId: "p75:persist-2", category: "cross_year_rule_change", priority: "medium" });
    const result = buildP77Queue([a], loadP77Decisions());
    expect(result.queueItems[0].status).toBe("confirmed_valid");
  });

  it("duplicate import does not create duplicate review IDs", () => {
    const a1 = anomaly({ anomalyId: "p75:dup-persist", category: "ocr_suspected_error", priority: "medium" });
    const a2 = anomaly({ anomalyId: "p75:dup-persist", category: "ocr_suspected_error", priority: "medium" });
    const result = buildP77Queue([a1, a2], loadP77Decisions());
    const ids = result.queueItems.map((q) => q.reviewId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.uniqueAnomalies).toBe(1);
  });

  it("missing photo is explicitly flagged as not available", () => {
    // Identity conflicts are year 115, no photos exist for 115
    const a = anomaly({ anomalyId: "p75:no-photo", category: "identity_mapping_issue", priority: "high", matchStatus: "identifier_conflict", year: 115 });
    const result = buildP77Queue([a], loadP77Decisions(), buildPhotoIndex(path.join(process.cwd(), "data", "raw", "official")));
    const q = result.queueItems[0];
    expect(q.photoAvailable).toBe(false);
    expect(q.photoPath).toBeNull();
  });

  it("reports a photo SHA mismatch instead of treating the photo as verified", () => {
    const photoRoot = path.join(testResearchRoot!, "photos");
    const reportDir = path.join(photoRoot, "111", "apply-sieve", "report");
    fs.mkdirSync(reportDir, { recursive: true });
    const photoPath = path.join(reportDir, "111_001.png");
    fs.writeFileSync(photoPath, "test photo bytes");
    fs.writeFileSync(`${photoPath}.meta.json`, JSON.stringify({ sha256: "0".repeat(64) }));
    const index = buildPhotoIndex(photoRoot);
    expect(index.get("111|001")?.[0].metaShaMatches).toBe(false);
  });

  it("does not allow a confirmed OCR status without a verified source photo", () => {
    const review = anomaly({
      anomalyId: "p75:ocr-no-photo",
      category: "ocr_suspected_error",
      year: 111,
      field: "raw_fields.filter_1",
      ocrRaw: "國交13",
      structuredValue: "國=13",
    });
    submitP77Decision({ reviewId: review.anomalyId, action: "start_review", reviewContext: review });
    expect(() => submitP77Decision({
      reviewId: review.anomalyId,
      action: "confirm_valid",
      reason: "test",
      reviewContext: review,
    })).toThrow(/require a readable source photo/);
    expect(loadP77Decisions()[review.anomalyId].status).toBe("in_review");
  });

  it("OCR suspects (year 111-113) have photo available", () => {
    const a = anomaly({ anomalyId: "p75:has-photo", category: "ocr_suspected_error", priority: "medium", year: 111, schoolCode: "001" });
    const result = buildP77Queue([a], loadP77Decisions(), buildPhotoIndex(path.join(process.cwd(), "data", "raw", "official")));
    const q = result.queueItems[0];
    expect(q.photoAvailable).toBe(true);
    expect(q.photoPath).not.toBeNull();
    expect(q.photoPath).toContain("111_001.png");
  });

  it("sourceSha256 is flagged as rules file SHA, not photo SHA", () => {
    const a = anomaly({ anomalyId: "p75:sha-flag", category: "ocr_suspected_error", priority: "medium", sourceSha256: "some-sha" });
    const result = buildP77Queue([a], loadP77Decisions());
    const q = result.queueItems[0];
    expect(q.sourceShaIsRulesFile).toBe(true);
  });

  it("decisions are not lost when queue is regenerated", () => {
    // Submit decision: start_review then needs_evidence
    submitP77Decision({
      reviewId: "p75:rebuild-1",
      action: "start_review",
      reason: "start",
      reviewer: "r1",
    });
    submitP77Decision({
      reviewId: "p75:rebuild-1",
      action: "needs_evidence",
      reason: "insufficient source",
      reviewer: "r1",
    });

    // Rebuild queue
    const a = anomaly({ anomalyId: "p75:rebuild-1", category: "missing_or_invalid_value", priority: "low" });
    const result = buildP77Queue([a], loadP77Decisions());
    const q = result.queueItems[0];
    expect(q.status).toBe("needs_more_evidence");

    // Verify history preserved
    const records = loadP77Decisions();
    const rec = records["p75:rebuild-1"];
    expect(rec.history.length).toBe(2);
    expect(rec.history.map((h) => h.action)).toEqual(["start_review", "needs_evidence"]);
    expect(rec.history[1].from).toBe("in_review");
    expect(rec.history[1].to).toBe("needs_more_evidence");
  });

  it("different SHA or diff produces different anomalyId", () => {
    const a1 = anomaly({ anomalyId: "p75:sha-diff-1", field: "quota", diff: "quota 114=68 vs 115=70" });
    const a2 = anomaly({ anomalyId: "p75:sha-diff-2", field: "quota", diff: "quota 114=68 vs 115=75" });
    const result = buildP77Queue([a1, a2]);
    expect(result.uniqueAnomalies).toBe(2);
    expect(result.queueItems[0].reviewId).not.toBe(result.queueItems[1].reviewId);
    expect(result.queueItems[0].sourceFingerprint).not.toBe(result.queueItems[1].sourceFingerprint);
  });

  it("resolves same-ID content variants to their exact source anomaly", () => {
    const first = anomaly({ anomalyId: "p75:same-id", field: "quota", diff: "old value" });
    const second = anomaly({ anomalyId: "p75:same-id", field: "score", diff: "different value" });
    const result = buildP77Queue([first, second]);
    expect(result.uniqueAnomalies).toBe(2);
    for (const item of result.queueItems) {
      expect(findP77SourceAnomaly([first, second], item)?.field).toBe(item.field);
    }
  });

  it("marks changed source content for re-review without resetting its decision", () => {
    const original = anomaly({ anomalyId: "p75:source-version", diff: "old", sourceSha256: "a".repeat(64) });
    const originalQueue = buildP77Queue([original]);
    submitP77Decision({
      reviewId: original.anomalyId,
      action: "start_review",
      reason: "start",
      sourceFingerprint: originalQueue.queueItems[0].sourceFingerprint,
    });
    submitP77Decision({
      reviewId: original.anomalyId,
      action: "confirm_issue",
      reason: "confirmed",
      sourceFingerprint: originalQueue.queueItems[0].sourceFingerprint,
    });
    const changed = anomaly({ ...original, diff: "new", sourceSha256: "b".repeat(64) });
    const item = buildP77Queue([changed], loadP77Decisions()).queueItems[0];
    expect(item.status).toBe("confirmed_issue");
    expect(item.sourceChangedSinceReview).toBe(true);
    submitP77Decision({
      reviewId: original.anomalyId,
      action: "start_review",
      reason: "source changed; re-review required",
      sourceFingerprint: item.sourceFingerprint,
    });
    const refreshed = buildP77Queue([changed], loadP77Decisions()).queueItems[0];
    expect(refreshed.status).toBe("in_review");
    expect(refreshed.sourceChangedSinceReview).toBe(false);
  });
});
