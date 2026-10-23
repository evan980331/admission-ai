/**
 * P5.15 Evidence verification report (read-only, no DB writes).
 * Classifies all 115 year second_stage_items, builds evidence records,
 * and reports what would be needed for backfill eligibility.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p515-evidence-report.ts
 *
 * Output: data/research/p5r/p515-evidence-report.json
 */
import { Client } from "pg";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { classifyItemType } from "../src/data/importers/official/application115/detail/item-type-classifier";
import { createUnverifiedEvidence, markSourcePresent, markRuleMatched, summarizeEvidence } from "../src/data/evidence/classification-evidence";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p515-evidence-report.json");

async function main(): Promise<void> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const rows = await c.query(
    `SELECT ssi.id, ssi.name, ssi.item_type, ssi.source_text
     FROM second_stage_items ssi
     JOIN department_admissions da ON da.id = ssi.admission_id
     WHERE da.year = 115
     ORDER BY ssi.id`,
  );

  await c.end();

  const evidences = rows.rows.map((r: any) => {
    const cls = classifyItemType(r.name);
    const e = createUnverifiedEvidence(r.id, r.name, r.source_text ?? null, cls.type, cls.ruleId, "item-type-classifier-v0.1.0");
    // Mark source_present if source_text exists
    const e2 = markSourcePresent(e);
    // Mark rule_matched if a rule was matched
    const e3 = cls.ruleId ? markRuleMatched(e2) : e2;
    return e3;
  });

  const summary = summarizeEvidences(evidences);
  const ruleCounts: Record<string, number> = {};
  for (const e of evidences) {
    if (e.ruleId) ruleCounts[e.ruleId] = (ruleCounts[e.ruleId] ?? 0) + 1;
  }

  const out = {
    generatedAt: new Date().toISOString(),
    source: "department_admissions + second_stage_items (year 115, read-only)",
    ruleVersion: "item-type-classifier-v0.1.0",
    evidenceVersion: "classification-evidence-v0.1.0",
    dryRun: true,
    totalItems: evidences.length,
    evidenceSummary: summary,
    ruleCounts,
    evidenceVerifiedCount: evidences.filter((e) => e.status === "evidence_verified").length,
    backfillEligibleCount: evidences.filter((e) => e.status === "evidence_verified").length,
    needsReviewCount: evidences.filter((e) => e.status === "needs_review").length,
    note: "All items start as unverified. evidence_verified requires an explicit independent verification step not yet performed.",
  };

  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({
    dryRun: true,
    totalItems: out.totalItems,
    evidenceSummary: out.evidenceSummary,
    ruleCounts: out.ruleCounts,
    backfillEligibleCount: out.backfillEligibleCount,
    outPath: OUT_PATH,
  }, null, 2));
}

function summarizeEvidences(evidences: any[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of evidences) counts[e.status] = (counts[e.status] ?? 0) + 1;
  return counts;
}

main().catch((e) => { console.error(e); process.exit(1); });