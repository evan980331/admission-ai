import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import pg from "pg";
const { Client } = pg;
const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
try {
  // 刪除孤立的測試學校和系所
  const r1 = await c.query(`
    DELETE FROM departments
    WHERE school_id IN (
      SELECT id FROM schools WHERE school_code LIKE 'TEST%' OR school_code = 'TEST-TPU'
    )
  `);
  console.log(`刪除了 ${r1.rowCount} 筆測試系所`);

  const r2 = await c.query(`
    DELETE FROM schools
    WHERE school_code LIKE 'TEST%' OR school_code = 'TEST-TPU'
  `);
  console.log(`刪除了 ${r2.rowCount} 間測試學校`);

  // 驗證
  const r3 = await c.query(`
    SELECT COUNT(*) cnt FROM schools WHERE school_code LIKE 'TEST%' OR school_code = 'TEST-TPU'
  `);
  console.log(`剩餘測試學校: ${r3.rows[0].cnt}`);

  const r4 = await c.query(`
    SELECT COUNT(*) cnt FROM departments d
    JOIN schools s ON s.id = d.school_id
    WHERE s.school_code LIKE 'TEST%' OR s.school_code = 'TEST-TPU'
  `);
  console.log(`剩餘測試系所: ${r4.rows[0].cnt}`);

  // 最終統計
  const r5 = await c.query(`
    SELECT year, COUNT(*) cnt FROM department_admissions
    WHERE year IN (115, 116)
    GROUP BY year ORDER BY year
  `);
  console.log("\n=== 清理後 115/116 年度記錄數 ===");
  for (const row of r5.rows) console.log(`  年${row.year}: ${row.cnt} 筆`);

} finally {
  await c.end();
}
