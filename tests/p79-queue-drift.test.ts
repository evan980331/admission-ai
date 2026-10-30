/**
 * P7.9-A Queue/Store consistency regression tests.
 *
 * Uses real project data (p77 queue + decision store) plus constructed
 * scenarios to prove:
 *  - The decision store is the source of truth for review status.
 *  - A queue item with non-pending status but no decision record is drift.
 *  - Pending items without decisions are NOT drift (unreviewed is normal).
 *  - Rebuilding queue statuses from the store restores unproven statuses to
 *    pending and never fabricates decision records.
 *
 * research_only, no formal DB writes.
 */

import {
  buildP77Queue,
  loadP77Decisions,
  validateQueueStoreConsistency,
  deriveQueueStatusesFromStore,
  type P77QueueItem,
  type P77ReviewRecord,
  type P75Anomaly,
} from "../src/data/historical/p77-review-store";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, beforeEach, afterEach } from "vitest";

const ROOT = process.cwd();
const REAL_QUEUE_FILE = path.join(ROOT, "data", "research", "p77", "p77-review-queue.json");
const REAL_DECISIONS_FILE = path.join(ROOT, "data", "research", "p77", "review-decisions.json");
const REAL_ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");

let testRoot: string | null = null;

function anomaly(overrides: Partial<P75Anomaly> = {}): P75Anomaly {
  return {
    anomalyId: overrides.anomalyId ?? "p75:test-1",
    year: overrides.year ?? 115,
    schoolCode: overrides.schoolCode ?? "001",
    schoolName: overrides.schoolName ?? "Test School",
    departmentCode: overrides.departmentCode ?? "001012",
    departmentName: overrides.departmentName ?? "Test Dept",
    admissionChannel: overrides.admissionChannel ?? "application",
    variantIndex: overrides.variantIndex ?? null,
    field: overrides.field ?? "quota",
    category: overrides.category ?? "identity_mapping_issue",
    priority: overrides.priority ?? "high",
    matchConfidence: overrides.matchConfidence ?? "high",
    matchStatus: overrides.matchStatus ?? "identifier_conflict",
    historicValue: overrides.historicValue ?? null,
    ref115Value: overrides.ref115Value ?? null,
    diff: overrides.diff ?? null,
    mappingBasis: overrides.mappingBasis ?? ["same code"],
    sourceFile: overrides.sourceFile ?? "data/processed/rules/application-rules-115.json",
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

function record(overrides: Partial<P77ReviewRecord> = {}): P77ReviewRecord {
  const now = new Date().toISOString();
  return {
    reviewId: overrides.reviewId ?? "p75:test-1",
    sourceAnomalyId: overrides.sourceAnomalyId ?? "p75:test-1",
    issueType: overrides.issueType ?? "identity_conflict",
    year: overrides.year ?? 115,
    schoolCode: overrides.schoolCode ?? "001",
    schoolName: overrides.schoolName ?? "Test School",
    departmentCode: overrides.departmentCode ?? "001012",
    departmentName: overrides.departmentName ?? "Test Dept",
    admissionChannel: overrides.admissionChannel ?? "application",
    originalCode: null,
    candidateCode: null,
    field: overrides.field ?? "quota",
    originalValue: null,
    candidateValue: null,
    sourceFile: overrides.sourceFile ?? "data/processed/rules/application-rules-115.json",
    sourceUrl: null,
    sourceSha256: null,
    sourceFingerprint: null,
    supersededByReviewId: null,
    photoEvidence: null,
    ruleTriggered: "test rule",
    reasoning: "",
    supportingEvidence: [],
    contradictingEvidence: [],
    status: overrides.status ?? "pending",
    reviewerConclusion: null,
    reviewerReason: null,
    reviewer: null,
    createdAt: now,
    updatedAt: now,
    dispositionSuggestion: null,
    needsSecondReview: false,
    history: [],
    ...overrides,
  };
}

beforeEach(() => {
  testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "admission-ai-p79-queue-"));
  process.env.REVIEW_RESEARCH_ROOT = testRoot;
});

afterEach(() => {
  if (testRoot) fs.rmSync(testRoot, { recursive: true, force: true });
  testRoot = null;
  delete process.env.REVIEW_RESEARCH_ROOT;
});

