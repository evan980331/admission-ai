/**
 * P5.15 Classification evidence verification.
 *
 * Separates classification (pattern-based guess) from evidence
 * verification (independent confirmation against source text).
 * evidenceVerified can only become true through an explicit
 * verification step, never from sourceText presence, classifier output,
 * test fixtures, or unvalidated human input.
 */

import type { ItemType } from "../importers/official/application115/detail/item-type-classifier";

export type EvidenceStatus =
  | "unverified"      // no evidence step performed
  | "source_present"  // source_text exists (not verification yet)
  | "rule_matched"    // classifier produced a rule match
  | "evidence_verified" // independently verified against source
  | "needs_review";   // human review required

export interface ClassificationEvidence {
  itemId: string;
  itemName: string;
  sourceText: string | null;
  predictedType: ItemType | null;
  ruleId: string | null;
  ruleVersion: string;
  status: EvidenceStatus;
  verifiedAt: string | null;
  verifier: string | null;
  verificationMethod: string | null;
  sourceHash: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceVerificationInput {
  itemId: string;
  itemName: string;
  sourceText: string | null;
  predictedType: ItemType | null;
  ruleId: string | null;
  ruleVersion: string;
  verificationMethod: string;
  verifier: string;
  sourceHash: string;
}

/**
 * Create an unverified evidence record from a classifier result.
 * status starts at "unverified" regardless of sourceText presence.
 */
export function createUnverifiedEvidence(
  itemId: string,
  itemName: string,
  sourceText: string | null,
  predictedType: ItemType | null,
  ruleId: string | null,
  ruleVersion: string,
): ClassificationEvidence {
  return {
    itemId,
    itemName,
    sourceText,
    predictedType,
    ruleId,
    ruleVersion,
    status: "unverified",
    verifiedAt: null,
    verifier: null,
    verificationMethod: null,
    sourceHash: null,
    notes: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Advance evidence to "source_present" — only means source text exists,
 * NOT that it has been verified.
 */
export function markSourcePresent(evidence: ClassificationEvidence): ClassificationEvidence {
  return { ...evidence, status: evidence.sourceText ? "source_present" : "unverified" };
}

/**
 * Advance evidence to "rule_matched" — classifier produced a rule match.
 * Still not evidence-verified.
 */
export function markRuleMatched(evidence: ClassificationEvidence): ClassificationEvidence {
  return { ...evidence, status: "rule_matched" };
}

/**
 * Complete evidence verification. This is the only step that sets
 * status = "evidence_verified". Requires explicit verifier, method,
 * and source hash — never derived automatically.
 */
export function verifyEvidence(
  evidence: ClassificationEvidence,
  input: EvidenceVerificationInput,
): ClassificationEvidence {
  if (!input.verifier || !input.verificationMethod || !input.sourceHash) {
    throw new Error("evidence verification requires verifier, method, and sourceHash");
  }
  return {
    ...evidence,
    status: "evidence_verified",
    verifiedAt: new Date().toISOString(),
    verifier: input.verifier,
    verificationMethod: input.verificationMethod,
    sourceHash: input.sourceHash,
    notes: null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Mark evidence as needing human review.
 */
export function markNeedsReview(evidence: ClassificationEvidence, notes?: string): ClassificationEvidence {
  return { ...evidence, status: "needs_review", notes: notes ?? null };
}

/**
 * Check whether a classification is eligible for backfill based on
 * evidence status alone. Only "evidence_verified" passes.
 */
export function isEvidenceEligibleForBackfill(evidence: ClassificationEvidence): boolean {
  return evidence.status === "evidence_verified";
}

/**
 * Summarize evidence status distribution.
 */
export function summarizeEvidence(evidences: ClassificationEvidence[]): Record<EvidenceStatus, number> {
  const counts: Record<EvidenceStatus, number> = {
    unverified: 0, source_present: 0, rule_matched: 0, evidence_verified: 0, needs_review: 0,
  };
  for (const e of evidences) counts[e.status] = (counts[e.status] ?? 0) + 1;
  return counts;
}

export const CLASSIFICATION_EVIDENCE_VERSION = "classification-evidence-v0.1.0";