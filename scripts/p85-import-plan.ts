/**
 * P8.5：Neon 匯入差異計畫（唯讀，不執行任何寫入）
 *
 * 讀取本地標準化歷史資料集，與現有資料庫結構比較，
 * 產生匯入候選清單和差異報告。
 *
 * 嚴格唯讀：不執行 INSERT、UPDATE、DELETE、DDL。
 */

import fs from "node:fs";
import path from "node:path";

const DATASET_DIR = path.join(process.cwd(), "data", "research", "p85-dataset");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p85-import-plan");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function findLatestDataset(): string | null {
  if (!fs.existsSync(DATASET_DIR)) return null;
  const files = fs
    .readdirSync(DATASET_DIR)
    .filter((f) => f.startsWith("historical_dataset-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(DATASET_DIR, files[files.length - 1]);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const datasetPath = findLatestDataset();
  if (!datasetPath) {
    console.error("找不到標準化資料集，請先運行 p85-build-dataset.ts");
    process.exit(1);
  }

  const dataset = readJson(datasetPath);
  if (!dataset) {
    console.error("無法讀取資料集");
    process.exit(1);
  }

  const { stats, tables } = dataset;
  const admissions: any[] = tables.historical_admissions;
  const identities: any[] = tables.historical_department_identity;
  const sourceEvidence: any[] = tables.historical_source_evidence;
  const screeningRules: any[] = tables.historical_screening_rules;
  const secondStageItems: any[] = tables.historical_second_stage_items;
  const dataQuality: any[] = tables.historical_data_quality;

  // 匯入候選清單
  const importCandidates: any[] = [];
  const skippedRecords: any[] = [];
  const conflicts: any[] = [];

  // 年度統計
  const yearStats: Record<string, { admissions: number; uniqueSchools: number; uniqueDepts: number }> = {};

  for (const rec of admissions) {
    const { admissionYear, schoolCode, departmentCode, enrollmentQuota, verifiedAgainstGroundTruth } = rec;

    const y = String(admissionYear);
    if (!yearStats[y]) {
      yearStats[y] = { admissions: 0, uniqueSchools: new Set(), uniqueDepts: new Set() };
    }
    yearStats[y].admissions++;
    yearStats[y].uniqueSchools.add(schoolCode);
    yearStats[y].uniqueDepts.add(`${schoolCode}|${departmentCode}`);

    // 決定匯入分類
    let importClass: "A" | "B" | "C" | "D" | "E" | "F" = "E";

    if (verifiedAgainstGroundTruth) {
      importClass = "A"; // 官方驗證
    } else if (rec.sourceType === "official_tsv") {
      importClass = "B"; // 第三方完整
    } else if (rec.departmentName) {
      importClass = "C"; // 已提取但未驗證
    } else if (!rec.departmentName && !rec.enrollmentQuota) {
      importClass = "D"; // 部分缺失
    } else if (rec.mappingStatus === "unresolved") {
      importClass = "E"; // 校系對應衝突
    } else {
      importClass = "F"; // 完全無法取得
    }

    importCandidates.push({
      ...rec,
      importClass,
      importReady: importClass === "A" || importClass === "B",
      neonTable: "department_admissions",
      neonColumns: [
        "year", "school_code", "department_code", "enrollment_quota",
        "admission_channel", "source_id", "source_type",
      ],
    });

    if (importClass !== "A" && importClass !== "B") {
      skippedRecords.push({
        ...rec,
        skipReason: `分類 ${importClass}：${importClass === "E" ? "校系未確認" : importClass === "D" ? "欄位缺失" : "來源未驗證"}`,
      });
    }
  }

  // 轉換 Set 為數組以便序列化
  const yearStatsClean: Record<string, any> = {};
  for (const [y, s] of Object.entries(yearStats)) {
    yearStatsClean[y] = {
      admissions: s.admissions,
      uniqueSchools: s.uniqueSchools.size,
      uniqueDepts: s.uniqueDepts.size,
    };
  }

  // 現有資料庫狀態（從 plan.md 和 P8.4 報告）
  const existingDbState = {
    department_admissions: {
      "111": 0,
      "112": 0,
      "113": 0,
      "114": 1, // TEST 記錄
      "115": 2207,
    },
    historical_results: {
      "111": 0,
      "112": 0,
      "113": 0,
      "114": 1, // TEST 記錄
      "115": 0,
    },
  };

  // 匯入差異計畫
  const importPlan = {
    generatedAt: new Date().toISOString(),
    version: "p8.5-import-plan-v1",
    database: {
      project: "blue-union-44034956",
      branch: "br-misty-tree-b4ymvfil",
      database: "neondb",
      access: "read_only",
      note: "本階段禁止任何 Neon 寫入操作",
    },
    existingDatabaseState: existingDbState,
    importCandidates: importCandidates.length,
    importReady: importCandidates.filter((c) => c.importReady).length,
    skippedRecords: skippedRecords.length,
    yearStats: yearStatsClean,
    byImportClass: {
      A: importCandidates.filter((c) => c.importClass === "A").length,
      B: importCandidates.filter((c) => c.importClass === "B").length,
      C: importCandidates.filter((c) => c.importClass === "C").length,
      D: importCandidates.filter((c) => c.importClass === "D").length,
      E: importCandidates.filter((c) => c.importClass === "E").length,
      F: importCandidates.filter((c) => c.importClass === "F").length,
    },
    dryRunPreview: {
      totalInserts: importCandidates.filter((c) => c.importReady).length,
      totalSkips: skippedRecords.length,
      totalUpdates: 0, // 不覆寫現有數據
      totalDeletes: 0,
      ddlChanges: 0,
    },
    recommendations: [
      "115 年資料全面凍結，不修改",
      "僅匯入分類 A（官方驗證）和 B（第三方完整）記錄",
      "分類 C 需要人工複核後方可匯入",
      "分類 D、E、F 不匯入，保留在研究資料區",
      "所有寫入需使用 upsert（ON CONFLICT DO NOTHING）保證冪等",
      "匯入前需取得 Neon 寫入授權",
    ],
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const planPath = path.join(OUT_DIR, `neon_import_plan-${stamp}.json`);
  fs.writeFileSync(planPath, JSON.stringify(importPlan, null, 2));

  // SQL 匯入語句（僅供參考，不執行）
  const readyCandidates = importCandidates.filter((c) => c.importReady);
  const sqlLines: string[] = [
    "-- Neon 匯入 SQL（僅供參考，不執行）",
    "-- 生成時間：" + importPlan.generatedAt,
    "-- 數據庫：blue-union-44034956 / br-misty-tree-b4ymvfil / neondb",
    "-- 嚴格唯讀：本階段禁止任何寫入操作",
    "",
  ];

  for (const rec of readyCandidates) {
    const { admissionYear, schoolCode, departmentCode, enrollmentQuota, sourceId, sourceType } = rec;
    const quotaSql = enrollmentQuota != null ? enrollmentQuota : "NULL";
    const schoolNameSql = rec.schoolName ? `'${rec.schoolName.replace(/'/g, "''")}'` : "NULL";
    const deptNameSql = rec.departmentName ? `'${rec.departmentName.replace(/'/g, "''")}'` : "NULL";

    sqlLines.push(
      `INSERT INTO department_admissions (year, school_code, department_code, enrollment_quota, admission_channel, source_id, source_type) VALUES (${admissionYear}, '${schoolCode}', '${departmentCode}', ${quotaSql}, 'application', '${sourceId}', '${sourceType}') ON CONFLICT (year, school_code, department_code) DO NOTHING;`
    );
  }

  const sqlPath = path.join(OUT_DIR, `neon_import_sql-${stamp}.sql`);
  fs.writeFileSync(sqlPath, sqlLines.join("\n"));

  console.log(`\n=== Neon 匯入差異計畫完成 ===`);
  console.log(`匯入候選: ${importPlan.importCandidates}`);
  console.log(`可匯入 (A+B): ${importPlan.importReady}`);
  console.log(`跳過: ${importPlan.skippedRecords}`);
  console.log(`分類 A (官方驗證): ${importPlan.byImportClass.A}`);
  console.log(`分類 B (第三方完整): ${importPlan.byImportClass.B}`);
  console.log(`分類 C (待複核): ${importPlan.byImportClass.C}`);
  console.log(`分類 D (部分缺失): ${importPlan.byImportClass.D}`);
  console.log(`分類 E (校系未確認): ${importPlan.byImportClass.E}`);
  console.log(`分類 F (完全無法取得): ${importPlan.byImportClass.F}`);
  console.log(`\nSQL 文件: ${sqlPath}`);
  console.log(`計畫文件: ${planPath}`);
  console.log(`\n⚠️  重要：本階段禁止任何 Neon 寫入操作`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
