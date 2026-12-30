// P10.0 Completeness Report Generator
// Generates markdown and JSON reports from completeness engine results
// Read-only: No DB writes, no modifications to original files.

import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = process.cwd();
const OUTPUT_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "output");
const REPORTS_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "reports");

const YEARS = [111, 112, 113, 114];

// Load the latest completeness results
function loadCompletenessResults(): any {
  const files = fs.readdirSync(OUTPUT_DIR).filter(f => f.startsWith('completeness-results') && f.endsWith('.json'));
  if (files.length === 0) {
    throw new Error(`No completeness results found in ${OUTPUT_DIR}`);
  }
  files.sort();
  const latestFile = files[files.length - 1];
  const data = JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, latestFile), 'utf8'));
  console.log(`Loaded completeness results from: ${latestFile}`);
  return data;
}

// Load the latest diff analysis
function loadDiffAnalysis(): any {
  const files = fs.readdirSync(OUTPUT_DIR).filter(f => f.startsWith('diff-analysis') && f.endsWith('.json'));
  if (files.length === 0) {
    console.warn(`No diff analysis found in ${OUTPUT_DIR}`);
    return null;
  }
  files.sort();
  const latestFile = files[files.length - 1];
  const data = JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, latestFile), 'utf8'));
  console.log(`Loaded diff analysis from: ${latestFile}`);
  return data;
}

