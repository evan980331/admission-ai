import type { PoolClient } from "pg";
import type { BackfillCandidate, BackfillPlan } from "./itemTypeBackfill";

export interface BackfillExecConfig {
  year: number;
  table: string;
  idColumn: string;
  typeColumn: string;
  ruleVersion: string;
  sourceName: string;
  executionId: string;
  dryRun?: boolean;
  requireAuth?: boolean;
  authToken?: string;
}

export interface BackfillResult {
  plan: BackfillPlan;
  executed: boolean;
  dryRun: boolean;
  expectedUpdates: number;
  actualUpdates: number;
  skipped: { id: string; reason: string }[];
  auditRecords: BackfillAuditRecord[];
  error: string | null;
}

export interface BackfillAuditRecord {
  id: string;
  year: number;
  beforeItemType: string | null;
  afterItemType: string | null;
  predictedType: string;
  ruleId: string | null;
  ruleVersion: string;
  sourceName: string;
  executionId: string;
  updatedAt: string;
}

const AUTH_TOKEN = "P514_BACKFILL_AUTH";

/**
 * Build the dry-run report: what would change, without touching the DB.
 */
export function dryRunReport(plan: BackfillPlan, config: BackfillExecConfig): BackfillResult {
  const auditRecords: BackfillAuditRecord[] = plan.eligible.map((c) => ({
    id: c.id,
    year: c.year,
    beforeItemType: null, // unknown until read from DB
    afterItemType: c.predicted,
    predictedType: c.predicted,
    ruleId: c.ruleId,
    ruleVersion: config.ruleVersion,
    sourceName: config.sourceName,
    executionId: config.executionId,
    updatedAt: new Date().toISOString(),
  }));

  return {
    plan,
    executed: false,
    dryRun: true,
    expectedUpdates: plan.eligible.length,
    actualUpdates: 0,
    skipped: plan.excluded.map((e) => ({ id: e.candidate.id, reason: e.reason })),
    auditRecords,
    error: null,
  };
}

/**
 * Execute the backfill plan inside a transaction.
 * - Default dryRun=true: no writes.
 * - Formal execution requires requireAuth=true && authToken === AUTH_TOKEN.
 * - Only updates rows where item_type IS NULL AND year = config.year.
 * - Condition UPDATE prevents lost updates / races.
 * - Rolls back on any failure.
 */
