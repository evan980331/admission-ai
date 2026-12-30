import fs from "node:fs";
import path from "node:path";

/**
 * P5-B: 116 Detail HTML 單分頁 CDP 功能測試
 *
 * 僅執行單頁功能驗證，不啟動 2,240 筆批次。
 * robots.txt 目前為 Disallow:/，批量自動採集須先取得官方許可。
 *
 * 流程：
 * 1. 讀取 116-detail-url-index.json 取得目標 URL
 * 2. 連線既有 CDP 127.0.0.1:9222，不啟動第二個 Chrome
 * 3. 單一分頁：navigate -> 等待頁面穩定 -> 擷取完整 HTML
 * 4. 偵測流量限制 / 錯誤頁 / 空白頁，發現立即停止
 * 5. 保存 HTML、metadata、SHA256（中斷續傳：相同 sha256 -> already_captured 跳過）
 * 6. 執行離線 parseDetailHtml 驗證
 * 7. 回報測試結果
 *
 * 使用方式：
 *   npx tsx scripts/p5b-single-page-capture.ts --department 001012 --port 9222
 */

const INDEX_PATH = path.join(
  process.cwd(),
  "data",
  "processed",
  "official",
  "116",
  "application",
  "116-detail-url-index.json",
);
const RAW_DEPT_DIR = path.join(
  process.cwd(),
  "data",
  "raw",
  "official",
  "116",
  "application",
  "departments",
);
const ACADEMIC_YEAR = 116;

interface IndexEntry {
  schoolCode: string;
  schoolName: string;
  departmentCode: string | null;
  departmentName: string | null;
  detailUrl: string | null;
  lineNumber: number;
  urlFromOriginalData: boolean;
}

interface IndexFile {
  academicYear: number;
  totalUrls: number;
  urlPattern: string;
  urls: IndexEntry[];
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function loadIndex(): IndexFile {
  if (!fs.existsSync(INDEX_PATH)) {
    console.error(`Index file not found: ${INDEX_PATH}`);
    console.error("Run the Markdown parser first to generate 116-detail-url-index.json");
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(INDEX_PATH, "utf8")) as IndexFile;
}

function findEntry(index: IndexFile, departmentCode: string): IndexEntry | null {
  for (const u of index.urls) {
    if (u.departmentCode === departmentCode) return u;
  }
  return null;
}

async function main() {
  const departmentCode = arg("--department");
  const port = Number(arg("--port") ?? "9222");

  if (!departmentCode || !/^\d{6}$/.test(departmentCode)) {
    console.error("Usage: npx tsx scripts/p5b-single-page-capture.ts --department <6-digit-code> --port 9222");
    process.exit(2);
  }

  // ---- 1. 讀取 URL 索引 ----
  const index = loadIndex();
  const entry = findEntry(index, departmentCode);
  if (!entry) {
    console.error(`Department ${departmentCode} not found in index`);
    process.exit(1);
  }
  const targetUrl = entry.detailUrl;
  if (!targetUrl) {
    console.error(`No detail URL for department ${departmentCode}`);
    process.exit(1);
  }

  console.log("=== P5-B 116 Detail HTML 單分頁 CDP 功能測試 ===");
  console.log(`Department: ${departmentCode} ${entry.departmentName ?? ""}`);
  console.log(`School: ${entry.schoolCode} ${entry.schoolName ?? ""}`);
  console.log(`Target URL: ${targetUrl}`);
  console.log(`CDP Port: ${port}`);
  console.log(`Raw Dir: ${RAW_DEPT_DIR}`);
  console.log("");

  // ---- 2. 動態 import CDP 相關模組（僅在需要時載入）----
  const { assertLoopback, defaultWsEvaluate, captureCurrentPage, listTargets } = await import(
    "../src/data/acquisition/browser/cdp"
  );
  const navMod = await import("../src/data/acquisition/browser/navigate");
  const { ensureSingleTab, navigateAndSettle, DEFAULT_RUNNER_CONFIG } = navMod;
  const capMod = await import("../src/data/acquisition/browser/capture");
  const { storeCapture } = capMod;

  interface CapturedPage {
    tabUrl: string;
    tabTitle: string;
    outerHtml: string;
  }
  const { parseDetailHtml } = await import(
    "../src/data/importers/official/application115/detail/parser"
  );
  const { isTrafficLimitedHtml, isErrorPageHtml } = await import(
    "../src/data/acquisition/browser/universe"
  );
  const { deriveSchoolCode } = await import("../src/data/acquisition/browser/identity");

  // ---- 3. 連線 CDP ----
  console.log("Connecting to CDP at 127.0.0.1:" + port + "...");
  const targets = await listTargets(port);
  const pages = targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl);
  console.log(`Found ${pages.length} page target(s)`);

  const { wsUrl, created, reusedUrl } = await ensureSingleTab(port);
  console.log(
    `Tab ${created ? "created" : "reused"}: ${reusedUrl ?? wsUrl}`,
  );

