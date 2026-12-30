import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import pg from "pg";
const { Client } = pg;
const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
try {
  // 檢查 historical_results 中是否有測試學校的記錄
  const r = await c.query(`
    SELECT hr.id, hr.year, s.school_code, d.department_code, hr.quota, hr.applicants, hr.admitted
    FROM historical_results hr
    JOIN departments d ON d.id = hr.department_id
    JOIN schools s ON s.id = d.school_id
    WHERE s.school_code LIKE 'TEST%' OR s.school_code = 'TEST-TPU'
  `);
  console.log("historical_results 中的測試記錄:");
  console.log(`找到 ${r.rows.length} 筆`);
  for (const row of r.rows) {
    console.log(`  id=${row.id} 年${row.year} 學${row.school_code} 系${row.department_code} quota=${row.quota} applicants=${row.applicants} admitted=${row.admitted}`);
  }

  // 如果沒有實際資料，先刪除 historical_results 中的測試記錄，再刪除 departments 和 schools
  if (r.rows.length > 0) {
    const r2 = await c.query(`
      DELETE FROM historical_results
      WHERE department_id IN (
        SELECT d.id FROM departments d
        JOIN schools s ON s.id = d.school_id
        WHERE s.school_code LIKE 'TEST%' OR s.school_code = 'TEST-TPU'
      )
    `);
    console.log(`\n刪除了 ${r2.rowCount} 筆 historical_results 測試記錄`);
  }

  // 現在刪除測試系所
  const r3 = await c.query(`
    DELETE FROM departments
    WHERE school_id IN (
      SELECT id FROM schools WHERE school_code LIKE 'TEST%' OR school_code = 'TEST-TPU'
    )
  `);
  console.log(`刪除了 ${r3.rowCount} 筆測試系所`);

  // 刪除測試學校
  const r4 = await c.query(`
    DELETE FROM schools
    WHERE school_code LIKE 'TEST%' OR school_code = 'TEST-TPU'
  `);
  console.log(`刪除了 ${r4.rowCount} 間測試學校`);

} finally {
  await c.end();
}
