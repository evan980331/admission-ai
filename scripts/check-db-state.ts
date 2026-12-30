import { runQuery } from "@/lib/db";

async function main() {
  try {
    // 115 年 department_admissions 筆數
    const r1 = await runQuery<{ year: number; cnt: string }>(
      `SELECT year, count(*)::text as cnt FROM department_admissions GROUP BY year ORDER BY year`
    );
    console.log("=== department_admissions by year ===");
    console.log(JSON.stringify(r1.rows, null, 2));

    // 115 年 historical_results 筆數
    const r2 = await runQuery<{ year: number; cnt: string }>(
      `SELECT year, count(*)::text as cnt FROM historical_results GROUP BY year ORDER BY year`
    );
    console.log("=== historical_results by year ===");
    console.log(JSON.stringify(r2.rows, null, 2));

    // 學校總數
    const r3 = await runQuery<{ cnt: string }>(`SELECT count(*)::text as cnt FROM schools`);
    console.log("=== schools total ===");
    console.log(JSON.stringify(r3.rows, null, 2));

    // 校系總數
    const r4 = await runQuery<{ cnt: string }>(`SELECT count(*)::text as cnt FROM departments`);
    console.log("=== departments total ===");
    console.log(JSON.stringify(r4.rows, null, 2));

    // 116 年是否已有資料
    const r5 = await runQuery<{ year: number; cnt: string }>(
      `SELECT year, count(*)::text as cnt FROM department_admissions WHERE year = 116 GROUP BY year`
    );
    console.log("=== 116 year department_admissions ===");
    console.log(JSON.stringify(r5.rows, null, 2));

    // 116 年 historical_results
    const r6 = await runQuery<{ year: number; cnt: string }>(
      `SELECT year, count(*)::text as cnt FROM historical_results WHERE year = 116 GROUP BY year`
    );
    console.log("=== 116 year historical_results ===");
    console.log(JSON.stringify(r6.rows, null, 2));

    // schema_migrations
    const r7 = await runQuery<{ filename: string }>(`SELECT filename FROM schema_migrations ORDER BY filename`);
    console.log("=== applied migrations ===");
    console.log(JSON.stringify(r7.rows, null, 2));
  } catch (e: any) {
    console.error("DB error:", e.message);
  }
}

main();
