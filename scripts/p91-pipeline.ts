/**
 * P9.1-P9.6 最終補全管線 (v4 - 最終版)
 * 產生所有交付檔案：品質矩陣、Neon 匯入計畫、SQL、部門識別分析、缺漏分析
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import XLSX from "xlsx";

const EXTRACTED_DIR = path.join(process.cwd(), "data", "research", "p89-dataset");
const OUT_DIR = path.join(process.cwd(), "data", "research", "p91-pipeline-v4");

const YEARS = [111, 112, 113, 114];

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function findLatestDataset(): string | null {
  if (!fs.existsSync(EXTRACTED_DIR)) return null;
  const files = fs
    .readdirSync(EXTRACTED_DIR)
    .filter((f) => f.startsWith("historical_dataset-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(EXTRACTED_DIR, files[files.length - 1]);
}

/**
 * Load mapping data for department identity resolution
 */
function loadMapping(): Map<string, any> {
  const mappingFile = path.join(process.cwd(), "data", "research", "p80", "cross-year-mapping-p80.json");
  const mapping = readJson(mappingFile);
  const lookup = new Map<string, any>();
  if (mapping?.identities) {
    for (const ident of mapping.identities) {
      const key = `${ident.schoolCode}|${ident.departmentCode}`;
      lookup.set(key, ident);
    }
  }
  return lookup;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Load latest updated admissions from v3 output (has screening rules + second-stage)
  const V3_DIR = path.join(process.cwd(), "data", "research", "p91-pipeline-v3");
  let admissions: any[] = [];
  let v3AdmissionsPath: string | null = null;

  if (fs.existsSync(V3_DIR)) {
    const v3Files = fs
      .readdirSync(V3_DIR)
      .filter((f) => f.startsWith("updated-admissions-") && f.endsWith(".json"))
      .sort();
    if (v3Files.length > 0) {
      v3AdmissionsPath = path.join(V3_DIR, v3Files[v3Files.length - 1]);
    }
  }

  if (v3AdmissionsPath) {
    const v3Data = readJson(v3AdmissionsPath);
    if (v3Data) {
      admissions = v3Data;
      console.log(`Loaded v3 updated admissions: ${admissions.length} records from ${v3AdmissionsPath}`);
    }
  }

  if (admissions.length === 0) {
    const datasetPath = findLatestDataset();
    if (!datasetPath) {
      console.error("找不到資料集");
      process.exit(1);
    }
    const dataset = readJson(datasetPath);
    if (!dataset) {
      console.error("無法讀取資料集");
      process.exit(1);
    }
    admissions = dataset.tables.historical_admissions;
  }

  // Load mapping
  const mappingLookup = loadMapping();

  // ============================================
  // P9.4: Resolve unresolved departments
  // ============================================
  let resolvedCount = 0;
  const unresolvedDetails: any[] = [];

  for (const a of admissions) {
    if (a.importClass !== "E") continue;
    const key = `${a.schoolCode}|${a.departmentCode}`;
    const mapInfo = mappingLookup.get(key);
    if (mapInfo) {
      a.departmentName = mapInfo.departmentName || a.departmentName;
      a.importClass = "C";
      a.verificationStatus = "partially_verified";
      a.importClassReason = "mapping_resolved_p9";
      resolvedCount++;
    } else {
      // Try to find similar code in same school
      const schoolCode = a.schoolCode;
      const similar: any[] = [];
      for (const [mk, mv] of mappingLookup) {
        if (mk.startsWith(schoolCode + "|")) {
          // Check if codes are similar (last 3 digits close)
          const mapCode = mv.departmentCode;
          const targetCode = a.departmentCode;
          if (mapCode && targetCode) {
            const mapSuffix = parseInt(mapCode.substring(3));
            const targetSuffix = parseInt(targetCode.substring(3));
            if (mapSuffix && targetSuffix && Math.abs(mapSuffix - targetSuffix) <= 50) {
              similar.push({ code: mapCode, name: mv.departmentName, diff: Math.abs(mapSuffix - targetSuffix) });
            }
          }
        }
      }
      similar.sort((a, b) => a.diff - b.diff);
      unresolvedDetails.push({
        year: a.academicYear,
        schoolCode: a.schoolCode,
        departmentCode: a.departmentCode,
        departmentName: a.departmentName,
        similarCodes: similar.slice(0, 5),
        resolution: "unresolved",
        reason: "代碼不在 cross-year mapping 中，無官方文件可交叉確認",
      });
    }
  }

  // ============================================
  // Re-count after resolution
  // ============================================
  const classA = admissions.filter((a) => a.importClass === "A");
  const classB = admissions.filter((a) => a.importClass === "B");
  const classC = admissions.filter((a) => a.importClass === "C");
  const classE = admissions.filter((a) => a.importClass === "E");
  const missingQuota = admissions.filter((a) => a.enrollmentQuota == null);
  const withScreeningRules = admissions.filter(
    (a) => a.screeningRules && a.screeningRules.length > 0
  );
  const withSecondStage = admissions.filter(
    (a) => a.secondStageItems && a.secondStageItems.length > 0
  );

  // ============================================
  // P9.5: Quality matrix per year
  // ============================================
  const yearStats: Record<string, any> = {};
  for (const y of YEARS) {
    const yAdmissions = admissions.filter((a) => a.academicYear === y);
    yearStats[String(y)] = {
      totalRecords: yAdmissions.length,
      withSchoolName: yAdmissions.filter((a) => a.schoolName != null).length,
      schoolNameRate: ((yAdmissions.filter((a) => a.schoolName != null).length / yAdmissions.length) * 100).toFixed(1),
      withDeptName: yAdmissions.filter((a) => a.departmentName != null).length,
      deptNameRate: ((yAdmissions.filter((a) => a.departmentName != null).length / yAdmissions.length) * 100).toFixed(1),
      withQuota: yAdmissions.filter((a) => a.enrollmentQuota != null).length,
      quotaRate: ((yAdmissions.filter((a) => a.enrollmentQuota != null).length / yAdmissions.length) * 100).toFixed(1),
      withScreeningRules: yAdmissions.filter((a) => a.screeningRules && a.screeningRules.length > 0).length,
      screeningRuleRate: ((yAdmissions.filter((a) => a.screeningRules && a.screeningRules.length > 0).length / yAdmissions.length) * 100).toFixed(1),
      withSecondStage: yAdmissions.filter((a) => a.secondStageItems && a.secondStageItems.length > 0).length,
      secondStageRate: ((yAdmissions.filter((a) => a.secondStageItems && a.secondStageItems.length > 0).length / yAdmissions.length) * 100).toFixed(1),
      importClassA: yAdmissions.filter((a) => a.importClass === "A").length,
      importClassB: yAdmissions.filter((a) => a.importClass === "B").length,
      importClassC: yAdmissions.filter((a) => a.importClass === "C").length,
      importClassE: yAdmissions.filter((a) => a.importClass === "E").length,
      verifiedGT: yAdmissions.filter((a) => a.verifiedAgainstGroundTruth).length,
      gtRate: ((yAdmissions.filter((a) => a.verifiedAgainstGroundTruth).length / yAdmissions.length) * 100).toFixed(1),
    };
  }

  // ============================================
  // P9.5: Data credibility classification
  // ============================================
  const credibilityCounts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0 };
  for (const a of admissions) {
    credibilityCounts[a.importClass as keyof typeof credibilityCounts]++;
  }

  // ============================================
  // P9.6: Neon import plan
  // ============================================
  const readyCandidates = [...classA, ...classB];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  const importPlan = {
    generatedAt: new Date().toISOString(),
    version: "p9.6-import-plan-v1",
    researchOnly: true,
    database: {
      project: "blue-union-44034956",
      branch: "br-misty-tree-b4ymvfil",
      database: "neondb",
      access: "read_only",
      note: "零 Neon 寫入，所有 SQL 僅供審查",
    },
    totals: {
      allRecords: admissions.length,
      importReady: readyCandidates.length,
      classA: classA.length,
      classB: classB.length,
      classC: classC.length,
      classE: classE.length,
    },
    byYear: yearStats,
    credibilityDistribution: credibilityCounts,
    unresolvedDepartments: unresolvedDetails,
    missingQuotaCount: missingQuota.length,
    missingQuotaDetails: missingQuota.map((a) => ({
      year: a.academicYear,
      schoolCode: a.schoolCode,
      departmentCode: a.departmentCode,
      departmentName: a.departmentName,
      schoolName: a.schoolName,
    })),
    screeningRuleCount: withScreeningRules.length,
    secondStageCount: withSecondStage.length,
  };

  // ============================================
  // Build SQL (read-only)
  // ============================================
  const sqlLines: string[] = [
    "-- ============================================================================",
    "-- Neon 匯入 SQL（僅供審查，禁止執行）",
    "-- 生成時間：" + new Date().toISOString(),
    "-- 資料庫：blue-union-44034956 / br-misty-tree-b4ymvfil / neondb",
    "-- 115年資料全面凍結，不修改",
    "-- 零 Neon 寫入，所有 SQL 僅供審查",
    "-- ============================================================================",
    "",
  ];

  // Data sources
  sqlLines.push("-- 1. 資料來源（data_sources）");
  const uniqueSources = new Map<string, any>();
  for (const a of readyCandidates) {
    uniqueSources.set(a.sourceId, {
      sourceName: "CAC Tesseract TSV",
      sourceType: "third_party",
      sourceUrl: a.sourceUrl,
      parserVersion: "p9.1-pipeline-v4",
      dataVersion: "1.0.0",
    });
  }
  for (const [, s] of uniqueSources) {
    sqlLines.push(
      `INSERT INTO data_sources (source_name, source_type, source_url, license_note, retrieved_at, parser_version, data_version) VALUES ('${s.sourceName.replace(/'/g, "''")}', '${s.sourceType}', ${s.sourceUrl ? "'" + s.sourceUrl.replace(/'/g, "''") + "'" : "NULL"}, 'research_only', NOW(), '${s.parserVersion}', '${s.dataVersion}') ON CONFLICT (source_name, data_version) DO NOTHING;`
    );
  }
  sqlLines.push("");

  // Schools
  sqlLines.push("-- 2. 學校（schools）");
  const uniqueSchools = new Map<string, any>();
  for (const a of readyCandidates) {
    if (!uniqueSchools.has(a.schoolCode))
      uniqueSchools.set(a.schoolCode, { school_code: a.schoolCode, name: a.schoolName });
  }
  for (const [, s] of uniqueSchools) {
    sqlLines.push(
      `INSERT INTO schools (school_code, name, short_name, school_type, location) VALUES ('${s.school_code}', ${s.name ? "'" + s.name.replace(/'/g, "''") + "'" : "NULL"}, ${s.name ? "'" + s.name.replace(/'/g, "''") + "'" : "NULL"}, NULL, NULL) ON CONFLICT (school_code) DO NOTHING;`
    );
  }
  sqlLines.push("");

  // Departments
  sqlLines.push("-- 3. 系所（departments）");
  for (const a of readyCandidates) {
    sqlLines.push(
      `INSERT INTO departments (school_id, department_code, name, group_name, is_active) VALUES ((SELECT id FROM schools WHERE school_code = '${a.schoolCode}'), '${a.departmentCode}', ${a.departmentName ? "'" + a.departmentName.replace(/'/g, "''") + "'" : "NULL"}, NULL, TRUE) ON CONFLICT (school_id, department_code) DO NOTHING;`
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

  // Rollback SQL
  const rollbackLines: string[] = [
    "-- ============================================================================",
    "-- Neon 回滾 SQL（僅供審查，禁止執行）",
    "-- 生成時間：" + new Date().toISOString(),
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

  // ============================================
  // Write all outputs
  // ============================================
  fs.writeFileSync(
    path.join(OUT_DIR, `quality-matrix-${stamp}.json`),
    JSON.stringify(yearStats, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, `import-plan-${stamp}.json`),
    JSON.stringify(importPlan, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, `unresolved-departments-${stamp}.json`),
    JSON.stringify(unresolvedDetails, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, `missing-quota-${stamp}.json`),
    JSON.stringify(missingQuota, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, `updated-admissions-${stamp}.json`),
    JSON.stringify(admissions, null, 2)
  );
  fs.writeFileSync(path.join(OUT_DIR, `neon_import-${stamp}.sql`), sqlLines.join("\n"));
  fs.writeFileSync(
    path.join(OUT_DIR, `neon_rollback-${stamp}.sql`),
    rollbackLines.join("\n")
  );

  console.log(`\n=== P9.1-P9.6 Pipeline v4 Complete ===\n`);
  console.log(`Total records: ${admissions.length}`);
  console.log(`Import ready (A+B): ${readyCandidates.length}`);
  console.log(`Class A: ${classA.length}, B: ${classB.length}, C: ${classC.length}, E: ${classE.length}`);
  console.log(`Quota filled: ${admissions.filter((a) => a.enrollmentQuota != null).length}, missing: ${missingQuota.length}`);
  console.log(`Screening rules: ${withScreeningRules.length}, Second-stage: ${withSecondStage.length}`);
  console.log(`Unresolved resolved: ${resolvedCount}, remaining: ${unresolvedDetails.length}`);
  console.log(`Credibility:`, JSON.stringify(credibilityCounts));
  console.log(`\nYearly quality matrix:`);
  for (const [y, s] of Object.entries(yearStats)) {
    console.log(
      `  ${y}年: 總計=${s.totalRecords}, 學校名=${s.schoolNameRate}%, 系名=${s.deptNameRate}%, 名額=${s.quotaRate}%, 規則=${s.screeningRuleRate}%, 二階=${s.secondStageRate}%, GT=${s.gtRate}%, A=${s.importClassA}, B=${s.importClassB}, C=${s.importClassC}, E=${s.importClassE}`
    );
  }
  console.log(`\nOutput: ${OUT_DIR}`);
}

main();
