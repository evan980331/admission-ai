/**
 * P5.14 item_type backfill dry-run (read-only, no DB writes).
 * Connects to the DB (read-only), classifies every year-115 second_stage_item,
 * builds the backfill plan, and reports what WOULD change without writing.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p514-backfill-dryrun.ts
 *
 * Output: data/research/p5r/p514-backfill-dryrun.json
 */
import { Client } from "pg";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { classifyItemType } from "../src/data/importers/official/application115/detail/item-type-classifier";
import { buildBackfillPlan, type BackfillCandidate } from "../src/data/backfill/itemTypeBackfill";
import { dryRunReport, type BackfillExecConfig } from "../src/data/backfill/itemTypeBackfillExecutor";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p514-backfill-dryrun.json");

async function main(): Promise<void> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Read-only: fetch all year-115 second_stage_items with current item_type.
  const rows = await c.query(
    `SELECT ssi.id, ssi.name, ssi.item_type, ssi.source_text
     FROM second_stage_items ssi
     JOIN department_admissions da ON da.id = ssi.admission_id
     WHERE da.year = 115
     ORDER BY ssi.id`,
  );

  const candidates: BackfillCandidate[] = rows.rows.map((r: any) => {
    const classification = classifyItemType(r.name);
    const alreadyTyped = r.item_type !== null && r.item_type !== undefined;
    return {
      id: r.id,
      year: 115,
      name: r.name,
      sourceText: r.source_text ?? null,
      predicted: classification.type,
      ruleId: classification.ruleId,
      alreadyTyped,
      // evidenceVerified is NOT derived from sourceText alone.
      // It must be set by an explicit source-verification step upstream.
      // For this dry-run we mark all as NOT verified to avoid over-claiming.
      evidenceVerified: false,
    };
  });

  await c.end();

  const plan = buildBackfillPlan(candidates, true);
  const config: BackfillExecConfig = {
    year: 115,
    table: "second_stage_items",
    idColumn: "id",
    typeColumn: "item_type",
    ruleVersion: "item-type-classifier-v0.1.0",
    sourceName: "official-cac-detail",
    executionId: `p514-backfill-dryrun-${new Date().toISOString()}`,
    dryRun: true,
  };
  const report = dryRunReport(plan, config);

  const exclusionReasons: Record<string, number> = {};
  for (const e of plan.excluded) {
    exclusionReasons[e.reason] = (exclusionReasons[e.reason] ?? 0) + 1;
  }

  const out = {
    generatedAt: new Date().toISOString(),
    source: "department_admissions + second_stage_items (year 115, read-only)",
    ruleVersion: config.ruleVersion,
    dryRun: true,
    formalExecutionAllowed: false,
    totalItems: candidates.length,
    eligibleCount: plan.eligible.length,
    excludedCount: plan.excluded.length,
    exclusionReasons,
    alreadyTypedCount: candidates.filter((c) => c.alreadyTyped).length,
    unverifiedEvidenceCount: candidates.filter((c) => !c.evidenceVerified).length,
    eligible: plan.eligible.map((c) => ({
      id: c.id,
      name: c.name,
      predicted: c.predicted,
      ruleId: c.ruleId,
      sourceTextPresent: !!c.sourceText,
    })),
    excluded: plan.excluded.map((e) => ({
      id: e.candidate.id,
      name: e.candidate.name,
      predicted: e.candidate.predicted,
      ruleId: e.candidate.ruleId,
      reason: e.reason,
    })),
    note: "Dry-run only: no DB writes. Formal backfill requires an evidenceVerified step, explicit authorization, and the transactional executor in src/data/backfill/itemTypeBackfillExecutor.ts.",
  };

  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({
    dryRun: true,
    totalItems: out.totalItems,
    eligibleCount: out.eligibleCount,
    excludedCount: out.excludedCount,
    exclusionReasons: out.exclusionReasons,
    outPath: OUT_PATH,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });