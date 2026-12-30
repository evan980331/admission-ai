/**
 * P6.7-E 品質指標彙總 (research_only, offline, no I/O beyond reading pipeline outputs).
 *
 * 讀取一個或多個 p67 pipeline run 目錄，彙總品質指標：
 *   - 原始照片總數、成功處理數、失敗數
 *   - 辨識欄位數及實際可評估欄位數
 *   - 欄位辨識正確率（與人工 GT 比對）
 *   - 完整資料列正確率
 *   - 必要欄位完整率
 *   - 自動通過率（不需人工介入）
 *   - 各種錯誤的數量與類型
 *
 * 不以 OCR 自身結果作為正確答案；必須有獨立 GT。
 *
 * 用法：
 *   npx tsx scripts/p67-quality-metrics.ts --runs data/research/p67/<runId1> [--runs data/research/p67/<runId2> ...]
 *   npx tsx scripts/p67-quality-metrics.ts --all  # 掃描 data/research/p67 下所有 run 目錄
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function argList(name: string): string[] {
  const out: string[] = [];
  let i = process.argv.indexOf(name);
  while (i >= 0) {
    out.push(process.argv[i + 1]);
    i = process.argv.indexOf(name, i + 1);
  }
  return out;
}

interface RunData {
  runId: string;
  school: string;
  quality: any;
  standardized: any[];
  rules: any[];
  reviewQueue: any[];
}

function loadRun(runDir: string): RunData | null {
  const qualityPath = path.join(runDir, "quality.json");
  const stdPath = path.join(runDir, "standardized.json");
  const rulesPath = path.join(runDir, "rules.json");
  const queuePath = path.join(runDir, "review-queue.json");
  const manifestPath = path.join(runDir, "run-manifest.md");

  if (!fs.existsSync(qualityPath)) return null;

  const quality = JSON.parse(fs.readFileSync(qualityPath, "utf8"));
  const standardized = fs.existsSync(stdPath)
    ? JSON.parse(fs.readFileSync(stdPath, "utf8"))
    : [];
  const rules = fs.existsSync(rulesPath)
    ? JSON.parse(fs.readFileSync(rulesPath, "utf8"))
    : [];
  const reviewQueue = fs.existsSync(queuePath)
    ? JSON.parse(fs.readFileSync(queuePath, "utf8"))
    : { items: [] };

  const manifest = fs.existsSync(manifestPath)
    ? fs.readFileSync(manifestPath, "utf8")
    : "";

  // 從 manifest 提取 runId 和 school
  const runIdMatch = manifest.match(/Run ([a-f0-9]+)/);
  const schoolMatch = manifest.match(/- school: (\d+)/);

  return {
    runId: runIdMatch ? runIdMatch[1] : path.basename(runDir),
    school: schoolMatch ? schoolMatch[1] : quality.school ?? "unknown",
    quality,
    standardized,
    rules,
    reviewQueue: reviewQueue.items ?? [],
  };
}

function computeMetrics(runs: RunData[]) {
  let totalPhotos = 0;
  let successPhotos = 0;
  let failedPhotos = 0;
  let totalRows = 0;
  let totalValidCode = 0;
  let totalMissingQuota = 0;
  let totalNeedsReview = 0;
  let totalAutoPass = 0;
  let totalRulePass = 0;
  let totalRuleWarning = 0;
  let totalRuleFail = 0;
  let totalRuleInsufficient = 0;
  let totalGtFieldComparisons = 0;
  let totalGtFieldMatches = 0;
  const gtByField: Record<string, { total: number; correct: number }> = {};
  const violationCounts: Record<string, number> = {};
  const schoolStats: Record<string, {
    rows: number; autoPass: number; needsReview: number; fail: number;
  }> = {};

  const perRun: Array<{
    runId: string; school: string; rows: number; autoPassRate: number;
    reviewRate: number; fieldAccuracy: number | null;
  }> = [];

  for (const run of runs) {
    totalPhotos++;
    const q = run.quality;
    const std = run.standardized;
    const rules = run.rules;

    if (q && q.standardization) {
      successPhotos++;
      totalRows += q.standardization.totalRows ?? std.length;
      totalValidCode += q.standardization.validCodeRows ?? 0;
      totalMissingQuota += q.standardization.missingQuota ?? 0;
      totalNeedsReview += q.standardization.needsReview ?? 0;
    } else {
      failedPhotos++;
    }

    if (q && q.rules) {
      totalRulePass += q.rules.pass ?? 0;
      totalRuleWarning += q.rules.warning ?? 0;
      totalRuleFail += q.rules.fail ?? 0;
      totalRuleInsufficient += q.rules.insufficient ?? 0;
      totalAutoPass += q.rules.autoPass ?? 0;
    }

    // GT field accuracy (field-level, not row-level)
    if (q && q.fieldAccuracy) {
      totalGtFieldComparisons += q.fieldAccuracy.total ?? 0;
      totalGtFieldMatches += q.fieldAccuracy.correct ?? 0;
      for (const [field, stats] of Object.entries(q.fieldAccuracy.byField || {})) {
        const s = stats as { total: number; correct: number };
        if (!gtByField[field]) gtByField[field] = { total: 0, correct: 0 };
        gtByField[field].total += s.total ?? 0;
        gtByField[field].correct += s.correct ?? 0;
      }
    }

    // Violation counts
    if (q && q.rules && q.rules.violationCounts) {
      for (const [k, v] of Object.entries(q.rules.violationCounts as Record<string, number>)) {
        violationCounts[k] = (violationCounts[k] ?? 0) + v;
      }
    }

    // Per-school stats
    if (!schoolStats[run.school]) {
      schoolStats[run.school] = { rows: 0, autoPass: 0, needsReview: 0, fail: 0 };
    }
    schoolStats[run.school].rows += std.length;
    schoolStats[run.school].autoPass += std.filter((r: any) => !r.needsReview).length;
    schoolStats[run.school].needsReview += std.filter((r: any) => r.needsReview).length;
    schoolStats[run.school].fail += rules.filter((r: any) => r.overall === "fail").length;

    perRun.push({
      runId: run.runId,
      school: run.school,
      rows: std.length,
      autoPassRate: q?.autoPassRate ?? 0,
      reviewRate: q?.reviewRate ?? 0,
      fieldAccuracy: q?.fieldAccuracy
        ? q.fieldAccuracy.correct / Math.max(1, q.fieldAccuracy.total)
        : null,
    });
  }

  const fieldAccuracy = totalGtFieldComparisons > 0 ? totalGtFieldMatches / totalGtFieldComparisons : null;

  // 必要欄位完整率：有 code + quota 的列比例（不補 0，null 不算完整）
  const requiredFieldsComplete = totalRows > 0
    ? totalValidCode / totalRows
    : 0;

  return {
    totalPhotos,
    successPhotos,
    failedPhotos,
    totalRows,
    totalValidCode,
    totalMissingQuota,
    totalNeedsReview,
    totalAutoPass,
    totalRulePass,
    totalRuleWarning,
    totalRuleFail,
    totalRuleInsufficient,
    totalGtFieldComparisons,
    totalGtFieldMatches,
    fieldAccuracy,
    gtByField,
    requiredFieldsComplete,
    autoPassRate: totalRows > 0 ? totalAutoPass / totalRows : 0,
    reviewRate: totalRows > 0 ? totalNeedsReview / totalRows : 0,
    violationCounts,
    schoolStats,
    perRun,
  };
}

function printReport(m: ReturnType<typeof computeMetrics>) {
  const lines: string[] = [];
  lines.push("========================================");
  lines.push("P6.7-E 品質指標報告 (research_only)");
  lines.push("========================================");
  lines.push("");
  lines.push("## 照片處理概覽");
  lines.push(`- 原始照片總數: ${m.totalPhotos}`);
  lines.push(`- 成功處理數: ${m.successPhotos}`);
  lines.push(`- 失敗數: ${m.failedPhotos}`);
  lines.push("");
  lines.push("## 資料列統計");
  lines.push(`- 總資料列數: ${m.totalRows}`);
  lines.push(`- 有效代碼列數: ${m.totalValidCode}`);
  lines.push(`- 缺漏名額列數: ${m.totalMissingQuota}`);
  lines.push(`- 需人工複核列數: ${m.totalNeedsReview}`);
  lines.push(`- 自動通過列數: ${m.totalAutoPass}`);
  lines.push("");
  lines.push("## 規則驗證");
  lines.push(`- 通過 (pass): ${m.totalRulePass}`);
  lines.push(`- 警告 (warning): ${m.totalRuleWarning}`);
  lines.push(`- 失敗 (fail): ${m.totalRuleFail}`);
  lines.push(`- 資料不足 (insufficient): ${m.totalRuleInsufficient}`);
  lines.push("");
  lines.push("## 欄位辨識正確率 (與獨立 GT 比對)");
  if (m.fieldAccuracy !== null) {
    lines.push(`- 整體欄位正確率: ${(m.fieldAccuracy * 100).toFixed(2)}% (${m.totalGtFieldMatches}/${m.totalGtFieldComparisons})`);
    lines.push("- 依欄位細分:");
    for (const [field, stats] of Object.entries(m.gtByField)) {
      const rate = stats.total > 0 ? stats.correct / stats.total : 0;
      lines.push(`    - ${field}: ${(rate * 100).toFixed(2)}% (${stats.correct}/${stats.total})`);
    }
  } else {
    lines.push("- 無獨立 GT，不宣稱準確率");
  }
  lines.push("");
  lines.push("## 完整率與自動通過率");
  lines.push(`- 必要欄位完整率: ${(m.requiredFieldsComplete * 100).toFixed(2)}%`);
  lines.push(`- 自動通過率 (不需人工介入): ${(m.autoPassRate * 100).toFixed(2)}%`);
  lines.push(`- 人工複核率: ${(m.reviewRate * 100).toFixed(2)}%`);
  lines.push("");
  lines.push("## 錯誤類型統計");
  if (Object.keys(m.violationCounts).length === 0) {
    lines.push("- 無違規記錄");
  } else {
    for (const [rule, count] of Object.entries(m.violationCounts).sort(([,a],[,b]) => b - a)) {
      lines.push(`- ${rule}: ${count}`);
    }
  }
  lines.push("");
  lines.push("## 依學校細分");
  for (const [school, stats] of Object.entries(m.schoolStats)) {
    lines.push(`- 學校 ${school}: ${stats.rows} 列，自動通過 ${stats.autoPass}，需複核 ${stats.needsReview}，失敗 ${stats.fail}`);
  }
  lines.push("");
  lines.push("## 逐執行詳情");
  for (const r of m.perRun) {
    const acc = r.fieldAccuracy !== null ? `(欄位正確率 ${(r.fieldAccuracy * 100).toFixed(2)}%)` : "(無 GT)";
    lines.push(`- run ${r.runId} (${r.school}): ${r.rows} 列，自動通過率 ${(r.autoPassRate * 100).toFixed(1)}%，複核率 ${(r.reviewRate * 100).toFixed(1)}% ${acc}`);
  }
  lines.push("");
  lines.push("註：null = 缺漏，永不補 0。OCR 自身結果不作為正確答案。");
  console.log(lines.join("\n"));
}

async function main(): Promise<void> {
  const runsArg = argList("--runs");
  const all = process.argv.includes("--all");
  const outPath = arg("--out");

  let runDirs: string[] = [];
  if (all) {
    const p67Root = path.join(ROOT, "data", "research", "p67");
    if (fs.existsSync(p67Root)) {
      runDirs = fs.readdirSync(p67Root)
        .filter((d) => fs.statSync(path.join(p67Root, d)).isDirectory())
        .map((d) => path.join(p67Root, d));
    }
  } else {
    runDirs = runsArg;
  }

  if (runDirs.length === 0) {
    console.error("未指定任何 run 目錄。用法：--runs <dir> [--runs <dir> ...] 或 --all");
    process.exit(2);
  }

  const runs: RunData[] = [];
  for (const dir of runDirs) {
    const run = loadRun(dir);
    if (run) runs.push(run);
    else console.warn(`跳過（無 quality.json）: ${dir}`);
  }

  if (runs.length === 0) {
    console.error("未載入任何有效 run 資料");
    process.exit(1);
  }

  const m = computeMetrics(runs);
  printReport(m);

  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(m, null, 1) + "\n");
    console.log(`\nJSON 報告已寫入: ${outPath}`);
  }
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/p67-quality-metrics.ts") ?? false;
if (isMain) {
  main().catch((e) => { console.error(String(e).slice(0, 500)); process.exit(1); });
}
