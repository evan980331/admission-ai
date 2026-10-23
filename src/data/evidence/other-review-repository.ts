/**
 * P5.17 Other review decision repository.
 * Persistent CRUD for other_review_decisions.
 * Append-only: each item_id is unique; superseded decisions create a new
 * row with updated timestamps, never overwritten.
 */

import type { PoolClient } from "pg";
import type {
  OtherReviewRecord,
  OtherReviewStatus,
  OtherCandidateType,
} from "./other-review";

export interface OtherReviewDecisionRow extends OtherReviewRecord {
  createdAt: string;
  updatedAt: string;
}

/**
 * Insert a new other review decision record.
 * Fails if a record with the same item_id already exists — callers must
 * use upsertOtherReviewDecision to replace.
 */
export async function insertOtherReviewDecision(
  client: PoolClient,
  record: Omit<OtherReviewRecord, "itemId"> & { itemId: string },
): Promise<string> {
  const existing = await client.query(
    `SELECT id FROM other_review_decisions WHERE item_id = $1`,
    [record.itemId],
  );
  if (existing.rowCount! > 0) {
    throw new Error(
      `other review decision already exists for item ${record.itemId}; use upsertOtherReviewDecision`,
    );
  }
  const res = await client.query(
    `INSERT INTO other_review_decisions
       (item_id, item_name, source_text, department_code, department_name,
        school_code, academic_year, current_type, candidate_type,
        candidate_rule_id, candidate_basis, status, decided_by, decided_at,
        decision_notes, rule_version)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     RETURNING id`,
    [
      record.itemId,
      record.itemName,
      record.sourceText ?? null,
      record.departmentCode ?? null,
      record.departmentName ?? null,
      record.schoolCode ?? null,
      record.academicYear,
      record.currentType,
      record.candidateType ?? null,
      record.candidateRuleId ?? null,
      record.candidateBasis ?? null,
      record.status,
      record.decidedBy ?? null,
      record.decidedAt ?? null,
      record.decisionNotes ?? null,
      record.ruleVersion,
    ],
  );
  return res.rows[0]!.id;
}

/**
 * Upsert an other review decision record.
 * If one exists for the same item_id, it is updated in place.
 */
export async function upsertOtherReviewDecision(
  client: PoolClient,
  record: Omit<OtherReviewRecord, "itemId"> & { itemId: string },
): Promise<string> {
  const existing = await client.query(
    `SELECT id FROM other_review_decisions WHERE item_id = $1`,
    [record.itemId],
  );
  if (existing.rowCount! > 0) {
    const id = existing.rows[0]!.id;
    await client.query(
      `UPDATE other_review_decisions
       SET item_name = $1, source_text = COALESCE($2, source_text),
           department_code = COALESCE($3, department_code),
           department_name = COALESCE($4, department_name),
           school_code = COALESCE($5, school_code),
           academic_year = $6,
           candidate_type = COALESCE($7, candidate_type),
           candidate_rule_id = COALESCE($8, candidate_rule_id),
           candidate_basis = COALESCE($9, candidate_basis),
           status = $10,
           decided_by = COALESCE($11, decided_by),
           decided_at = COALESCE($12, decided_at),
           decision_notes = COALESCE($13, decision_notes),
           updated_at = now()
       WHERE id = $14`,
      [
        record.itemName,
        record.sourceText ?? null,
        record.departmentCode ?? null,
        record.departmentName ?? null,
        record.schoolCode ?? null,
        record.academicYear,
        record.candidateType ?? null,
        record.candidateRuleId ?? null,
        record.candidateBasis ?? null,
        record.status,
        record.decidedBy ?? null,
        record.decidedAt ?? null,
        record.decisionNotes ?? null,
        id,
      ],
    );
    return id;
  }
  return insertOtherReviewDecision(client, record);
}

/**
 * Get all other review decisions, optionally filtered by status.
 */
export async function getOtherReviewDecisions(
  client: PoolClient,
  status?: OtherReviewStatus,
): Promise<OtherReviewDecisionRow[]> {
  if (status) {
    const res = await client.query(
      `SELECT * FROM other_review_decisions
       WHERE status = $1 ORDER BY created_at DESC`,
      [status],
    );
    return mapRows(res.rows);
  }
  const res = await client.query(
    `SELECT * FROM other_review_decisions ORDER BY created_at DESC`,
  );
  return mapRows(res.rows);
}

/**
 * Get a specific other review decision by item_id.
 */
export async function getOtherReviewDecisionByItem(
  client: PoolClient,
  itemId: string,
): Promise<OtherReviewDecisionRow | null> {
  const res = await client.query(
    `SELECT * FROM other_review_decisions WHERE item_id = $1`,
    [itemId],
  );
  if (res.rowCount === 0) return null;
  return mapRows(res.rows)[0];
}

/**
 * Count other review decisions by status.
 */
export async function countOtherReviewByStatus(
  client: PoolClient,
): Promise<Record<string, number>> {
  const res = await client.query(
    `SELECT status, count(*) AS cnt FROM other_review_decisions GROUP BY status`,
  );
  const counts: Record<string, number> = {};
  for (const row of res.rows) {
    counts[row.status] = Number(row.cnt);
  }
  return counts;
}

function mapRows(rows: any[]): OtherReviewDecisionRow[] {
  return rows.map((r) => ({
    itemId: r.item_id,
    itemName: r.item_name,
    sourceText: r.source_text,
    departmentCode: r.department_code,
    departmentName: r.department_name,
    schoolCode: r.school_code,
    academicYear: r.academic_year,
    currentType: r.current_type,
    candidateType: r.candidate_type,
    candidateRuleId: r.candidate_rule_id,
    candidateBasis: r.candidate_basis,
    status: r.status,
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    decisionNotes: r.decision_notes,
    ruleVersion: r.rule_version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}