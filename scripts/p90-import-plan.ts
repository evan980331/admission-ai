/**
 * P9.0 Neon Import Plan (Read-Only)
 *
 * Generates the import candidate dataset and difference report for Neon
 * database ingestion. NO DATABASE WRITES are performed.
 *
 * Outputs:
 * 1. neon_import_candidates.json - All records ready for import review
 * 2. neon_import_diff.json - Difference report vs existing database
 * 3. neon_import.sql - INSERT statements (for review only, not executed)
 * 4. neon_rollback.sql - Rollback statements (for review only)
 * 5. neon_import_authorization.md - Authorization checklist
 */

import fs from "node:fs";
import path from "node:path";

const DATASET_DIR = path.join(process.cwd(), "data", "research", "p89-dataset");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p90-import-plan");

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

function sqlEscape(s: string | null): string {
  if (s == null) return "NULL";
  return `'${String(s).replace(/'/g, "''")}'`;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const datasetPath = findLatestDataset();
  if (!datasetPath) {
    console.error("找不到標準化資料集");
    process.exit(1);
  }

  const dataset = readJson(datasetPath);
  if (!dataset) {
    console.error("無法讀取資料集");
    process.exit(1);
  }

  const { summary, tables } = dataset;
  const admissions: any[] = tables.historical_admissions;
  const screeningRules: any[] = tables.historical_screening_rules;
  const secondStageItems: any[] = tables.historical_second_stage_items;
  const deptIdentity: any[] = tables.historical_department_identity;
  const sourceEvidence: any[] = tables.historical_source_evidence;
  const dataQuality: any[] = tables.historical_data_quality;
  const conflicts: any[] = tables.historical_conflicts;

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  // === Import candidates by class ===
  const classA = admissions.filter((a) => a.importClass === "A");
  const classB = admissions.filter((a) => a.importClass === "B");
  const classC = admissions.filter((a) => a.importClass === "C");
  const classD = admissions.filter((a) => a.importClass === "D");
  const classE = admissions.filter((a) => a.importClass === "E");
  const classF = admissions.filter((a) => a.importClass === "F");

  const importCandidates = {
    generatedAt: new Date().toISOString(),
    version: "p90-import-candidates-v1",
    researchOnly: true,
    totals: {
      allRecords: admissions.length,
      importReady: classA.length + classB.length,
      classA: classA.length,
      classB: classB.length,
      classC: classC.length,
      classD: classD.length,
      classE: classE.length,
      classF: classF.length,
    },
    byYear: summary.admissions.byYear,
    candidates: admissions.map((a) => ({
      recordId: a.recordId,
      academicYear: a.academicYear,
      schoolCode: a.schoolCode,
      schoolName: a.schoolName,
      departmentCode: a.departmentCode,
      departmentName: a.departmentName,
      enrollmentQuota: a.enrollmentQuota,
      admissionChannel: a.admissionChannel,
      sourceId: a.sourceId,
      sourceType: a.sourceType,
      verificationStatus: a.verificationStatus,
      importClass: a.importClass,
      importClassReason: a.importClassReason,
      verifiedAgainstGroundTruth: a.verifiedAgainstGroundTruth,
      missingFields: a.missingFields,
      pendingManual: a.pendingManual,
      researchOnly: a.researchOnly,
      neonTable: "department_admissions",
      neonColumns: [
        "year", "school_code", "department_code", "enrollment_quota",
        "admission_channel", "source_id", "source_type",
      ],
    })),
  };

  // === Difference report (simulated - no DB access) ===
  // Since Neon is not accessible, we use known counts from P8.4/P8.5 reports
  const existingDbCounts = {
    "111": 0,
    "112": 0,
    "113": 0,
    "114": 1, // TEST record only
    "115": 2207, // Frozen, not to be modified
  };

  const newCountsByYear: Record<string, number> = {};
  for (const a of admissions) {
    const y = String(a.academicYear);
    newCountsByYear[y] = (newCountsByYear[y] || 0) + 1;
  }

  const importDiff = {
    generatedAt: new Date().toISOString(),
    version: "p90-import-diff-v1",
    database: {
      project: "blue-union-44034956",
      branch: "br-misty-tree-b4ymvfil",
      database: "neondb",
      access: "read_only",
    },
    existingDatabase: {
      department_admissions: existingDbCounts,
      screening_subject_rules: {
        "111": 0, "112": 0, "113": 0, "114": 0, "115": 5965,
      },
      second_stage_items: {
        "111": 0, "112": 0, "113": 0, "114": 0, "115": 4178,
      },
      schools: 67, // 64 official + 3 TEST
      departments: 2211, // 2206 official + 5 TEST
      data_sources: 5, // 4 official + 1 TEST
    },
    proposedChanges: {
      department_admissions: {
        existing111_114: existingDbCounts["111"] + existingDbCounts["112"] + existingDbCounts["113"] + existingDbCounts["114"],
        newCandidates: admissions.length,
        importReady: classA.length + classB.length,
        classA: classA.length,
        classB: classB.length,
        classC: classC.length,
        classD: classD.length,
        classE: classE.length,
        classF: classF.length,
        updates: 0, // No updates - all new records
        deletes: 0,
        conflicts: conflicts.length,
      },
      screening_subject_rules: {
        existing: 0,
        newCandidates: screeningRules.length,
        unresolved: screeningRules.filter((r) => r.status === "unknown").length,
      },
      second_stage_items: {
        existing: 0,
        newCandidates: secondStageItems.length,
        unresolved: secondStageItems.length, // All unresolved
      },
    },
    yearComparison: Object.entries(newCountsByYear).map(([y, count]) => ({
      year: parseInt(y),
      existing: existingDbCounts[y as keyof typeof existingDbCounts] ?? 0,
      newCandidates: count,
      netChange: count - (existingDbCounts[y as keyof typeof existingDbCounts] ?? 0),
    })),
    importantNotes: [
      "115年資料全面凍結，不修改",
      "114年現有1筆TEST記錄，不受影響",
      "所有新記錄均為INSERT，無UPDATE/DELETE",
      "分類A（官方驗證）6筆可優先匯入",
      "分類B（第三方完整）2,386筆需使用者授權後匯入",
      "分類E（未確認身分）20筆不可匯入，需人工審查",
      "所有寫入需使用ON CONFLICT DO NOTHING保證冪等",
    ],
  };

  // === Import SQL (for review only) ===
  const readyCandidates = [...classA, ...classB];
  const sqlLines: string[] = [
    "-- ============================================================================",
    "-- Neon 匯入 SQL（僅供審查，禁止執行）",
    "-- ============================================================================",
    "-- 生成時間：" + new Date().toISOString(),
    "-- 資料庫：blue-union-44034956 / br-misty-tree-b4ymvfil / neondb",
    "-- 操作：僅產生 SQL，不執行任何寫入",
    "-- 115年資料全面凍結，不修改",
    "-- ============================================================================",
    "",
  ];

  // Data sources first
  sqlLines.push("-- 1. 資料來源（data_sources）");
  const uniqueSources = new Map<string, any>();
  for (const s of sourceEvidence) {
    uniqueSources.set(s.sourceId, s);
  }
  for (const [, s] of uniqueSources) {
    sqlLines.push(
      `INSERT INTO data_sources (source_name, source_type, source_url, license_note, retrieved_at, parser_version, data_version) VALUES ('${s.sourceName.replace(/'/g, "''")}', '${s.sourceType}', ${sqlEscape(s.sourceUrl)}, 'research_only', NOW(), '${s.parserVersion}', '${s.dataVersion}') ON CONFLICT (source_name, data_version) DO NOTHING;`
    );
  }
  sqlLines.push("");

  // Schools
  sqlLines.push("-- 2. 學校（schools）");
  const uniqueSchools = new Map<string, any>();
  for (const a of admissions) {
    if (!uniqueSchools.has(a.schoolCode)) {
      uniqueSchools.set(a.schoolCode, { school_code: a.schoolCode, name: a.schoolName });
    }
  }
  for (const [, s] of uniqueSchools) {
    sqlLines.push(
      `INSERT INTO schools (school_code, name, short_name, school_type, location) VALUES ('${s.school_code}', ${sqlEscape(s.name)}, ${sqlEscape(s.name)}, NULL, NULL) ON CONFLICT (school_code) DO NOTHING;`
    );
  }
  sqlLines.push("");

  // Departments
  sqlLines.push("-- 3. 系所（departments）");
  const uniqueDepts = new Map<string, any>();
  for (const d of deptIdentity) {
    uniqueDepts.set(d.stableId, d);
  }
  for (const [, d] of uniqueDepts) {
    sqlLines.push(
      `INSERT INTO departments (school_id, department_code, name, group_name, is_active) VALUES ((SELECT id FROM schools WHERE school_code = '${d.schoolCode}'), '${d.departmentCode}', ${sqlEscape(d.departmentName)}, NULL, TRUE) ON CONFLICT (school_id, department_code) DO NOTHING;`
    );
  }
  sqlLines.push("");

  // Admission programs
  sqlLines.push("-- 4. 招生管道（admission_programs）");
  const years = [...new Set(admissions.map((a) => a.academicYear))].sort();
  for (const y of years) {
    sqlLines.push(
      `INSERT INTO admission_programs (year, program_type, name, description) VALUES (${y}, 'application', '大學個人申請', NULL) ON CONFLICT (year, program_type) DO NOTHING;`
    );
  }
  sqlLines.push("");

  // Department admissions
  sqlLines.push("-- 5. 歷史招生資料（department_admissions）");
  for (const a of readyCandidates) {
    sqlLines.push(
      `INSERT INTO department_admissions (year, department_id, program_id, quota, admission_channel, source_id) VALUES (${a.academicYear}, (SELECT id FROM departments WHERE school_code = '${a.schoolCode}' AND department_code = '${a.departmentCode}'), (SELECT id FROM admission_programs WHERE year = ${a.academicYear} AND program_type = 'application'), ${a.enrollmentQuota ?? "NULL"}, '${a.admissionChannel}', '${a.sourceId}') ON CONFLICT (year, department_id, program_id) DO NOTHING;`
    );
  }
  sqlLines.push("");
  sqlLines.push("-- ============================================================================");
  sqlLines.push("-- 結束");
  sqlLines.push("-- ============================================================================");

  const sqlPath = path.join(OUT_DIR, `neon_import-${stamp}.sql`);
  fs.writeFileSync(sqlPath, sqlLines.join("\n"));

  // Rollback SQL
  const rollbackLines: string[] = [
    "-- ============================================================================",
    "-- Neon 回滾 SQL（僅供審查，禁止執行）",
    "-- ============================================================================",
    "-- 生成時間：" + new Date().toISOString(),
    "-- 用於回滾上述匯入操作",
    "-- ============================================================================",
    "",
  ];

  for (const a of readyCandidates) {
    rollbackLines.push(
      `DELETE FROM department_admissions WHERE year = ${a.academicYear} AND department_id = (SELECT id FROM departments WHERE school_code = '${a.schoolCode}' AND department_code = '${a.departmentCode}') AND program_id = (SELECT id FROM admission_programs WHERE year = ${a.academicYear} AND program_type = 'application') AND source_id = '${a.sourceId}';`
    );
  }
  rollbackLines.push("");
  rollbackLines.push("-- ============================================================================");
  rollbackLines.push("-- 結束");
  rollbackLines.push("-- ============================================================================");

  const rollbackPath = path.join(OUT_DIR, `neon_rollback-${stamp}.sql`);
  fs.writeFileSync(rollbackPath, rollbackLines.join("\n"));

  // Authorization plan
  const authPlan = {
    generatedAt: new Date().toISOString(),
    version: "p90-authorization-v1",
    database: {
      project: "blue-union-44034956",
      branch: "br-misty-tree-b4ymvfil",
      database: "neondb",
    },
    authorizationRequired: [
      {
        item: "Neon寫入權限",
        description: "需要DATABASE_URL寫入權限才能執行INSERT操作",
        currentStatus: "唯讀，無寫入權限",
        requiredFor: "所有分類A和B記錄的匯入",
      },
      {
        item: "分類B資料使用者授權",
        description: "2,386筆第三方資料需使用者確認可納入正式資料表",
        currentStatus: "待使用者授權",
        requiredFor: "分類B記錄匯入",
      },
      {
        item: "Migration執行授權",
        description: "若需新增欄位以支援來源追溯，需migration授權",
        currentStatus: "未執行任何migration",
        requiredFor: "schema變更（如需要）",
      },
    ],
    itemsNotRequiringAuthorization: [
      "本機資料集建立（已完成）",
      "SQL語句產生（已完成，僅供審查）",
      "差異報告建立（已完成）",
    ],
    nextSteps: [
      "1. 使用者審查匯入候選資料",
      "2. 授權Neon寫入權限",
      "3. 使用者確認分類B資料可匯入",
      "4. 執行INSERT SQL（由使用者執行）",
      "5. 執行匯入後驗證",
    ],
  };

  // Write all output files
  const candidatesPath = path.join(OUT_DIR, `neon_import_candidates-${stamp}.json`);
  const diffPath = path.join(OUT_DIR, `neon_import_diff-${stamp}.json`);
  const authPath = path.join(OUT_DIR, `neon_import_authorization-${stamp}.json`);

  fs.writeFileSync(candidatesPath, JSON.stringify(importCandidates, null, 2));
  fs.writeFileSync(diffPath, JSON.stringify(importDiff, null, 2));
  fs.writeFileSync(authPath, JSON.stringify(authPlan, null, 2));

  console.log(`\n=== P9.0 Neon Import Plan Complete ===\n`);
  console.log(`Total records: ${admissions.length}`);
  console.log(`Import ready (A+B): ${classA.length + classB.length}`);
  console.log(`Class A (verified): ${classA.length}`);
  console.log(`Class B (third-party): ${classB.length}`);
  console.log(`Class C (mapped): ${classC.length}`);
  console.log(`Class E (unresolved): ${classE.length}`);
  console.log(`Conflicts: ${conflicts.length}`);
  console.log(`\nOutput files:`);
  console.log(`  Candidates: ${candidatesPath}`);
  console.log(`  Diff report: ${diffPath}`);
  console.log(`  Auth plan: ${authPath}`);
  console.log(`  Import SQL: ${sqlPath}`);
  console.log(`  Rollback SQL: ${rollbackPath}`);
  console.log(`\n⚠️  零Neon寫入，所有SQL僅供審查`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
