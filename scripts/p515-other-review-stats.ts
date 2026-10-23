/**
 * P5.15 Other item review statistics (read-only).
 * Reads docs/other-review-list.md and DB to compute review statistics.
 *
 * Usage: npx tsx scripts/p515-other-review-stats.ts
 *
 * Output: data/research/p5r/p515-other-review-stats.json
 */
import { readFileSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { summarizeOtherReview, createOtherReviewRecord } from "../src/data/evidence/other-review";
import { Client } from "pg";

const ROOT = process.cwd();
const LIST_PATH = join(ROOT, "docs", "other-review-list.md");
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p515-other-review-stats.json");
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;

function parseReviewList(md: string): { id: string; name: string; year: number; deptCode: string; dept: string; sourceText: string }[] {
  const items: { id: string; name: string; year: number; deptCode: string; dept: string; sourceText: string }[] = [];
  const lines = md.split("\n");
  for (const line of lines) {
    const m = line.match(/^\|\s*([0-9a-f-]+)\s*\|\s*([^|]+?)\s*\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
    if (m) {
      items.push({
        id: m[1]!,
        name: m[2]!.trim(),
        year: Number(m[3]!),
        deptCode: m[4]!.trim(),
        dept: m[5]!.trim(),
        sourceText: m[6]!.trim(),
      });
    }
  }
  return items;
}

async function main(): Promise<void> {
  const md = readFileSync(LIST_PATH, "utf8");
  const listItems = parseReviewList(md);

  // Cross-check with DB
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const dbRows = await c.query(
    `SELECT ssi.id, ssi.name, ssi.source_text, d.department_code, d.name, s.school_code, da.year
     FROM second_stage_items ssi
     JOIN department_admissions da ON da.id = ssi.admission_id
     JOIN departments d ON d.id = da.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE da.year = 115`,
  );
  await c.end();

  const dbById = new Map(dbRows.rows.map((r: any) => [r.id, r]));

  const records = listItems.map((item) => {
    const db = dbById.get(item.id);
    return createOtherReviewRecord({
      itemId: item.id,
      itemName: item.name,
      sourceText: item.sourceText,
      departmentCode: item.deptCode,
      departmentName: item.dept,
      schoolCode: db ? db.school_code : null,
      academicYear: item.year,
      ruleVersion: "item-type-classifier-v0.1.0",
    });
  });

  const summary = summarizeOtherReview(records);

  // Check for mismatches between markdown and DB
  const mismatches = listItems.filter((item) => {
    const db = dbById.get(item.id);
    if (!db) return true;
    return db.name !== item.name || db.source_text !== item.sourceText;
  });

  const out = {
    generatedAt: new Date().toISOString(),
    source: "docs/other-review-list.md cross-checked against DB (year 115, read-only)",
    listPath: LIST_PATH,
    totalInList: listItems.length,
    totalInDB: records.length,
    mismatches: mismatches.map((m) => ({ id: m.id, name: m.name, sourceText: m.sourceText })),
    summary,
    note: "All 82 items remain pending. No auto-classification performed.",
  };

  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({
    totalInList: out.totalInList,
    totalInDB: out.totalInDB,
    mismatches: out.mismatches.length,
    summary: out.summary,
    outPath: OUT_PATH,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });