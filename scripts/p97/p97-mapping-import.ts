// P9.7 Step 7: Department mapping, unresolved records, import plan
// Maps parsed department codes to official names using mapping database
// Read-only: No DB writes.

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PARSER_RESULTS = path.join(ROOT, "data", "research", "p97-photo-forensics", "output", "parsed-improved-results.json");
const MAPPING_FILE = path.join(ROOT, "data", "research", "p80", "cross-year-mapping-p80.json");
const OUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports");

const YEARS = [111, 112, 113, 114];

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const parserData = readJson(PARSER_RESULTS);
  if (!parserData) {
    console.error("Parser results not found");
    process.exit(1);
  }

  // Load mapping database
  const mapping = readJson(MAPPING_FILE);
  const mappingLookup = new Map<string, any>();
  if (mapping?.identities) {
    for (const ident of mapping.identities) {
      const key = `${ident.schoolCode}|${ident.departmentCode}`;
      mappingLookup.set(key, ident);
    }
  }

  // Map each parser result
  const mappedResults: any[] = [];
  const unresolved: any[] = [];
  const mappingStats: Record<string, { total: number; mapped: number; unresolved: number }> = {};

  for (const rec of parserData.results) {
    const { admission_year, school_code, dept_code } = rec;
    const mapKey = `${school_code}|${dept_code}`;
    const mapInfo = mappingLookup.get(mapKey);

    const yKey = String(admission_year);
    if (!mappingStats[yKey]) mappingStats[yKey] = { total: 0, mapped: 0, unresolved: 0 };
    mappingStats[yKey].total++;

    let mappingStatus = "unresolved";
    let mappedName: string | null = null;
    let mappingBasis: string[] = [];

    if (mapInfo) {
      mappingStatus = mapInfo.mappingStatus || "mapped";
      mappedName = mapInfo.departmentName || null;
      mappingBasis = mapInfo.mappingBasis || [];
      mappingStats[yKey].mapped++;
    } else {
      mappingStats[yKey].unresolved++;
      unresolved.push({
        admission_year,
        school_code,
        dept_code,
        dept_name: rec.dept_name,
        quota: rec.quota,
        image_id: rec.image_id,
        row_y: rec.row_y,
        reason: "代碼不在 mapping 資料庫中",
        source_image: rec.source_file,
      });
    }

    mappedResults.push({
      ...rec,
      mapped_department_name: mappedName,
      mapping_status: mappingStatus,
      mapping_basis: mappingBasis,
      has_mapping: !!mapInfo,
    });
  }

  // Write department mapping
  const mappingSummary = {
    generatedAt: new Date().toISOString(),
    version: "p97-department-mapping-v1",
    totalRecords: mappedResults.length,
    mappingStats,
    results: mappedResults,
  };
  fs.writeFileSync(path.join(OUT_DIR, "department-mapping.json"), JSON.stringify(mappingSummary, null, 2));

  // Write unresolved records
  const unresolvedSummary = {
    generatedAt: new Date().toISOString(),
    version: "p97-unresolved-records-v1",
    totalUnresolved: unresolved.length,
    byYear: YEARS.reduce((acc, y) => {
      acc[String(y)] = unresolved.filter((r) => r.admission_year === y).length;
      return acc;
    }, {} as Record<string, number>),
    records: unresolved,
  };
  fs.writeFileSync(path.join(OUT_DIR, "unresolved-records.json"), JSON.stringify(unresolvedSummary, null, 2));

  // Build import plan (Neon SQL candidates - read only, no execution)
  const importCandidates = mappedResults.filter((r) => r.has_mapping && r.mapping_status !== "unresolved");
  const importPlan = {
    generatedAt: new Date().toISOString(),
    version: "p97-import-plan-v1",
    note: "零 Neon 寫入，僅產生本機 SQL 候選，禁止執行",
    totalCandidates: importCandidates.length,
    candidatesByYear: YEARS.reduce((acc, y) => {
      acc[String(y)] = importCandidates.filter((r) => r.admission_year === y).length;
      return acc;
    }, {} as Record<string, number>),
    candidates: importCandidates.map((r) => ({
      admission_year: r.admission_year,
      school_code: r.school_code,
      department_code: r.dept_code,
      department_name: r.mapped_department_name,
      quota: r.quota,
      check_standards: r.check_standards,
      multipliers: r.multipliers,
      s1: r.s1,
      eq: r.eq,
      confidence: r.confidence,
      source_image: r.image_id,
      source_hash: r.source_file,
      extraction_method: r.extraction_method,
    })),
  };
  fs.writeFileSync(path.join(OUT_DIR, "import-plan.json"), JSON.stringify(importPlan, null, 2));

  // Generate import SQL (read-only)
  const sqlLines: string[] = [];
  sqlLines.push("-- P9.7 歷史招生資料匯入計畫 (唯讀，禁止執行)");
  sql_lines_push(sqlLines, "-- 生成時間：" + new Date().toISOString());
  sqlLines.push("-- 115 年資料完全未受影響");
  sqlLines.push("");
  sqlLines.push("-- 部門映射與歷史招生規則候選");
  sqlLines.push("");

  for (const c of importPlan.candidates) {
    const yr = c.admission_year;
    const sc = c.school_code;
    const dc = c.department_code;
    const dn = c.department_name ? `'${c.department_name.replace(/'/g, "''")}'` : "NULL";
    const q = c.quota != null ? c.quota : "NULL";
    sqlLines.push(
      `-- ${yr}年 ${sc}/${dc} ${c.department_name ?? "(unmapped)"} (confidence: ${c.confidence}%)`
    );
  }
  sqlLines.push("");
  sqlLines.push("-- 禁止執行：此 SQL 僅供審查，Neon 寫入維持 0");

  fs.writeFileSync(path.join(OUT_DIR, "import-plan.sql"), sqlLines.join("\n"));

  console.log(`\n=== P9.7 Mapping + Import Plan Complete ===`);
  console.log(`Total mapped records: ${mappedResults.length}`);
  console.log(`Unresolved: ${unresolved.length}`);
  console.log(`Import candidates: ${importCandidates.length}`);
  for (const [y, stats] of Object.entries(mappingStats)) {
    console.log(`  ${y}年: total=${stats.total}, mapped=${stats.mapped}, unresolved=${stats.unresolved}`);
  }
  console.log(`Output: department-mapping.json`);
  console.log(`Output: unresolved-records.json`);
  console.log(`Output: import-plan.json`);
  console.log(`Output: import-plan.sql`);
}

function sql_lines_push(arr: string[], line: string) {
  arr.push(line);
}

main();
