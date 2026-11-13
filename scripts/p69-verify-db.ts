/**
 * P6.9: Verify database counts after fix.
 */
import { runQuery } from "@/lib/db";

async function main() {
  // 116 year count
  const r1 = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions WHERE year = 116`
  );
  console.log(`department_admissions 116: ${r1.rows[0].cnt}`);

  // 115 year count (should be unchanged)
  const r2 = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions WHERE year = 115`
  );
  console.log(`department_admissions 115: ${r2.rows[0].cnt}`);

  // Check 004332 116
  const r3 = await runQuery<any>(
    `SELECT s.school_code, d.department_code, d.name as department_name, a.quota, a.quality_status,
             a.source_html_sha256, a.parser_version, a.layout_version
     FROM department_admissions a
     JOIN departments d ON d.id = a.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE a.year = 116 AND d.department_code = '004332'`
  );
  console.log(`\n004332 116 in DB: ${r3.rows.length > 0 ? "YES" : "NO"}`);
  if (r3.rows.length > 0) {
    console.log(JSON.stringify(r3.rows[0], null, 2));
  }

  // Child tables for 116
  const tables = ["screening_subject_rules", "second_stage_items", "screening_sequences", "admission_schedule", "admission_notices"];
  for (const t of tables) {
    try {
      const r = await runQuery<{ cnt: string }>(
        `SELECT count(*)::text as cnt FROM ${t} WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116)`
      );
      console.log(`116 ${t}: ${r.rows[0].cnt}`);
    } catch (e: any) {
      console.log(`116 ${t}: error - ${e.message}`);
    }
  }

  // Check for duplicates in 116
  const r4 = await runQuery<{ department_code: string; cnt: string }>(
    `SELECT d.department_code, count(*)::text as cnt
     FROM department_admissions a
     JOIN departments d ON d.id = a.department_id
     WHERE a.year = 116
     GROUP BY d.department_code
     HAVING count(*) > 1`
  );
  console.log(`\nDuplicate department codes in 116: ${r4.rows.length}`);

  // Check orphans
  const r5 = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions a
     LEFT JOIN departments d ON d.id = a.department_id
     WHERE d.id IS NULL`
  );
  console.log(`Orphan department_admissions: ${r5.rows[0].cnt}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
