/**
 * P7.7 Human Review Store for cross-year rule audit anomalies.
 *
 * File-backed, append-only history store for human review of P7.5/P7.6
 * anomaly findings. Reads P7.5 anomaly output; writes ONLY under the
 * review store dir. Never touches formal DB (no database client imports).
 * Never modifies formal admission tables, school mapping, or historical
 * rules. All review decisions are advisory (modification suggestions)
 * and require separate approval before any formal data change.
 *
 * Store file: data/research/p77/review-decisions.json
 *
 * Status lifecycle:
 *   pending           → in_review           (start_review)
 *   in_review         → confirmed_issue     (confirm_issue, evidence supports problem)
 *   in_review         → confirmed_valid     (confirm_valid, evidence shows data is sound)
 *   in_review         → needs_more_evidence (needs_evidence, source insufficient)
 *   in_review         → unresolvable        (needs_evidence, cannot be reliably determined)
 *   any               → superseded          (mark_superseded, replaced by newer review)
 *
 * Review IDs are stable and unique: derived from the P7.5 anomalyId
 * (which now includes the diff value, so distinct anomalies get distinct IDs).
 * Re-importing the same anomaly file never creates duplicate review IDs.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const researchRoot = () => process.env.REVIEW_RESEARCH_ROOT ?? path.join(process.cwd(), "data", "research");
const p77Dir = () => path.join(researchRoot(), "p77");
const storeFile = () => path.join(p77Dir(), "review-decisions.json");
const queueFile = () => path.join(p77Dir(), "review-queue.json");

/** Stable review statuses. */
export type P77ReviewStatus =
  | "pending"
  | "in_review"
  | "confirmed_issue"
  | "confirmed_valid"
  | "needs_more_evidence"
  | "unresolvable"
  | "superseded";

/** Review actions. */
export type P77Action =
  | "start_review"
  | "confirm_issue"
  | "confirm_valid"
  | "needs_evidence"
  | "mark_superseded";

export const P77_ACTION_LABELS: Record<P77Action, string> = {
  start_review: "開始複核",
  confirm_issue: "確認存在問題",
  confirm_valid: "確認資料合理",
  needs_evidence: "需要更多證據",
  mark_superseded: "標記為取代",
};

/** Issue types carried over from P7.5/P7.6 anomaly categories. */
export type P77IssueType =
  | "identity_conflict"
  | "internal_consistency"
  | "ocr_suspected_error"
  | "cross_year_rule_change"
  | "other";

export const P77_ISSUE_TYPE_LABELS: Record<P77IssueType, string> = {
  identity_conflict: "校系身分衝突（識別碼／名稱）",
  internal_consistency: "年度內部一致性問題",
  ocr_suspected_error: "疑似 OCR 誤辨",
  cross_year_rule_change: "跨年度規則差異",
  other: "其他",
};

/** One historical review entry (immutable, append-only via history array). */
export interface P77HistoryEntry {
  ts: string;
  action: P77Action;
  from: P77ReviewStatus | null;
  to: P77ReviewStatus | null;
  reason: string;
  reviewer: string | null;
}

/** Full review record. */
export interface P77ReviewRecord {
  /** Stable, unique review ID (P7.5 anomalyId; includes diff to avoid collisions). */
  reviewId: string;
  issueType: P77IssueType;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string;
  /** Original 6-digit school/dept code from the historical record, if any. */
  originalCode: string | null;
  /** Candidate target code from 115 reference, if any. */
  candidateCode: string | null;
  field: string;
  originalValue: unknown;
  candidateValue: unknown;
  sourceFile: string;
  sourceUrl: string | null;
  sourceSha256: string | null;
  ruleTriggered: string;
  reasoning: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  status: P77ReviewStatus;
  reviewerConclusion: string | null;
  reviewerReason: string | null;
  reviewer: string | null;
  createdAt: string;
  updatedAt: string;
  dispositionSuggestion: string | null;
  needsSecondReview: boolean;
  history: P77HistoryEntry[];
}

/** Queue listing item (lightweight). */
export interface P77QueueItem {
  reviewId: string;
  issueType: P77IssueType;
  priority: "high" | "medium" | "low";
  year: number;
  schoolCode: string;
  departmentCode: string | null;
  field: string;
  status: P77ReviewStatus;
  needsHumanReview: boolean;
  sourceSha256: string | null;
  ruleTriggered: string;
  diff: string | null;
}

