/**
 * P5.17 Classification evidence repository.
 * Persistent CRUD for classification_evidence.
 * Append-only: each (item_id, rule_version) is unique; stale evidence is
 * superseded by a new row with a new rule_version, never overwritten.
 */

import type { PoolClient } from "pg";
import type { ClassificationEvidence, EvidenceStatus } from "./classification-evidence";

export interface ClassificationEvidenceRow extends ClassificationEvidence {
  createdAt: string;
  updatedAt: string;
}

/**
 * Insert a new classification evidence record.
 * Fails if a record with the same (item_id, rule_version) already exists
 * — callers must use upsertClassificationEvidence to replace.
 */
export async function insertClassificationEvidence(
  client: PoolClient,
  evidence: Omit<ClassificationEvidence, "itemId"> & { itemId: string },
): Promise<string> {
  const existing = await client.query(
    `SELECT id FROM classification_evidence
     WHERE item_id = $1 AND rule_version = $2`,
    [evidence.itemId, evidence.ruleVersion],
  );
  if (existing.rowCount! > 0) {
    throw new Error(
      `classification evidence already exists for item ${evidence.itemId} rule_version ${evidence.ruleVersion}; use upsertClassificationEvidence`,
    );
  }
  const res = await client.query(
    `INSERT INTO classification_evidence
       (item_id, item_name, source_text, predicted_type, rule_id, rule_version,
        status, verified_at, verifier, verification_method, source_hash, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING id`,
    [
      evidence.itemId,
      evidence.itemName,
      evidence.sourceText ?? null,
      evidence.predictedType ?? null,
      evidence.ruleId ?? null,
      evidence.ruleVersion,
      evidence.status,
      evidence.verifiedAt ?? null,
      evidence.verifier ?? null,
      evidence.verificationMethod ?? null,
      evidence.sourceHash ?? null,
      evidence.notes ?? null,
    ],
  );
  return res.rows[0]!.id;
}

/**
 * Upsert a classification evidence record. If one exists for the same
 * (item_id, rule_version), it is updated in place (same version, new values).
 * For a new rule_version, a new row is inserted (append-only semantics).
 */
export async function upsertClassificationEvidence(
  client: PoolClient,
  evidence: Omit<ClassificationEvidence, "itemId"> & { itemId: string },
): Promise<string> {
  const existing = await client.query(
    `SELECT id FROM classification_evidence
     WHERE item_id = $1 AND rule_version = $2`,
    [evidence.itemId, evidence.ruleVersion],
  );
  if (existing.rowCount! > 0) {
    const id = existing.rows[0]!.id;
    await client.query(
      `UPDATE classification_evidence
       SET item_name = $1, source_text = COALESCE($2, source_text),
           predicted_type = COALESCE($3, predicted_type),
           rule_id = COALESCE($4, rule_id),
           status = $5,
           verified_at = COALESCE($6, verified_at),
           verifier = COALESCE($7, verifier),
           verification_method = COALESCE($8, verification_method),
           source_hash = COALESCE($9, source_hash),
           notes = COALESCE($10, notes),
           updated_at = now()
       WHERE id = $11`,
      [
        evidence.itemName,
        evidence.sourceText ?? null,
        evidence.predictedType ?? null,
        evidence.ruleId ?? null,
        evidence.status,
        evidence.verifiedAt ?? null,
        evidence.verifier ?? null,
        evidence.verificationMethod ?? null,
        evidence.sourceHash ?? null,
        evidence.notes ?? null,
        id,
      ],
    );
    return id;
  }
  return insertClassificationEvidence(client, evidence);
}

/**
 * Get all evidence records for a specific item.
 */
export async function getEvidenceForItem(
  client: PoolClient,
  itemId: string,
): Promise<ClassificationEvidenceRow[]> {
  const res = await client.query(
    `SELECT * FROM classification_evidence
     WHERE item_id = $1 ORDER BY created_at DESC`,
    [itemId],
  );
  return res.rows.map((r: any) => ({
    itemId: r.item_id,
    itemName: r.item_name,
    sourceText: r.source_text,
    predictedType: r.predicted_type,
    ruleId: r.rule_id,
    ruleVersion: r.rule_version,
    status: r.status,
    verifiedAt: r.verified_at,
    verifier: r.verifier,
    verificationMethod: r.verification_method,
    sourceHash: r.source_hash,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Get all evidence records with a specific status.
 */
export async function getEvidenceByStatus(
  client: PoolClient,
  status: EvidenceStatus,
): Promise<ClassificationEvidenceRow[]> {
  const res = await client.query(
    `SELECT * FROM classification_evidence
     WHERE status = $1 ORDER BY created_at DESC`,
    [status],
  );
  return res.rows.map((r: any) => ({
    itemId: r.item_id,
    itemName: r.item_name,
    sourceText: r.source_text,
    predictedType: r.predicted_type,
    ruleId: r.rule_id,
    ruleVersion: r.rule_version,
    status: r.status,
    verifiedAt: r.verified_at,
    verifier: r.verifier,
    verificationMethod: r.verification_method,
    sourceHash: r.source_hash,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Get evidence records that are stale: their rule_version differs from the
 * current classifier rule version, meaning they need re-verification.
 */
export async function getStaleEvidence(
  client: PoolClient,
  currentRuleVersion: string,
): Promise<ClassificationEvidenceRow[]> {
  const res = await client.query(
    `SELECT * FROM classification_evidence
     WHERE rule_version <> $1
     ORDER BY created_at DESC`,
    [currentRuleVersion],
  );
  return res.rows.map((r: any) => ({
    itemId: r.item_id,
    itemName: r.item_name,
    sourceText: r.source_text,
    predictedType: r.predicted_type,
    ruleId: r.rule_id,
    ruleVersion: r.rule_version,
    status: r.status,
    verifiedAt: r.verified_at,
    verifier: r.verifier,
    verificationMethod: r.verification_method,
    sourceHash: r.source_hash,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Count evidence records by status.
 */
export async function countEvidenceByStatus(
  client: PoolClient,
): Promise<Record<string, number>> {
  const res = await client.query(
    `SELECT status, count(*) AS cnt FROM classification_evidence GROUP BY status`,
  );
  const counts: Record<string, number> = {};
  for (const row of res.rows) {
    counts[row.status] = Number(row.cnt);
  }
  return counts;
}