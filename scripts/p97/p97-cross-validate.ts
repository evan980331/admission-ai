// P9.7 Step 6: Cross-validation with P9.1 official documents + Quality Matrix
// Compares photo-parsed data with P9.1 NCHU XLSX data
// Generates quality matrix for all 4 years
// Read-only: No DB writes.

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const P91_V3_DIR = path.join(ROOT, "data", "research", "p91-pipeline-v3");
const PARSER_RESULTS = path.join(ROOT, "data", "research", "p97-photo-forensics", "output", "parsed-improved-results.json");
const OUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "reports");

const YEARS = [111, 112, 113, 114];

function readJson<T>(filePath: string): T | null {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8")) as T; } catch { return null; }
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Load parser results
  const parserData = readJson(PARSER_RESULTS);
  if (!parserData) {
    console.error("Parser results not found");
    process.exit(1);
  }

  // Load P9.1 screening rules (NCHU only)
  const screeningFiles = fs.readdirSync(P91_V3_DIR).filter((f) => f.startsWith("screening-rules-") && f.endsWith(".json"));
  const p91Screening: any[] = [];
  for (const f of screeningFiles) {
    const data = readJson(path.join(P91_V3_DIR, f));
    if (data) p91Screening.push(...data);
  }

  // Load P9.1 quotas
  const quotaFiles = fs.readdirSync(P91_V3_DIR).filter((f) => f.startsWith("quotas-") && f.endsWith(".json"));
  const p91Quotas: any[] = [];
  for (const f of quotaFiles) {
    const data = readJson(path.join(P91_V3_DIR, f));
    if (data) p91Quotas.push(...data);
  }

  console.log(`P9.1 screening: ${p91Screening.length} records, quotas: ${p91Quotas.length} records`);

  // Build P9.1 lookup by (year, deptName)
  const p91ByYearName = new Map<string, any[]>();
  for (const r of p91Screening) {
    if (r.academicYear != null) {
      const key = `${r.academicYear}|${r.departmentName}`;
      if (!p91ByYearName.has(key)) p91ByYearName.set(key, []);
      p91ByYearName.get(key)!.push(r);
    }
  }

  // Build P9.1 quota lookup by (year, deptName)
  const p91QuotaByYearName = new Map<string, any[]>();
  for (const r of p91Quotas) {
    if (r.academicYear != null) {
      const key = `${r.academicYear}|${r.departmentName}`;
      if (!p91QuotaByYearName.has(key)) p91QuotaByYearName.set(key, []);
      p91QuotaByYearName.get(key)!.push(r);
    }
  }

  // Cross-validate: match parser results (by code) with P9.1 (by name)
  // We need department code -> name mapping. Use parser's own dept_name.
  const crossValidation: any[] = [];
  let matchedCount = 0;
  let consistentCount = 0;

  for (const rec of parserData.results) {
    const { admission_year, school_code, dept_code, dept_name, quota, check_standards, multipliers, s1, eq } = rec;

    // Only cross-validate NCHU (school 005) since P9.1 only has NCHU data
    if (school_code !== "005") continue;

    const p91Key = `${admission_year}|${dept_name}`;
    const p91Matches = p91ByYearName.get(p91Key);
    const p91QuotaMatches = p91QuotaByYearName.get(p91Key);

    let p91Eq: string | null = null;
    let p91Quota: number | null = null;
    let hasP91 = false;

    if (p91Matches && p91Matches.length > 0) {
      hasP91 = true;
      p91Eq = p91Matches[0].excessScreening ?? null;
      matchedCount++;
    }

    if (p91QuotaMatches && p91QuotaMatches.length > 0) {
      // Extract quota from rawRow or data
      const qMatch = p91QuotaMatches[0];
      if (qMatch.rawRow && Array.isArray(qMatch.rawRow) && qMatch.rawRow[1] != null) {
        p91Quota = typeof qMatch.rawRow[1] === "number" ? qMatch.rawRow[1] : parseInt(qMatch.rawRow[1], 10);
      }
    }

    // Check consistency
    let consistent: boolean | null = null;
    if (hasP91) {
      consistent = true;
      if (quota != null && p91Quota != null && quota !== p91Quota) consistent = false;
      if (eq != null && p91Eq != null && eq !== p91Eq) consistent = false;
      if (consistent) consistentCount++;
    }

    crossValidation.push({
      admission_year,
      school_code,
      dept_code,
      dept_name,
      photo_quota: quota,
      photo_check: check_standards,
      photo_mult: multipliers,
      photo_s1: s1,
      photo_eq: eq,
      p91_eq: p91Eq,
      p91_quota: p91Quota,
      has_p91_data: hasP91,
      consistent,
    });
  }

  // Write cross-validation
  const cvSummary = {
    generatedAt: new Date().toISOString(),
    version: "p97-cross-validation-v1",
    p91ScreeningRecords: p91Screening.length,
    p91QuotaRecords: p91Quotas.length,
    nchuRecordsCrossValidated: crossValidation.length,
    matchedCount,
    consistentCount,
    results: crossValidation,
  };
  fs.writeFileSync(path.join(OUT_DIR, "source-cross-validation.json"), JSON.stringify(cvSummary, null, 2));

  // Build quality matrix
  const qualityMatrix: any[] = [];
  const fieldDefinitions = [
    { id: "photo_count", label: "照片可辨識校系數", type: "count" },
    { id: "check_standards", label: "檢定標準", type: "field" },
    { id: "multipliers", label: "倍率", type: "field" },
    { id: "quota", label: "招生名額", type: "field" },
    { id: "s1", label: "超篩順序/科目", type: "field" },
    { id: "eq", label: "超篩順序(記號)", type: "field" },
    { id: "gender", label: "性別要求", type: "field" },
  ];

  for (const year of YEARS) {
    const ys = parserData.results.filter((r) => r.admission_year === year);
    const row: any = { 年度: year };
    for (const fd of fieldDefinitions) {
      switch (fd.id) {
        case "photo_count":
          row[fd.label] = ys.length;
          break;
        case "check_standards":
          row[fd.label] = ys.filter((r) => r.check_standards.some((c) => c != null)).length;
          break;
        case "multipliers":
          row[fd.label] = ys.filter((r) => r.multipliers.some((m) => m != null)).length;
          break;
        case "quota":
          row[fd.label] = ys.filter((r) => r.quota != null).length;
          break;
        case "s1":
          row[fd.label] = ys.filter((r) => r.s1).length;
          break;
        case "eq":
          row[fd.label] = ys.filter((r) => r.eq).length;
          break;
        case "gender":
          row[fd.label] = ys.filter((r) => r.gender).length;
          break;
      }
    }
    qualityMatrix.push(row);
  }

  // Total row
  const totalRow: any = { 年度: "合計" };
  for (const fd of fieldDefinitions) {
    if (fd.id === "photo_count") {
      totalRow[fd.label] = parserData.results.length;
    } else {
      totalRow[fd.label] = qualityMatrix.reduce((sum, r) => sum + (r[fd.label] || 0), 0);
    }
  }
  qualityMatrix.push(totalRow);

  fs.writeFileSync(path.join(OUT_DIR, "quality-matrix.json"), JSON.stringify(qualityMatrix, null, 2));

  // Build markdown quality matrix report
  const mdLines: string[] = [];
  mdLines.push("# P9.7 歷史資料品質矩陣 (Quality Matrix)");
  mdLines.push("");
  mdLines.push(`生成時間：${new Date().toISOString()}`);
  mdLines.push("");
  mdLines.push("## 各年度欄位完整度");
  mdLines.push("");
  mdLines.push("| 欄位 | 111 | 112 | 113 | 114 | 合計 |");
  mdLines.push("|------|-----|-----|-----|-----|------|");

  const fieldLabels = fieldDefinitions.map((f) => f.label);
  for (const fl of fieldLabels) {
    const vals = qualityMatrix.map((r) => r[fl] ?? 0);
    mdLines.push(`| ${fl} | ${vals[0]} | ${vals[1]} | ${vals[2]} | ${vals[3]} | ${vals[4]} |`);
  }

  mdLines.push("");
  mdLines.push("## 狀態說明");
  mdLines.push("");
  mdLines.push("- 已辨識：從照片 OCR 文字中辨識出該欄位");
  mdLines.push("- 已標準化：已將 OCR 文字標準化為結構化欄位值");
  mdLines.push("- 已映射：已將系所代碼映射到正式系所名稱");
  mdLines.push("- 已官方驗證：已與 P9.1 官方文件交叉驗證一致");
  mdLines.push("- 待人工核對：需要人工確認正確性");
  mdLines.push("- 原始來源未提供：原始照片中不包含該欄位");
  mdLines.push("- OCR 失敗：OCR 未辨識出該欄位文字");
  mdLines.push("- 解析失敗：OCR 文字存在但解析器未能提取");
  mdLines.push("- 無法對應：系所代碼無法映射到正式名稱");
  mdLines.push("");
  mdLines.push("## 跨驗證結果 (P9.1 官方文件 vs 照片解析)");
  mdLines.push("");
  mdLines.push(`- NCHU 紀錄交叉驗證: ${matchedCount} 筆`);
  mdLines.push(`- 一致: ${consistentCount} 筆`);
  mdLines.push(`- P9.1 僅涵蓋 NCHU (學校代碼 005)，其他學校無官方文件可交叉驗證`);
  mdLines.push("");
  mdLines.push("## 注意");
  mdLines.push("- 照片解析結果基於 OCR 文字，準確度受 OCR 品質影響");
  mdLines.push("- 檢定標準、倍率等欄位在 OCR 中常出現全形半形或字形損傷");
  mdLines.push("- 所有結果均需人工核對後才能正式使用");

  fs.writeFileSync(path.join(OUT_DIR, "quality-matrix-report.md"), mdLines.join("\n"));

  console.log(`\n=== P9.7 Cross-Validation + Quality Matrix Complete ===`);
  console.log(`Cross-validated NCHU records: ${crossValidation.length}`);
  console.log(`Matched with P9.1: ${matchedCount}`);
  console.log(`Consistent: ${consistentCount}`);
  console.log(`Output: source-cross-validation.json`);
  console.log(`Output: quality-matrix.json`);
  console.log(`Output: quality-matrix-report.md`);
}

main();
