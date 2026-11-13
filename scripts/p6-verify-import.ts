/**
 * P6.7: 資料庫匯入後完整性驗收
 */
import { runQuery } from "@/lib/db";

async function main() {
  console.log("=== P6.7 匯入後完整性驗收 ===\n");

  // A. 筆數對帳
  console.log("## A. 筆數對帳");
  const deptAdmByYear = await runQuery<{ year: number; cnt: string }>(
    `SELECT year, count(*)::text as cnt FROM department_admissions GROUP BY year ORDER BY year`
  );
  console.log("department_admissions by year:");
  for (const r of deptAdmByYear.rows) console.log(`  ${r.year}: ${r.cnt}`);

  const adm116 = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions WHERE year = 116`
  );
  console.log(`\n116 year department_admissions: ${adm116.rows[0].cnt}`);

  const adm115 = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions WHERE year = 115`
  );
  console.log(`115 year department_admissions: ${adm115.rows[0].cnt}`);

  // Child tables for 116
  const childTables = ["screening_subject_rules", "second_stage_items", "screening_sequences",
    "special_requirements", "admission_schedule", "admission_notices"];
  for (const t of childTables) {
    try {
      const r = await runQuery<{ cnt: string }>(
        `SELECT count(*)::text as cnt FROM ${t} a JOIN department_admissions d ON d.id = a.admission_id WHERE d.year = 116`
      );
      console.log(`116 ${t}: ${r.rows[0].cnt}`);
    } catch {
      // Try direct admission_id filter
      const r = await runQuery<{ cnt: string }>(
        `SELECT count(*)::text as cnt FROM ${t} WHERE admission_id IN (SELECT id FROM department_admissions WHERE year = 116)`
      );
      console.log(`116 ${t}: ${r.rows[0].cnt}`);
    }
  }

  // B. 重複檢查
  console.log("\n## B. 重複檢查");
  const dupes = await runQuery<{ department_code: string; cnt: string }>(
    `SELECT d.department_code, count(*)::text as cnt
     FROM department_admissions a
     JOIN departments d ON d.id = a.department_id
     WHERE a.year = 116
     GROUP BY d.department_code
     HAVING count(*) > 1`
  );
  console.log(`Duplicate department codes in 116: ${dupes.rows.length}`);

  // C. 外鍵檢查
  console.log("\n## C. 外鍵與關聯檢查");
  const orphanAdm = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions a
     LEFT JOIN departments d ON d.id = a.department_id
     WHERE d.id IS NULL`
  );
  console.log(`Orphan department_admissions: ${orphanAdm.rows[0].cnt}`);

  const orphanSubj = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM screening_subject_rules s
     LEFT JOIN department_admissions a ON a.id = s.admission_id
     WHERE a.id IS NULL`
  );
  console.log(`Orphan screening_subject_rules: ${orphanSubj.rows[0].cnt}`);

  const orphanStage2 = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM second_stage_items s
     LEFT JOIN department_admissions a ON a.id = s.admission_id
     WHERE a.id IS NULL`
  );
  console.log(`Orphan second_stage_items: ${orphanStage2.rows[0].cnt}`);

  // D. 欄位正確性 - 抽查
  console.log("\n## D. 欄位正確性抽查");
  const samples = await runQuery<any>(
    `SELECT a.year, s.school_code, d.department_code, d.name as department_name, a.quota, a.quality_status, a.null_reason,
             a.source_html_sha256, a.parser_version, a.layout_version, a.extraction_method, a.evidence_locator
     FROM department_admissions a
     JOIN departments d ON d.id = a.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE a.year = 116
     ORDER BY s.school_code, d.department_code
     LIMIT 5`
  );
  console.log("Sample 116 records:");
  for (const r of samples.rows) {
    console.log(`  ${r.school_code}${r.department_code.slice(3)}: ${r.department_name}, quota=${r.quota}, quality=${r.quality_status}, source_hash=${r.source_html_sha256?.slice(0,16)}...`);
  }

  // Check NULL distribution
  const nullDist = await runQuery<any>(
    `SELECT
       count(*) FILTER (WHERE quota IS NULL) as null_quota,
       count(*) FILTER (WHERE quality_status = 'READY') as ready_count,
       count(*) FILTER (WHERE quality_status = 'PARTIAL') as partial_count,
       count(*) FILTER (WHERE quality_status = 'QUARANTINE') as quarantine_count
     FROM department_admissions WHERE year = 116`
  );
  console.log(`\nNULL quota: ${nullDist.rows[0].null_quota}`);
  console.log(`Quality: READY=${nullDist.rows[0].ready_count}, PARTIAL=${nullDist.rows[0].partial_count}, QUARANTINE=${nullDist.rows[0].quarantine_count}`);

  // E. 來源追溯 - 隨機抽查 30 筆
  console.log("\n## E. 來源追溯抽查 (30 筆)");
  const trace = await runQuery<any>(
    `SELECT a.id, s.school_code, d.department_code, d.name as department_name, a.year,
             a.source_html_sha256, a.parser_version, a.layout_version, a.evidence_locator,
             a.source_id
     FROM department_admissions a
     JOIN departments d ON d.id = a.department_id
     JOIN schools s ON s.id = d.school_id
     WHERE a.year = 116
     ORDER BY random()
     LIMIT 30`
  );
  console.log(`Traced ${trace.rows.length} records: All have source_html_sha256=${trace.rows.every((r: any) => r.source_html_sha256)}, parser_version=${trace.rows.every((r: any) => r.parser_version)}`);

  // F. 年度隔離
  console.log("\n## F. 年度隔離");
  const crossYear = await runQuery<{ cnt: string }>(
    `SELECT count(*)::text as cnt FROM department_admissions a1
     JOIN department_admissions a2 ON a1.department_id = a2.department_id AND a1.program_id = a2.program_id
     WHERE a1.year = 115 AND a2.year = 116`
  );
  console.log(`115-116 same department/program overlaps: ${crossYear.rows[0].cnt}`);

  const deptIds116 = await runQuery<{ cnt: string }>(
    `SELECT count(DISTINCT department_id)::text as cnt FROM department_admissions WHERE year = 116`
  );
  console.log(`116 distinct departments: ${deptIds116.rows[0].cnt}`);

  console.log("\n=== P6.7 驗收完成 ===");
}

main().catch((e) => { console.error(e); process.exit(1); });
