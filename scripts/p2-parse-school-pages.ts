import fs from "node:fs";
import path from "node:path";

/**
 * P2: 從 116 學年度學校 ShowSchGsd 頁面解析 Detail URL 和校系代碼。
 *
 * 離線讀取 data/raw/official/116/application/school/116_<3code>.html，
 * 解析出每個校系的 Detail 連結（116_<6code>.htm 模式）。
 *
 * 輸出：
 *   data/processed/official/116/application/p2-department-index.json
 *   data/processed/official/116/application/p2-detail-download-list.txt
 *
 * 使用方式：
 *   1. 先手動下載 64 個學校頁面到 data/raw/official/116/application/school/
 *   2. 執行本腳本解析 Detail URL
 *   3. 手動下載 2,240 個 Detail HTML 到 data/raw/official/116/application/departments/
 *   4. 執行 p2-import-116-local.ts 驗證並建立 metadata
 */

const RAW_ROOT = path.join(process.cwd(), "data", "raw", "official", "116", "application");
const SCHOOL_DIR = path.join(RAW_ROOT, "school");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");

// Detail URL pattern observed on official 116 pages: 116_<6-digit-code>.htm
const DETAIL_LINK_RE = /href\s*=\s*["']([^"']*116_(\d{6})\.htm[^"']*)["']/gi;

interface SchoolPageResult {
  schoolCode: string;
  schoolName: string | null;
  departments: Array<{ departmentCode: string; detailUrl: string; anchorText: string }>;
  issues: string[];
}

function parseSchoolHtml(html: string, schoolCode: string): SchoolPageResult {
  const departments: SchoolPageResult["departments"] = [];
  const issues: string[] = [];
  const seen = new Set<string>();

  // Detect error/block pages
  if (/流量過大|請稍後再試|錯誤訊息|Forbidden|403|404/i.test(html.slice(0, 2000))) {
    issues.push("Page appears to be error/block page (traffic limit or forbidden)");
    return { schoolCode, schoolName: null, departments: [], issues };
  }

  let match: RegExpExecArray | null;
  while ((match = DETAIL_LINK_RE.exec(html)) !== null) {
    const href = match[1];
    const deptCode = match[2];
    if (seen.has(deptCode)) {
      issues.push(`Duplicate department_code ${deptCode} in school ${schoolCode}`);
      continue;
    }
    seen.add(deptCode);
    departments.push({
      departmentCode: deptCode,
      detailUrl: href,
      anchorText: "", // Would need DOM parsing for text; URL is sufficient for download
    });
  }

  if (departments.length === 0) {
    issues.push("No detail links found in school page");
  }

  return { schoolCode, schoolName: null, departments, issues };
}

function main() {
  if (!fs.existsSync(SCHOOL_DIR)) {
    console.error(`School directory not found: ${SCHOOL_DIR}`);
    console.error("Please manually download 64 school pages first (see p2-school-download-list.txt)");
    process.exit(1);
  }

  const files = fs.readdirSync(SCHOOL_DIR).filter((f) => f.endsWith(".html") || f.endsWith(".htm"));
  if (files.length === 0) {
    console.error(`No school HTML files found in ${SCHOOL_DIR}`);
    console.error("Please manually download 64 school pages first");
    process.exit(1);
  }

  const results: SchoolPageResult[] = [];
  let totalDepts = 0;

  for (const f of files.sort()) {
    const m = f.match(/116_(\d{3})\.html?$/i);
    if (!m) continue;
    const schoolCode = m[1];
    const filePath = path.join(SCHOOL_DIR, f);
    const html = fs.readFileSync(filePath, "utf8");
    const result = parseSchoolHtml(html, schoolCode);
    results.push(result);
    totalDepts += result.departments.length;
    console.log(`School ${schoolCode}: ${result.departments.length} departments${result.issues.length > 0 ? ` (issues: ${result.issues.join("; ")})` : ""}`);
  }

  const allDepartments = results.flatMap((r) => r.departments.map((d) => ({
    schoolCode: r.schoolCode,
    departmentCode: d.departmentCode,
    detailUrl: d.detailUrl,
  })));

  // Build download list for Detail pages
  const downloadListLines = allDepartments.map(
    (d) => `${d.departmentCode}\t${d.schoolCode}\t${d.detailUrl}\tdata/raw/official/116/application/departments/116_${d.departmentCode}.htm`
  );

  const index = {
    academicYear: 116,
    source: "official-cac",
    generatedAt: new Date().toISOString(),
    totalSchools: results.length,
    totalDepartments: allDepartments.length,
    expectedDepartments: 2240,
    schools: results.map((r) => ({
      schoolCode: r.schoolCode,
      departmentCount: r.departments.length,
      issues: r.issues,
    })),
    departments: allDepartments,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "p2-department-index.json"), JSON.stringify(index, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, "p2-detail-download-list.txt"), downloadListLines.join("\n") + "\n");

  console.log("");
  console.log(`=== Summary ===`);
  console.log(`Schools parsed: ${results.length}`);
  console.log(`Total departments: ${allDepartments.length}`);
  console.log(`Expected: 2240`);
  console.log(`Missing: ${2240 - allDepartments.length}`);
  console.log(`Output: ${OUT_DIR}/p2-department-index.json`);
  console.log(`Output: ${OUT_DIR}/p2-detail-download-list.txt`);
  console.log("");
  console.log("NEXT: Manually download Detail HTML files, then run p2-import-116-local.ts");
}

main();
