/**
 * P5.17 Evidence service.
 * Wires together source-registry, classification-evidence, other-review,
 * and backfill-audit into a single end-to-end workflow.
 *
 * All methods operate within an explicit client (transaction) so callers
 * control commit/rollback. No auto-import, no auto-promotion of third_party.
 */

import type { PoolClient } from "pg";
import type {
  SourceRecord,
  SourceTier,
  SourceStatus,
  VerificationLevel,
  RowSourceLink,
} from "./source-registry";
import type { ClassificationEvidence, EvidenceStatus } from "./classification-evidence";
import type {
  OtherReviewRecord,
  OtherReviewStatus,
  OtherCandidateType,
} from "./other-review";
import {
  upsertSourceRecord,
  linkRowToSource,
  getSourcesByYear,
  getSourcesForRow,
  isSourceImportEligible,
  type SourceRecordRow,
} from "./source-registry-repository";
import {
  upsertClassificationEvidence,
  getEvidenceForItem,
  getEvidenceByStatus,
  getStaleEvidence,
  countEvidenceByStatus,
} from "./classification-evidence-repository";

export { getEvidenceForItem };
import {
  upsertOtherReviewDecision,
  getOtherReviewDecisions,
  getOtherReviewDecisionByItem,
  countOtherReviewByStatus,
} from "./other-review-repository";
import {
  insertBackfillAuditRecord,
  getAuditByExecution,
  getAuditByItem,
  getExecutionSummary,
} from "./backfill-audit-repository";
import { classifyItemType, type ItemType } from "../importers/official/application115/detail/item-type-classifier";
import { createUnverifiedEvidence, markSourcePresent, markRuleMatched, verifyEvidence, isEvidenceEligibleForBackfill } from "./classification-evidence";
import { createOtherReviewRecord, proposeClassification, finalizeClassification, markUnclassifiable } from "./other-review";

export const EVIDENCE_SERVICE_VERSION = "evidence-service-v0.1.0";
export const CLASSIFIER_RULE_VERSION = "item-type-classifier-v0.1.0";

/**
 * Result of registering a source.
 */
export interface SourceRegistrationResult {
  sourceId: string;
  isNew: boolean;
}

/**
 * Register a source in the persistent registry.
 */
export async function registerSource(
  client: PoolClient,
  source: Omit<SourceRecord, "sourceId">,
): Promise<SourceRegistrationResult> {
  const existing = await client.query(
    `SELECT id FROM source_records
     WHERE source_name = $1 AND academic_year = $2 AND content_hash = $3`,
    [source.sourceName, source.academicYear, source.contentHash],
  );
  const isNew = existing.rowCount === 0;
  const id = await upsertSourceRecord(client, { ...source, sourceId: undefined });
  return { sourceId: id, isNew };
}

/**
 * Link a data row to a source and record the verification level.
 */
export async function linkDataRowToSource(
  client: PoolClient,
  rowId: string,
  tableName: string,
  sourceId: string,
  verificationLevel: VerificationLevel,
  notes?: string,
): Promise<string> {
  return linkRowToSource(client, {
    rowId,
    tableName,
    sourceId,
    verificationLevel,
    linkedAt: new Date().toISOString(),
    notes: notes ?? null,
  });
}

/**
 * Create or update classification evidence for an item.
 * Starts at 'unverified'; callers must explicitly call verifyItemEvidence
 * to advance to 'evidence_verified'.
 */
export async function createItemEvidence(
  client: PoolClient,
  itemId: string,
  itemName: string,
  sourceText: string | null,
  predictedType: ItemType | null,
  ruleId: string | null,
): Promise<ClassificationEvidence> {
  const evidence = createUnverifiedEvidence(
    itemId, itemName, sourceText, predictedType, ruleId, CLASSIFIER_RULE_VERSION,
  );
  const withSource = markSourcePresent(evidence);
  const withRule = ruleId ? markRuleMatched(withSource) : withSource;
  await upsertClassificationEvidence(client, {
    itemId,
    itemName: withRule.itemName,
    sourceText: withRule.sourceText,
    predictedType: withRule.predictedType,
    ruleId: withRule.ruleId,
    ruleVersion: withRule.ruleVersion,
    status: withRule.status,
    verifiedAt: withRule.verifiedAt,
    verifier: withRule.verifier,
    verificationMethod: withRule.verificationMethod,
    sourceHash: withRule.sourceHash,
    notes: withRule.notes,
    createdAt: withRule.createdAt,
    updatedAt: withRule.updatedAt,
  });
  return withRule;
}

/**
 * Verify classification evidence. This is the only step that sets
 * status = 'evidence_verified'. Requires explicit verifier, method, and hash.
 */
