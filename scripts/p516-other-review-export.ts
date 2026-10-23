/**
 * P5.16 Other item review export (read-only, no DB writes).
 * Exports the 82 (now 92) `other` items with full context for manual review.
 * Includes original text, candidate classification, source, rule version,
 * and review status for each item.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p516-other-review-export.ts
 *
 * Output: data/research/p5r/p516-other-review-export.json
 *         docs/other-review-export.md (human-readable)
 */
import { Client } from "pg";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { classifyItemType } from "../src/data/importers/official/application115/detail/item-type-classifier";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const JSON_OUT = join(ROOT, "data", "research", "p5r", "p516-other-review-export.json");
const MD_OUT = join(ROOT, "docs", "other-review-export.md");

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

  const otherItems = rows.rows
    .map((r: any) => {
      const cls = classifyItemType(r.name);
      if (cls.type !== "other") return null;
      return {
        id: r.id,
        name: r.name,
        item_type: r.item_type,
        sourceText: r.source_text ?? null,
        departmentCode: r.department_code,
        departmentName: r.dept_name,
        schoolCode: r.school_code,
        year: r.year,
        classifierRuleId: cls.ruleId,
        classifierBasis: cls.ruleId ? `matches IT rule ${cls.ruleId}` : "no rule matched",
        reviewStatus: "pending",
        candidateType: null,
        decisionNotes: null,
        decidedBy: null,
        decidedAt: null,
        ruleVersion: "item-type-classifier-v0.1.0",
      };
    })
    .filter((x) => x !== null);

  const jsonReport = {
    generatedAt: new Date().toISOString(),
    source: "department_admissions + second_stage_items (year 115, read-only)",
    totalOther: otherItems.length,
    note: "All items are pending review. No auto-classification performed. " +
          "Do not force classification to reduce count.",
    items: otherItems,
  };

  writeFileSync(JSON_OUT, JSON.stringify(jsonReport, null, 2) + "\n");

  let md = "# P5.16 Other Item Review Export\n\n";
  md += `Generated: ${jsonReport.generatedAt}\n`;
  md += `Total other items: ${jsonReport.totalOther}\n`;
  md += `Rule version: item-type-classifier-v0.1.0\n`;
  md += `Review status: All pending (no human review performed)\n\n`;
  md += "| ID | Name | Source Text | Dept Code | Dept Name | School Code | Classifier Rule | Review Status |\n";
  md += "|---|---|---|---|---|---|---|---|\n";
  for (const item of otherItems) {
    md += `| ${item.id} | ${item.name} | ${item.sourceText ?? ""} | ${item.departmentCode ?? ""} | ${item.departmentName ?? ""} | ${item.schoolCode ?? ""} | ${item.classifierRuleId ?? "none"} | pending |\n`;
  }
  writeFileSync(MD_OUT, md + "\n");

  console.log(JSON.stringify({
    totalOther: otherItems.length,
    jsonOut: JSON_OUT,
    mdOut: MD_OUT,
    note: "All pending. No human review performed. Do not force classification.",
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });