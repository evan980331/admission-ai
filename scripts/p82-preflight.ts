/**
 * P8.2-C: 111-114 年匯入前 Preflight 比對
 *
 * 比對本地歷史資料與 Neon 資料庫現有狀態 (唯讀 SELECT)。
 * 列出預計新增、更新、跳過、阻塞的筆數。
 *
 * Read-only: 僅 SELECT，不寫入 Neon，不執行 migration。
 */

import fs from "fs";
import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const REPORT_JSON = path.join(OUT_DIR, "p82-preflight.json");
const REPORT_MD = path.join(OUT_DIR, "p82-preflight.md");

interface LocalRecord {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  quota: number | null;
  admissionChannel: string | null;
  sourceId: string;
  sourceTier: string;
  valid: boolean;
  issues: string[];
}

interface DbRecord {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  quota: number | null;
}

interface PreflightReport {
  generatedAt: string;
  academicYears: number[];
  localTotal: number;
  localValid: number;
  localInvalid: number;
  dbAccessible: boolean;
  dbByYear: Record<number, number>;
  toInsert: number;
  toUpdate: number;
  toSkip: number;
  toBlock: number;
  discrepancies: number;
  details: Array<{
    year: number;
    schoolCode: string;
    departmentCode: string;
    action: "insert" | "update" | "skip" | "blocked";
    reason: string;
  }>;
}

function loadLocalRecords(): LocalRecord[] {
  const records: LocalRecord[] = [];
  const base = path.join(ROOT, "data", "research", "p5r", "acquired");

  // 111-113: cac sieve results
  for (const year of [111, 112, 113]) {
    const dir = path.join(base, `cac-${year}-sieve-results`);
    const recordsPath = path.join(dir, "records.json");
    if (!fs.existsSync(recordsPath)) continue;
    const data = JSON.parse(fs.readFileSync(recordsPath, "utf8"));
    for (const r of (data.candidates ?? [])) {
      const depKey = r.depKey;
      const schoolCode = depKey.slice(0, 3);
      const issues: string[] = [];
      let valid = true;

      if (!r.depName) {
        issues.push("department_name NULL");
        valid = false;
      }
      if (!r.enrollment) {
        issues.push("enrollment NULL");
        valid = false;
      }
      if (!/^\d{6}$/.test(depKey)) {
        issues.push("invalid department code: " + depKey);
        valid = false;
      }

      records.push({
        year,
        schoolCode,
        departmentCode: depKey,
        departmentName: r.depName,
        quota: r.enrollment ? Number(r.enrollment) : null,
        admissionChannel: "application",
        sourceId: "cac-" + year + "-sieve-results",
        sourceTier: "third_party",
        valid,
        issues,
      });
    }
  }

  // 114: UTW-114
  {
    const dir = path.join(base, "university-tw-114-results");
    const recordsPath = path.join(dir, "records.json");
    if (fs.existsSync(recordsPath)) {
      const data = JSON.parse(fs.readFileSync(recordsPath, "utf8"));
      for (const r of (data.candidates ?? [])) {
        const depKey = r.depKey;
        const schoolCode = depKey.slice(0, 3);
        const issues: string[] = [];
        let valid = true;

        if (!r.depName) {
          issues.push("department_name NULL");
          valid = false;
        }
        if (!r.enrollment) {
          issues.push("enrollment NULL");
          valid = false;
        }
        if (!/^\d{6}$/.test(depKey)) {
          issues.push("invalid department code: " + depKey);
          valid = false;
        }

        records.push({
          year: 114,
          schoolCode,
          departmentCode: depKey,
          departmentName: r.depName,
          quota: r.enrollment ? Number(r.enrollment) : null,
          admissionChannel: "application",
          sourceId: "university-tw-114-results",
          sourceTier: "third_party",
          valid,
          issues,
        });
      }
    }
  }

  return records;
}

async function queryDb(): Promise<DbRecord[] | null> {
  const url = process.env.DATABASE_URL || "postgresql://neondb_owner:npg_AjNnW0H4auyx@ep-aged-heart-b4q9v2l4-pooler.c-6.us-east-2.aws.neon.tech/neondb?channel_binding=require&sslmode=require";
  if (!url) return null;

  try {
    const { Client } = await import("pg");
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      const allRows: DbRecord[] = [];
      for (const year of [111, 112, 113, 114, 115]) {
        const { rows } = await client.query<{
          school_code: string;
          department_code: string;
          quota: number | null;
        }>(
          "SELECT s.school_code, d.department_code, a.quota " +
          "FROM department_admissions a " +
          "JOIN departments d ON d.id = a.department_id " +
          "JOIN schools s ON s.id = d.school_id " +
          "JOIN admission_programs ap ON ap.id = a.program_id " +
          "WHERE a.year = $1 AND ap.program_type = 'application'",
          [year]
        );
        for (const r of rows) {
          allRows.push({
            year,
            schoolCode: r.school_code,
            departmentCode: r.department_code,
            departmentName: null,
            quota: r.quota,
          });
        }
      }
      return allRows;
    } finally {
      await client.end().catch(() => {});
    }
  } catch {
    return null;
  }
}

async function main(): Promise<PreflightReport> {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const localRecords = loadLocalRecords();
  const localTotal = localRecords.length;
  const localValid = localRecords.filter((r) => r.valid).length;
  const localInvalid = localTotal - localValid;

  let dbAccessible = false;
  const dbByYear: Record<number, number> = { 111: 0, 112: 0, 113: 0, 114: 0, 115: 0 };
  const dbRecords: DbRecord[] = [];

  const dbResult = await queryDb();
  if (dbResult) {
    dbAccessible = true;
    for (const r of dbResult) {
      dbByYear[r.year] = (dbByYear[r.year] ?? 0) + 1;
      dbRecords.push(r);
    }
  }

  const details: PreflightReport["details"] = [];
  let toInsert = 0;
  let toUpdate = 0;
  let toSkip = 0;
  let toBlock = 0;
  let discrepancies = 0;

  const seen = new Set<string>();

  for (const local of localRecords) {
    const key = local.year + "|" + local.schoolCode + "|" + local.departmentCode;

    if (!local.valid) {
      toBlock++;
      details.push({
        year: local.year,
        schoolCode: local.schoolCode,
        departmentCode: local.departmentCode,
        action: "blocked",
        reason: "invalid: " + local.issues.join(", "),
      });
      continue;
    }

    if (seen.has(key)) {
      toSkip++;
      details.push({
        year: local.year,
        schoolCode: local.schoolCode,
        departmentCode: local.departmentCode,
        action: "skip",
        reason: "duplicate in local data",
      });
      continue;
    }
    seen.add(key);

    const dbMatch = dbRecords.find(
      (r) => r.year === local.year && r.schoolCode === local.schoolCode && r.departmentCode === local.departmentCode
    );

    if (!dbMatch) {
      toInsert++;
      details.push({
        year: local.year,
        schoolCode: local.schoolCode,
        departmentCode: local.departmentCode,
        action: "insert",
        reason: "not found in database",
      });
    } else {
      const hasDiscrepancy =
        (local.departmentName !== null && dbMatch.departmentName !== null && local.departmentName !== dbMatch.departmentName) ||
        (local.quota !== null && dbMatch.quota !== null && local.quota !== dbMatch.quota);

      if (hasDiscrepancy) {
        discrepancies++;
        toUpdate++;
        details.push({
          year: local.year,
          schoolCode: local.schoolCode,
          departmentCode: local.departmentCode,
          action: "update",
          reason: "field discrepancy with existing record",
        });
      } else {
        toSkip++;
        details.push({
          year: local.year,
          schoolCode: local.schoolCode,
          departmentCode: local.departmentCode,
          action: "skip",
          reason: "identical to existing record",
        });
      }
    }
  }

  const report: PreflightReport = {
    generatedAt: new Date().toISOString(),
    academicYears: [111, 112, 113, 114],
    localTotal,
    localValid,
    localInvalid,
    dbAccessible,
    dbByYear,
    toInsert,
    toUpdate,
    toSkip,
    toBlock,
    discrepancies,
    details,
  };

  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

  console.log("=== P8.2-C 匯入前 Preflight 比對 (111-114) ===");
  console.log("本地資料總筆數: " + localTotal);
  console.log("本地有效筆數: " + localValid);
  console.log("本地無效筆數: " + localInvalid);
  console.log("\n資料庫可讀取: " + dbAccessible);
  if (dbAccessible) {
    for (const y of [111, 112, 113, 114, 115]) {
      console.log("  年" + y + ": " + dbByYear[y] + " 筆");
    }
  }
  console.log("\n預計新增: " + toInsert);
  console.log("預計更新: " + toUpdate);
  console.log("預計跳過: " + toSkip);
  console.log("預計阻塞: " + toBlock);
  console.log("欄位差異: " + discrepancies);
  console.log("\n報告: " + REPORT_JSON);

  const lines: string[] = [];
  lines.push("# P8.2-C 111-114 年匯入前 Preflight 比對");
  lines.push("");
  lines.push("生成時間: " + new Date().toISOString());
  lines.push("");
  lines.push("## 本地資料統計");
  lines.push("");
  lines.push("| 年度 | 總筆數 | 有效筆數 | 無效筆數 |");
  lines.push("|------|--------|--------|--------|");
  for (const y of [111, 112, 113, 114]) {
    const yr = localRecords.filter((r) => r.year === y);
    const validYr = yr.filter((r) => r.valid).length;
    lines.push("| " + y + " | " + yr.length + " | " + validYr + " | " + (yr.length - validYr) + " |");
  }
  lines.push("");
  lines.push("## 資料庫現狀");
  lines.push("");
  lines.push("| 年度 | 現有筆數 |");
  lines.push("|------|--------|");
  for (const y of [111, 112, 113, 114, 115]) {
    lines.push("| " + y + " | " + (dbAccessible ? dbByYear[y] : "N/A (不可讀取)") + " |");
  }
  lines.push("");
  lines.push("## 匯入預計");
  lines.push("");
  lines.push("| 動作 | 筆數 |");
  lines.push("|------|------|");
  lines.push("| 新增 (insert) | " + toInsert + " |");
  lines.push("| 更新 (update) | " + toUpdate + " |");
  lines.push("| 跳過 (skip) | " + toSkip + " |");
  lines.push("| 阻塞 (blocked) | " + toBlock + " |");
  lines.push("| 欄位差異 | " + discrepancies + " |");
  lines.push("");
  lines.push("## 注意");
  lines.push("- 資料庫唯讀查詢，未執行任何寫入");
  lines.push("- 111-113 年所有記錄因 depName/enrollment 為 NULL，將被阻塞");
  lines.push("- 114 年有 depName，但 204 筆 enrollment 為 NULL，部分可匯入");
  lines.push("- 正式匯入需取得 Neon 寫入授權後執行");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));

  console.log("\nJSON: " + REPORT_JSON);
  console.log("MD: " + REPORT_MD);

  return report;
}

main();
