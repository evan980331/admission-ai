/**
 * P5.16 Classification quality assessment (read-only, no DB writes).
 * Evaluates the item-type classifier against all 4200 year-115 second_stage_items.
 * Separates rule hits, classification results, source presence, evidence status,
 * and backfill eligibility into independent statistics.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p516-classification-quality.ts
 *
 * Output: data/research/p5r/p516-classification-quality.json
 */
import { Client } from "pg";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { classifyItemType } from "../src/data/importers/official/application115/detail/item-type-classifier";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p516-classification-quality.json");

async function main(): Promise<void> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const rows = await c.query(
    `SELECT ssi.id, ssi.name, ssi.item_type, ssi.source_text,
           d.department_code, d.name as dept_name, s.school_code, da.year
     FROM second_stage_items ssi
     JOIN department_admissions da ON da.id = ssi.admission_id
     JOIN departments d ON d.id = da.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE da.year = 115
     ORDER BY ssi.id`,
  );

  await c.end();

  const items = rows.rows.map((r: any) => ({
    id: r.id,
    name: r.name,
    item_type: r.item_type,
    sourceText: r.source_text ?? null,
    departmentCode: r.department_code,
    departmentName: r.dept_name,
    schoolCode: r.school_code,
    year: r.year,
  }));

  // Classification stats
  const ruleHits: Record<string, number> = {};
  const typeCounts: Record<string, number> = {};
  const nameToType: Record<string, { type: string; ruleId: string | null; items: number }> = {};
  const unclassified: Array<{ name: string; count: number; sampleIds: string[] }> = [];

  for (const item of items) {
    const cls = classifyItemType(item.name);
    ruleHits[cls.ruleId ?? "none"] = (ruleHits[cls.ruleId ?? "none"] ?? 0) + 1;
    typeCounts[cls.type] = (typeCounts[cls.type] ?? 0) + 1;

    if (!nameToType[item.name]) {
      nameToType[item.name] = { type: cls.type, ruleId: cls.ruleId, items: 0 };
    }
    nameToType[item.name].items++;

    if (cls.type === "other") {
      let entry = unclassified.find((u) => u.name === item.name);
      if (!entry) {
        entry = { name: item.name, count: 0, sampleIds: [] };
        unclassified.push(entry);
      }
      entry.count++;
      if (entry.sampleIds.length < 5) entry.sampleIds.push(item.id);
    }
  }

  // Source presence
  const sourcePresent = items.filter((i) => i.sourceText !== null && i.sourceText !== "").length;
  const sourceAbsent = items.length - sourcePresent;

  // Already typed (non-NULL item_type)
  const alreadyTyped = items.filter((i) => i.item_type !== null && i.item_type !== undefined).length;
  const nullTyped = items.length - alreadyTyped;

  // Consistency check: classifier vs stored item_type
  let consistent = 0;
  let inconsistent = 0;
  const inconsistencies: Array<{ id: string; name: string; stored: string; predicted: string }> = [];
  for (const item of items) {
    if (item.item_type !== null) {
      const cls = classifyItemType(item.name);
      if (cls.type === item.item_type) {
        consistent++;
      } else {
        inconsistent++;
        inconsistencies.push({
          id: item.id,
          name: item.name,
          stored: item.item_type,
          predicted: cls.type,
        });
      }
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    source: "department_admissions + second_stage_items (year 115, read-only)",
    ruleVersion: "item-type-classifier-v0.1.0",
    dryRun: true,
    totalItems: items.length,
    distinctNames: Object.keys(nameToType).length,
    classification: {
      ruleHits,
      typeCounts,
    },
    sourcePresence: {
      sourcePresent,
      sourceAbsent,
    },
    typingStatus: {
      alreadyTyped,
      nullTyped,
    },
    consistency: {
      consistent,
      inconsistent,
      inconsistencies,
      note: "Compares stored item_type against classifier prediction for already-typed items only.",
    },
    unclassified: {
      distinctNames: unclassified.length,
      totalItems: unclassified.reduce((s, x) => s + x.count, 0),
      details: unclassified.sort((a, b) => b.count - a.count),
    },
    backfillEligibility: {
      total: items.length,
      eligible: 0, // evidenceVerified not yet performed for any item
      excludedAlreadyTyped: alreadyTyped,
      excludedNoRule: typeCounts.other ?? 0,
      excludedNoEvidence: items.length,
      note: "No item has evidence_verified status, so 0 items are eligible for backfill.",
    },
    knownLimitations: [
      "Classifier uses keyword matching only; no semantic understanding.",
      "No human-verified ground truth available for precision/recall calculation.",
      "Classifier output cannot be used as ground truth for self-evaluation.",
      "Big5/mojibake in some department names may affect name matching.",
      "Test data ('測試' items) already typed but classified as 'other' by name.",
    ],
  };

  writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({
    totalItems: report.totalItems,
    distinctNames: report.distinctNames,
    typeCounts: report.classification.typeCounts,
    ruleHits: report.classification.ruleHits,
    sourcePresent: report.sourcePresence.sourcePresent,
    sourceAbsent: report.sourcePresence.sourceAbsent,
    alreadyTyped: report.typingStatus.alreadyTyped,
    nullTyped: report.typingStatus.nullTyped,
    consistent: report.consistency.consistent,
    inconsistent: report.consistency.inconsistent,
    unclassifiedDistinct: report.unclassified.distinctNames,
    unclassifiedItems: report.unclassified.totalItems,
    backfillEligible: report.backfillEligibility.eligible,
    outPath: OUT_PATH,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });