import fs from "node:fs";
import path from "node:path";

/**
 * P2: 生成 116 學年度人工下載清單。
 *
 * 由於 cac.edu.tw robots.txt 為 `User-agent: * Disallow: /`，
 * 不能自動批量下載。此腳本僅生成清單，供操作者手動下載。
 *
 * 輸出：
 *   data/processed/official/116/application/p2-download-list.json
 *   data/processed/official/116/application/p2-school-download-list.txt
 *   data/processed/official/116/application/p2-detail-download-list.txt
 *
 * 使用方式：
 *   1. 手動下載 school/ 下的 64 個 ShowSchGsd 頁面
 *   2. 執行 p2-parse-school-pages.ts 從學校頁面解析 Detail URL
 *   3. 手動下載 departments/ 下的 2,240 個 Detail HTML
 *   4. 執行 p2-import-116-local.ts 驗證並建立 metadata
 */

const RAW_ROOT = path.join(process.cwd(), "data", "raw", "official", "116", "application");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");
const SCHOOL_INDEX_PATH = path.join(RAW_ROOT, "universe", "school-index.json");

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function main() {
  ensureDir(OUT_DIR);

  // ---- 讀取 school-index.json ----
  if (!fs.existsSync(SCHOOL_INDEX_PATH)) {
    console.error(`school-index.json not found: ${SCHOOL_INDEX_PATH}`);
    process.exit(1);
  }
  const schoolIndex = JSON.parse(fs.readFileSync(SCHOOL_INDEX_PATH, "utf8"));
  const schools: Array<{ schoolCode: string; schoolName: string; schoolUrl: string }> = schoolIndex.schools;

  console.log(`Schools: ${schools.length}`);

  // ---- 生成學校下載清單（64 個 ShowSchGsd 頁面）----
  const schoolDownloadList = schools.map((s) => ({
    schoolCode: s.schoolCode,
    schoolName: s.schoolName,
    schoolUrl: s.schoolUrl,
    savePath: `data/raw/official/116/application/school/116_${s.schoolCode}.html`,
    note: "Manual download required (robots.txt Disallow: /)",
  }));

  // ---- 生成 Detail 下載清單模板（2,240 個）----
  // 注意：實際的 Detail URL 需要從學校頁面解析。此處僅生成基於 116_<code>.htm 模式的預設 URL，
  // 供操作者在解析學校頁面後核對。
  const detailDownloadList = schools.flatMap((s) => {
    // 我們不知道每個學校的確切系所代碼，這裡僅生成佔位符，實際需要從學校頁面解析
    return [];
  });

  const downloadList = {
    academicYear: 116,
    generatedAt: new Date().toISOString(),
    source: "official-cac",
    robotsPolicy: "User-agent: * Disallow: / — manual download only",
    totalSchools: schools.length,
    totalDepartmentsExpected: 2240,
    schoolDownloads: schoolDownloadList,
    detailDownloads: [],
    instructions: [
      "STEP 1: Manually download each school ShowSchGsd page to data/raw/official/116/application/school/116_<3code>.html",
      "STEP 2: Run p2-parse-school-pages.ts to extract department codes and Detail URLs from school pages",
      "STEP 3: Manually download each Detail HTML to data/raw/official/116/application/departments/116_<6code>.htm",
      "STEP 4: Run p2-import-116-local.ts to validate, compute SHA256, and create .meta.json",
      "STEP 5: Run p2-verify-116.ts for offline parsing and completeness validation",
    ],
  };

  fs.writeFileSync(
    path.join(OUT_DIR, "p2-download-list.json"),
    JSON.stringify(downloadList, null, 2),
  );

  // 學校下載清單（純文字，供操作者複製貼上）
  const schoolLines = schoolDownloadList.map(
    (d) => `${d.schoolCode}\t${d.schoolName}\t${d.schoolUrl}\t${d.savePath}`,
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "p2-school-download-list.txt"),
    schoolLines.join("\n") + "\n",
  );

  console.log(`School download list: ${schoolDownloadList.length} entries`);
  console.log(`Output: ${OUT_DIR}/p2-download-list.json`);
  console.log(`Output: ${OUT_DIR}/p2-school-download-list.txt`);
  console.log("");
  console.log("NEXT: Manually download 64 school pages, then run p2-parse-school-pages.ts");
}

main();