/** Raw anomaly as produced by P7.5 analyzer (subset of fields we consume). */
export interface P75Anomaly {
  anomalyId: string;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string;
  variantIndex: number | null;
  field: string;
  category: string;
  priority: "high" | "medium" | "low";
  matchConfidence: string;
  matchStatus: string;
  historicValue: unknown;
  ref115Value: unknown;
  diff: string | null;
  mappingBasis: string[];
  sourceFile: string;
  sourceUrl: string | null;
  sourceSha256: string | null;
  ocrRaw: unknown;
  structuredValue: unknown;
  ruleTriggered: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  verificationStatus: string;
  needsHumanReview: boolean;
  reviewerNotes: string | null;
}

/** Build queue from raw anomaly records, deduplicated by anomalyId. */
export interface P77BuildResult {
  totalAnomalies: number;
  uniqueAnomalies: number;
  queueItems: P77QueueItem[];
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  needsReviewCount: number;
}

/** Submit decision input. */
export interface P77SubmitInput {
  reviewId: string;
  action: P77Action;
  reason?: string;
  reviewer?: string | null;
  reviewerConclusion?: string | null;
  dispositionSuggestion?: string | null;
  needsSecondReview?: boolean;
}

/** Validate a submission. Returns error string or null. Pure. */
export function validateP77Decision(input: P77SubmitInput): string | null {
  if (typeof input.reviewId !== "string" || input.reviewId.trim() === "") {
    return "reviewId is required";
  }
  if (!Object.keys(P77_ACTION_LABELS).includes(input.action as string)) {
    return `unknown action: ${String(input.action)}`;
  }
  if ((input.action === "confirm_issue" || input.action === "confirm_valid") && !(input.reason ?? "").trim()) {
    return `${input.action} requires a non-empty reason`;
  }
  if ((input.action === "needs_evidence" || input.action === "mark_superseded") && !(input.reason ?? "").trim()) {
    return `${input.action} requires a non-empty reason`;
  }
  if (input.reason !== undefined && typeof input.reason !== "string") {
    return "reason must be a string";
  }
  if (input.reviewer !== undefined && input.reviewer !== null && typeof input.reviewer !== "string") {
    return "reviewer must be a string or null";
  }
  return null;
}

function loadJsonFile<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function loadP77DecisionsInternal(): Record<string, P77ReviewRecord> {
  const raw = loadJsonFile<{ version: number; records: Record<string, P77ReviewRecord> }>(storeFile());
  if (raw && typeof raw === "object" && raw.records && typeof raw.records === "object") return raw.records;
  return {};
}

function saveP77DecisionsInternal(records: Record<string, P77ReviewRecord>): void {
  fs.mkdirSync(p77Dir(), { recursive: true });
  const tmp = storeFile() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, records }, null, 2));
  fs.renameSync(tmp, storeFile());
}

/** Map a P7.5 anomaly category to a P7.7 issue type. */
function categoryToIssueType(category: string): P77IssueType {
  switch (category) {
    case "identity_mapping_issue": return "identity_conflict";
    case "internal_consistency_issue": return "internal_consistency";
    case "ocr_suspected_error": return "ocr_suspected_error";
    case "cross_year_rule_change": return "cross_year_rule_change";
    default: return "other";
  }
}

/** Determine whether an anomaly needs human review based on P7.6 policy. */
function anomalyNeedsReview(a: P75Anomaly): boolean {
  // High-priority items always need review.
  if (a.priority === "high") return true;
  // Identity conflicts (genuine non-null name differences) need review.
  if (a.category === "identity_mapping_issue" && a.matchStatus === "identifier_conflict") return true;
  // OCR suspected errors need photo review.
  if (a.category === "ocr_suspected_error") return true;
  // Cross-year rule changes need human confirmation (not auto-error).
  if (a.category === "cross_year_rule_change") return true;
  // Internal consistency with high priority is already caught by the
  // high-priority check above; medium/low internal consistency items are
  // flagged via needsHumanReview below.
  return a.needsHumanReview === true;
}

