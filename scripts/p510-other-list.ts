import { Client } from "pg";
import { writeFileSync } from "node:fs";
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
async function main() {
  await c.connect();
  const r = await c.query(`
    select ssi.id, ssi.name, da.year, d.department_code, d.name dept, ssi.source_text
    from second_stage_items ssi
    join department_admissions da on da.id=ssi.admission_id
    join departments d on d.id=da.department_id
    where ssi.name !~ '面試|口試|面談|筆試|測驗|學科|審查|實作|實驗|術科|實測|作品|備審'
    order by ssi.id
  `);
  let md = "# P5.10 other 項目複核清單（82 筆）\n\n| id | name | year | dept_code | dept | source_text | 判定 |\n|---|---|---|---|---|---|---|\n";
  for (const row of r.rows) {
    md += `| ${row.id} | ${row.name} | ${row.year} | ${row.department_code} | ${row.dept} | ${row.source_text} | 待複核 |\n`;
  }
  writeFileSync("docs/other-review-list.md", md, "utf8");
  console.log("written", r.rows.length);
  await c.end();
}
main().catch((e) => { console.error(e); process.exit(1); });