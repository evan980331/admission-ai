/**
 * P5.17 item_type backfill service.
 * Integrates buildBackfillPlan + itemTypeBackfillExecutor with DB persistence
 * (classification evidence, backfill audit) to provide a complete, auditable
 * backfill workflow.
 *
 * All methods operate within an explicit client (transaction). Default mode
 * is dry-run: no writes to second_stage_items. Formal execution requires
 * explicit authorization.
 */

import type { PoolClient } from "pg";
import type { BackfillCandidate, BackfillPlan } from "./itemTypeBackfill";
import { buildBackfillPlan } from "./itemTypeBackfill";
import {
  type BackfillExecConfig,
  dryRunReport,
  executeBackfill,
  candidateFromRow,
} from "./itemTypeBackfillExecutor";
import {
  checkBackfillEligibility,
  recordBackfillAudit,
  createItemEvidence,
  verifyItemEvidence,
  getEvidenceForItem,
  EVIDENCE_SERVICE_VERSION,
  CLASSIFIER_RULE_VERSION,
} from "../evidence/evidence-service";
import { classifyItemType } from "../evidence/../importers/official/application115/detail/item-type-classifier";

export const BACKFILL_SERVICE_VERSION = "item-type-backfill-service-v0.1.0";
export const BACKFILL_AUTH_TOKEN = "P517_BACKFILL_AUTH";

export interface BackfillCandidateWithEvidence extends BackfillCandidate {
  evidenceStatus: string;
  exclusionReason: string | null;
}

export interface BackfillRunResult {
  plan: ReturnType<typeof buildBackfillPlan>;
  executed: boolean;
  dryRun: boolean;
  expectedUpdates: number;
  actualUpdates: number;
  skipped: { id: string; reason: string }[];
  auditRecords: Array<{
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
  }>;
  error: string | null;
}

/**
 * Build a backfill plan from DB rows for year 115.
 * Each candidate is checked for backfill eligibility via classification
 * evidence. Returns candidates with exclusion reasons.
 */
export async function buildBackfillPlanFromDB(
  client: PoolClient,
  year: number = 115,
): Promise<{
  candidates: BackfillCandidateWithEvidence[];
  eligible: BackfillCandidateWithEvidence[];
  excluded: { candidate: BackfillCandidateWithEvidence; reason: string }[];
}> {
  // Fetch all year-115 second_stage_items
  const rows = await client.query(
    `SELECT ssi.id, ssi.name, ssi.item_type, ssi.source_text, da.year
     FROM second_stage_items ssi
     JOIN department_admissions da ON da.id = ssi.admission_id
     WHERE da.year = $1
     ORDER BY ssi.id`,
    [year],
  );

  const candidates: BackfillCandidateWithEvidence[] = [];
  const eligible: BackfillCandidateWithEvidence[] = [];
  const excluded: { candidate: BackfillCandidateWithEvidence; reason: string }[] = [];

  for (const row of rows.rows) {
    const itemId = row.id;
    const isAlreadyTyped = row.item_type !== null && row.item_type !== undefined;

    // Check evidence eligibility
    const eligibility = await checkBackfillEligibility(client, itemId, year);
    const evidenceList = await getEvidenceForItem(client, itemId);

    // Classify the item name
    const cls = classifyItemType(row.name);

    const candidate: BackfillCandidateWithEvidence = {
      id: itemId,
      year: row.year,
      name: row.name,
      sourceText: row.source_text ?? null,
      predicted: cls.type,
      ruleId: cls.ruleId,
      alreadyTyped: isAlreadyTyped,
      evidenceVerified: eligibility.evidence?.status === "evidence_verified",
      evidenceStatus: eligibility.evidence?.status ?? "no_evidence",
      exclusionReason: eligibility.reason ?? null,
    };

    candidates.push(candidate);

    if (eligibility.eligible && !isAlreadyTyped) {
      eligible.push(candidate);
    } else {
      excluded.push({
        candidate,
        reason: eligibility.reason ?? (isAlreadyTyped ? "already typed" : "not eligible"),
      });
    }
  }

  return { candidates, eligible, excluded };
}

/**
 * Execute the backfill plan with full audit persistence.
 * Default dryRun=true: no writes to second_stage_items.
 * Formal execution requires requireAuth=true and authToken === BACKFILL_AUTH_TOKEN.
 */
