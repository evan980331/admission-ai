import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import pg from "pg";
const { Client } = pg;
const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
try {
  // 步驟 1：查看測試資料
  const r1 = await c.query(`
    SELECT a.id, s.school_code, d.department_code, d.name, a.year, a.quota
    FROM department_admissions a
    JOIN departments d ON d.id = a.department_id
    JOIN schools s ON s.id = d.school_id
    WHERE s.school_code LIKE 'TEST%' OR s.school_code = 'TEST-TPU'
  `);
  console.log("=== 測試資料 ===");
  console.log(`找到 ${r1.rows.length} 筆`);
  for (const row of r1.rows) {
    console.log(`  id=${row.id} 學${row.school_code} 系${row.department_code} ${row.name} 年${row.year} quota=${row.quota}`);
  }

  if (r1.rows.length > 0) {
    // 刪除測試資料
    const r2 = await c.query(`
      DELETE FROM department_admissions
      WHERE department_id IN (
        SELECT d.id FROM departments d
        JOIN schools s ON s.id = d.school_id
        WHERE s.school_code LIKE 'TEST%' OR s.school_code = 'TEST-TPU'
      )
    `);
    console.log(`\n刪除了 ${r2.rowCount} 筆測試資料`);
  }

  // 刪除孤立的測試學校和系所
  const r3 = await c.query(`
    SELECT COUNT(*) cnt FROM schools WHERE school_code LIKE 'TEST%' OR school_code = 'TEST-TPU'
  `);
  console.log(`測試學校數: ${r3.rows[0].cnt}`);

  const r4 = await c.query(`
    SELECT COUNT(*) cnt FROM departments d
    JOIN schools s ON s.id = d.school_id
    WHERE s.school_code LIKE 'TEST%' OR s.school_code = 'TEST-TPU'
  `);
  console.log(`測試系所數: ${r4.rows[0].cnt}`);

} finally {
  await c.end();
}