describe("P7.9-A queue/store consistency with real project data", () => {
  it("real queue has zero drift after P7.9 repair (decision store is empty, all pending)", () => {
    const raw = JSON.parse(fs.readFileSync(REAL_QUEUE_FILE, "utf8")) as { queueItems: P77QueueItem[] };
    const decisions = loadP77Decisions();
    const result = validateQueueStoreConsistency(raw.queueItems, decisions);
    expect(result.consistent).toBe(true);
    expect(result.driftCount).toBe(0);
    expect(result.decisionCount).toBe(0);
  });

  it("real queue contains the 4 historically drifted review IDs, all now pending", () => {
    const raw = JSON.parse(fs.readFileSync(REAL_QUEUE_FILE, "utf8")) as { queueItems: P77QueueItem[] };
    const driftedIds = [
      "p75:5a2229859160db19",
      "p75:0d90cd8377bbd84e",
      "p75:159821989aad187e",
      "p75:77c10033e5f1735d",
    ];
    for (const id of driftedIds) {
      const item = raw.queueItems.find((q) => q.reviewId === id);
      expect(item).toBeDefined();
      expect(item!.status).toBe("pending");
    }
  });

  it("constructed drift: non-pending queue status without decision is flagged", () => {
    const decisions: Record<string, P77ReviewRecord> = {};
    const queueItems: P77QueueItem[] = [
      {
        reviewId: "p75:drift-1",
        sourceAnomalyId: "p75:drift-1",
        issueType: "identity_conflict",
        priority: "high",
        year: 115,
        schoolCode: "001",
        departmentCode: "001012",
        field: "department_code",
        status: "confirmed_issue", // non-pending but no decision record
        needsHumanReview: true,
        sourceSha256: null,
        sourceFingerprint: "abc",
        sourceChangedSinceReview: null,
        ruleTriggered: "x",
        diff: null,
        photoAvailable: false,
        photoPath: null,
        sourceShaIsRulesFile: true,
      },
      {
        reviewId: "p75:normal-pending",
        sourceAnomalyId: "p75:normal-pending",
        issueType: "identity_conflict",
        priority: "high",
        year: 115,
        schoolCode: "001",
        departmentCode: "001012",
        field: "quota",
        status: "pending", // pending with no decision: NOT drift
        needsHumanReview: true,
        sourceSha256: null,
        sourceFingerprint: "abc",
        sourceChangedSinceReview: null,
        ruleTriggered: "x",
        diff: null,
        photoAvailable: false,
        photoPath: null,
        sourceShaIsRulesFile: true,
      },
    ];
    const result = validateQueueStoreConsistency(queueItems, decisions);
    expect(result.consistent).toBe(false);
    expect(result.driftCount).toBe(1);
    expect(result.drift[0].reviewId).toBe("p75:drift-1");
    expect(result.drift[0].queueStatus).toBe("confirmed_issue");
    expect(result.drift[0].storeStatus).toBe(null);
  });

  it("deriveQueueStatusesFromStore restores unproven non-pending statuses to pending", () => {
    const decisions: Record<string, P77ReviewRecord> = {}; // empty store
    const queueItems: P77QueueItem[] = [
      {
        reviewId: "p75:drift-1",
        sourceAnomalyId: "p75:drift-1",
        issueType: "identity_conflict",
        priority: "high",
        year: 115,
        schoolCode: "001",
        departmentCode: "001012",
        field: "department_code",
        status: "confirmed_valid",
        needsHumanReview: true,
        sourceSha256: null,
        sourceFingerprint: "abc",
        sourceChangedSinceReview: null,
        ruleTriggered: "x",
        diff: null,
        photoAvailable: false,
        photoPath: null,
        sourceShaIsRulesFile: true,
      },
    ];
    const repaired = deriveQueueStatusesFromStore(queueItems, decisions);
    expect(repaired[0].status).toBe("pending");
    // No decision records are fabricated.
    expect(Object.keys(decisions).length).toBe(0);
  });

  it("queue item whose status matches an existing decision is consistent", () => {
    const decisions: Record<string, P77ReviewRecord> = {
      "p75:keep-1": record({ reviewId: "p75:keep-1", status: "confirmed_issue" }),
    };
    const queueItems: P77QueueItem[] = [
      {
        reviewId: "p75:keep-1",
        sourceAnomalyId: "p75:keep-1",
        issueType: "identity_conflict",
        priority: "high",
        year: 115,
        schoolCode: "001",
        departmentCode: "001012",
        field: "quota",
        status: "confirmed_issue",
        needsHumanReview: true,
        sourceSha256: null,
        sourceFingerprint: "abc",
        sourceChangedSinceReview: null,
        ruleTriggered: "x",
        diff: null,
        photoAvailable: false,
        photoPath: null,
        sourceShaIsRulesFile: true,
      },
    ];
    const result = validateQueueStoreConsistency(queueItems, decisions);
    expect(result.consistent).toBe(true);
    expect(result.driftCount).toBe(0);
  });

  it("buildP77Queue derives pending status when no decision exists", () => {
    const anomalies = [anomaly({ anomalyId: "p75:new-1" }), anomaly({ anomalyId: "p75:new-2" })];
    const result = buildP77Queue(anomalies, {});
    expect(result.queueItems.every((q) => q.status === "pending")).toBe(true);
  });
});
