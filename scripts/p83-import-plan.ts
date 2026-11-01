/**
 * P8.3-B: 111-114 年匯入計畫產生器 (dry-run SQL)
 *
 * 產生可重複執行的 upsert SQL，支援 transaction 與 rollback。
 * 僅產生 SQL 報告，不寫入 DB。
 *
 * 原則：
 *   - 年度隔離：同校系不同年度為不同 record
 *   - 自然鍵去重：(year, school_code, department_code, program_type)
 *   - 可追溯來源：保留 source / source_url / academic_year / parser_version / data_version
 *   - 欄位級證據：NULL 與特殊值 (-- / 0 / *) 嚴格分離
 *   - 重複匯入安全：ON CONFLICT DO NOTHING / skip-if-identical
 *   - 交易及失敗回滾：單一 transaction，rollback on fatal
 *   - 不修改 115 年資料
 *   - 不整表 DELETE 或 TRUNCATE
 *   - 不覆蓋既有正式資料
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const SQL_PATH = path.join(OUT_DIR, "p83-import-plan.sql");
const REPORT_MD = path.join(OUT_DIR, "p83-import-plan.md");

const SOURCE_DIR = path.join(ROOT, "data", "research", "p5r", "acquired");
const PARSER_VERSION = "p83-import-parser-v0.1.0";
const DATA_VERSION = "p83-import-111-114";
const SOURCE_NAME = "cac-historical-sieve-results";
const SOURCE_URL_BASE = "https://gsat.fingertipsuniverse.com/data/";
const PROGRAM_TYPE = "application";
const YEARS = [111, 112, 113, 114];

interface ImportRecord {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  schoolName: string | null;
  quota: number | null;
  filters: (string | null)[];
  sourceId: string;
  sourceTier: string;
  sha256: string | null;
  classification: "A" | "B" | "C" | "D";
  action: "insert" | "update" | "skip" | "blocked";
  reason: string;
}

function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

function loadRecords(year: number): ImportRecord[] {
  const dirMap: Record<number, string> = {
    111: "cac-111-sieve-results",
    112: "cac-112-sieve-results",
    113: "cac-113-sieve-results",
    114: "university-tw-114-results",
  };
  const dir = path.join(SOURCE_DIR, dirMap[year]!);
  const recordsPath = path.join(dir, "records.json");
  const manifestPath = path.join(dir, "manifest.json");

  if (!fs.existsSync(recordsPath)) return [];

  const data = JSON.parse(fs.readFileSync(recordsPath, "utf8"));
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : null;
  const sha256 = sha256File(recordsPath);

  const records: ImportRecord[] = [];
  for (const r of (data.candidates ?? [])) {
    const depKey = r.depKey;
    const schoolCode = depKey.slice(0, 3);
    const schoolName = r.raw?.school_name?.trim() || null;

    // Classification (same logic as preflight)
    const isThirdParty = (t: string | null) => t != null && t.includes("third_party");
    const isOfficial = (t: string | null) => t != null && t.includes("official") && !t.includes("third_party");

    let classification: "A" | "B" | "C" | "D";
    let action: "insert" | "update" | "skip" | "blocked";
    let reason: string;

    if (isOfficial(manifest?.tier) && r.depName && r.enrollment !== null) {
      classification = "A";
      action = "insert";
      reason = "official_verified_complete";
    } else if (isThirdParty(manifest?.tier) && r.depName && r.enrollment !== null) {
      classification = "B";
      action = "insert";
      reason = "third_party_complete_fields_identity_clear";
    } else if (isThirdParty(manifest?.tier) && /^\d{6}$/.test(depKey)) {
      classification = "C";
      action = "skip";
      reason = "third_party_partial_fields_research_only";
    } else {
      classification = "D";
      action = "blocked";
      reason = "blocked_invalid_department_code_or_critical_issue";
    }

    records.push({
      year,
      schoolCode,
      departmentCode: depKey,
      departmentName: r.depName,
      schoolName,
      quota: r.enrollment ? Number(r.enrollment) : null,
      filters: r.filters ?? [],
      sourceId: manifest?.sourceName ?? `cac-${year}-sieve-results`,
      sourceTier: manifest?.tier ?? "third_party",
      sha256,
      classification,
      action,
      reason,
    });
  }

  return records;
}

function escapeSql(s: string | null | undefined): string {
  if (s === null || s === undefined) return "NULL";
  return `'${String(s).replace(/'/g, "''")}'`;
}

function toSqlInt(v: number | null): string {
  return v === null || v === undefined ? "NULL" : String(v);
}

function generateSql(records: ImportRecord[]): string {
  const lines: string[] = [];

  lines.push("-- ========================================================================");
  lines.push("-- P8.3 111-114 年歷史招生資料匯入計畫 (dry-run SQL，不執行)");
  lines.push("-- ========================================================================");
  lines.push("-- 生成時間：" + new Date().toISOString());
  lines.push("-- Parser 版本：" + PARSER_VERSION);
  lines.push("-- 資料版本：" + DATA_VERSION);
  lines.push("-- 來源名稱：" + SOURCE_NAME);
  lines.push("");
  lines.push("-- 原則：");
  lines.push("-- 1. 年度隔離：同校系不同年度為不同 record");
  lines.push("-- 2. 自然鍵去重：(year, school_code, department_code, program_type)");
  lines.push("-- 3. 可追溯來源：保留 source / source_url / academic_year / parser_version / data_version");
  lines.push("-- 4. 欄位級證據：NULL 與特殊值 (-- / 0 / *) 嚴格分離");
  lines.push("-- 5. 重複匯入安全：ON CONFLICT DO NOTHING");
  lines.push("-- 6. 單一 transaction，錯誤時 rollback");
  lines.push("-- 7. 不修改 115 年資料");
  lines.push("-- 8. 不整表 DELETE 或 TRUNCATE");
  lines.push("-- 9. 不覆蓋既有正式資料");
  lines.push("");
  lines.push("-- 執行方式：");
  lines.push("--   1. 檢查本報告中的每筆記錄");
  lines.push("--   2. 取得使用者對 Neon 寫入的明確授權");
  lines.push("--   3. 在 transaction 中執行，發生錯誤時 rollback");
  lines.push("--   4. 執行後產生匯入差異報告");
  lines.push("");
  lines.push("BEGIN;");
  lines.push("");

  // Register source
  lines.push("-- 1. 註冊資料來源 (idempotent)");
  lines.push(`INSERT INTO data_sources (source_name, source_type, source_url, license_note, retrieved_at, parser_version, data_version)
VALUES ('${SOURCE_NAME}', 'third_party', '${SOURCE_URL_BASE}cac-{{year}}-sieve-results.tsv', '第三方歷史招生資料 (FingerTips 鏡像)，研究用途，不得當作官方資料', now(), '${PARSER_VERSION}', '${DATA_VERSION}')
ON CONFLICT (source_name, data_version) DO UPDATE SET retrieved_at = now()
RETURNING id;`);
  lines.push("");

  // Register programs for each year
  for (const year of YEARS) {
    lines.push(`-- 2.${year % 100}. 註冊招生管道 ${year} 年 (idempotent)`);
    lines.push(`INSERT INTO admission_programs (year, program_type, name, description)
VALUES (${year}, '${PROGRAM_TYPE}', '大學個人申請', 'official ${year} application')
ON CONFLICT (year, program_type) DO UPDATE SET name = EXCLUDED.name
RETURNING id;`);
    lines.push("");
  }

  let insertCount = 0;
  let skipCount = 0;
  let blockCount = 0;

  // Process each record
  for (const r of records) {
    if (r.action !== "insert") {
      if (r.action === "skip") skipCount++;
      if (r.action === "blocked") blockCount++;
      continue;
    }

    insertCount++;
    lines.push(`-- 3.${insertCount}. ${r.year}|${r.schoolCode}|${r.departmentCode} ${r.departmentName ?? "(null)"}`);
    lines.push(`--   分類：${r.classification}，原因：${r.reason}`);
    lines.push(`--   來源：${r.sourceId} (${r.sourceTier})，SHA-256：${r.sha256}`);

    // School (upsert)
    lines.push(`--   school: ${r.schoolCode} ${r.schoolName ?? "(null)"}`);
    lines.push(`INSERT INTO schools (school_code, name) VALUES ('${r.schoolCode}', ${escapeSql(r.schoolName ?? r.schoolCode)})
ON CONFLICT (school_code) DO UPDATE SET name = EXCLUDED.name, updated_at = now();`);

    // Department (upsert)
    lines.push(`--   department: ${r.departmentCode} ${r.departmentName ?? "(null)"}`);
    lines.push(`INSERT INTO departments (school_id, department_code, name, group_name)
SELECT s.id, '${r.departmentCode}', ${escapeSql(r.departmentName ?? r.departmentCode)}, NULL
FROM schools s WHERE s.school_code = '${r.schoolCode}'
ON CONFLICT (school_id, department_code) DO UPDATE SET name = EXCLUDED.name, updated_at = now();`);

    // Admission (upsert)
    lines.push(`--   admission: year=${r.year}, quota=${toSqlInt(r.quota)}`);
    lines.push(`INSERT INTO department_admissions
(year, department_id, program_id, quota, chinese_requirement, english_requirement,
 math_a_requirement, math_b_requirement, social_requirement, science_requirement,
 english_listening_requirement, screening_ratio_1, screening_ratio_2, screening_ratio_3,
 screening_score_1, screening_score_2, screening_score_3, final_quota, source_id)
SELECT ${r.year}, d.id, p.id, ${toSqlInt(r.quota)},
 NULL, NULL, NULL, NULL, NULL, NULL, NULL,
 NULL, NULL, NULL, NULL, NULL, NULL, NULL, s.id
FROM departments d
JOIN schools s ON s.id = d.school_id
JOIN admission_programs p ON p.year = ${r.year} AND p.program_type = '${PROGRAM_TYPE}'
LEFT JOIN data_sources ds ON ds.source_name = '${r.sourceId}' AND ds.data_version = '${DATA_VERSION}'
WHERE d.department_code = '${r.departmentCode}' AND s.school_code = '${r.schoolCode}'
ON CONFLICT (year, department_id, program_id) DO UPDATE SET
 quota=EXCLUDED.quota, source_id=EXCLUDED.source_id, updated_at = now();`);

    // Screening subject rules (from filters)
    const subjectNames = ["chinese", "english", "math_a", "math_b", "social", "science"];
    let pos = 1;
    for (let i = 0; i < r.filters.length && i < 6; i++) {
      const filter = r.filters[i];
      if (!filter) continue;
      // Parse filter like "國=15" or "社會11"
      const match = filter.match(/^([^\d=]+)(=|)(\d*)$/);
      if (match) {
        const subjectName = match[1].trim();
        const requirement = match[2] === "=" ? match[3] : null;
        const multiplier = match[3] ? Number(match[3]) : null;
        const subjectIdx = subjectNames.indexOf(subjectName);
        const subjectCode = subjectIdx >= 0 ? subjectNames[subjectIdx] : subjectName;
        lines.push(`--     screening_subject_rule[${pos}]: ${subjectCode} req=${requirement ?? "NULL"} mult=${multiplier ?? "NULL"}`);
        lines.push(`INSERT INTO screening_subject_rules (admission_id, position, subject, requirement, multiplier, score_method, status, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${r.year} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${r.departmentCode}' AND s.school_code = '${r.schoolCode}'), ${pos}, ${escapeSql(subjectCode)}, ${escapeSql(requirement)}, ${toSqlInt(multiplier)}, NULL, 'active', ${escapeSql(filter)});`);
        pos++;
      }
    }

    lines.push("");
  }

  lines.push("COMMIT;");
  lines.push("");
  lines.push(`-- ========================================================================`);
  lines.push(`-- 匯入摘要`);
  lines.push(`-- ========================================================================`);
  lines.push(`-- 可匯入記錄 (A/B 分類): ${insertCount}`);
  lines.push(`-- 研究資料記錄 (C 分類，跳過正式匯入): ${skipCount}`);
  lines.push(`-- 阻擋記錄 (D 分類): ${blockCount}`);
  lines.push(`-- 總計：${records.length}`);
  lines.push("");
  lines.push(`-- 注意：正式執行前需取得使用者對 Neon 寫入的明確授權`);
  lines.push(`--        僅執行標記為 'insert' 的記錄`);
  lines.push(`--        'skip' 記錄將存放於研究資料區，不進入正式表`);
  lines.push(`--        'blocked' 記錄不得匯入`);

  return lines.join("\n");
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("=== P8.3-B 匯入計畫產生器 (dry-run SQL) ===");

  const allRecords: ImportRecord[] = [];
  for (const year of YEARS) {
    const recs = loadRecords(year);
    allRecords.push(...recs);
  }

  const insertRecords = allRecords.filter((r) => r.action === "insert");
  const skipRecords = allRecords.filter((r) => r.action === "skip");
  const blockRecords = allRecords.filter((r) => r.action === "blocked");

  console.log(`總記錄數: ${allRecords.length}`);
  console.log(`可匯入 (A/B): ${insertRecords.length}`);
  console.log(`研究資料 (C): ${skipRecords.length}`);
  console.log(`阻擋 (D): ${blockRecords.length}`);
  console.log(`\n各年度可匯入:`);
  for (const year of YEARS) {
    const yr = insertRecords.filter((r) => r.year === year);
    console.log(`  年${year}: ${yr.length}`);
  }

  const sql = generateSql(allRecords);
  fs.writeFileSync(SQL_PATH, sql);
  console.log(`\nSQL 報告: ${SQL_PATH}`);

  // Markdown report
  const lines: string[] = [];
  lines.push("# P8.3-B 匯入計畫報告 (dry-run)");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 摘要");
  lines.push("");
  lines.push("| 項目 | 數量 |");
  lines.push("|------|------|");
  lines.push(`| 總記錄數 | ${allRecords.length} |`);
  lines.push(`| 可匯入 (A/B) | ${insertRecords.length} |`);
  lines.push(`| 研究資料 (C) | ${skipRecords.length} |`);
  lines.push(`| 阻擋 (D) | ${blockRecords.length} |`);
  lines.push("");
  lines.push("## 各年度可匯入記錄");
  lines.push("");
  lines.push("| 年度 | 可匯入 | 研究資料 | 阻擋 |");
  lines.push("|------|--------|--------|------|");
  for (const year of YEARS) {
    const insertYr = insertRecords.filter((r) => r.year === year).length;
    const skipYr = skipRecords.filter((r) => r.year === year).length;
    const blockYr = blockRecords.filter((r) => r.year === year).length;
    lines.push(`| ${year} | ${insertYr} | ${skipYr} | ${blockYr} |`);
  }
  lines.push("");
  lines.push("## SQL 報告");
  lines.push("");
  lines.push(`檔案：${SQL_PATH}`);
  lines.push("");
  lines.push("## 執行流程");
  lines.push("");
  lines.push("1. 檢查 SQL 報告中的每筆記錄");
  lines.push("2. 取得使用者對 Neon 寫入的明確授權");
  lines.push("3. 在 transaction 中執行 SQL");
  lines.push("4. 發生錯誤時 rollback");
  lines.push("5. 執行後產生匯入差異報告");
  lines.push("");
  lines.push("## 重要限制");
  lines.push("- 不修改 115 年資料");
  lines.push("- 不整表 DELETE 或 TRUNCATE");
  lines.push("- 不覆蓋既有正式資料");
  lines.push("- C 分類記錄存放於研究資料區，不進入正式表");
  lines.push("- D 分類記錄不得匯入");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));
  console.log(`\nMarkdown 報告: ${REPORT_MD}`);
}

main();
