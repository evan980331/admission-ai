/**
 * P8.1-C — 115 學年度匯入前比對與 preflight 報告
 *
 * 比對本地 2,206 筆 ready 資料與資料庫現有資料（若可讀取）：
 *  - 本地資料總筆數
 *  - 資料庫現有筆數
 *  - 完全相同筆數
 *  - 預計新增筆數
 *  - 預計更新筆數
 *  - 重複資料
 *  - 欄位衝突
 *  - 缺少關聯資料
 *  - 無法匯入資料
 *
 * 唯讀、不寫 DB、不修改正式資料。若 DATABASE_URL 可用，執行唯讀比對；
 * 否則僅產生本地 preflight 報告。
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import { validateDetail } from "../src/data/importers/official/application115/detail/validator";

const ROOT = process.cwd();
const HTML_DIR = path.join(ROOT, "data", "raw", "official", "115", "application", "departments");
const OUT_DIR = path.join(ROOT, "data", "processed", "official", "115", "application");
const REPORT_PATH = path.join(OUT_DIR, "p81-preflight-report.json");

const ACADEMIC_YEAR = 115;
const PROGRAM_TYPE = "application";

interface LocalRecord {
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  quota: number | null;
  sourceHtml: string;
  sha256: string | null;
  valid: boolean;
}

interface DbRecord {
  schoolCode: string;
  departmentCode: string;
  schoolName: string;
  departmentName: string;
  quota: number | null;
}

interface PreflightReport {
  generatedAt: string;
  academicYear: number;
  localTotal: number;
  localValid: number;
  localInvalid: number;
  dbTotal: number | null;
  dbAccessible: boolean;
  identical: number;
  toInsert: number;
  toUpdate: number;
  duplicates: number;
  fieldConflicts: number;
  missingAssociations: number;
  unimportable: number;
  details: Array<{
    departmentCode: string;
    schoolCode: string;
    action: "insert" | "update" | "skip" | "conflict" | "blocked";
    reason: string;
  }>;
}

function sha256File(filePath: string): string | null {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

function discoverHtmlFiles(): LocalRecord[] {
  if (!fs.existsSync(HTML_DIR)) return [];
  const records: LocalRecord[] = [];

  for (const f of fs.readdirSync(HTML_DIR)) {
    if (!f.endsWith(".htm") || f.endsWith(".meta.json")) continue;
    const m = f.match(/^115_(\d{6})\.htm$/);
    if (!m) continue;
    const departmentCode = m[1];
    const schoolCode = departmentCode.slice(0, 3);
    const htmlPath = path.join(HTML_DIR, f);
    const html = fs.readFileSync(htmlPath, "utf8");
    const sha = sha256File(htmlPath);

    const parsed = parseDetailHtml(html, {
      sourceUrl: `local:115_${departmentCode}.htm`,
      dataVersion: "p81-preflight",
    });

    if (!parsed.record || parsed.issues.some((i) => i.level === "error")) {
      records.push({
        departmentCode,
        schoolCode,
        schoolName: null,
        departmentName: null,
        quota: null,
        sourceHtml: f,
        sha256: sha,
        valid: false,
      });
    } else {
      const d = parsed.record!;
      records.push({
        departmentCode,
        schoolCode,
        schoolName: d.schoolName,
        departmentName: d.departmentName,
        quota: d.quota,
        sourceHtml: f,
        sha256: sha,
        valid: true,
      });
    }
  }

  return records.sort((a, b) => a.departmentCode.localeCompare(b.departmentCode));
}

async function queryDb(): Promise<DbRecord[] | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;

  try {
    const { Client } = await import("pg");
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      const { rows } = await client.query<{
        school_code: string;
        department_code: string;
        school_name: string;
        department_name: string;
        quota: number | null;
      }>(
        `SELECT s.school_code, d.department_code, s.name AS school_name,
                d.name AS department_name, a.quota
         FROM department_admissions a
         JOIN departments d ON d.id = a.department_id
         JOIN schools s ON s.id = d.school_id
         JOIN admission_programs ap ON ap.id = a.program_id
         WHERE a.year = $1 AND ap.program_type = $2`,
        [ACADEMIC_YEAR, PROGRAM_TYPE],
      );
      return rows.map((r) => ({
        schoolCode: r.school_code,
        departmentCode: r.department_code,
        schoolName: r.school_name,
        departmentName: r.department_name,
        quota: r.quota,
      }));
    } finally {
      await client.end().catch(() => {});
    }
  } catch {
    return null;
  }
}

async function main(): Promise<PreflightReport> {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const localRecords = discoverHtmlFiles();
  const localTotal = localRecords.length;
  const localValid = localRecords.filter((r) => r.valid).length;
  const localInvalid = localTotal - localValid;

  let dbTotal: number | null = null;
  let dbAccessible = false;
  const dbRecords: DbRecord[] = [];

  // Try to read from DB (read-only)
  const dbResult = await queryDb();
  if (dbResult) {
    dbAccessible = true;
    dbTotal = dbResult.length;
    for (const r of dbResult) dbRecords.push(r);
  }

  const details: PreflightReport["details"] = [];
  let identical = 0;
  let toInsert = 0;
  let toUpdate = 0;
  let duplicates = 0;
  let fieldConflicts = 0;
  let missingAssociations = 0;
  let unimportable = 0;

  const seen = new Set<string>();

  for (const local of localRecords) {
    const key = `${local.schoolCode}:${local.departmentCode}`;

    if (!local.valid) {
      unimportable++;
      details.push({
        departmentCode: local.departmentCode,
        schoolCode: local.schoolCode,
        action: "blocked",
        reason: "parse error or missing required fields",
      });
      continue;
    }

    if (seen.has(key)) {
      duplicates++;
      details.push({
        departmentCode: local.departmentCode,
        schoolCode: local.schoolCode,
        action: "skip",
        reason: "duplicate in local data",
      });
      continue;
    }
    seen.add(key);

    if (!/^\d{3}$/.test(local.schoolCode)) {
      missingAssociations++;
      details.push({
        departmentCode: local.departmentCode,
        schoolCode: local.schoolCode,
        action: "blocked",
        reason: "invalid school code",
      });
      continue;
    }

    if (!/^\d{6}$/.test(local.departmentCode)) {
      missingAssociations++;
      details.push({
        departmentCode: local.departmentCode,
        schoolCode: local.schoolCode,
        action: "blocked",
        reason: "invalid department code",
      });
      continue;
    }

    const dbMatch = dbRecords.find(
      (r) => r.schoolCode === local.schoolCode && r.departmentCode === local.departmentCode,
    );

    if (!dbMatch) {
      toInsert++;
      details.push({
        departmentCode: local.departmentCode,
        schoolCode: local.schoolCode,
        action: "insert",
        reason: "not found in database",
      });
    } else {
      const hasConflict =
        dbMatch.schoolName !== local.schoolName ||
        dbMatch.departmentName !== local.departmentName ||
        dbMatch.quota !== local.quota;

      if (hasConflict) {
        fieldConflicts++;
        toUpdate++;
        details.push({
          departmentCode: local.departmentCode,
          schoolCode: local.schoolCode,
          action: "update",
          reason: "field conflict with existing record",
        });
      } else {
        identical++;
        details.push({
          departmentCode: local.departmentCode,
          schoolCode: local.schoolCode,
          action: "skip",
          reason: "identical to existing record",
        });
      }
    }
  }

  const report: PreflightReport = {
    generatedAt: new Date().toISOString(),
    academicYear: ACADEMIC_YEAR,
    localTotal,
    localValid,
    localInvalid,
    dbTotal: dbAccessible ? dbTotal : null,
    dbAccessible,
    identical,
    toInsert,
    toUpdate,
    duplicates,
    fieldConflicts,
    missingAssociations,
    unimportable,
    details,
  };

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));

  console.log("=== P8.1-C 匯入前 Preflight 比對 ===");
  console.log(`本地資料總筆數: ${localTotal}`);
  console.log(`本地有效筆數: ${localValid}`);
  console.log(`本地無效筆數: ${localInvalid}`);
  console.log(`資料庫可讀取: ${dbAccessible}`);
  if (dbAccessible) console.log(`資料庫現有筆數: ${dbTotal}`);
  console.log(`完全相同: ${identical}`);
  console.log(`預計新增: ${toInsert}`);
  console.log(`預計更新: ${toUpdate}`);
  console.log(`重複資料: ${duplicates}`);
  console.log(`欄位衝突: ${fieldConflicts}`);
  console.log(`缺少關聯: ${missingAssociations}`);
  console.log(`無法匯入: ${unimportable}`);
  console.log(`\n報告: ${REPORT_PATH}`);

  return report;
}

main();
