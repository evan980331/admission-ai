import { runQuery } from "@/lib/db";

async function main() {
  try {
    const r1 = await runQuery<{ year: number; cnt: string }>(
      `SELECT year, count(*)::text as cnt FROM department_admissions GROUP BY year ORDER BY year`
    );
    console.log("department_admissions by year:");
    console.log(JSON.stringify(r1.rows, null, 2));

    const r2 = await runQuery<{ cnt: string }>(
      `SELECT count(*)::text as cnt FROM department_admissions WHERE year = 116`
    );
    console.log(`\n116 year count: ${r2.rows[0].cnt}`);

    const r3 = await runQuery<{ cnt: string }>(
      `SELECT count(*)::text as cnt FROM department_admissions WHERE year = 115`
    );
    console.log(`115 year count: ${r3.rows[0].cnt}`);
  } catch (e: any) {
    console.error("DB error:", e.message);
  }
}

main();
