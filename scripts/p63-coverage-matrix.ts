/**
 * P6.3 Coverage matrix CLI (research_only, read-only).
 *
 * Builds an annual × school × department × channel × data_type coverage
 * matrix from discovered sources and optional UTW rows. Produces a report
 * in JSON and Markdown formats.
 *
 * Does NOT modify production schema, does NOT import data.
 *
 * Usage:
 *   npx tsx scripts/p63-coverage-matrix.ts [--out data/research/p63]
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildDiscoveredSourceRegistry,
  type SourceDiscoveryReport,
} from "../src/data/historical/source-discovery";
import {
  buildCoverageMatrix,
  type CoverageMatrix,
  type AcquisitionStage,
} from "../src/data/historical/coverage-matrix";
import {
  loadUtw114TsvFile,
  type Utw114Row,
} from "../src/data/historical/utw114-comparator";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function writeReport(
  discovery: SourceDiscoveryReport,
  matrix: CoverageMatrix,
  outDir: string,
): { jsonPath: string; mdPath: string } {
  fs.mkdirSync(outDir, { recursive: true });

  const runId = require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(matrix) + matrix.generatedAt)
    .digest("hex")
    .slice(0, 12);

  const jsonPath = path.join(outDir, `p63-coverage-matrix-${runId}.json`);
  const mdPath = path.join(outDir, `p63-coverage-matrix-${runId}.md`);

  const combined = {
    generatedAt: matrix.generatedAt,
    discoveryVersion: discovery.discoveryVersion,
    matrixVersion: matrix.matrixVersion,
    discoverySummary: discovery.summary,
    matrixSummary: matrix.summary,
    gaps: matrix.gaps,
  };

  fs.writeFileSync(jsonPath, JSON.stringify(combined, null, 2) + "\n");

  const md: string[] = [];
  md.push("# P6.3 歷史資料覆蓋矩陣報告（111–114 年）");
  md.push("");
  md.push(`產生時間：${matrix.generatedAt}`);
  md.push(`矩陣版本：${matrix.matrixVersion}`);
  md.push(`研究性質：research_only，不寫入正式資料表`);
  md.push("");

  md.push("## 覆蓋彙總");
  md.push("");
  md.push("| 指標 | 數量 |");
  md.push("|------|------|");
  md.push(`| 覆蓋儲存格總數 | ${matrix.summary.totalCells} |`);
  md.push(`| 有一階資料 | ${matrix.summary.cellsWithOneStage} |`);
  md.push(`| 有二階資料 | ${matrix.summary.cellsWithTwoStage} |`);
  md.push(`| 官方層級儲存格 | ${matrix.summary.officialCells} |`);
  md.push(`| 第三方層級儲存格 | ${matrix.summary.thirdPartyCells} |`);
  md.push(`| 大學層級儲存格 | ${matrix.summary.universityCells} |`);
  md.push(`| 總列數 | ${matrix.summary.totalRows} |`);
  md.push("");

  md.push("### 各取得階段分布");
  md.push("");
  md.push("| 階段 | 數量 | 說明 |");
  md.push("|------|------|------|");
  const stageLabels: Record<string, string> = {
    source_exists: "來源存在",
    source_acquired: "已取得",
    content_parsed: "已解析",
    rows_mapped: "已映射",
    evidence_verified: "獨立證據已驗證",
  };
  for (const stage of [
    "source_exists",
    "source_acquired",
    "content_parsed",
    "rows_mapped",
    "evidence_verified",
  ]) {
    md.push(
      `| ${stageLabels[stage]} | ${matrix.summary.cellsByStage[stage as AcquisitionStage] ?? 0} | ${stage} |`,
    );
  }
  md.push("");

  md.push("### 各年度分布");
  md.push("");
  md.push("| 年度 | 儲存格數 |");
  md.push("|------|----------|");
  for (const year of [111, 112, 113, 114]) {
    md.push(`| ${year} | ${matrix.summary.cellsByYear[year] ?? 0} |`);
  }
  md.push("");

  md.push("## 覆蓋缺口");
  md.push("");
  if (matrix.gaps.length === 0) {
    md.push("- 無已知缺口。");
  } else {
    for (const gap of matrix.gaps) {
      md.push(`- ${gap}`);
    }
  }
  md.push("");

  md.push("## 發現來源彙總");
  md.push("");
  md.push("| 指標 | 數量 |");
  md.push("|------|------|");
  md.push(`| 來源總數 | ${discovery.summary.totalSources} |`);
  md.push(`| 官方來源 | ${discovery.summary.officialSources} |`);
  md.push(`| 第三方來源 | ${discovery.summary.thirdPartySources} |`);
  md.push(`| 大學來源 | ${discovery.summary.universitySources} |`);
  md.push(`| 已取得 | ${discovery.summary.acquiredSources} |`);
  md.push(`| 僅 source_exists | ${discovery.summary.sourceExistsOnly} |`);
  md.push(`| 可匯入 | ${discovery.summary.importEligible} |`);
  md.push("");

  md.push("## 政策聲明");
  md.push("");
  md.push("- 母體未知時不虛構完成率。");
  md.push("- 第三方來源不得自動升級為官方。");
  md.push("- 所有來源保持 research_only，不得匯入正式表。");
  md.push("");

  fs.writeFileSync(mdPath, md.join("\n") + "\n");

  return { jsonPath, mdPath };
}

async function main(): Promise<void> {
  const outDir = arg("--out") ?? path.join("data", "research", "p63");

  console.log("P6.3 覆蓋矩陣 CLI");
  console.log(`  輸出目錄：${outDir}`);
  console.log("");

  const discovery = buildDiscoveredSourceRegistry();

  // Load UTW rows if available
  const utwPath = path.join(
    ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results.tsv",
  );
  let utwRows: Utw114Row[] | undefined;
  try {
    utwRows = loadUtw114TsvFile(utwPath);
    console.log(`  UTW-114 列數：${utwRows.length}`);
  } catch {
    console.log("  UTW-114 檔案未找到，跳過 UTW 列");
  }

  const matrix = buildCoverageMatrix(
    discovery.byYear[111]!.concat(
      discovery.byYear[112]!,
      discovery.byYear[113]!,
      discovery.byYear[114]!,
    ),
    utwRows,
  );

  const { jsonPath, mdPath } = writeReport(discovery, matrix, outDir);

  console.log("");
  console.log("=== P6.3 覆蓋矩陣結果 ===");
  console.log(`覆蓋儲存格總數：${matrix.summary.totalCells}`);
  console.log(`有一階資料：${matrix.summary.cellsWithOneStage}`);
  console.log(`有二階資料：${matrix.summary.cellsWithTwoStage}`);
  console.log(`官方層級：${matrix.summary.officialCells}`);
  console.log(`第三方層級：${matrix.summary.thirdPartyCells}`);
  console.log(`大學層級：${matrix.summary.universityCells}`);
  console.log(`總列數：${matrix.summary.totalRows}`);
  console.log("");
  console.log("覆蓋缺口：");
  for (const gap of matrix.gaps) {
    console.log(`  - ${gap}`);
  }
  console.log("");
  console.log(`報告已輸出：`);
  console.log(`  JSON：${jsonPath}`);
  console.log(`  Markdown：${mdPath}`);
  console.log("");
  console.log("正式資料未變更（read-only）。");
}

main().catch((e: unknown) => {
  console.error("P6.3 覆蓋矩陣失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