export async function verifyItemEvidence(
  client: PoolClient,
  itemId: string,
  verifier: string,
  verificationMethod: string,
  sourceHash: string,
): Promise<ClassificationEvidence> {
  const existing = await getEvidenceForItem(client, itemId);
  if (existing.length === 0) {
    throw new Error(`no classification evidence found for item ${itemId}`);
  }
  const latest = existing[0]!; // most recent by created_at DESC
  const updated = verifyEvidence(latest, {
    itemId,
    itemName: latest.itemName,
    sourceText: latest.sourceText,
    predictedType: latest.predictedType,
    ruleId: latest.ruleId,
    ruleVersion: CLASSIFIER_RULE_VERSION,
    verificationMethod,
    verifier,
    sourceHash,
  });
  await upsertClassificationEvidence(client, {
    itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    predictedType: updated.predictedType,
    ruleId: updated.ruleId,
    ruleVersion: updated.ruleVersion,
    status: updated.status,
    verifiedAt: updated.verifiedAt,
    verifier: updated.verifier,
    verificationMethod: updated.verificationMethod,
    sourceHash: updated.sourceHash,
    notes: updated.notes,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Check whether an item's classification evidence is eligible for backfill.
 * Returns detailed exclusion reasons if not eligible.
 */
export async function checkBackfillEligibility(
  client: PoolClient,
  itemId: string,
  year: number,
): Promise<{
  eligible: boolean;
  reason: string | null;
  evidence: ClassificationEvidence | null;
}> {
  const evidenceList = await getEvidenceForItem(client, itemId);
  if (evidenceList.length === 0) {
    return { eligible: false, reason: "no classification evidence", evidence: null };
  }
  const evidence = evidenceList[0]!;

  if (!isEvidenceEligibleForBackfill(evidence)) {
    return {
      eligible: false,
      reason: `evidence status is ${evidence.status}, not evidence_verified`,
      evidence,
    };
  }

  if (evidence.ruleVersion !== CLASSIFIER_RULE_VERSION) {
    return {
      eligible: false,
      reason: `rule version ${evidence.ruleVersion} is stale (current: ${CLASSIFIER_RULE_VERSION})`,
      evidence,
    };
  }

  return { eligible: true, reason: null, evidence };
}

/**
 * Get all items that need re-verification because their evidence rule
 * version is stale.
 */
export async function getItemsNeedingReVerification(
  client: PoolClient,
): Promise<ClassificationEvidence[]> {
  const stale = await getStaleEvidence(client, CLASSIFIER_RULE_VERSION);
  return stale.map((e) => ({
    itemId: e.itemId,
    itemName: e.itemName,
    sourceText: e.sourceText,
    predictedType: e.predictedType,
    ruleId: e.ruleId,
    ruleVersion: e.ruleVersion,
    status: e.status,
    verifiedAt: e.verifiedAt,
    verifier: e.verifier,
    verificationMethod: e.verificationMethod,
    sourceHash: e.sourceHash,
    notes: e.notes,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  }));
}

/**
 * Get summary of evidence status distribution.
 */
export async function getEvidenceSummary(
  client: PoolClient,
): Promise<Record<string, number>> {
  return countEvidenceByStatus(client);
}

/**
 * Create or update an other review decision for an item.
 */
export async function createOrUpdateOtherReview(
  client: PoolClient,
  itemId: string,
  itemName: string,
  sourceText: string | null,
  departmentCode: string | null,
  departmentName: string | null,
  schoolCode: string | null,
  academicYear: number,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  const base = createOtherReviewRecord({
    itemId,
    itemName,
    sourceText,
    departmentCode,
    departmentName,
    schoolCode,
    academicYear,
    ruleVersion: CLASSIFIER_RULE_VERSION,
  });
  const record = existing
    ? { ...existing, ...base, updatedAt: new Date().toISOString() }
    : base;
  await upsertOtherReviewDecision(client, {
    itemId,
    itemName: record.itemName,
    sourceText: record.sourceText,
    departmentCode: record.departmentCode,
    departmentName: record.departmentName,
    schoolCode: record.schoolCode,
    academicYear: record.academicYear,
    currentType: record.currentType,
    candidateType: record.candidateType,
    candidateRuleId: record.candidateRuleId,
    candidateBasis: record.candidateBasis,
    status: record.status,
    decidedBy: record.decidedBy,
    decidedAt: record.decidedAt,
    decisionNotes: record.decisionNotes,
    ruleVersion: record.ruleVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  });
  return record;
}

/**
 * Propose a classification for an other review item.
 */
export async function proposeOtherClassification(
  client: PoolClient,
  itemId: string,
  candidateType: OtherCandidateType,
  ruleId: string | null,
  basis: string | null,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  if (!existing) {
    throw new Error(`no other review decision found for item ${itemId}`);
  }
  const updated = proposeClassification(existing, candidateType, ruleId, basis);
  await upsertOtherReviewDecision(client, {
    itemId: updated.itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    departmentCode: updated.departmentCode,
    departmentName: updated.departmentName,
    schoolCode: updated.schoolCode,
    academicYear: updated.academicYear,
    currentType: updated.currentType,
    candidateType: updated.candidateType,
    candidateRuleId: updated.candidateRuleId,
    candidateBasis: updated.candidateBasis,
    status: updated.status,
    decidedBy: updated.decidedBy,
    decidedAt: updated.decidedAt,
    decisionNotes: updated.decisionNotes,
    ruleVersion: updated.ruleVersion,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Finalize an other review decision (human confirmation).
 */
export async function finalizeOtherReview(
  client: PoolClient,
  itemId: string,
  decidedBy: string,
  decisionNotes: string | null,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  if (!existing) {
    throw new Error(`no other review decision found for item ${itemId}`);
  }
  const updated = finalizeClassification(existing, decidedBy, decisionNotes);
  await upsertOtherReviewDecision(client, {
    itemId: updated.itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    departmentCode: updated.departmentCode,
    departmentName: updated.departmentName,
    schoolCode: updated.schoolCode,
    academicYear: updated.academicYear,
    currentType: updated.currentType,
    candidateType: updated.candidateType,
    candidateRuleId: updated.candidateRuleId,
    candidateBasis: updated.candidateBasis,
    status: updated.status,
    decidedBy: updated.decidedBy,
    decidedAt: updated.decidedAt,
    decisionNotes: updated.decisionNotes,
    ruleVersion: updated.ruleVersion,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Mark an other review item as unclassifiable.
 */
export async function markOtherReviewUnclassifiable(
  client: PoolClient,
  itemId: string,
  decidedBy: string,
  reason: string,
): Promise<OtherReviewRecord> {
  const existing = await getOtherReviewDecisionByItem(client, itemId);
  if (!existing) {
    throw new Error(`no other review decision found for item ${itemId}`);
  }
  const updated = markUnclassifiable(existing, decidedBy, reason);
  await upsertOtherReviewDecision(client, {
    itemId: updated.itemId,
    itemName: updated.itemName,
    sourceText: updated.sourceText,
    departmentCode: updated.departmentCode,
    departmentName: updated.departmentName,
    schoolCode: updated.schoolCode,
    academicYear: updated.academicYear,
    currentType: updated.currentType,
    candidateType: updated.candidateType,
    candidateRuleId: updated.candidateRuleId,
    candidateBasis: updated.candidateBasis,
    status: updated.status,
    decidedBy: updated.decidedBy,
    decidedAt: updated.decidedAt,
    decisionNotes: updated.decisionNotes,
    ruleVersion: updated.ruleVersion,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

/**
 * Get summary of other review decisions by status.
 */
export async function getOtherReviewSummary(
  client: PoolClient,
): Promise<Record<string, number>> {
  return countOtherReviewByStatus(client);
}

/**
 * Insert a backfill audit record for a completed (or attempted) update.
 */
export async function recordBackfillAudit(
  client: PoolClient,
  admissionItemId: string,
  year: number,
  beforeItemType: string | null,
  afterItemType: string,
  predictedType: string,
  ruleId: string | null,
  ruleVersion: string,
  sourceName: string,
  executionId: string,
): Promise<string> {
  return insertBackfillAuditRecord(client, {
    admissionItemId,
    year,
    beforeItemType,
    afterItemType,
    predictedType,
    ruleId,
    ruleVersion,
    sourceName,
    executionId,
  });
}

/**
 * Get audit records for a specific execution.
 */
export async function getBackfillExecutionAudit(
  client: PoolClient,
  executionId: string,
): Promise<{
  executionId: string;
  totalAttempted: number;
  totalSucceeded: number;
  totalFailed: number;
  records: Awaited<ReturnType<typeof getAuditByExecution>>;
}> {
  const records = await getAuditByExecution(client, executionId);
  const totalAttempted = records.length;
  const totalSucceeded = records.filter((r) => r.afterItemType === r.predictedType).length;
  const totalFailed = totalAttempted - totalSucceeded;
  return { executionId, totalAttempted, totalSucceeded, totalFailed, records };
}

/**
 * Get all sources for a year, with import eligibility status.
 */
export async function getYearSourcesWithEligibility(
  client: PoolClient,
  academicYear: number,
): Promise<Array<SourceRecordRow & { importEligible: boolean; importReason: string | null }>> {
  const sources = await getSourcesByYear(client, academicYear);
  const result = [];
  for (const s of sources) {
    const { eligible, reason } = await isSourceImportEligible(client, s.sourceId);
    result.push({ ...s, importEligible: eligible, importReason: reason });
  }
  return result;
}