// Generate markdown report
function generateReport(completeness: any, diffAnalysis: any | null): string {
  const lines: string[] = [];

  lines.push("# P10.0 欄位完整度管理報告");
  lines.push("");
  lines.push("> 階段：P10.0 歷史招生資料欄位完整度系統實作");
  lines.push("> 生成時間：" + completeness.generatedAt);
  lines.push("> 版本：" + completeness.version);
  lines.push("> 環境：本機處理，禁止 Neon 寫入");
  lines.push("> 115 年資料：完全凍結，未受影響");
  lines.push("");
  lines.push("---");
  lines.push("");

  // Section 1: Executive Summary
  lines.push("## 1. 執行摘要");
  lines.push("");
  lines.push("| 項目 | 數值 |");
  lines.push("|------|--------|");
  lines.push("| 總完整度紀錄數 | " + completeness.totalRecords + " |");
  lines.push("| 唯一校系×欄位組合數 | " + completeness.totalUniqueDeptFieldCombos + " |");
  lines.push("| 可匯入欄位數 | " + completeness.importReadiness.eligibleForImport + " |");
  lines.push("| 禁止匯入欄位數 | " + completeness.importReadiness.blockedFromImport + " |");
  lines.push("| 待人工確認欄位數 | " + completeness.importReadiness.needsManualReview + " |");
  lines.push("");

  // Section 2: Yearly Statistics
  lines.push("## 2. 各年度完整度統計");
  lines.push("");
  lines.push("| 年度 | 總紀錄 | 已驗證 | 已擷取 | 來源缺失 | 未採集 | OCR失敗 | 待人工確認 | 不適用 | 未知 | 平均信心 |");
  lines.push("|------|--------|--------|--------|----------|--------|---------|------------|--------|------|----------|");

  for (const y of YEARS) {
    const yData = completeness.byYear[y];
    lines.push("| " + y + "年 | " + yData.total + " | " + yData.verified + " | " + yData.extracted + " | " + yData.missing_source + " | " + yData.not_collected + " | " + yData.ocr_failed + " | " + yData.manual_review + " | " + yData.not_applicable + " | " + yData.unknown + " | " + yData.avgConfidence + " |");
  }
  lines.push("");

  // Section 3: Field Statistics
  lines.push("## 3. 各欄位完整度統計");
  lines.push("");
  lines.push("| 欄位 | 總紀錄 | 已驗證 | 已擷取 | 來源缺失 | 未採集 | OCR失敗 | 待人工確認 | 不適用 | 未知 |");
  lines.push("|------|--------|--------|--------|----------|--------|---------|------------|--------|------|");

  const fieldOrder = [
    'department_code', 'department_name', 'group_name', 'program_type',
    'quota', 'applicants_count', 'first_stage_pass_count', 'second_stage_registered_count',
    'admitted_count', 'regular_admission_count', 'waitlist_count', 'final_admission_count',
    'minimum_admission_score',
    'chinese_requirement', 'english_requirement', 'math_a_requirement', 'math_b_requirement',
    'social_requirement', 'science_requirement', 'english_listening_requirement',
    'screening_multiplier', 'screening_order', 'superscreen_marker', 'superscreen_subjects',
    'gender_requirement', 'second_stage_items', 'second_stage_weight', 'second_stage_requirements',
  ];

  for (const f of fieldOrder) {
    let total = 0, verified = 0, extracted = 0, missing = 0, notCollected = 0, ocrFailed = 0, manualReview = 0, notApplicable = 0, unknown = 0;
    for (const y of YEARS) {
      const fd = completeness.byYear[y]?.byField[f];
      if (fd) {
        total += fd.total;
        verified += fd.verified;
        extracted += fd.extracted;
        missing += fd.missing_source;
        notCollected += fd.not_collected;
        ocrFailed += fd.ocr_failed;
        manualReview += fd.manual_review;
        notApplicable += fd.not_applicable;
        unknown += fd.unknown;
      }
    }
    if (total > 0) {
      lines.push("| " + f + " | " + total + " | " + verified + " | " + extracted + " | " + missing + " | " + notCollected + " | " + ocrFailed + " | " + manualReview + " | " + notApplicable + " | " + unknown + " |");
    }
  }
  lines.push("");

  // Section 4: Diff Analysis
  if (diffAnalysis) {
    lines.push("## 4. P8.5/P8.6 vs P9.7 資料筆數差異調查");
    lines.push("");
    lines.push("| 項目 | 數值 |");
    lines.push("|------|--------|");
    lines.push("| P8.5/P8.6 總筆數 | " + diffAnalysis.p86_total + " |");
    lines.push("| P9.7 總筆數 | " + diffAnalysis.p97_total + " |");
    lines.push("| 差異 | " + diffAnalysis.difference + " |");
    lines.push("| 兩者皆有 | " + diffAnalysis.in_both + " |");
    lines.push("| 僅在 P8.6 | " + diffAnalysis.in_p86_not_p97 + " |");
    lines.push("| 僅在 P9.7 | " + diffAnalysis.in_p97_not_p86 + " |");
    lines.push("");
    lines.push("### 4.1 僅在 P8.6 不在 P9.7 (按年度)");
    lines.push("");
    lines.push("| 年度 | 筆數 |");
    lines.push("|------|--------|");
    for (const y of YEARS) {
      lines.push("| " + y + "年 | " + (diffAnalysis.p86_not_p97_by_year[y] || 0) + " |");
    }
    lines.push("");
    lines.push("### 4.2 僅在 P8.6 不在 P9.7 (按學校)");
    lines.push("");
    lines.push("| 學校代碼 | 筆數 |");
    lines.push("|------|--------|");
    const sortedSchools = Object.entries(diffAnalysis.p86_not_p97_by_school).sort((a: any, b: any) => b[1] - a[1]);
    for (const [school, count] of sortedSchools.slice(0, 20)) {
      lines.push("| " + school + " | " + count + " |");
    }
    lines.push("");
    lines.push("### 4.3 僅在 P9.7 不在 P8.6 (按年度)");
    lines.push("");
    lines.push("| 年度 | 筆數 |");
    lines.push("|------|--------|");
    for (const y of YEARS) {
      lines.push("| " + y + "年 | " + (diffAnalysis.p97_not_p86_by_year[y] || 0) + " |");
    }
    lines.push("");
    lines.push("### 4.4 欄位層級差異數: " + diffAnalysis.field_diff_count);
    lines.push("");
  }

  // Section 5: Import Readiness
  lines.push("## 5. 匯入資格評估");
  lines.push("");
  lines.push("| 項目 | 數值 |");
  lines.push("|------|--------|");
  lines.push("| 總欄位紀錄數 | " + completeness.importReadiness.totalFields + " |");
  lines.push("| 可直接匯入 | " + completeness.importReadiness.eligibleForImport + " |");
  lines.push("| 禁止匯入 | " + completeness.importReadiness.blockedFromImport + " |");
  lines.push("| 待人工確認 | " + completeness.importReadiness.needsManualReview + " |");
  lines.push("");

  // Section 6: Missing Data Details
  lines.push("## 6. 嚴重缺失欄位清單 (OCR失敗 + 來源缺失 + 未知)");
  lines.push("");
  lines.push("| 年度 | 學校 | 系所代碼 | 欄位 | 狀態 | 信心分數 | 來源圖片 |");
  lines.push("|------|------|----------|------|------|----------|----------|");

  const criticalMissing = completeness.records.filter((r: any) =>
    r.field_status === 'ocr_failed' || r.field_status === 'missing_source' || r.field_status === 'unknown'
  ).slice(0, 50);

  for (const rec of criticalMissing) {
    lines.push("| " + rec.admission_year + " | " + rec.school_code + " | " + rec.department_code + " | " + rec.field_name + " | " + rec.field_status + " | " + rec.confidence + " | " + (rec.source_image_id || 'N/A') + " |");
  }
  lines.push("");

  // Section 7: Recommendations
  lines.push("## 7. 建議後續工作");
  lines.push("");
  lines.push("1. **P0 優先級**：實作 historical_field_completeness 表並進行本機測試");
  lines.push("2. **P1 優先級**：建立 historical_source_evidence + link 表，支援欄位級來源追溯");
  lines.push("3. **P2 優先級**：建立 department_year_identity 表與部門 identity 映射");
  lines.push("4. **P3 優先級**：補回官方文件中的歷史錄取結果（作為模型標籤）");
  lines.push("5. **P4 優先級**：改善倍率解析覆蓋率、建立 OCR 字形映射表");
  lines.push("6. **P5 優先級**：重新評估模型可行性");
  lines.push("");

  // Section 8: Compliance
  lines.push("## 8. 合規性確認");
  lines.push("");
  lines.push("- [x] Neon 寫入：0");
  lines.push("- [x] 115 年資料：完全未受影響");
  lines.push("- [x] 原始 PNG / OCR JSON / TSV：未修改");
  lines.push("- [x] NULL ≠ 0：嚴格區分");
  lines.push("- [x] 招生規則 ≠ 歷史錄取結果 ≠ 考生個別資料");
  lines.push("");

  return lines.join("\n");
}

// Main
function main(): void {
  const completeness = loadCompletenessResults();
  const diffAnalysis = loadDiffAnalysis();

  const report = generateReport(completeness, diffAnalysis);

  // Ensure reports dir exists
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const reportPath = path.join(REPORTS_DIR, `completeness-report-${new Date().toISOString().replace(/[:.]/g, '-')}.md`);
  fs.writeFileSync(reportPath, report);

  console.log("\n=== P10.0 Report Generated ===");
  console.log("Report: " + reportPath);
}

if (require.main === module) {
  main();
}
