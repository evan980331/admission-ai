/**
 * P6.3 Cross-year mapping CLI (research_only, read-only).
 *
 * Builds cross-year mapping proposals for historical admission data
 * (years 111-114). Detects code reuse cases and proposes mappings based on
 * name + quota agreement. Human confirmation required for ambiguous cases.
 *
 * Pure functions, no I/O side effects beyond report writing. No production
 * schema changes.
 *
 * Usage:
 *   npx tsx scripts/p63-cross-year-mapping.ts [--out data/research/p63]
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildCrossYearMapping,
  type YearRow,
  type CrossYearMappingReport,
} from "../src/data/historical/cross-year-mapping";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/**
 * Load year rows from processed university data files for years 111-114.
 * Reads NCHU, NCCU, NTU processed JSON files.
 */
function loadYearRows(): YearRow[] {
  const rows: YearRow[] = [];

  // NCHU selection stats (has stage1_screening_result and admission_outcome)
  for (const year of [111, 112, 113, 114]) {
    const p = path.join(ROOT, "data", "processed", "results", `nchu-selection-${year}.json`);
    try {
      const data = JSON.parse(fs.readFileSync(p, "utf8"));
      const records = data.records ?? {};
      for (const r of (records.stage1_screening_result ?? [])) {
        rows.push({
          year: r.admission_year ?? year,
          schoolCode: r.school_code ?? "003",
          departmentCode: r.department_code ?? "",
          departmentName: r.department_name ?? null,
          quota: typeof r.quota === "number" ? r.quota : null,
          applicants: typeof r.applicants === "number" ? r.applicants : null,
          sourceId: "nchu-selection-stats",
        });
      }
      for (const r of (records.admission_outcome ?? [])) {
        rows.push({
          year: r.admission_year ?? year,
          schoolCode: r.school_code ?? "003",
          departmentCode: r.department_code ?? "",
          departmentName: r.department_name ?? null,
          quota: typeof r.quota === "number" ? r.quota : null,
          applicants: typeof r.applicants === "number" ? r.applicants : null,
          sourceId: "nchu-selection-stats",
        });
      }
    } catch {
      // file not available, skip
    }
  }

  // NCCU admission stats
  for (const year of [111, 112, 113, 114]) {
    const p = path.join(ROOT, "data", "processed", "results", `nccu-admission-${year}.json`);
    try {
      const data = JSON.parse(fs.readFileSync(p, "utf8"));
      for (const r of (data.records ?? [])) {
        rows.push({
          year: r.admission_year ?? year,
          schoolCode: r.school_code ?? "006",
          departmentCode: r.department_code ?? "",
          departmentName: r.department_name ?? null,
          quota: typeof r.quota === "number" ? r.quota : null,
          applicants: null,
          sourceId: "nccu-admission-stats",
        });
      }
    } catch {
      // skip
    }
  }

  // NTU multiadmit
  for (const year of [111, 112, 113, 114]) {
    const p = path.join(ROOT, "data", "processed", "results", `ntu-multiadmit-${year}.json`);
    try {
      const data = JSON.parse(fs.readFileSync(p, "utf8"));
      for (const r of (data.records ?? [])) {
        rows.push({
          year: r.admission_year ?? year,
          schoolCode: r.school_code ?? "001",
          departmentCode: r.department_code ?? "",
          departmentName: r.department_name_raw ?? null,
          quota: null,
          applicants: null,
          sourceId: "ntu-multiadmit",
        });
      }
    } catch {
      // skip
    }
  }

  return rows;
}

