/**
 * P5-C: 116 學年度 Detail HTML 分階段 CDP 採集
 *
 * 使用既有 Chrome CDP 單分頁架構，依 116-detail-url-index.json 採集 Detail HTML。
 * 不重新開發 HTTP crawler，不將整份 URL 清單交給 LLM。
 *
 * 階段：
 *   第一階段：10 筆試採集
 *   第二階段：50 筆驗證（累計）
 *   第三階段：逐步擴大
 *
 * 執行方式：
 *   npx tsx scripts/p5c-collect-116-detail.ts [--phase 1|2|3] [--limit N] [--resume]
 *
 * 環境變數 / 參數：
 *   --index   URL index 路徑（預設 data/raw/official/116/application/116-detail-url-index.json）
 *   --output  原始 HTML 目錄（預設 data/raw/official/116/application/departments）
 *   --port    CDP port（預設 9222）
 *   --delay   間隔毫秒數（預設 5000）
 */

import { listTargets, captureCurrentPage, navigateTab, getBrowserVersion } from "../src/data/acquisition/browser/cdp";
import { storeCapture } from "../src/data/acquisition/browser/capture";
import {
  isTrafficLimitedHtml,
  isErrorPageHtml,
} from "../src/data/acquisition/browser/universe";
import { parseDetailHtml } from "../src/data/importers/official/application115/detail/parser";
import { deriveSchoolCode } from "../src/data/acquisition/browser/identity";
import { DETAIL_PARSER_VERSION } from "../src/data/importers/official/application115/detail/types";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const URL_INDEX_DEFAULT =
  "data/raw/official/116/application/116-detail-url-index.json";
const RAW_DIR_DEFAULT = "data/raw/official/116/application/departments";
const PORT_DEFAULT = 9222;
const DELAY_DEFAULT = 5000; // ms
const ACADEMIC_YEAR = 116;

interface UrlIndexEntry {
  schoolCode: string;
  departmentCode: string;
  url: string;
  status: string;
  error?: string;
  capturedAt?: string;
  sha256?: string;
  htmlBytes?: number;
  parseOk?: boolean;
  parseErrors?: string[];
}

interface UrlIndex {
  academicYear: number;
  entries: UrlIndexEntry[];
  totalExpected?: number;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function loadUrlIndex(p: string): UrlIndex {
  if (!fs.existsSync(p)) {
    throw new Error(`URL index not found: ${p}`);
  }
  return JSON.parse(fs.readFileSync(p, "utf8")) as UrlIndex;
}

function saveUrlIndex(p: string, index: UrlIndex): void {
  fs.writeFileSync(p, JSON.stringify(index, null, 2));
}

function alreadyCaptured(rawDir: string, departmentCode: string): { status: string; sha256: string } | null {
  const filePath = path.join(rawDir, `${ACADEMIC_YEAR}_${departmentCode}.htm`);
  const metaPath = `${filePath}.meta.json`;
  if (!fs.existsSync(filePath) || !fs.existsSync(metaPath)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as { sha256?: string; status?: string };
    const existing = fs.readFileSync(filePath, "utf8");
    const existingSha = sha256Hex(existing);
    if (meta.sha256 === existingSha) {
      return { status: meta.status ?? "already_captured", sha256: existingSha };
    }
  } catch {
    /* fall through — treat as not captured */
  }
  return null;
}

function recordFailure(
  rawDir: string,
  departmentCode: string,
  schoolCode: string,
  sourceUrl: string,
  error: string,
  html: string,
): void {
  const failDir = path.join(rawDir, "..", "failed");
  fs.mkdirSync(failDir, { recursive: true });
  const sha = sha256Hex(html);
  const failPath = path.join(failDir, `${ACADEMIC_YEAR}_${departmentCode}.htm`);
  fs.writeFileSync(failPath, html);
  const failMeta = {
    academicYear: ACADEMIC_YEAR,
    departmentCode,
    schoolCode,
    sourceUrl,
    sha256: sha,
    bytes: Buffer.byteLength(html, "utf8"),
    capturedAt: new Date().toISOString(),
    acquisitionMethod: "browser_cdp",
    parserVersion: DETAIL_PARSER_VERSION,
    status: "capture_failed",
    error,
  };
  fs.writeFileSync(`${failPath}.meta.json`, JSON.stringify(failMeta, null, 2));
}

function printSummary(
  phase: number,
  success: number,
  failed: number,
  trafficLimited: number,
  parseSuccess: number,
  parseFailed: number,
  skipped: number,
  results: Array<{ departmentCode: string; status: string; error?: string }>,
): void {
  console.log("");
  console.log(`=== P5-C Phase ${phase} Summary ===`);
  console.log(`Processed: ${results.length}`);
  console.log(`Success (captured+parsed): ${success}`);
  console.log(`  Parse OK: ${parseSuccess}`);
  console.log(`  Parse failed (raw kept): ${parseFailed}`);
  console.log(`Failed: ${failed}`);
  console.log(`  Traffic limited: ${trafficLimited}`);
  console.log(`Skipped (already captured): ${skipped}`);
  console.log("");
  for (const r of results) {
    if (r.status !== "captured" && r.status !== "already_captured") {
      console.log(`  ${r.status}: ${r.departmentCode} ${r.error ?? ""}`);
    }
  }
}

async function main() {
  const phaseRaw = arg("--phase");
  const phase = phaseRaw ? Number(phaseRaw) : 1;
  if (![1, 2, 3].includes(phase)) {
    console.error(`--phase must be 1, 2, or 3, got ${JSON.stringify(phaseRaw)}`);
    process.exit(2);
  }

  const limitRaw = arg("--limit");
  const limit = limitRaw ? Number(limitRaw) : undefined;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    console.error(`--limit must be a positive integer, got ${JSON.stringify(limitRaw)}`);
    process.exit(2);
  }

