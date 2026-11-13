/**
 * P6.9: Check if 004332 is in the database.
 */
import { runQuery } from "@/lib/db";

async function main() {
  const r = await runQuery<any>(
    `SELECT a.year, s.school_code, d.department_code, d.name as department_name, a.quota, a.quality_status,
             a.source_html_sha256, a.parser_version, a.layout_version
     FROM department_admissions a
     JOIN departments d ON d.id = a.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE d.department_code = '004332'`
  );
  console.log("004332 in DB:", r.rows.length > 0 ? "YES" : "NO");
  if (r.rows.length > 0) {
    console.log(JSON.stringify(r.rows[0], null, 2));
  } else {
    const r3 = await runQuery<any>(
      `SELECT d.department_code, d.name, a.quota, a.quality_status, s.school_code
       FROM department_admissions a
       JOIN departments d ON d.id = a.department_id
       JOIN schools s ON s.id = d.school_id
       WHERE a.year = 116 AND s.school_code = '004'`
    );
    console.log(`School 004 has ${r3.rows.length} records in 116:`);
    for (const row of r3.rows) {
      console.log(`  ${row.department_code}: ${row.name}, quota=${row.quota}, quality=${row.quality_status}`);
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