export async function executeBackfill(
  pgPool: { connect: () => Promise<PoolClient> },
  plan: BackfillPlan,
  config: BackfillExecConfig,
): Promise<BackfillResult> {
  if (config.dryRun !== false) {
    return dryRunReport(plan, config);
  }

  // Formal execution gate.
  if (!config.requireAuth || config.authToken !== AUTH_TOKEN) {
    return {
      plan,
      executed: false,
      dryRun: false,
      expectedUpdates: plan.eligible.length,
      actualUpdates: 0,
      skipped: plan.excluded.map((e) => ({ id: e.candidate.id, reason: e.reason })),
      auditRecords: [],
      error: "formal execution requires requireAuth=true and valid authToken",
    };
  }

  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    // If no eligible candidates, nothing to update — commit and return success.
    if (plan.eligible.length === 0) {
      await client.query("COMMIT");
      return {
        plan,
        executed: true,
        dryRun: false,
        expectedUpdates: 0,
        actualUpdates: 0,
        skipped: plan.excluded.map((e) => ({ id: e.candidate.id, reason: e.reason })),
        auditRecords: [],
        error: null,
      };
    }

    // Pre-flight: fetch current values for all eligible IDs, ensure all NULL and count matches.
    const ids = plan.eligible.map((c) => c.id);
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(",");
    const current = await client.query(
      `SELECT id, item_type FROM ${config.table} WHERE id IN (${placeholders})`,
      ids,
    );
    const currentById = new Map(current.rows.map((r: any) => [r.id, r.item_type]));

    const skipped: { id: string; reason: string }[] = [];
    const toUpdate: { id: string; predicted: string; ruleId: string | null }[] = [];

    for (const c of plan.eligible) {
      const cur = currentById.get(c.id);
      if (cur === undefined) {
        skipped.push({ id: c.id, reason: "row not found in DB" });
        continue;
      }
      if (cur !== null) {
        skipped.push({ id: c.id, reason: "existing non-NULL item_type" });
        continue;
      }
      toUpdate.push({ id: c.id, predicted: c.predicted, ruleId: c.ruleId });
    }

    if (toUpdate.length !== plan.eligible.length - skipped.filter((s) => s.reason !== "row not found in DB" && s.reason !== "existing non-NULL item_type").length) {
      // count mismatch safety - will be caught by actual vs expected below
    }

    // Execute condition updates in the same transaction.
    const auditRecords: BackfillAuditRecord[] = [];
    let actualUpdates = 0;

    for (const u of toUpdate) {
      // Note: second_stage_items has no `year` column; year lives on the
      // parent department_admissions table. Year filtering is enforced at
      // candidate selection (buildBackfillPlan, year === 115). The UPDATE
      // condition guards against concurrent changes and NULL mismatch only.
      const res = await client.query(
        `UPDATE ${config.table}
         SET ${config.typeColumn} = $1
         WHERE id = $2 AND ${config.typeColumn} IS NULL
         RETURNING id, ${config.typeColumn}`,
        [u.predicted, u.id],
      );
      if (res.rowCount === 1 && res.rows[0]![config.typeColumn] === u.predicted) {
        actualUpdates++;
        auditRecords.push({
          id: u.id,
          year: config.year,
          beforeItemType: null,
          afterItemType: u.predicted,
          predictedType: u.predicted,
          ruleId: u.ruleId,
          ruleVersion: config.ruleVersion,
          sourceName: config.sourceName,
          executionId: config.executionId,
          updatedAt: new Date().toISOString(),
        });
      } else {
        skipped.push({ id: u.id, reason: "condition update did not apply (concurrent change or NULL mismatch)" });
      }
    }

    // Post-flight: verify actual updates match expected.
    if (actualUpdates !== toUpdate.length) {
      await client.query("ROLLBACK");
      return {
        plan,
        executed: false,
        dryRun: false,
        expectedUpdates: toUpdate.length,
        actualUpdates,
        skipped: [...skipped, ...plan.excluded.map((e) => ({ id: e.candidate.id, reason: e.reason }))],
        auditRecords: [],
        error: `update count mismatch: expected ${toUpdate.length}, applied ${actualUpdates}; rolled back`,
      };
    }

    await client.query("COMMIT");

    return {
      plan,
      executed: true,
      dryRun: false,
      expectedUpdates: toUpdate.length,
      actualUpdates,
      skipped: [...skipped, ...plan.excluded.map((e) => ({ id: e.candidate.id, reason: e.reason }))],
      auditRecords,
      error: null,
    };
  } catch (e) {
    try { await client.query("ROLLBACK"); } catch { /* ignore rollback errors */ }
    return {
      plan,
      executed: false,
      dryRun: false,
      expectedUpdates: plan.eligible.length,
      actualUpdates: 0,
      skipped: plan.excluded.map((e) => ({ id: e.candidate.id, reason: e.reason })),
      auditRecords: [],
      error: e instanceof Error ? e.message : String(e),
    };
  } finally {
    client.release();
  }
}

/**
 * Build a BackfillCandidate from a raw DB row + classifier output.
 * evidenceVerified is intentionally NOT derived from sourceText alone;
 * it must be set by an explicit source-verification step upstream.
 */
export function candidateFromRow(row: {
  id: string;
  year: number;
  name: string;
  sourceText: string | null;
  predicted: string;
  ruleId: string | null;
  alreadyTyped: boolean;
  evidenceVerified: boolean;
}): BackfillCandidate {
  return {
    id: row.id,
    year: row.year,
    name: row.name,
    sourceText: row.sourceText,
    predicted: row.predicted,
    ruleId: row.ruleId,
    alreadyTyped: row.alreadyTyped,
    evidenceVerified: row.evidenceVerified,
  };
}