  const resume = process.argv.includes("--resume");

  const urlIndexPath = arg("--index") ?? URL_INDEX_DEFAULT;
  const rawDir = arg("--output") ?? RAW_DIR_DEFAULT;
  const portRaw = arg("--port") ?? String(PORT_DEFAULT);
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`--port must be 1-65535, got ${JSON.stringify(portRaw)}`);
    process.exit(2);
  }
  const delayRaw = arg("--delay") ?? String(DELAY_DEFAULT);
  const delayMs = Number(delayRaw);
  if (!Number.isInteger(delayMs) || delayMs < 1000) {
    console.error(`--delay must be >= 1000ms, got ${JSON.stringify(delayRaw)}`);
    process.exit(2);
  }

  fs.mkdirSync(rawDir, { recursive: true });

  // --- Load URL index ---
  const index = loadUrlIndex(urlIndexPath);
  console.log(`P5-C Phase ${phase}: 116 Detail HTML CDP Collection`);
  console.log(`URL index: ${urlIndexPath}`);
  console.log(`Raw dir: ${rawDir}`);
  console.log(`CDP port: ${port}`);
  console.log(`Delay: ${delayMs}ms`);
  console.log(`Resume: ${resume}`);
  console.log(`Limit: ${limit ?? "(none)"}`);
  console.log(`Total entries in index: ${index.entries.length}`);

  // --- Verify CDP connectivity ---
  let browserVersion: string | null = null;
  try {
    browserVersion = await getBrowserVersion(port);
  } catch {
    browserVersion = null;
  }
  if (!browserVersion) {
    console.error(`CDP_UNREACHABLE: Cannot connect to Chrome at 127.0.0.1:${port}/json/version`);
    console.error("Start Chrome with remote debugging: --remote-debugging-port=9222");
    process.exit(1);
  }
  console.log(`CDP connected: Chrome ${browserVersion}`);

  // --- List tabs and select the first detail tab ---
  const targets = await listTargets(port);
  const pages = targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl);
  console.log(`Open tabs: ${pages.length}`);

  // Find a CAC 116 detail tab to use as our single working tab
  const detailTabs = pages.filter((p) => {
    try {
      const u = new URL(p.url);
      return u.hostname.toLowerCase() === "www.cac.edu.tw" && /116_\d{6}\.htm/.test(u.pathname);
    } catch {
      return false;
    }
  });

  if (detailTabs.length === 0) {
    console.error("NO_CAC_116_DETAIL_TAB: No open CAC 116 detail tab found.");
    console.error("Open one official 116 detail page (116_XXXXXX.htm) in the debug Chrome first.");
    process.exit(1);
  }

  const workingTab = detailTabs[0];
  console.log(`Working tab: ${workingTab.url}`);
  console.log(`WebSocket: ${workingTab.webSocketDebuggerUrl}`);

  // --- Filter entries to process ---
  const pending = index.entries.filter((e) => e.status === "pending");
  console.log(`Pending entries: ${pending.length}`);

  // Determine how many to process in this phase
  let toProcess: UrlIndexEntry[];
  if (phase === 1) {
    // Phase 1: first 10 entries (different schools/departments)
    toProcess = pending.slice(0, 10);
  } else if (phase === 2) {
    // Phase 2: continue from where phase 1 left off, up to 50 total
    const alreadyDone = index.entries.filter(
      (e) => e.status === "captured" || e.status === "already_captured",
    ).length;
    const remaining = 50 - alreadyDone;
    if (remaining <= 0) {
      console.log(`Phase 2: Already have ${alreadyDone} captured entries (>= 50 target). Nothing to do.`);
      process.exit(0);
    }
    toProcess = pending.slice(0, remaining);
  } else {
    // Phase 3: all remaining
    toProcess = pending;
  }

  if (limit !== undefined) {
    toProcess = toProcess.slice(0, limit);
  }

  console.log(`To process in this run: ${toProcess.length}`);

  if (toProcess.length === 0) {
    console.log("No entries to process.");
    process.exit(0);
  }

  // --- Process each entry ---
  const results: Array<{ departmentCode: string; status: string; error?: string }> = [];
  let success = 0;
  let failed = 0;
  let trafficLimited = 0;
  let parseSuccess = 0;
  let parseFailed = 0;
  let skipped = 0;

  for (const entry of toProcess) {
    const { departmentCode, schoolCode, url } = entry;

    // Resume check: skip if already captured
    if (resume) {
      const existing = alreadyCaptured(rawDir, departmentCode);
      if (existing) {
        entry.status = existing.status;
        entry.sha256 = existing.sha256;
        entry.capturedAt = new Date().toISOString();
        skipped++;
        results.push({ departmentCode, status: existing.status });
        console.log(`[SKIP] ${departmentCode} already captured (sha=${existing.sha256.slice(0, 12)})`);
        continue;
      }
    }

    const seq = results.length + skipped + 1;
    console.log(`[${seq}/${toProcess.length}] Navigating to ${departmentCode}: ${url}`);

    // Navigate to the URL
    try {
      await navigateTab(workingTab.webSocketDebuggerUrl, url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  NAVIGATE_FAILED: ${msg}`);
      entry.status = "navigate_failed";
      entry.error = msg;
      failed++;
      results.push({ departmentCode, status: "navigate_failed", error: msg });
      saveUrlIndex(urlIndexPath, index);
      await sleep(delayMs);
      continue;
    }

    // Wait for page to load
    await sleep(2000);

    // Capture the page
    let captured: { tabUrl: string; tabTitle: string; outerHtml: string };
    try {
      captured = await captureCurrentPage(workingTab.webSocketDebuggerUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  CAPTURE_FAILED: ${msg}`);
      entry.status = "capture_failed";
      entry.error = msg;
      failed++;
      results.push({ departmentCode, status: "capture_failed", error: msg });
      saveUrlIndex(urlIndexPath, index);
      await sleep(delayMs);
      continue;
    }

    const { tabUrl, outerHtml } = captured;

    // Verify we're still on the expected page
    try {
      const u = new URL(tabUrl || url);
      const m = u.pathname.match(/(\d{3})_(\d{6})\.htm$/i);
      if (!m || m[2] !== departmentCode) {
        console.error(`  URL_MISMATCH: expected ${departmentCode}, got ${tabUrl.slice(0, 120)}`);
        entry.status = "url_mismatch";
        entry.error = `Expected ${departmentCode}, navigated to ${tabUrl}`;
        failed++;
        results.push({ departmentCode, status: "url_mismatch", error: entry.error });
        saveUrlIndex(urlIndexPath, index);
        await sleep(delayMs);
        continue;
      }
    } catch {
      /* tabUrl may be empty, continue with sourceUrl check */
    }

    // Check for traffic limit — STOP CONDITION
    if (isTrafficLimitedHtml(outerHtml)) {
      console.error(`  TRAFFIC_LIMITED: Page shows traffic limit; stopping collection`);
      entry.status = "traffic_limited";
      entry.error = "CAC traffic limit page";
      trafficLimited++;
      failed++;
      results.push({ departmentCode, status: "traffic_limited", error: "CAC traffic limit" });
      saveUrlIndex(urlIndexPath, index);
      console.error("STOP_CONDITION: Traffic limit detected. Halting collection.");
      printSummary(phase, success, failed, trafficLimited, parseSuccess, parseFailed, skipped, results);
      process.exit(1);
    }

    // Check for error page
    if (isErrorPageHtml(outerHtml)) {
      console.error(`  ERROR_PAGE: Page shows error content`);
      entry.status = "error_page";
      entry.error = "CAC error page (traffic limit, not found, or system error)";
      recordFailure(rawDir, departmentCode, schoolCode, url, entry.error, outerHtml);
      failed++;
      results.push({ departmentCode, status: "error_page", error: entry.error });
      saveUrlIndex(urlIndexPath, index);
      await sleep(delayMs);
      continue;
    }

    // Check for empty HTML
    if (outerHtml.length === 0) {
      console.error(`  EMPTY_HTML: No content`);
      entry.status = "empty_html";
      entry.error = "Empty HTML content";
      recordFailure(rawDir, departmentCode, schoolCode, url, entry.error, outerHtml);
      failed++;
      results.push({ departmentCode, status: "empty_html", error: entry.error });
      saveUrlIndex(urlIndexPath, index);
      await sleep(delayMs);
      continue;
    }

    // Store the capture (HTML + meta + SHA256 with versioning)
    let stored: { status: string; filePath: string; metaPath: string; sha256: string; previousSha256: string | null };
    try {
      stored = storeCapture({
        rawDir,
        departmentCode,
        schoolCode: deriveSchoolCode(departmentCode) ?? schoolCode,
        sourceUrl: tabUrl || url,
        browserPort: port,
        page: captured,
        academicYear: ACADEMIC_YEAR,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  STORE_FAILED: ${msg}`);
      entry.status = "store_failed";
      entry.error = msg;
      failed++;
      results.push({ departmentCode, status: "store_failed", error: msg });
      saveUrlIndex(urlIndexPath, index);
      await sleep(delayMs);
      continue;
    }

    entry.status = stored.status;
    entry.sha256 = stored.sha256;
    entry.htmlBytes = Buffer.byteLength(outerHtml, "utf8");
    entry.capturedAt = new Date().toISOString();

    // Parse the HTML to verify
    const parsed = parseDetailHtml(outerHtml, {
      sourceUrl: tabUrl || url,
      academicYear: ACADEMIC_YEAR,
      dataVersion: `p5c-phase${phase}`,
    });

    const parseErrors = parsed.issues.filter((i) => i.level === "error");
    if (!parsed.record || parseErrors.length > 0) {
      console.error(`  PARSE_FAILED: ${parseErrors.map((i) => `${i.check}: ${i.detail}`).join("; ")}`);
      entry.parseOk = false;
      entry.parseErrors = parseErrors.map((i) => `${i.check}: ${i.detail}`);
      parseFailed++;
      // Raw is kept (versioned by storeCapture), but parse failed
      success++;
      results.push({ departmentCode, status: "captured_parse_failed", error: entry.parseErrors.join("; ") });
    } else {
      // Verify identity
      const record = parsed.record!;
      if (record.departmentCode !== departmentCode || record.schoolCode !== schoolCode) {
        console.error(`  IDENTITY_MISMATCH: expected ${schoolCode}/${departmentCode}, got ${record.schoolCode}/${record.departmentCode}`);
        entry.status = "identity_mismatch";
        entry.error = `Expected ${schoolCode}/${departmentCode}, got ${record.schoolCode}/${record.departmentCode}`;
        entry.parseOk = false;
        parseFailed++;
        failed++;
        results.push({ departmentCode, status: "identity_mismatch", error: entry.error });
      } else {
        entry.parseOk = true;
        parseSuccess++;
        success++;
        console.log(`  OK: ${record.departmentName} (quota=${record.quota}) sha=${stored.sha256.slice(0, 12)}`);
        results.push({ departmentCode, status: "captured" });
      }
    }

    saveUrlIndex(urlIndexPath, index);
    await sleep(delayMs);
  }

  // --- Summary ---
  printSummary(phase, success, failed, trafficLimited, parseSuccess, parseFailed, skipped, results);
  saveUrlIndex(urlIndexPath, index);

  // Exit code: non-zero if there were failures
  if (failed > 0 || trafficLimited > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