  // ---- 4. 導航至目標 URL ----
  const expectedPath = `/apply116/system/ColQry_116ApplyxForStudent_F75reOza/html/116_${departmentCode}.htm`;
  console.log(`Navigating to: ${targetUrl}`);
  console.log(`Expected path: ${expectedPath}`);

  let settled: { href: string; html: string };
  try {
    settled = await navigateAndSettle(wsUrl, targetUrl, expectedPath, {
      ...DEFAULT_RUNNER_CONFIG,
      settleStableMs: 1500,
    });
  } catch (err) {
    console.error(`NAVIGATION FAILED: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  // 驗證沒有被導向錯誤頁面
  const settledPath = new URL(settled.href).pathname;
  if (settledPath !== expectedPath) {
    console.error(`WRONG TAB: expected ${expectedPath}, got ${settledPath}`);
    process.exit(1);
  }

  // ---- 5. 偵測流量限制 / 錯誤頁 ----
  if (isTrafficLimitedHtml(settled.html)) {
    console.error("TRAFFIC_LIMITED: page shows traffic limit (流量過大/過高). STOP, no capture.");
    process.exit(1);
  }
  if (isErrorPageHtml(settled.html)) {
    console.error("ERROR_PAGE: page shows error message. STOP, no capture.");
    process.exit(1);
  }
  if (settled.html.length === 0) {
    console.error("EMPTY_PAGE: HTML length is 0. STOP, no capture.");
    process.exit(1);
  }

  console.log(`HTML captured: ${settled.html.length} bytes, href: ${settled.href}`);

  // ---- 6. 擷取完整 HTML + 建立 CapturedPage ----
  const page: CapturedPage = {
    tabUrl: settled.href,
    tabTitle: "",
    outerHtml: settled.html,
  };

  // ---- 7. 保存 HTML + metadata + SHA256（中斷續傳）----
  const schoolCode = deriveSchoolCode(departmentCode);
  if (!schoolCode || schoolCode !== entry.schoolCode) {
    console.error(`SCHOOL CODE MISMATCH: derived ${schoolCode} vs index ${entry.schoolCode}`);
    process.exit(1);
  }

  const stored = storeCapture({
    rawDir: RAW_DEPT_DIR,
    departmentCode,
    schoolCode,
    sourceUrl: settled.href,
    browserPort: port,
    page,
    academicYear: ACADEMIC_YEAR,
  });

  console.log(`Storage status: ${stored.status}`);
  console.log(`SHA256: ${stored.sha256}`);
  console.log(`File: ${path.basename(stored.filePath)}`);
  console.log(`Meta: ${path.basename(stored.metaPath)}`);

  if (stored.status === "already_captured") {
    console.log("SKIP: identical content already captured, no overwrite.");
  } else if (stored.previousSha256) {
    console.log(`Previous version archived: ${stored.previousSha256.slice(0, 12)}...`);
  }

  // ---- 8. 離線解析驗證 ----
  console.log("\nRunning offline parser validation...");
  const { record, issues } = parseDetailHtml(settled.html, {
    sourceUrl: settled.href,
    academicYear: ACADEMIC_YEAR,
  });

  const errorIssues = issues.filter((i) => i.level === "error");
  const warnIssues = issues.filter((i) => i.level === "warning");

  if (!record || errorIssues.length > 0) {
    console.error("PARSE FAILED:");
    for (const i of errorIssues) console.error(`  [error] ${i.check}: ${i.detail}`);
    process.exit(1);
  }

  console.log(`PARSE OK: departmentCode=${record.departmentCode}, schoolCode=${record.schoolCode}`);
  console.log(`  quota=${record.quota}, subjects=${record.subjectRequirements.length}, secondStage=${record.secondStageItems.length}`);

  if (warnIssues.length > 0) {
    console.log(`Warnings (${warnIssues.length}):`);
    for (const i of warnIssues) console.log(`  [warning] ${i.check}: ${i.detail}`);
  }

  // 驗證代碼一致性
  if (record.departmentCode !== departmentCode) {
    console.error(`DEPARTMENT CODE MISMATCH: parsed ${record.departmentCode} vs target ${departmentCode}`);
    process.exit(1);
  }

  // ---- 9. 測試結果回報 ----
  console.log("\n=== P5-B 測試結果 ===");
  console.log(`Department: ${departmentCode} ✅`);
  console.log(`HTML bytes: ${settled.html.length}`);
  console.log(`SHA256: ${stored.sha256}`);
  console.log(`Storage: ${stored.status}`);
  console.log(`Parse: OK`);
  console.log(`Traffic limit: none`);
  console.log(`Error page: none`);
  console.log(`\nConclusion: 單分頁 CDP 採集流程正常，可進入批次採集授權等待階段。`);
}

main().catch((err) => {
  console.error("FATAL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
