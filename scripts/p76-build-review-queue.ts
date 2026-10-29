/**
 * P7.7 Build Review Queue from P7.5 anomalies (research_only, read-only).
 *
 * Reads the P7.5 full anomaly JSON (p75-anomalies-<runId>.json), collapses
 * identical evidence fingerprints and splits reused anomalyIds with changed
 * source/diff content, then produces a human-review queue JSON + Markdown
 * under data/research/p77/. The queue drives the P7.7 review store
 * (src/data/historical/p77-review-store.ts).
 *
 * No database access, no formal data writes, no modifications to P7.5 output.
 *
 * Usage:
 *   npx tsx scripts/p76-build-review-queue.ts \
 *       [--anomalies data/research/p75/p75-anomalies-5abb3ee5222c.json] \
 *       [--out data/research/p77]
 *
 * If --anomalies is omitted, the latest p75-anomalies-*.json in data/research/p75/ is used.
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildP77Queue,
  buildPhotoIndex,
  loadP77Decisions,
  type P77BuildResult,
} from "../src/data/historical/p77-review-store";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function findLatestAnomaliesFile(): string | null {
  const dir = path.join(process.cwd(), "data", "research", "p75");
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith("p75-anomalies-") && f.endsWith(".json"))
    .sort()
    .reverse();
  return files.length > 0 ? path.join(dir, files[0]) : null;
}

function loadAnomalies(filePath: string): any[] {
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.anomalies)) return parsed.anomalies;
  if (parsed && Array.isArray(parsed.records)) return parsed.records;
  throw new Error(`Unexpected anomalies file shape: ${filePath}`);
}

function writeMarkdownReport(outDir: string, result: P77BuildResult, anomaliesFile: string): string {
  const lines: string[] = [];
  lines.push("# P7.7 人工複核佇列建置報告");
  lines.push("");
  lines.push(`來源異常檔：${anomaliesFile}`);
  lines.push(`輸出目錄：${outDir}`);
  lines.push(`研究性質：research_only，唯讀，不修改正式招生資料`);
  lines.push("");
  lines.push("## 彙總");
  lines.push("");
  lines.push("| 項目 | 數量 |");
  lines.push("|------|------|");
  lines.push(`| 原始異常筆數 | ${result.totalAnomalies} |`);
  lines.push(`| 去重後唯一異常 | ${result.uniqueAnomalies} |`);
  lines.push(`| 需要人工複核 | ${result.needsReviewCount} |`);
  lines.push("");
  lines.push("### 依類別");
  lines.push("");
  lines.push("| 類別 | 數量 |");
  lines.push("|------|------|");
  for (const [cat, n] of Object.entries(result.byCategory).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${cat} | ${n} |`);
  }
  lines.push("");
  lines.push("### 依優先級");
  lines.push("");
  lines.push("| 優先級 | 數量 |");
  lines.push("|--------|------|");
  lines.push(`| high | ${result.byPriority.high ?? 0} |`);
  lines.push(`| medium | ${result.byPriority.medium ?? 0} |`);
  lines.push(`| low | ${result.byPriority.low ?? 0} |`);
  lines.push("");
  lines.push("### 依初始狀態");
  lines.push("");
  lines.push("| 狀態 | 數量 |");
  lines.push("|------|------|");
  for (const [st, n] of Object.entries(result.byStatus).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${st} | ${n} |`);
  }
  lines.push("");
  lines.push("## 第一批：校系身分衝突（identity_conflict，高優先級）");
  lines.push("");
  const conflicts = result.queueItems.filter((q) => q.issueType === "identity_conflict" && q.priority === "high");
  lines.push(`共 ${conflicts.length} 筆，每筆均為 115 與歷史年份非 null 名稱確實不同的識別碼衝突候選，須人工確認後才能作為跨年 join 鍵。`);
  lines.push("");
  lines.push("| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 差異 | 來源 SHA |");
  lines.push("|-----------|------|------|----------|------|------|----------|");
  for (const q of conflicts.slice(0, 40)) {
    lines.push(`| ${q.reviewId} | ${q.year} | ${q.schoolCode} | ${q.departmentCode ?? "—"} | ${q.field} | ${q.diff ?? "—"} | ${q.sourceSha256 ?? "—"} |`);
  }
  if (conflicts.length > 40) lines.push(`（... 共 ${conflicts.length} 筆，僅顯示前 40 筆）`);
  lines.push("");
  lines.push("## 第二批：年度內部一致性問題（internal_consistency，高優先級）");
  lines.push("");
  const consistency = result.queueItems.filter((q) => q.issueType === "internal_consistency" && q.priority === "high");
  lines.push(`共 ${consistency.length} 筆，須逐筆檢查觸發規則與來源證據。`);
  lines.push("");
  lines.push("| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 觸發規則 | 差異 |");
  lines.push("|-----------|------|------|----------|------|--------|------|");
  for (const q of consistency.slice(0, 40)) {
    lines.push(`| ${q.reviewId} | ${q.year} | ${q.schoolCode} | ${q.departmentCode ?? "—"} | ${q.field} | ${q.ruleTriggered} | ${q.diff ?? "—"} |`);
  }
  if (consistency.length > 40) lines.push(`（... 共 ${consistency.length} 筆，僅顯示前 40 筆）`);
  lines.push("");
  lines.push("## 第三批：疑似 OCR 誤辨（ocr_suspected_error）");
  lines.push("");
  const ocr = result.queueItems.filter((q) => q.issueType === "ocr_suspected_error");
  lines.push(`共 ${ocr.length} 筆，須回查原始照片或判定為解析格式差異。`);
  lines.push("");
  lines.push("| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 差異 | 來源 SHA |");
  lines.push("|-----------|------|------|----------|------|------|----------|");
  for (const q of ocr.slice(0, 40)) {
    lines.push(`| ${q.reviewId} | ${q.year} | ${q.schoolCode} | ${q.departmentCode ?? "—"} | ${q.field} | ${q.diff ?? "—"} | ${q.sourceSha256 ?? "—"} |`);
  }
  if (ocr.length > 40) lines.push(`（... 共 ${ocr.length} 筆，僅顯示前 40 筆）`);
  lines.push("");
  lines.push("## 第四批：跨年度規則差異（cross_year_rule_change）");
  lines.push("");
  const ruleChange = result.queueItems.filter((q) => q.issueType === "cross_year_rule_change");
  lines.push(`共 ${ruleChange.length} 筆，皆為 114 與 115 年的合理年度規則變動候選，不得自動判錯。`);
  lines.push("");
  lines.push("| Review ID | 年度 | 學校 | 系所代碼 | 欄位 | 差異 | 來源 SHA |");
  lines.push("|-----------|------|------|----------|------|------|----------|");
  for (const q of ruleChange.slice(0, 40)) {
    lines.push(`| ${q.reviewId} | ${q.year} | ${q.schoolCode} | ${q.departmentCode ?? "—"} | ${q.field} | ${q.diff ?? "—"} | ${q.sourceSha256 ?? "—"} |`);
  }
  if (ruleChange.length > 40) lines.push(`（... 共 ${ruleChange.length} 筆，僅顯示前 40 筆）`);
  lines.push("");
  lines.push("## 複核狀態與後續");
  lines.push("");
  lines.push("- 所有項目初始狀態為 `pending`，使用 `start_review` 進入 `in_review`。");
  lines.push("- 複核結論為 `confirm_issue`、`confirm_valid`、`needs_evidence`、`mark_superseded` 之一。");
  lines.push("- 複核結論不得直接等同於正式資料修改；`confirmed_issue` 僅產生待核准修正建議。");
  lines.push("- 正式校系 mapping、招生規則、歷史招生資料在此流程中完全不變。");
  lines.push("");
  lines.push("## 原始異常明細檔");
  lines.push("");
  lines.push(`完整可追溯異常清單（含歷史年度原值、115 對照值、證據、驗證狀態）：${anomaliesFile}`);
  lines.push("");
  lines.push("## 政策聲明");
  lines.push("- 來源缺漏、年度規則變動、格式差異不直接當成錯誤。");
  lines.push("- 不靠科系名稱相似度單獨判定兩個校系相同。");
  lines.push("- 115 年規則不是 111–114 年的標準答案。");
  lines.push("- 不連接 Neon，不執行資料庫寫入。");
  lines.push("- 所有新增判定保留來源、理由、證據及審查狀態。");

  fs.mkdirSync(outDir, { recursive: true });
  const mdPath = path.join(outDir, "p77-review-queue-report.md");
  fs.writeFileSync(mdPath, lines.join("\n") + "\n");
  return mdPath;
}

async function main(): Promise<void> {
  const anomaliesPath = arg("--anomalies") ?? findLatestAnomaliesFile();
  if (!anomaliesPath) {
    console.error("No anomalies file found. Pass --anomalies <path> or place a p75-anomalies-*.json under data/research/p75/.");
    process.exit(2);
  }
  const outDir = arg("--out") ?? path.join("data", "research", "p77");

  console.log("P7.7 建置人工複核佇列（唯讀，research_only）");
  console.log(`  來源異常檔：${anomaliesPath}`);
  console.log(`  輸出目錄：${outDir}`);

  const anomalies = loadAnomalies(anomaliesPath);
  console.log(`  載入異常筆數：${anomalies.length}`);

  // Load existing decisions so queue rebuild preserves review statuses.
  const existingDecisions = loadP77Decisions();
  console.log(`  既存決策筆數：${Object.keys(existingDecisions).length}`);

  // Build photo index for photo availability lookup.
  const photoRoot = path.join(process.cwd(), "data", "raw", "official");
  const photoIndex = buildPhotoIndex(photoRoot);
  console.log(`  照片索引：${photoIndex.size} 個 (year, schoolCode) 鍵`);

  const result = buildP77Queue(anomalies, existingDecisions, photoIndex);
  console.log(`  去重後唯一異常：${result.uniqueAnomalies}`);
  console.log(`  需要人工複核：${result.needsReviewCount}`);
  console.log(`  依類別：${JSON.stringify(result.byCategory)}`);
  console.log(`  依優先級：${JSON.stringify(result.byPriority)}`);
  console.log(`  依狀態：${JSON.stringify(result.byStatus)}`);

  // Write queue JSON
  fs.mkdirSync(outDir, { recursive: true });
  const queueJson = path.join(outDir, "p77-review-queue.json");
  fs.writeFileSync(queueJson, JSON.stringify({ generatedAt: new Date().toISOString(), ...result }, null, 2) + "\n");

  // Write Markdown report
  const mdPath = writeMarkdownReport(outDir, result, anomaliesPath);

  // Write a decisions seed file (empty decisions, records built on submit)
  const decisionsPath = path.join(outDir, "review-decisions.json");
  if (!fs.existsSync(decisionsPath)) {
    fs.mkdirSync(path.dirname(decisionsPath), { recursive: true });
    fs.writeFileSync(decisionsPath, JSON.stringify({ version: 1, records: {} }, null, 2) + "\n");
  }

  console.log("");
  console.log("報告已輸出：");
  console.log(`  佇列 JSON：${queueJson}`);
  console.log(`  Markdown：${mdPath}`);
  console.log(`  決定檔：${decisionsPath}`);
  console.log("");
  console.log("正式資料未變更（read-only）。");
}

main().catch((e: unknown) => {
  console.error("P7.7 建置佇列失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