/** Initial status for a new review item. */
function initialStatus(a: P75Anomaly): P77ReviewStatus {
  return "pending";
}

/** Build a review queue from raw P7.5 anomaly records, deduplicated by anomalyId. */
export function buildP77Queue(anomalies: P75Anomaly[]): P77BuildResult {
  const byId = new Map<string, P75Anomaly>();
  for (const a of anomalies) {
    // Keep the first occurrence per anomalyId; duplicates are legitimate
    // multi-row occurrences of the same anomaly type and share one review item.
    if (!byId.has(a.anomalyId)) byId.set(a.anomalyId, a);
  }

  const unique = Array.from(byId.values());
  const queueItems: P77QueueItem[] = [];
  const byCategory: Record<string, number> = {};
  const byPriority: Record<string, number> = { high: 0, medium: 0, low: 0 };
  let needsReviewCount = 0;

  for (const a of unique) {
    const issueType = categoryToIssueType(a.category);
    const needsReview = anomalyNeedsReview(a);
    const status = initialStatus(a);
    if (needsReview) needsReviewCount++;
    byCategory[a.category] = (byCategory[a.category] ?? 0) + 1;
    byPriority[a.priority] = (byPriority[a.priority] ?? 0) + 1;

    queueItems.push({
      reviewId: a.anomalyId,
      issueType,
      priority: a.priority,
      year: a.year,
      schoolCode: a.schoolCode,
      departmentCode: a.departmentCode,
      field: a.field,
      status,
      needsHumanReview: needsReview,
      sourceSha256: a.sourceSha256 ?? null,
      ruleTriggered: a.ruleTriggered,
      diff: a.diff ?? null,
    });
  }

  // Sort: high priority first, then identifier_conflict/ocr/cross_year before others,
  // then by year, school, department.
  const issueOrder: Record<P77IssueType, number> = {
    identity_conflict: 0,
    internal_consistency: 1,
    ocr_suspected_error: 2,
    cross_year_rule_change: 3,
    other: 4,
  };
  const priorityOrder: Record<string, number> = { high: 0, medium: 1, low: 2 };
  queueItems.sort((a, b) => {
    const pa = priorityOrder[a.priority] ?? 9;
    const pb = priorityOrder[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    const ia = issueOrder[a.issueType] ?? 99;
    const ib = issueOrder[b.issueType] ?? 99;
    if (ia !== ib) return ia - ib;
    if (a.year !== b.year) return a.year - b.year;
    if (a.schoolCode !== b.schoolCode) return a.schoolCode < b.schoolCode ? -1 : 1;
    return (a.departmentCode ?? "") < (b.departmentCode ?? "") ? -1 : 1;
  });

  const byStatus: Record<string, number> = {};
  for (const q of queueItems) byStatus[q.status] = (byStatus[q.status] ?? 0) + 1;

  return {
    totalAnomalies: anomalies.length,
    uniqueAnomalies: unique.length,
    queueItems,
    byCategory,
    byStatus,
    byPriority,
    needsReviewCount,
  };
}

/** Load all review records. */
export function loadP77Decisions(): Record<string, P77ReviewRecord> {
  return loadP77DecisionsInternal();
}

/** Get a single review task by reviewId, merging any existing decision. */
export function getP77Task(reviewId: string): { record: P77ReviewRecord | null; decision: P77ReviewRecord | null } {
  const records = loadP77DecisionsInternal();
  const existing = records[reviewId];
  // We do not re-derive records from anomalies here; the task is the decision
  // record if one exists, otherwise null (caller must have built the queue first).
  return { record: existing ?? null, decision: existing ?? null };
}

/** Submit a review decision. Appends to history, updates status and timestamps. */
export function submitP77Decision(input: P77SubmitInput, existingRecord?: P77ReviewRecord): P77ReviewRecord {
  const err = validateP77Decision(input);
  if (err) throw new Error(err);

  const now = new Date().toISOString();
  const records = loadP77DecisionsInternal();
  const prev = existingRecord ?? records[input.reviewId];

  // Determine new status.
  let newStatus: P77ReviewStatus;
  if (input.action === "mark_superseded") {
    newStatus = "superseded";
  } else if (!prev) {
    // No existing record: start_review -> in_review; other actions create a new pending record first.
    const action = input.action;
    if (action === "start_review") newStatus = "in_review";
    else newStatus = "pending";
  } else {
    const cur = prev.status;
    const action: string = input.action;
    if (action === "start_review") {
      // Reactivation: always allowed, moves to in_review (even from superseded).
      newStatus = "in_review";
    } else if (action === "mark_superseded") {
      newStatus = "superseded";
    } else if (cur === "in_review" && action === "confirm_issue") {
      newStatus = "confirmed_issue";
    } else if (cur === "in_review" && action === "confirm_valid") {
      newStatus = "confirmed_valid";
    } else if (cur === "in_review" && action === "needs_evidence") {
      newStatus = "needs_more_evidence";
    } else {
      // Invalid transition: keep current status.
      newStatus = cur;
    }
  }

  const historyEntry: P77HistoryEntry = {
    ts: now,
    action: input.action,
    from: prev?.status ?? null,
    to: newStatus,
    reason: (input.reason ?? "").slice(0, 500),
    reviewer: input.reviewer ?? null,
  };

  const record: P77ReviewRecord = prev
    ? {
        ...prev,
        status: newStatus,
        updatedAt: now,
        reviewerConclusion:
          input.action === "confirm_issue" || input.action === "confirm_valid"
            ? (input.reviewerConclusion ?? prev.reviewerConclusion)
            : prev.reviewerConclusion,
        reviewerReason:
          input.reason && (input.action === "confirm_issue" || input.action === "confirm_valid" || input.action === "needs_evidence" || input.action === "mark_superseded")
            ? input.reason.slice(0, 500)
            : prev.reviewerReason,
        reviewer: input.reviewer ?? prev.reviewer,
        dispositionSuggestion:
          input.dispositionSuggestion !== undefined ? input.dispositionSuggestion : prev.dispositionSuggestion,
        needsSecondReview:
          input.needsSecondReview !== undefined ? input.needsSecondReview : prev.needsSecondReview,
        history: [...prev.history, historyEntry],
      }
    : {
        reviewId: input.reviewId,
        issueType: "other",
        year: 0,
        schoolCode: "",
        schoolName: null,
        departmentCode: null,
        departmentName: null,
        admissionChannel: "",
        originalCode: null,
        candidateCode: null,
        field: "",
        originalValue: null,
        candidateValue: null,
        sourceFile: "",
        sourceUrl: null,
        sourceSha256: null,
        ruleTriggered: "manual review",
        reasoning: "",
        supportingEvidence: [],
        contradictingEvidence: [],
        status: newStatus,
        reviewerConclusion: input.reviewerConclusion ?? null,
        reviewerReason:
          input.action === "confirm_issue" || input.action === "confirm_valid" || input.action === "needs_evidence" || input.action === "mark_superseded"
            ? (input.reason ?? "").slice(0, 500)
            : null,
        reviewer: input.reviewer ?? null,
        createdAt: now,
        updatedAt: now,
        dispositionSuggestion: input.dispositionSuggestion ?? null,
        needsSecondReview: input.needsSecondReview ?? false,
        history: [historyEntry],
      };

  records[input.reviewId] = record;
  saveP77DecisionsInternal(records);
  return record;
}

/** Count records by status. */
export function countByStatus(records: Record<string, P77ReviewRecord>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of Object.values(records)) out[r.status] = (out[r.status] ?? 0) + 1;
  return out;
}

/** Count records by issue type. */
export function countByIssueType(records: Record<string, P77ReviewRecord>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of Object.values(records)) out[r.issueType] = (out[r.issueType] ?? 0) + 1;
  return out;
}

/** Records awaiting human review (pending or in_review). */
export function pendingReview(records: Record<string, P77ReviewRecord>): P77ReviewRecord[] {
  return Object.values(records).filter((r) => r.status === "pending" || r.status === "in_review");
}

/** Confirmed issues needing follow-up. */
export function confirmedIssues(records: Record<string, P77ReviewRecord>): P77ReviewRecord[] {
  return Object.values(records).filter((r) => r.status === "confirmed_issue");
}

/** Check whether a reviewId already has a decision (idempotent re-import guard). */
export function hasDecision(reviewId: string): boolean {
  const records = loadP77DecisionsInternal();
  return reviewId in records;
}