function writeReport(report: CrossYearMappingReport, outDir: string): {
  jsonPath: string;
  mdPath: string;
} {
  fs.mkdirSync(outDir, { recursive: true });

  const runId = require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(report) + report.generatedAt)
    .digest("hex")
    .slice(0, 12);

  const jsonPath = path.join(outDir, `p63-cross-year-mapping-${runId}.json`);
  const mdPath = path.join(outDir, `p63-cross-year-mapping-${runId}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");

  const md: string[] = [];
  md.push("# P6.3 跨年度映射報告（111–114 年）");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`映射版本：${report.mappingVersion}`);
  md.push(`研究性質：research_only，不寫入正式資料表`);
  md.push("");

  md.push("## 映射彙總");
  md.push("");
  md.push("| 指標 | 數量 |");
  md.push("|------|------|");
  md.push(`| 映射提案總數 | ${report.summary.totalProposals} |`);
  md.push(`| 已確認 (confirmed) | ${report.summary.confirmed} |`);
  md.push(`| 或然 (probable) | ${report.summary.probable} |`);
  md.push(`| 未解決 (unresolved) | ${report.summary.unresolved} |`);
  md.push(`| 衝突 (conflict) | ${report.summary.conflict} |`);
  md.push(`| 代碼重編嫌疑 (code_reuse_suspected) | ${report.summary.codeReuseSuspected} |`);
  md.push(`| 需人工複核 | ${report.summary.needsHumanReview} |`);
  md.push("");

  md.push("## 代碼重編案例");
  md.push("");
  if (report.codeReuseCases.length === 0) {
    md.push("（無已檢測到的代碼重編案例）");
  } else {
    md.push("| 代碼 | 學校 | 年度 | 系所名稱 |");
    md.push("|------|------|------|----------|");
    for (const c of report.codeReuseCases) {
      for (const d of c.departments) {
        md.push(`| ${c.code} | ${c.schoolCode} | ${d.year} | ${d.departmentName ?? "—"} |`);
      }
    }
  }
  md.push("");

  md.push("## 映射提案細節（需人工複核者優先）");
  md.push("");
  const needsReview = report.proposals.filter((p) => p.needsHumanReview);
  if (needsReview.length === 0) {
    md.push("（無需人工複核的提案）");
  } else {
    md.push(`共 ${needsReview.length} 筆需人工複核`);
    md.push("| 源年度 | 源代碼 | 目標年度 | 目標代碼 | 狀態 | 置信度 | 依據 |");
    md.push("|--------|--------|----------|----------|------|--------|------|");
    for (const p of needsReview.slice(0, 50)) {
      md.push(
        `| ${p.sourceYear} | ${p.sourceCode} | ${p.targetYear} | ${p.targetCode ?? "—"} | ${p.status} | ${p.confidence} | ${p.basis.join("; ")} |`,
      );
    }
    if (needsReview.length > 50) {
      md.push(`（... 共 ${needsReview.length} 筆，僅顯示前 50 筆）`);
    }
  }
  md.push("");

  md.push("## 已確認映射");
  md.push("");
  const confirmed = report.proposals.filter((p) => p.status === "confirmed");
  if (confirmed.length === 0) {
    md.push("（無已確認映射）");
  } else {
    md.push(`共 ${confirmed.length} 筆`);
    md.push("| 源年度 | 源代碼 | 目標年度 | 目標代碼 | 目標系名 |");
    md.push("|--------|--------|----------|----------|--------|");
    for (const p of confirmed.slice(0, 50)) {
      md.push(`| ${p.sourceYear} | ${p.sourceCode} | ${p.targetYear} | ${p.targetCode ?? "—"} | ${p.targetName ?? "—"} |`);
    }
    if (confirmed.length > 50) {
      md.push(`（... 共 ${confirmed.length} 筆，僅顯示前 50 筆）`);
    }
  }
  md.push("");

  md.push("## 政策聲明");
  md.push("");
  md.push("- 代碼重編嫌疑必須經人工確認後才能使用。");
  md.push("- 只憑代碼相同不足以建立跨年關聯（代碼可能重編）。");
  md.push("- 所有映射為研究用途，不得匯入正式表。");
  md.push("");

  fs.writeFileSync(mdPath, md.join("\n") + "\n");

  return { jsonPath, mdPath };
}

async function main(): Promise<void> {
  const outDir = arg("--out") ?? path.join("data", "research", "p63");

  console.log("P6.3 跨年度映射 CLI");
  console.log(`  輸出目錄：${outDir}`);
  console.log("");

  const rows = loadYearRows();
  console.log(`  年度行數：${rows.length}`);

  const report = buildCrossYearMapping(rows);
  const { jsonPath, mdPath } = writeReport(report, outDir);

  console.log("");
  console.log("=== P6.3 跨年度映射結果 ===");
  console.log(`映射提案總數：${report.summary.totalProposals}`);
  console.log(`已確認：${report.summary.confirmed}`);
  console.log(`代碼重編嫌疑：${report.summary.codeReuseSuspected}`);
  console.log(`未解決：${report.summary.unresolved}`);
  console.log(`需人工複核：${report.summary.needsHumanReview}`);
  console.log("");
  console.log("代碼重編案例：");
  for (const c of report.codeReuseCases) {
    console.log(`  代碼 ${c.code} (學校 ${c.schoolCode})：年份 ${c.years.join(", ")}`);
  }
  console.log("");
  console.log(`報告已輸出：`);
  console.log(`  JSON：${jsonPath}`);
  console.log(`  Markdown：${mdPath}`);
  console.log("");
  console.log("正式資料未變更（read-only）。");
}

main().catch((e: unknown) => {
  console.error("P6.3 跨年度映射失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
