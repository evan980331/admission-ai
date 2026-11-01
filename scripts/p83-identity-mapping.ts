/**
 * P8.3-C: 跨年度系所識別改善工具
 *
 * 利用現有 TSV 原始資料中的 school_name 欄位，嘗試為 111-113 年的
 * 部門補齊名稱資訊。雖然 dep_name 為 NULL，但 raw.school_name 有值，
 * 可以用來建立學校層級的對應關係。
 *
 * 不修改現有身分映射，僅產生建議清單供人工審查。
 *
 * 唯讀，不寫 DB。
 */

import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "docs", "handoff");
const REPORT_JSON = path.join(OUT_DIR, "p83-identity-mapping.json");
const REPORT_MD = path.join(OUT_DIR, "p83-identity-mapping.md");

const SOURCE_DIR = path.join(ROOT, "data", "research", "p5r", "acquired");
const EXISTING_MAPPING = path.join(ROOT, "data", "research", "p80", "cross-year-mapping-p80.json");

interface RawRecord {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  schoolName: string | null;
  raw: Record<string, string>;
}

interface IdentitySuggestion {
  year: number;
  schoolCode: string;
  departmentCode: string;
  suggestedSchoolName: string | null;
  suggestedDepartmentName: string | null;
  confidence: "high" | "medium" | "low";
  basis: string[];
}

function loadRecords(year: number): RawRecord[] {
  const dirMap: Record<number, string> = {
    111: "cac-111-sieve-results",
    112: "cac-112-sieve-results",
    113: "cac-113-sieve-results",
    114: "university-tw-114-results",
  };
  const dir = path.join(SOURCE_DIR, dirMap[year]!);
  const recordsPath = path.join(dir, "records.json");

  if (!fs.existsSync(recordsPath)) return [];

  const data = JSON.parse(fs.readFileSync(recordsPath, "utf8"));
  const records: RawRecord[] = [];
  for (const r of (data.candidates ?? [])) {
    records.push({
      year,
      schoolCode: r.depKey.slice(0, 3),
      departmentCode: r.depKey,
      departmentName: r.depName,
      schoolName: r.raw?.school_name?.trim() || null,
      raw: r.raw ?? {},
    });
  }
  return records;
}

function buildIdentitySuggestions(): IdentitySuggestion[] {
  const suggestions: IdentitySuggestion[] = [];

  // Build school name map from 114 (has complete data)
  const schoolNameMap: Map<string, string> = new Map();
  const deptNameMap: Map<string, string> = new Map(); // schoolCode+departmentCode -> name

  const records114 = loadRecords(114);
  for (const r of records114) {
    if (r.schoolName) schoolNameMap.set(r.schoolCode, r.schoolName);
    if (r.departmentName) deptNameMap.set(`${r.schoolCode}|${r.departmentCode}`, r.departmentName);
  }

  // Process 111-113
  for (const year of [111, 112, 113]) {
    const records = loadRecords(year);
    const seen = new Set<string>();

    for (const r of records) {
      const key = `${r.schoolCode}|${r.departmentCode}`;
      if (seen.has(key)) continue;
      seen.add(key);

      let suggestedSchoolName: string | null = r.schoolName || schoolNameMap.get(r.schoolCode) || null;
      let suggestedDeptName: string | null = r.departmentName || deptNameMap.get(key) || null;
      let suggestedDepartmentName: string | null = suggestedDeptName;

      let confidence: "high" | "medium" | "low";
      const basis: string[] = [];

      if (r.schoolName && r.departmentName) {
        confidence = "high";
        basis.push("raw_data_has_both_names");
      } else if (r.schoolName && schoolNameMap.get(r.schoolCode) === r.schoolName) {
        confidence = "high";
        basis.push("school_name_matches_114");
      } else if (r.schoolName) {
        confidence = "medium";
        basis.push("raw_school_name_only");
      } else if (schoolNameMap.get(r.schoolCode)) {
        confidence = "medium";
        basis.push("school_name_from_114");
      } else {
        confidence = "low";
        basis.push("no_name_available");
      }

      if (suggestedDeptName && deptNameMap.get(key) === suggestedDeptName) {
        basis.push("department_name_matches_114");
        if (confidence === "low") confidence = "medium";
      }

      suggestions.push({
        year,
        schoolCode: r.schoolCode,
        departmentCode: r.departmentCode,
        suggestedSchoolName,
        suggestedDepartmentName: suggestedDeptName,
        confidence,
        basis,
      });
    }
  }

  return suggestions;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("=== P8.3-C 跨年度系所識別改善 ===");

  const suggestions = buildIdentitySuggestions();

  // Count by confidence
  const high = suggestions.filter((s) => s.confidence === "high").length;
  const medium = suggestions.filter((s) => s.confidence === "medium").length;
  const low = suggestions.filter((s) => s.confidence === "low").length;

  console.log(`總建議數: ${suggestions.length}`);
  console.log(`高信心: ${high}`);
  console.log(`中信心: ${medium}`);
  console.log(`低信心: ${low}`);

  // By year
  for (const year of [111, 112, 113]) {
    const yr = suggestions.filter((s) => s.year === year);
    const yrHigh = yr.filter((s) => s.confidence === "high").length;
    const yrMedium = yr.filter((s) => s.confidence === "medium").length;
    const yrLow = yr.filter((s) => s.confidence === "low").length;
    console.log(`  年${year}: 總=${yr.length}, 高=${yrHigh}, 中=${yrMedium}, 低=${yrLow}`);
  }

  // Write JSON
  const report = {
    generatedAt: new Date().toISOString(),
    reportVersion: "p83-identity-mapping-v1.0.0",
    totalSuggestions: suggestions.length,
    confidenceSummary: { high, medium, low },
    suggestions,
  };
  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

  // Write Markdown
  const lines: string[] = [];
  lines.push("# P8.3-C 跨年度系所識別改善報告");
  lines.push("");
  lines.push(`生成時間: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## 摘要");
  lines.push("");
  lines.push("| 項目 | 數量 |");
  lines.push("|------|------|");
  lines.push(`| 總建議數 | ${suggestions.length} |`);
  lines.push(`| 高信心 | ${high} |`);
  lines.push(`| 中信心 | ${medium} |`);
  lines.push(`| 低信心 | ${low} |`);
  lines.push("");
  lines.push("## 各年度詳情");
  lines.push("");
  lines.push("| 年度 | 總建議 | 高信心 | 中信心 | 低信心 |");
  lines.push("|------|--------|--------|--------|--------|");
  for (const year of [111, 112, 113]) {
    const yr = suggestions.filter((s) => s.year === year);
    lines.push(`| ${year} | ${yr.length} | ${yr.filter((s) => s.confidence === "high").length} | ${yr.filter((s) => s.confidence === "medium").length} | ${yr.filter((s) => s.confidence === "low").length} |`);
  }
  lines.push("");
  lines.push("## 信心等級定義");
  lines.push("");
  lines.push("- **high**: 原始資料即有完整名稱，或與 114 年官方資料完全一致");
  lines.push("- **medium**: 僅有原始學校名稱，或與 114 年學校名稱一致但系所名稱需推斷");
  lines.push("- **low**: 無名稱資訊，僅有學校代碼和系所代碼");
  lines.push("");
  lines.push("## 高信心建議 (前 20 筆)");
  lines.push("");
  lines.push("| 年度 | 學校 | 系所代碼 | 建議學校名稱 | 建議系所名稱 | 依據 |");
  lines.push("|------|------|--------|------------|------------|------|");
  const highSuggestions = suggestions.filter((s) => s.confidence === "high").slice(0, 20);
  for (const s of highSuggestions) {
    lines.push(`| ${s.year} | ${s.schoolCode} | ${s.departmentCode} | ${s.suggestedSchoolName ?? "NULL"} | ${s.suggestedDepartmentName ?? "NULL"} | ${s.basis.join("; ")} |`);
  }
  lines.push("");
  lines.push("## 重要註記");
  lines.push("- 這些建議僅供人工審查參考，不自動寫入資料庫");
  lines.push("- 系所名稱來自第三方 TSV 原始資料，未經官方驗證");
  lines.push("- 111-113 年原始 TSV 的 dep_name 欄位為空，名稱推斷僅基於 school_name 欄位");
  lines.push("- 跨年度系所識別不得只依名稱相似度合併系所");

  fs.writeFileSync(REPORT_MD, lines.join("\n"));

  console.log(`\n報告: ${REPORT_JSON}`);
  console.log(`報告: ${REPORT_MD}`);
}

main();
