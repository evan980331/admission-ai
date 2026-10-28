/**
 * P7.5 Cross-year rule difference analyzer CLI (research_only, read-only).
 *
 * Compares historical admission screening rules (111-114) against the
 * 115 reference year and emits JSON + Markdown research reports.
 *
 * No network, no DB writes, no production data changes.
 *
 * Usage:
 *   npx tsx scripts/p75-cross-year-rule-diff.ts \
 *       [--years 111,112,113,114,115] [--reference 115] [--out data/research/p75]
 */

import { analyzeCrossYearRuleDiff, writeJsonReport, writeMarkdownReport, type WriteJsonResult } from "../src/data/historical/cross-year-rule-diff";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function parseYears(v: string | undefined): number[] {
  if (!v) return [111, 112, 113, 114, 115];
  return v.split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n));
}

async function main(): Promise<void> {
  const years = parseYears(arg("--years"));
  const referenceYear = Number(arg("--reference") ?? "115");
  const outDir = arg("--out") ?? pathJoin("data", "research", "p75");

  if (!years.includes(referenceYear)) {
    console.error(`--reference ${referenceYear} must be included in --years`);
    process.exit(2);
  }

  console.log("P7.5 跨年度參照與歷史招生資料交叉稽核（唯讀，research_only）");
  console.log(`  年度：${years.join(",")}`);
  console.log(`  參照年度：${referenceYear}`);
  console.log(`  輸出目錄：${outDir}`);
  console.log("");

  const report = analyzeCrossYearRuleDiff({ years, referenceYear });

  const { jsonPath, anomaliesJsonPath, runId } = writeJsonReport(report, outDir);
  const mdPath = writeMarkdownReport(report, outDir, `p75-anomalies-${runId}.json`);

  console.log("");
  console.log("=== P7.5 稽核結果 ===");
  console.log(`參照年度：${report.referenceYear}`);
  console.log(`歷史總列數：${report.matching.totalHistoryRecords}`);
  console.log(`歷史唯一鍵數：${report.matching.totalHistoryKeys}`);
  console.log(`確定配對鍵：${report.matching.matchedKeys}`);
  console.log(`高可信候選鍵：${report.matching.highConfidenceKeys}`);
  console.log(`多重候選/歧義鍵：${report.matching.ambiguousKeys}`);
  console.log(`找不到對應鍵：${report.matching.noMatchKeys}`);
  console.log(`識別碼衝突鍵：${report.matching.identifierConflictKeys}`);
  console.log("");
  console.log("異常彙總（類別）：");
  for (const [cat, n] of Object.entries(report.summaryByCategory)) {
    console.log(`  ${cat}: ${n}`);
  }
  console.log("");
  console.log("異常彙總（優先級）：");
  for (const [p, n] of Object.entries(report.summaryByPriority)) {
    console.log(`  ${p}: ${n}`);
  }
  console.log("");
  console.log(`高優先級異常：${report.highPriorityAnomalies.length}`);
  console.log(`合理規則變更（cross_year_rule_change）：${report.ruleChanges.length}`);
  console.log(`疑似 OCR 錯誤（ocr_suspected_error）：${report.ocrSuspected.length}`);
  console.log(`證據不足（insufficient_evidence）：${report.insufficientEvidence.length}`);
  console.log("");
  console.log("報告已輸出：");
  console.log(`  JSON（摘要＋高優先級＋樣本）：${jsonPath}`);
  console.log(`  JSON（全異常清單）：${anomaliesJsonPath}`);
  console.log(`  Markdown：${mdPath}`);
  console.log("");
  console.log("正式資料未變更（read-only）。");
}

function pathJoin(...parts: string[]): string {
  return require("node:path").join(...parts);
}

main().catch((e: unknown) => {
  console.error("P7.5 稽核失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
