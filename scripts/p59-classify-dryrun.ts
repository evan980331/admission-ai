import { Client } from "pg";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { classifyItemType, classifyTechApplicability } from "../src/data/importers/official/application115/detail/item-type-classifier";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

async function main() {
  await c.connect();
  const items = await c.query(`
    select ssi.id, ssi.admission_id, ssi.name, da.year
    from second_stage_items ssi
    join department_admissions da on da.id = ssi.admission_id
    order by ssi.id
  `);
  const tech = await c.query(`
    select da.id as admission_id,
      (select count(*) from tech_screening_items tsi where tsi.admission_id = da.id) as item_count,
      (select count(*) from tech_screening_groups tsg where tsg.admission_id = da.id) as group_count,
      d.name as dept_name
    from department_admissions da
    join departments d on d.id = da.department_id
  `);

  const techMap = new Map(tech.rows.map((r: any) => [r.admission_id, r]));

  const ruleCounts: Record<string, number> = {};
  const typeCounts: Record<string, number> = {};
  const classified: any[] = [];
  let alreadyTyped = 0;
  for (const r of items.rows) {
    // item_type not stored in second_stage_items? check column exists
    const t = classifyItemType(r.name);
    typeCounts[t.type] = (typeCounts[t.type] || 0) + 1;
    if (t.ruleId) ruleCounts[t.ruleId] = (ruleCounts[t.ruleId] || 0) + 1;
    classified.push({ id: r.id, admission_id: r.admission_id, year: r.year, name: r.name, predicted: t.type, ruleId: t.ruleId, basis: t.basis });
  }

  // tech applicability
  const techDist: Record<string, number> = { applicable: 0, not_applicable: 0, unknown: 0, needs_review: 0 };
  const techAnomalies: any[] = [];
  for (const r of tech.rows) {
    const hasTechItems = Number(r.item_count) > 0;
    const sourceHasTechTable = Number(r.group_count) > 0;
    const nameHasTechKeyword = /銵?|撖虫?|撖阡?/.test(r.dept_name || "");
    const status = classifyTechApplicability({ hasTechItems, nameHasTechKeyword, sourceHasTechTable });
    techDist[status]++;
    if (hasTechItems !== sourceHasTechTable) techAnomalies.push({ admission_id: r.admission_id, item_count: r.item_count, group_count: r.group_count, status });
  }

  const report = {
    generatedAt: new Date().toISOString(),
    scope: "department_admissions (all years in DB)",
    itemType: {
      totalItems: items.rows.length,
      typeCounts,
      ruleCounts,
      predictedBackfill: classified.filter((x) => x.predicted !== "unknown" && x.predicted !== "other").length,
      unknown: typeCounts.unknown || 0,
      other: typeCounts.other || 0,
    },
    tech: { distribution: techDist, anomalyCount: techAnomalies.length, anomaliesSample: techAnomalies.slice(0, 20) },
    classifiedSample: classified.slice(0, 20),
  };

  mkdirSync(join(process.cwd(), "data", "research", "p5r"), { recursive: true });
  writeFileSync(join(process.cwd(), "data", "research", "p5r", "p59-dryrun.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.itemType, null, 2));
  console.log("TECH:", JSON.stringify(techDist));
  console.log("ANOMALIES:", techAnomalies.length);
  await c.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
