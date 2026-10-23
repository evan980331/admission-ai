/**
 * P5.15 82-signature `other` item review workflow.
 *
 * Structured, auditable review state for items the classifier could not
 * match to IT-01..05. Each item retains original text, candidate
 * classifications, decision rationale, and audit timestamps.
 *
 * Never auto-classifies to reduce `other` count. Items without sufficient
 * evidence remain "pending" indefinitely.
 */

export type OtherReviewStatus =
  | "pending"        // awaiting human review
  | "in_review"      // human actively reviewing
  | "classified"     // classified with evidence
  | "unclassifiable" // insufficient evidence, will remain other
  | "rejected";      // duplicate / not a valid item

export type OtherCandidateType = "interview" | "written" | "review" | "practical" | "portfolio" | "other";

export interface OtherReviewRecord {
  itemId: string;
  itemName: string;
  sourceText: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  schoolCode: string | null;
  academicYear: number;
  currentType: "other";
  candidateType: OtherCandidateType | null;
  candidateRuleId: string | null;
  candidateBasis: string | null;
  status: OtherReviewStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNotes: string | null;
  ruleVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface OtherReviewSummary {
  total: number;
  byStatus: Record<OtherReviewStatus, number>;
  byCandidateType: Record<string, number>;
  pendingCount: number;
  classifiedCount: number;
  unclassifiableCount: number;
}

export function createOtherReviewRecord(args: {
  itemId: string;
  itemName: string;
  sourceText: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  schoolCode: string | null;
  academicYear: number;
  ruleVersion: string;
}): OtherReviewRecord {
  const now = new Date().toISOString();
  return {
    itemId: args.itemId,
    itemName: args.itemName,
    sourceText: args.sourceText,
    departmentCode: args.departmentCode,
    departmentName: args.departmentName,
    schoolCode: args.schoolCode,
    academicYear: args.academicYear,
    currentType: "other",
    candidateType: null,
    candidateRuleId: null,
    candidateBasis: null,
    status: "pending",
    decidedBy: null,
    decidedAt: null,
    decisionNotes: null,
    ruleVersion: args.ruleVersion,
    createdAt: now,
    updatedAt: now,
  };
}

export function proposeClassification(
  record: OtherReviewRecord,
  candidateType: OtherCandidateType,
  ruleId: string | null,
  basis: string | null,
): OtherReviewRecord {
  return {
    ...record,
    candidateType,
    candidateRuleId: ruleId,
    candidateBasis: basis,
    status: "in_review",
    updatedAt: new Date().toISOString(),
  };
}

export function finalizeClassification(
  record: OtherReviewRecord,
  decidedBy: string,
  decisionNotes: string | null,
): OtherReviewRecord {
  return {
    ...record,
    status: "classified",
    decidedBy,
    decidedAt: new Date().toISOString(),
    decisionNotes,
    updatedAt: new Date().toISOString(),
  };
}

export function markUnclassifiable(
  record: OtherReviewRecord,
  decidedBy: string,
  reason: string,
): OtherReviewRecord {
  return {
    ...record,
    status: "unclassifiable",
    decidedBy,
    decidedAt: new Date().toISOString(),
    decisionNotes: reason,
    updatedAt: new Date().toISOString(),
  };
}

export function summarizeOtherReview(records: OtherReviewRecord[]): OtherReviewSummary {
  const byStatus: Record<OtherReviewStatus, number> = {
    pending: 0, in_review: 0, classified: 0, unclassifiable: 0, rejected: 0,
  };
  const byCandidateType: Record<string, number> = { null: 0 };
  for (const r of records) {
    const key = r.candidateType ?? "null";
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    byCandidateType[key] = (byCandidateType[key] ?? 0) + 1;
  }
  return {
    total: records.length,
    byStatus,
    byCandidateType,
    pendingCount: byStatus.pending,
    classifiedCount: byStatus.classified,
    unclassifiableCount: byStatus.unclassifiable,
  };
}

export const OTHER_REVIEW_VERSION = "other-review-v0.1.0";