export async function executeBackfillPlan(
  client: PoolClient,
  plan: BackfillPlan,
  config: BackfillExecConfig,
): Promise<BackfillRunResult> {
  if (config.dryRun !== false) {
    const report = dryRunReport(plan, config);
    return {
      plan,
      executed: false,
      dryRun: true,
      expectedUpdates: report.expectedUpdates,
      actualUpdates: 0,
      skipped: report.skipped,
      auditRecords: report.auditRecords.map((r: BackfillRunResult["auditRecords"][number]) => ({
        id: r.id,
        year: r.year,
        beforeItemType: r.beforeItemType,
        afterItemType: r.afterItemType,
        predictedType: r.predictedType,
        ruleId: r.ruleId,
        ruleVersion: r.ruleVersion,
        sourceName: r.sourceName,
        executionId: r.executionId,
        updatedAt: r.updatedAt,
      })),
      error: null,
    };
  }

  // Formal execution gate
  if (!config.requireAuth || config.authToken !== BACKFILL_AUTH_TOKEN) {
    return {
      plan,
      executed: false,
      dryRun: false,
      expectedUpdates: plan.eligible.length,
      actualUpdates: 0,
      skipped: plan.excluded.map((e: { candidate: BackfillCandidate; reason: string }) => ({ id: e.candidate.id, reason: e.reason })),
      auditRecords: [],
      error: "formal execution requires requireAuth=true and valid authToken",
    };
  }

  const executionId = config.executionId;

  // Pre-flight: fetch current values for all eligible IDs
  const ids = plan.eligible.map((c: BackfillCandidate) => c.id);
  if (ids.length === 0) {
    return {
      plan,
      executed: true,
      dryRun: false,
      expectedUpdates: 0,
      actualUpdates: 0,
      skipped: plan.excluded.map((e: { candidate: BackfillCandidate; reason: string }) => ({ id: e.candidate.id, reason: e.reason })),
      auditRecords: [],
      error: null,
    };
  }

  const placeholders = ids.map((_: string, i: number) => `$${i + 1}`).join(",");
  const current = await client.query(
    `SELECT id, item_type FROM second_stage_items WHERE id IN (${placeholders})`,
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

  // Execute condition updates with audit
  const auditRecords: BackfillRunResult["auditRecords"] = [];
  let actualUpdates = 0;

  for (const u of toUpdate) {
    const beforeRes = await client.query(
      `SELECT item_type FROM second_stage_items WHERE id = $1`,
      [u.id],
    );
    const beforeItemType = beforeRes.rows[0]?.item_type ?? null;

    const res = await client.query(
      `UPDATE second_stage_items
       SET item_type = $1
       WHERE id = $2 AND item_type IS NULL
       RETURNING id, item_type`,
      [u.predicted, u.id],
    );

    if (res.rowCount === 1 && res.rows[0]!.item_type === u.predicted) {
      actualUpdates++;
      await recordBackfillAudit(client, u.id, config.year, beforeItemType, u.predicted, u.predicted, u.ruleId, config.ruleVersion, config.sourceName, executionId);
      auditRecords.push({
        id: u.id,
        year: config.year,
        beforeItemType,
        afterItemType: u.predicted,
        predictedType: u.predicted,
        ruleId: u.ruleId,
        ruleVersion: config.ruleVersion,
        sourceName: config.sourceName,
        executionId,
        updatedAt: new Date().toISOString(),
      });
    } else {
      skipped.push({ id: u.id, reason: "condition update did not apply (concurrent change or NULL mismatch)" });
    }
  }

  // Post-flight: verify actual updates match expected
  if (actualUpdates !== toUpdate.length) {
    return {
      plan,
      executed: false,
      dryRun: false,
      expectedUpdates: toUpdate.length,
      actualUpdates,
      skipped: [...skipped, ...plan.excluded.map((e: { candidate: BackfillCandidate; reason: string }) => ({ id: e.candidate.id, reason: e.reason }))],
      auditRecords: [],
      error: `update count mismatch: expected ${toUpdate.length}, applied ${actualUpdates}; no commit performed`,
    };
  }

  return {
    plan,
    executed: true,
    dryRun: false,
    expectedUpdates: toUpdate.length,
    actualUpdates,
    skipped: [...skipped, ...plan.excluded.map((e: { candidate: BackfillCandidate; reason: string }) => ({ id: e.candidate.id, reason: e.reason }))],
    auditRecords,
    error: null,
  };
}

/**
 * Full dry-run backfill assessment for year 115.
 * Builds plan from DB, checks evidence eligibility, reports what would change.
 * No writes to second_stage_items.
 */
export async function dryRunBackfillAssessment(
  client: PoolClient,
  year: number = 115,
): Promise<{
  totalItems: number;
  eligibleCount: number;
  excludedCount: number;
  exclusionReasons: Record<string, number>;
  alreadyTypedCount: number;
  noEvidenceCount: number;
  eligible: BackfillCandidateWithEvidence[];
  excluded: { candidate: BackfillCandidateWithEvidence; reason: string }[];
}> {
  const { candidates, eligible, excluded } = await buildBackfillPlanFromDB(client, year);

  const exclusionReasons: Record<string, number> = {};
  for (const e of excluded) {
    exclusionReasons[e.reason] = (exclusionReasons[e.reason] ?? 0) + 1;
  }

  const alreadyTypedCount = candidates.filter((c) => c.alreadyTyped).length;
  const noEvidenceCount = candidates.filter((c) => c.evidenceStatus === "no_evidence").length;

  return {
    totalItems: candidates.length,
    eligibleCount: eligible.length,
    excludedCount: excluded.length,
    exclusionReasons,
    alreadyTypedCount,
    noEvidenceCount,
    eligible,
    excluded,
  };
}