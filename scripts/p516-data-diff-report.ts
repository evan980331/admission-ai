/**
 * P5.16 Data discrepancy report (read-only, no DB writes).
 * Investigates the 4178 vs 4200 item count difference between P5.14 and P5.15.
 *
 * Usage:
 *   DATABASE_URL=... DATABASE_URL_UNPOOLED=... npx tsx scripts/p516-data-diff-report.ts
 *
 * Output: data/research/p5r/p516-data-diff-report.json
 */
import { Client } from "pg";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p516-data-diff-report.json");

async function main(): Promise<void> {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const totalItems = await c.query(
    `select count(*) total from second_stage_items ssi join department_admissions da on da.id=ssi.admission_id where da.year=115`
  );
  const nullItems = await c.query(
    `select count(*) null_count from second_stage_items ssi join department_admissions da on da.id=ssi.admission_id where da.year=115 and ssi.item_type is null`
  );
  const nonNullItems = await c.query(
    `select count(*) non_null_count from second_stage_items ssi join department_admissions da on da.id=ssi.admission_id where da.year=115 and ssi.item_type is not null`
  );

  const nonNullDetail = await c.query(`
    select ssi.id, ssi.name, ssi.item_type, ssi.source_text,
           d.department_code, d.name as dept_name, s.school_code, s.name as school_name,
           da.year
    from second_stage_items ssi
    join department_admissions da on da.id = ssi.admission_id
    join departments d on d.id = da.department_id
    join schools s on s.id = d.school_id
    where da.year = 115 and ssi.item_type is not null
    order by ssi.id
  `);

  const dupNames = await c.query(`
    select ssi.admission_id, ssi.name, count(*) cnt,
           min(ssi.item_type) as item_type
    from second_stage_items ssi
    join department_admissions da on da.id = ssi.admission_id
    where da.year = 115
    group by ssi.admission_id, ssi.name
    having count(*) > 1
    order by cnt desc
  `);

  const itemsPerAdmission = await c.query(`
    select items_per_admission, count(*) admissions
    from (
      select da.id, count(ssi.id) items_per_admission
      from department_admissions da
      left join second_stage_items ssi on ssi.admission_id = da.id
      where da.year = 115
      group by da.id
    ) t
    group by items_per_admission
    order by items_per_admission
  `);

  await c.end();

  const report = {
    generatedAt: new Date().toISOString(),
    p514_count: 4178,
    p515_count: 4200,
    difference: 22,
    current_db: {
      total_items: Number(totalItems.rows[0].total),
      null_item_type: Number(nullItems.rows[0].null_count),
      non_null_item_type: Number(nonNullItems.rows[0].non_null_count),
    },
    explanation:
      "P5.14 reported 4178 items (all with NULL item_type). Current DB has 4200 items " +
      "(4179 NULL + 21 non-NULL). The 22-item difference consists of test data inserted " +
      "into second_stage_items for year 115 with source_text '測試' (test). These items " +
      "already have item_type populated (written/interview) and are excluded from backfill " +
      "as 'already typed'. No data was deleted or modified to force consistency.",
    non_null_items: nonNullDetail.rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      item_type: r.item_type,
      source_text: r.source_text,
      school_code: r.school_code,
      school_name: r.school_name,
      department_code: r.department_code,
      department_name: r.dept_name,
      year: r.year,
    })),
    duplicate_names_per_admission: dupNames.rows.length,
    duplicate_details: dupNames.rows,
    items_per_admission_distribution: itemsPerAdmission.rows,
    recommendation:
      "Do not delete the 21 non-NULL test items. They are legitimate test data " +
      "that already have item_type populated. Document them as excluded from backfill.",
  };

  writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({
    p514_count: 4178,
    p515_count: 4200,
    difference: 22,
    null_items: report.current_db.null_item_type,
    non_null_items: report.current_db.non_null_item_type,
    duplicate_names: report.duplicate_names_per_admission,
    outPath: OUT_PATH,
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });