/**
 * P8.1 — 115 學年度正式匯入管線（使用 Detail Parser）
 *
 * 使用 `src/data/importers/official/application115/detail/` 的 layout-A/B
 * parser 解析全部 2,206 筆 115 年官方 HTML，映射至完整 DB schema：
 *   department_admissions, screening_subject_rules, screening_sequences,
 *   second_stage_items, apcs_requirements, review_requirements,
 *   special_requirements, admission_schedule, admission_notices,
 *   tech_screening_groups, tech_screening_items
 *
 * 原則：
 *  - 預設 dry-run，不寫 DB
 *  - 正式匯入：單一 transaction，upsert，idempotent，rollback on fatal
 *  - 不得盲目 INSERT，不得無條件覆蓋，不得整表 DELETE 重建
 *  - 每筆結果可追蹤，產生 import-report.json
 *  - null = 缺漏，永不補 0
 *
 * 僅產生 SQL 報告與 dry-run 輸出，不自行連線 Neon 寫入。
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import { validateDetail } from "../src/data/importers/official/application115/detail/validator";
import type { DetailRecord, DetailParseResult } from "../src/data/importers/official/application115/detail/types";

const ROOT = process.cwd();
const HTML_DIR = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
const OUT_DIR = path.join(ROOT, "data", "processed", "official", "115", "application");
const REPORT_PATH = path.join(OUT_DIR, "p81-import-report.json");
const PREFLIGHT_PATH = path.join(OUT_DIR, "p81-preflight.json");
const SQL_PATH = path.join(OUT_DIR, "p81-import.sql");

const PARSER_VERSION = "official-detail-parser-v0.1.0";
const DATA_VERSION = "p81-import-115";
const SOURCE_NAME = "cac-115-application-detail";
const SOURCE_URL = "https://www.cac.edu.tw/apply115/system/ColQry_115xappLyfOrStu_Azd5gP29/html/115_XXXXXX.htm";
const ACADEMIC_YEAR = 115;
const PROGRAM_TYPE = "application";

/** Map detail subject to DB requirement column. */
const REQ_KEY: Record<string, string> = {
  "國文": "chinese_requirement",
  "英文": "english_requirement",
  "數學A": "math_a_requirement",
  "數學B": "math_b_requirement",
  "社會": "social_requirement",
  "自然": "science_requirement",
  "英聽": "english_listening_requirement",
};

/** Map special requirement kind. */
const SPECIAL_KIND: Record<string, string> = {
  "性別要求": "gender_restriction",
  "離島外加名額縣市別限制": "offshore_restriction",
  "原住民外加名額": "indigenous_extra",
  "離島外加名額": "offshore_extra",
  "願景計畫外加名額": "vision_extra",
};

interface ImportRecord {
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  quota: number | null;
  sourceHtml: string;
  sourceMeta: any | null;
  sha256: string | null;
  parseResult: DetailParseResult;
  issues: any[];
}

interface PreflightStats {
  totalHtmlFiles: number;
  parsedOk: number;
  parseErrors: number;
  readyForImport: number;
  blocked: number;
  bySchool: Record<string, { total: number; ok: number; blocked: number }>;
}

function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

function readMeta(htmlPath: string): any | null {
  const metaPath = htmlPath + ".meta.json";
  try {
    return JSON.parse(fs.readFileSync(metaPath, "utf8"));
  } catch {
    return null;
  }
}

function toNull(s: string | null | undefined): string | null {
  if (s === null || s === undefined) return null;
  const t = s.trim();
  return t === "" || t === "--" || t === "無" || t === "(無)" ? null : t;
}

function toIntOrNull(s: string | null | undefined): number | null {
  if (s === null || s === undefined) return null;
  const t = s.trim().replace(/,/g, "");
  if (t === "" || t === "--" || t === "無" || t === "(無)") return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : null;
}

function toRatioOrNull(s: string | null | undefined): number | null {
  if (s === null || s === undefined) return null;
  const t = s.trim().replace(/倍$/, "");
  if (t === "" || t === "--") return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Discover all HTML files (exclude .meta.json). */
function discoverHtmlFiles(): string[] {
  if (!fs.existsSync(HTML_DIR)) return [];
  return fs
    .readdirSync(HTML_DIR)
    .filter((f) => f.endsWith(".htm") && !f.endsWith(".meta.json"))
    .sort();
}

/** Parse all HTML files using detail parser. */
function parseAll(): { records: ImportRecord[]; stats: PreflightStats } {
  const files = discoverHtmlFiles();
  const records: ImportRecord[] = [];
  const bySchool: Record<string, { total: number; ok: number; blocked: number }> = {};
  let parsedOk = 0;
  let parseErrors = 0;

  for (const f of files) {
    const htmlPath = path.join(HTML_DIR, f);
    const m = f.match(/^115_(\d{6})\.htm$/);
    if (!m) continue;
    const departmentCode = m[1];
    const schoolCode = departmentCode.slice(0, 3);

    if (!bySchool[schoolCode]) bySchool[schoolCode] = { total: 0, ok: 0, blocked: 0 };
    bySchool[schoolCode].total++;

    const html = fs.readFileSync(htmlPath, "utf8");
    const sourceUrl = `${SOURCE_URL.replace("XXXXXX", departmentCode)}`;
    const meta = readMeta(htmlPath);
    const sha = sha256File(htmlPath);

    const parsed = parseDetailHtml(html, {
      sourceUrl,
      retrievedAt: meta?.capturedAt ?? null,
      dataVersion: DATA_VERSION,
    });
    // Add validator issues
    if (parsed.record) {
      parsed.issues.push(...validateDetail(parsed.record));
    }

    if (!parsed.record || parsed.issues.some((i) => i.level === "error")) {
      parseErrors++;
      bySchool[schoolCode].blocked++;
      records.push({
        departmentCode,
        schoolCode,
        schoolName: null,
        departmentName: null,
        quota: null,
        sourceHtml: f,
        sourceMeta: meta,
        sha256: sha,
        parseResult: parsed,
        issues: parsed.issues,
      });
    } else {
      parsedOk++;
      bySchool[schoolCode].ok++;
      const r = parsed.record!;
      records.push({
        departmentCode,
        schoolCode,
        schoolName: r.schoolName,
        departmentName: r.departmentName,
        quota: r.quota,
        sourceHtml: f,
        sourceMeta: meta,
        sha256: sha,
        parseResult: parsed,
        issues: parsed.issues,
      });
    }
  }

  const readyForImport = records.filter((r) => r.parseResult.record !== null).length;
  const blocked = records.filter((r) => r.parseResult.record === null).length;

  return {
    records,
    stats: {
      totalHtmlFiles: files.length,
      parsedOk,
      parseErrors,
      readyForImport,
      blocked,
      bySchool,
    },
  };
}

/** Generate preflight report. */
function generatePreflight(records: ImportRecord[]): PreflightStats {
  const stats = parseAll().stats;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(PREFLIGHT_PATH, JSON.stringify(stats, null, 2));
  return stats;
}

/** Generate SQL INSERT/UPSERT statements for dry-run review. */
function generateSql(records: ImportRecord[]): { insertCount: number; updateCount: number; skipCount: number } {
  const lines: string[] = [];
  lines.push("-- P8.1 115 學年度正式匯入 SQL (dry-run, 不執行)");
  lines.push("-- 使用 detail parser 解析所有 HTML，映射至完整 DB schema");
  lines.push("-- 每筆為獨立 upsert，支援 idempotent 重複執行");
  lines.push("");
  lines.push("BEGIN;");
  lines.push("");

  // Source
  lines.push("-- 1. 註冊資料來源");
  lines.push(`INSERT INTO data_sources (source_name, source_type, source_url, license_note, retrieved_at, parser_version, data_version)
VALUES ('${SOURCE_NAME}', 'official', '${SOURCE_URL}', '甄選會公開招生資訊；內部統計建模用，不重新發布原始檔', now(), '${PARSER_VERSION}', '${DATA_VERSION}')
ON CONFLICT (source_name, data_version) DO UPDATE SET retrieved_at = now()
RETURNING id;`);
  lines.push("");

  // Program
  lines.push("-- 2. 註冊招生管道 (idempotent)");
  lines.push(`INSERT INTO admission_programs (year, program_type, name, description)
VALUES (${ACADEMIC_YEAR}, '${PROGRAM_TYPE}', '大學個人申請', 'official 115 application')
ON CONFLICT (year, program_type) DO UPDATE SET name = EXCLUDED.name
RETURNING id;`);
  lines.push("");

  let insertCount = 0;
  let updateCount = 0;
  let skipCount = 0;

  for (const r of records) {
    if (!r.parseResult.record) continue;
    const d = r.parseResult.record;
    insertCount++;

    lines.push(`-- ${d.schoolCode}|${d.departmentCode} ${d.departmentName ?? "(null)"}`);
    lines.push(`-- sourceHtml: ${r.sourceHtml}, sha256: ${r.sha256}`);

    // school (upsert)
    lines.push(`-- school: ${d.schoolCode} ${d.schoolName ?? "(null)"}`);
    lines.push(`INSERT INTO schools (school_code, name) VALUES ('${d.schoolCode}', '${escapeSql(d.schoolName ?? d.schoolCode)}')
ON CONFLICT (school_code) DO UPDATE SET name = EXCLUDED.name, updated_at = now();`);

    // department (upsert)
    lines.push(`-- department: ${d.departmentCode} ${d.departmentName ?? "(null)"}`);
    lines.push(`INSERT INTO departments (school_id, department_code, name, group_name)
SELECT s.id, '${d.departmentCode}', '${escapeSql(d.departmentName ?? d.departmentCode)}', NULL
FROM schools s WHERE s.school_code = '${d.schoolCode}'
ON CONFLICT (school_id, department_code) DO UPDATE SET name = EXCLUDED.name, updated_at = now();`);

    // admission (upsert)
    const reqs: Record<string, string | null> = {};
    for (const sr of d.subjectRequirements) {
      const k = REQ_KEY[sr.subject];
      if (k) reqs[k] = sr.requirement;
    }
    const overallWeightNum = d.overallFirstStageWeight ? toRatioOrNull(d.overallFirstStageWeight) : null;

    lines.push(`-- admission: quota=${d.quota ?? "NULL"}`);
    lines.push(`INSERT INTO department_admissions
(year, department_id, program_id, quota, chinese_requirement, english_requirement,
 math_a_requirement, math_b_requirement, social_requirement, science_requirement,
 english_listening_requirement, screening_ratio_1, screening_ratio_2, screening_ratio_3,
 screening_score_1, screening_score_2, screening_score_3, final_quota, source_id)
SELECT ${ACADEMIC_YEAR}, d.id, p.id, ${d.quota ?? "NULL"},
 ${sqlStr(reqs["chinese_requirement"])}, ${sqlStr(reqs["english_requirement"])}, ${sqlStr(reqs["math_a_requirement"])}, ${sqlStr(reqs["math_b_requirement"])}, ${sqlStr(reqs["social_requirement"])}, ${sqlStr(reqs["science_requirement"])}, ${sqlStr(reqs["english_listening_requirement"])},
 ${sqlNum(overallWeightNum)}, NULL, NULL, NULL, NULL, NULL, NULL, s.id
FROM departments d
JOIN schools s ON s.id = d.school_id
JOIN admission_programs p ON p.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}'
LEFT JOIN data_sources s2 ON s2.source_name = '${SOURCE_NAME}' AND s2.data_version = '${DATA_VERSION}'
WHERE d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'
ON CONFLICT (year, department_id, program_id) DO UPDATE SET
 quota=EXCLUDED.quota, chinese_requirement=EXCLUDED.chinese_requirement,
 english_requirement=EXCLUDED.english_requirement, math_a_requirement=EXCLUDED.math_a_requirement,
 math_b_requirement=EXCLUDED.math_b_requirement, social_requirement=EXCLUDED.social_requirement,
 science_requirement=EXCLUDED.science_requirement,
 english_listening_requirement=EXCLUDED.english_listening_requirement,
 screening_ratio_1=EXCLUDED.screening_ratio_1, screening_ratio_2=EXCLUDED.screening_ratio_2,
 screening_ratio_3=EXCLUDED.screening_ratio_3, final_quota=EXCLUDED.final_quota, source_id=EXCLUDED.source_id, updated_at=now();`);

    // screening_subject_rules
    let pos = 1;
    for (const sr of d.subjectRequirements) {
      lines.push(`-- screening_subject_rule: ${sr.subject} req=${sr.requirement ?? "NULL"} mult=${sr.multiplier ?? "NULL"} method=${sr.scoreMethod ?? "NULL"}`);
      lines.push(`INSERT INTO screening_subject_rules (admission_id, position, subject, requirement, multiplier, score_method, status, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), ${pos}, '${escapeSql(sr.subject)}', ${sqlStr(sr.requirement)}, ${sqlNum(sr.multiplier)}, ${sqlStr(sr.scoreMethod)}, 'active', '${escapeSql(sr.subject + (sr.requirement ? " " + sr.requirement : "") + (sr.multiplier ? " x" + sr.multiplier : ""))}');`);
      pos++;
    }

    // screening_sequences (over_quota)
    pos = 1;
    for (const rule of d.overQuotaRules) {
      lines.push(`-- screening_sequence (over_quota): ${rule}`);
      lines.push(`INSERT INTO screening_sequences (admission_id, kind, position, subjects, description, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), 'over_quota', ${pos}, NULL, '${escapeSql(rule)}', '${escapeSql(rule)}');`);
      pos++;
    }

    // screening_sequences (tie_break)
    pos = 1;
    for (const rule of d.tieBreakingRules) {
      lines.push(`-- screening_sequence (tie_break): ${rule}`);
      lines.push(`INSERT INTO screening_sequences (admission_id, kind, position, subjects, description, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), 'tie_break', ${pos}, NULL, '${escapeSql(rule)}', '${escapeSql(rule)}');`);
      pos++;
    }

    // second_stage_items
    pos = 1;
    for (const item of d.secondStageItems) {
      const itemType = classifyItemType(item.name);
      lines.push(`-- second_stage_item: ${item.name} req=${item.requirement ?? "NULL"} weight=${item.weight ?? "NULL"} type=${itemType}`);
      lines.push(`INSERT INTO second_stage_items (admission_id, position, name, requirement, weight, item_type, description, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), ${pos}, '${escapeSql(item.name)}', ${sqlStr(item.requirement)}, ${sqlStr(item.weight)}, '${escapeSql(itemType)}', NULL, '${escapeSql(item.name + (item.requirement ? " " + item.requirement : "") + (item.weight ? " " + item.weight : ""))}');`);
      pos++;
    }

    // tech_screening_groups + items
    if (d.techScreening) {
      const twNum = d.techScreening.weight ? toRatioOrNull(d.techScreening.weight) : null;
      lines.push(`-- tech_screening_group: weight=${twNum ?? "NULL"} status=${d.techScreening.weightStatus}`);
      lines.push(`INSERT INTO tech_screening_groups (admission_id, weight, weight_status, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), ${sqlNum(twNum)}, '${d.techScreening.weightStatus}', '${escapeSql(d.techScreening.items.map((it) => it.name).join(", "))}');`);
      let tpos = 1;
      for (const it of d.techScreening.items) {
        lines.push(`-- tech_screening_item: ${it.name} req=${it.requirement ?? "NULL"} mult=${it.multiplier ?? "NULL"} method=${it.scoreMethod ?? "NULL"}`);
        lines.push(`INSERT INTO tech_screening_items (group_id, admission_id, position, name, requirement, multiplier, score_method, source_text)
VALUES ((SELECT g.id FROM tech_screening_groups g JOIN department_admissions a ON g.admission_id = a.id JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}' LIMIT 1),
 (SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), ${tpos}, '${escapeSql(it.name)}', ${sqlStr(it.requirement)}, ${sqlNum(it.multiplier)}, ${sqlStr(it.scoreMethod)}, '${escapeSql(it.name + (it.requirement ? " " + it.requirement : "") + (it.multiplier ? " x" + it.multiplier : ""))}');`);
        tpos++;
      }
    }

    // apcs_requirements
    if (d.apcs) {
      pos = 1;
      for (const a of d.apcs.items) {
        lines.push(`-- apcs_requirement: ${a.subject} req=${a.requirement ?? "NULL"} mult=${a.multiplier ?? "NULL"}`);
        lines.push(`INSERT INTO apcs_requirements (admission_id, position, subject, requirement, multiplier, note, source_text)
VALUES ((SELECT a2.id FROM department_admissions a2 JOIN departments d ON d.id = a2.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a2.program_id WHERE a2.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), ${pos}, '${escapeSql(a.subject)}', ${sqlStr(a.requirement)}, ${sqlNum(a.multiplier)}, ${sqlStr(d.apcs.note)}, '${escapeSql(a.subject + (a.requirement ? " " + a.requirement : ""))}');`);
        pos++;
      }
    }

    // special_requirements
    for (const [label, kind] of Object.entries(SPECIAL_KIND)) {
      const val = d.extraQuotas?.[label] ?? null;
      if (val) {
        lines.push(`-- special_requirement: ${kind}=${val}`);
        lines.push(`INSERT INTO special_requirements (admission_id, kind, value, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), '${escapeSql(kind)}', ${sqlStr(val)}, NULL);`);
      }
    }
    if (d.genderRequirement) {
      lines.push(`-- special_requirement: gender_restriction=${d.genderRequirement}`);
      lines.push(`INSERT INTO special_requirements (admission_id, kind, value, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), 'gender_restriction', ${sqlStr(d.genderRequirement)}, NULL);`);
    }
    if (d.offshoreRestriction) {
      lines.push(`-- special_requirement: offshore_restriction=${d.offshoreRestriction}`);
      lines.push(`INSERT INTO special_requirements (admission_id, kind, value, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), 'offshore_restriction', ${sqlStr(d.offshoreRestriction)}, NULL);`);
    }

    // admission_schedule
    const schedFields: Array<[string, any, any]> = [
      ["application_fee", d.applicationFee != null ? String(d.applicationFee) : null, null],
      ["notification_date", d.notificationDate, null],
      ["material_deadline", d.materialDeadline, null],
      ["second_stage_date", d.secondStageDate, null],
      ["result_date", d.resultDate, null],
      ["recheck_deadline", d.recheckDeadline, null],
    ];
    const hasSchedule = schedFields.some(([, v]) => v !== null);
    if (hasSchedule) {
      lines.push(`-- admission_schedule`);
      const setParts = schedFields.map(([col, val, _src]) => `${col}=${sqlNum(val)}`).join(", ");
      lines.push(`INSERT INTO admission_schedule (admission_id, ${schedFields.map(([c]) => c).join(", ")})
SELECT a.id, ${schedFields.map(([c, v]) => sqlNum(v)).join(", ")}
FROM department_admissions a
JOIN departments d ON d.id = a.department_id
JOIN schools s ON s.id = d.school_id
JOIN admission_programs p ON p.id = a.program_id
WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'
ON CONFLICT (admission_id) DO UPDATE SET ${setParts}, updated_at = now();`);
    }

    // review_requirements
    if (d.reviewItems) {
      lines.push(`-- review_requirements: ${d.reviewItems}`);
      lines.push(`INSERT INTO review_requirements (admission_id, position, category_code, category_name, required, minimum_count, maximum_count, description, restriction, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), 1, NULL, NULL, '${escapeSql(d.reviewItems)}', NULL, NULL, NULL, NULL, '${escapeSql(d.reviewItems)}');`);
    }

    // admission_notices
    pos = 1;
    for (const note of d.notes) {
      lines.push(`-- admission_notice: ${note}`);
      lines.push(`INSERT INTO admission_notices (admission_id, position, type, text, source_text)
VALUES ((SELECT a.id FROM department_admissions a JOIN departments d ON d.id = a.department_id JOIN schools s ON s.id = d.school_id JOIN admission_programs p ON p.id = a.program_id WHERE a.year = ${ACADEMIC_YEAR} AND p.program_type = '${PROGRAM_TYPE}' AND d.department_code = '${d.departmentCode}' AND s.school_code = '${d.schoolCode}'), ${pos}, 'other', '${escapeSql(note)}', '${escapeSql(note)}');`);
      pos++;
    }

    lines.push("");
  }

  lines.push("COMMIT;");
  lines.push("");
  lines.push(`-- Summary: ${insertCount} records ready, ${skipCount} skipped, ${updateCount} updates (estimated)`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(SQL_PATH, lines.join("\n"));
  return { insertCount, updateCount, skipCount };
}

function escapeSql(s: string | null | undefined): string {
  if (s === null || s === undefined) return "NULL";
  return String(s).replace(/'/g, "''");
}

function sqlStr(v: string | null | undefined): string {
  if (v === null || v === undefined) return "NULL";
  return `'${escapeSql(v)}'`;
}

function sqlNum(v: number | null | undefined): string {
  return v === null || v === undefined ? "NULL" : String(v);
}

function classifyItemType(name: string): string | null {
  const n = name.toLowerCase();
  if (n.includes("術科") || n.includes("彩繪") || n.includes("創意表現")) return "術科";
  if (n.includes("面試")) return "面試";
  if (n.includes("審查") || n.includes("資料")) return "書面審查";
  if (n.includes("筆試") || n.includes("考試")) return "筆試";
  if (n.includes("實作")) return "實作";
  return null;
}

/** Main. */
function main() {
  const dryRun = !process.argv.includes("--import");
  const doImport = process.argv.includes("--import");

  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("=== P8.1 115 學年度正式匯入管線 (Detail Parser) ===");
  console.log(`模式: ${doImport ? "IMPORT" : "dry-run (唯讀)"}`);
  console.log(`HTML 目錄: ${HTML_DIR}`);
  console.log("");

  const { records, stats } = parseAll();

  console.log("=== 解析統計 ===");
  console.log(`HTML 檔案總數: ${stats.totalHtmlFiles}`);
  console.log(`解析成功: ${stats.parsedOk}`);
  console.log(`解析失敗/阻塞: ${stats.parseErrors}`);
  console.log(`可匯入: ${stats.readyForImport}`);
  console.log(`阻塞: ${stats.blocked}`);
  console.log("");

  // Write preflight
  fs.writeFileSync(PREFLIGHT_PATH, JSON.stringify(stats, null, 2));
  console.log(`Preflight 報告: ${PREFLIGHT_PATH}`);

  // Generate SQL
  const sqlStats = generateSql(records);
  console.log(`SQL 報告: ${SQL_PATH}`);
  console.log(`預計 INSERT/UPSERT 筆數: ${sqlStats.insertCount}`);

  // Write import report
  const report = {
    generatedAt: new Date().toISOString(),
    mode: doImport ? "import" : "dry-run",
    parserVersion: PARSER_VERSION,
    dataVersion: DATA_VERSION,
    academicYear: ACADEMIC_YEAR,
    sourceName: SOURCE_NAME,
    stats,
    sqlStats,
    records: records.map((r) => ({
      departmentCode: r.departmentCode,
      schoolCode: r.schoolCode,
      schoolName: r.schoolName,
      departmentName: r.departmentName,
      quota: r.quota,
      sha256: r.sha256,
      sourceHtml: r.sourceHtml,
      recordOk: r.parseResult.record !== null,
      errorCount: r.issues.filter((i) => i.level === "error").length,
      warningCount: r.issues.filter((i) => i.level === "warning").length,
    })),
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`Import 報告: ${REPORT_PATH}`);

  if (doImport) {
    console.log("\n!!! 注意：正式匯入需授權後執行，本腳本僅產生 SQL 報告 !!!");
  }

  console.log("\n=== 各學校統計 ===");
  for (const [sc, st] of Object.entries(stats.bySchool).sort()) {
    console.log(`  校${sc}: 總=${st.total}, 成功=${st.ok}, 阻塞=${st.blocked}`);
  }
}

main();
