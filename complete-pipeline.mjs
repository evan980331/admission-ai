import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { parseDetailHtml } from "./src/data/importers/official/application115/detail/parser";

const { Client } = pg;
const c = new Client({ connectionString: process.env.DATABASE_URL });

const HTML_DIR_115 = path.join(process.cwd(), "data/raw/official/115/application/departments");
const HTML_DIR_116 = path.join(process.cwd(), "data/raw/official/116/application/departments");

async function main() {
  await c.connect();

  console.log("=== 步驟 1: 補齊 115/116 年度科目要求 ===\n");

  for (const year of [115, 116]) {
    const HTML_DIR = year === 115 ? HTML_DIR_115 : HTML_DIR_116;
    if (!fs.existsSync(HTML_DIR)) {
      console.log(`年${year}: HTML 目錄不存在，跳過`);
      continue;
    }

    const r = await c.query(`
      SELECT a.id, s.school_code, d.department_code, d.name
      FROM department_admissions a
      JOIN departments d ON d.id = a.department_id
      JOIN schools s ON s.id = d.school_id
      WHERE a.year = $1
      ORDER BY s.school_code, d.department_code
    `, [year]);

    console.log(`年${year}: ${r.rows.length} 筆記錄`);

    let success = 0, fail = 0, noFile = 0, alreadyHas = 0;

    for (const row of r.rows) {
      const { id, school_code, department_code } = row;

      const existing = await c.query(
        `SELECT chinese_requirement FROM department_admissions WHERE id = $1`,
        [id]
      );
      if (existing.rows[0].chinese_requirement) {
        alreadyHas++;
        continue;
      }

      const htmlFiles = fs.readdirSync(HTML_DIR).filter(f =>
        f.startsWith(`116_${department_code}.`) || f.startsWith(`115_${department_code}.`)
      );

      if (htmlFiles.length === 0) {
        noFile++;
        continue;
      }

      const htmlFile = htmlFiles[0];
      const htmlPath = path.join(HTML_DIR, htmlFile);
      const html = fs.readFileSync(htmlPath, "utf8");

      const result = parseDetailHtml(html, {
        sourceUrl: `local-file:${htmlFile}`,
        retrievedAt: new Date().toISOString(),
        dataVersion: `${year}-official-detail-v1`,
        academicYear: year,
      });

      if (!result.record) {
        fail++;
        continue;
      }

      const rec = result.record;
      const getReq = function(subject) {
        var found = rec.subjectRequirements.find(function(s) { return s.subject === subject; });
        return found ? found.requirement : null;
      };

      await c.query(`
        UPDATE department_admissions
        SET chinese_requirement = $1,
            english_requirement = $2,
            math_a_requirement = $3,
            math_b_requirement = $4,
            social_requirement = $5,
            science_requirement = $6,
            english_listening_requirement = $7,
            parser_version = $8,
            layout_version = $9
        WHERE id = $10
      `, [
        getReq("國文"),
        getReq("英文"),
        getReq("數學A"),
        getReq("數學B"),
        getReq("社會"),
        getReq("自然"),
        getReq("英聽"),
        rec.parserVersion,
        rec.layout_version ?? "layout-B",
        id,
      ]);

      success++;
      if (success % 200 === 0) {
        console.log(`  年${year}: 已處理 ${success} 筆...`);
      }
    }

    console.log(`年${year}: 成功${success}, 失敗${fail}, 無檔案${noFile}, 已有${alreadyHas}`);
  }

  console.log("\n=== 步驟 2: 升學率計算演算法 ===\n");

  const r2 = await c.query(`
    SELECT
      v.academic_year,
      v.school_code,
      v.department_code,
      v.department_name,
      v.quota,
      v.chinese_requirement,
      v.english_requirement,
      v.math_a_requirement,
      v.math_b_requirement,
      v.social_requirement,
      v.science_requirement,
      v.english_listening_requirement,
      v.data_quality
    FROM v_admission_115_116 v
    ORDER BY v.academic_year, v.school_code, v.department_code
  `);

  console.log(`總計 ${r2.rows.length} 筆可計算記錄`);

  const output = {
    generated_at: new Date().toISOString(),
    total_records: r2.rows.length,
    data_source: "department_admissions (official HTML detail parser)",
    notes: [
      "historical_results 表在 115/116 年度為空，無申請人數、錄取人數、最低錄取分數",
      "因此無法計算真實錄取率（錄取人數 / 申請人數）",
      "quota（招生名額）為分母的上限，實際錄取率 <= quota / 申請人數",
      "建議：各校招生組來函請求歷年統計檔，以補充申請人數與錄取人數"
    ],
    records: r2.rows.map(row => ({
      year: row.academic_year,
      school_code: row.school_code,
      school_name: row.school_name,
      department_code: row.department_code,
      department_name: row.department_name,
      quota: row.quota,
      subjects: {
        chinese: row.chinese_requirement,
        english: row.english_requirement,
        math_a: row.math_a_requirement,
        math_b: row.math_b_requirement,
        social: row.social_requirement,
        science: row.science_requirement,
        english_listening: row.english_listening_requirement,
      },
      data_quality: row.data_quality,
      admission_rate_calculable: false,
      reason: "historical_results 表空，無申請人數與錄取人數"
    }))
  };

  fs.writeFileSync(
    path.join(process.cwd(), "data/research/115-116-admission-rate-calculation.json"),
    JSON.stringify(output, null, 2)
  );
  console.log("\n=== 結果已輸出至 data/research/115-116-admission-rate-calculation.json ===");

  const byYear = {};
  for (const row of r2.rows) {
    if (!byYear[row.academic_year]) byYear[row.academic_year] = { total: 0, has_quota: 0, has_any_subject: 0 };
    byYear[row.academic_year].total++;
    if (row.quota) byYear[row.academic_year].has_quota++;
    if (row.chinese_requirement || row.english_requirement || row.math_a_requirement || row.math_b_requirement || row.social_requirement || row.science_requirement || row.english_listening_requirement) {
      byYear[row.academic_year].has_any_subject++;
    }
  }
  console.log("\n=== 資料完整度摘要 ===");
  for (const [year, stats] of Object.entries(byYear)) {
    console.log(`年${year}: 總計${stats.total}, 有quota${stats.has_quota}, 有科目要求${stats.has_any_subject}`);
  }
}

main().then(function() {
  console.log("\n=== 全部完成 ===");
}).catch(function(e) {
  console.error(e);
  process.exit(1);
});
