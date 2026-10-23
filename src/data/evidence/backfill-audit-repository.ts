/**
 * P5.17 Backfill audit repository.
 * Persistent CRUD for backfill_audit.
 * Append-only: every execution creates records for every row attempted.
 */

import type { PoolClient } from "pg";

export interface BackfillAuditRecord {
  id: string;
  admissionItemId: string;
  year: number;
  beforeItemType: string | null;
  afterItemType: string;
  predictedType: string;
  ruleId: string | null;
  ruleVersion: string;
  sourceName: string;
  executionId: string;
  createdAt: Date;
}

export interface BackfillAuditSummary {
  executionId: string;
  totalAttempted: number;
  totalSucceeded: number;
  totalFailed: number;
  byReason: Record<string, number>;
}

/**
 * Insert a backfill audit record.
 */
export async function insertBackfillAuditRecord(
  client: PoolClient,
  record: Omit<BackfillAuditRecord, "id" | "createdAt">,
): Promise<string> {
  const res = await client.query(
    `INSERT INTO backfill_audit
       (admission_item_id, year, before_item_type, after_item_type,
        predicted_type, rule_id, rule_version, source_name, execution_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id`,
    [
      record.admissionItemId,
      record.year,
      record.beforeItemType ?? null,
      record.afterItemType,
      record.predictedType,
      record.ruleId ?? null,
      record.ruleVersion,
      record.sourceName,
      record.executionId,
    ],
  );
  return res.rows[0]!.id;
}

/**
 * Get all audit records for a specific execution.
 */
export async function getAuditByExecution(
  client: PoolClient,
  executionId: string,
): Promise<BackfillAuditRecord[]> {
  const res = await client.query(
    `SELECT * FROM backfill_audit
     WHERE execution_id = $1 ORDER BY created_at`,
    [executionId],
  );
  return res.rows.map(mapRow);
}

/**
 * Get all audit records for a specific item.
 */
export async function getAuditByItem(
  client: PoolClient,
  itemId: string,
): Promise<BackfillAuditRecord[]> {
  const res = await client.query(
    `SELECT * FROM backfill_audit
     WHERE admission_item_id = $1 ORDER BY created_at DESC`,
    [itemId],
  );
  return res.rows.map(mapRow);
}

/**
 * Get summary for a specific execution.
 */
export async function getExecutionSummary(
  client: PoolClient,
  executionId: string,
): Promise<BackfillAuditSummary | null> {
  const res = await client.query(
    `SELECT
       count(*) AS total_attempted,
       count(CASE WHEN after_item_type = predicted_type THEN 1 END) AS total_succeeded,
       count(CASE WHEN after_item_type IS DISTINCT FROM predicted_type THEN 1 END) AS total_failed
     FROM backfill_audit
     WHERE execution_id = $1`,
    [executionId],
  );
  if (res.rowCount === 0 || Number(res.rows[0]!.total_attempted) === 0) {
    return null;
  }

  // Get failure reasons from skipped records — but skipped records are not
  // in backfill_audit (only executed ones are). We derive from what we have.
  const summary = res.rows[0]!;
  return {
    executionId,
    totalAttempted: Number(summary.total_attempted),
    totalSucceeded: Number(summary.total_succeeded),
    totalFailed: Number(summary.total_failed),
    byReason: {}, // backfill_audit only contains executed records
  };
}

function mapRow(r: any): BackfillAuditRecord {
  return {
    id: r.id,
    admissionItemId: r.admission_item_id,
    year: r.year,
    beforeItemType: r.before_item_type,
    afterItemType: r.after_item_type,
    predictedType: r.predicted_type,
    ruleId: r.rule_id,
    ruleVersion: r.rule_version,
    sourceName: r.source_name,
    executionId: r.execution_id,
    createdAt: r.created_at,
  };
}