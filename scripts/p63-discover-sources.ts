/**
 * P6.3 Historical source discovery CLI (research_only, read-only).
 *
 * Discovers known historical admission sources for years 111-114, checks
 * local file availability, and produces a source discovery report in JSON
 * and Markdown formats.
 *
 * Does NOT modify production schema, does NOT import data, does NOT
 * perform network requests. All sources remain research_only.
 *
 * Usage:
 *   npx tsx scripts/p63-discover-sources.ts [--out data/research/p63]
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildDiscoveredSourceRegistry,
  checkYearDiscoveryEligibility,
  type SourceDiscoveryReport,
  type DiscoveredSource,
} from "../src/data/historical/source-discovery";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function writeReport(report: SourceDiscoveryReport, outDir: string): {
  jsonPath: string;
  mdPath: string;
} {
  fs.mkdirSync(outDir, { recursive: true });

  const runId = require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(report) + report.generatedAt)
    .digest("hex")
    .slice(0, 12);

  const jsonPath = path.join(outDir, `p63-source-discovery-${runId}.json`);
  const mdPath = path.join(outDir, `p63-source-discovery-${runId}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");

  const md: string[] = [];
  md.push("# P6.3 歷史資料來源發現報告（111–114 年）");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`發現版本：${report.discoveryVersion}`);
  md.push(`研究性質：research_only，不寫入正式資料表，不進行網路請求`);
  md.push("");

  md.push("## 來源彙總");
  md.push("");
  md.push("| 指標 | 數量 |");
  md.push("|------|------|");
  md.push(`| 來源總數 | ${report.summary.totalSources} |`);
  md.push(`| 官方來源 | ${report.summary.officialSources} |`);
  md.push(`| 第三方來源 | ${report.summary.thirdPartySources} |`);
  md.push(`| 大學來源 | ${report.summary.universitySources} |`);
  md.push(`| 已取得本地檔案 | ${report.summary.acquiredSources} |`);
  md.push(`| 僅 source_exists（未取得） | ${report.summary.sourceExistsOnly} |`);
  md.push(`| 可匯入正式表 | ${report.summary.importEligible} |`);
  md.push("");

  md.push("### 各年度來源");
  md.push("");
  md.push("| 年度 | 來源數 | 已取得 | 未取得 |");
  md.push("|------|--------|--------|--------|");
  for (const year of [111, 112, 113, 114]) {
    const entries = report.byYear[year] ?? [];
    const acquired = entries.filter((e) => e.localFileFound).length;
    md.push(`| ${year} | ${entries.length} | ${acquired} | ${entries.length - acquired} |`);
  }
  md.push("");

  md.push("## 詳細來源清單");
  md.push("");
  for (const year of [111, 112, 113, 114]) {
    const entries = report.byYear[year] ?? [];
    if (entries.length === 0) {
      md.push(`### ${year} 年：無已知來源`);
      md.push("");
      continue;
    }
    md.push(`### ${year} 年`);
    md.push("");
    md.push("| 來源 ID | 層級 | 狀態 | 本地檔案 | 可取得 | 封鎖原因 |");
    md.push("|---------|------|------|----------|--------|----------|");
    for (const e of entries) {
      md.push(
        `| ${e.sourceId} | ${e.tier} | ${e.status} | ${e.localFileFound ? "是" : "否"} | ${e.acquirable ? "是" : "否"} | ${e.importBlockedReason ?? e.acquirableBlockedReason ?? "—"} |`,
      );
    }
    md.push("");
  }

  md.push("## 匯入資格檢查");
  md.push("");
  md.push("| 年度 | 可匯入 | 封鎖原因 |");
  md.push("|------|--------|----------|");
  for (const year of [111, 112, 113, 114]) {
    const result = checkYearDiscoveryEligibility(year, report);
    md.push(
      `| ${year} | ${result.eligible ? "是" : "否"} | ${result.blockers.join("; ") || "—"} |`,
    );
  }
  md.push("");

  md.push("## 建議");
  md.push("");
  for (const rec of report.recommendations) {
    md.push(`- ${rec}`);
  }
  md.push("");

  md.push("## 政策聲明");
  md.push("");
  md.push("- 第三方來源不得自動升級為官方。");
  md.push("- CAC 官方頁面受 robots 政策阻擋，fail-closed，不進行自動抓取。");
  md.push("- 所有來源保持 research_only，不得匯入正式表。");
  md.push("- migration 008 尚未套用至 production，此模組僅使用記憶體中登錄。");
  md.push("");

  fs.writeFileSync(mdPath, md.join("\n") + "\n");

  return { jsonPath, mdPath };
}

async function main(): Promise<void> {
  const outDir = arg("--out") ?? path.join("data", "research", "p63");

  console.log("P6.3 歷史資料來源發現 CLI");
  console.log(`  輸出目錄：${outDir}`);
  console.log("");

  const report = buildDiscoveredSourceRegistry();
  const { jsonPath, mdPath } = writeReport(report, outDir);

  console.log("");
  console.log("=== P6.3 來源發現結果 ===");
  console.log(`來源總數：${report.summary.totalSources}`);
  console.log(`官方來源：${report.summary.officialSources}`);
  console.log(`第三方來源：${report.summary.thirdPartySources}`);
  console.log(`大學來源：${report.summary.universitySources}`);
  console.log(`已取得本地檔案：${report.summary.acquiredSources}`);
  console.log(`可匯入正式表：${report.summary.importEligible}`);
  console.log(`各年度有來源：${report.summary.yearsWithAnySource.join(", ") || "無"}`);
  console.log("");
  console.log(`報告已輸出：`);
  console.log(`  JSON：${jsonPath}`);
  console.log(`  Markdown：${mdPath}`);
  console.log("");
  console.log("正式資料未變更（read-only）。");
}

main().catch((e: unknown) => {
  console.error("P6.3 來源發現失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
