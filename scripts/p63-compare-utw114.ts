/**
 * P6.3 UTW-114 comparison CLI (research_only, read-only).
 *
 * Compares UTW-114 third-party TSV data against available official/university
 * sources for year 114. Produces a comparison report in JSON and Markdown.
 *
 * Does NOT modify production schema, does NOT import data, does NOT
 * promote third-party data to official tier.
 *
 * Usage:
 *   npx tsx scripts/p63-compare-utw114.ts [--utw data/.../utw-114.tsv] [--out data/research/p63]
 */

import fs from "node:fs";
import path from "node:path";
import {
  loadUtw114TsvFile,
  compareUtw114AgainstOfficial,
  type Utw114ComparisonReport,
  type OfficialSourceRecord,
} from "../src/data/historical/utw114-comparator";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/**
 * Build official source records from already-processed university data
 * files for year 114. Reads the processed JSON files.
 */
function loadOfficialRecordsFor114(): OfficialSourceRecord[] {
  const records: OfficialSourceRecord[] = [];

  // NCHU 114 selection stats
  const nchuPath = path.join(
    ROOT, "data", "processed", "results", "nchu-selection-114.json",
  );
  try {
    const nchu = JSON.parse(fs.readFileSync(nchuPath, "utf8"));
    const recs = nchu.records ?? {};
    // admission_outcome
    for (const r of (recs.admission_outcome ?? [])) {
      records.push({
        sourceId: "nchu-114-selection-stats",
        sourceName: "NCHU 114 S4-B selection statistics",
        sourceTier: "university",
        schoolCode: r.school_code ?? "003",
        departmentCode: r.department_code ?? null,
        departmentName: r.department_name ?? null,
        quota: typeof r.quota === "number" ? r.quota : null,
        applicants: typeof r.applicants === "number" ? r.applicants : null,
        admitted: typeof r.primary_admitted === "number" ? r.primary_admitted : null,
        admissionChannel: r.admission_channel ?? null,
        dataType: r.data_type ?? "admission_outcome",
        verificationStatus: r.verification_status ?? "verified_result",
      });
    }
    // stage1_screening_result
    for (const r of (recs.stage1_screening_result ?? [])) {
      records.push({
        sourceId: "nchu-114-selection-stats",
        sourceName: "NCHU 114 S4-B selection statistics",
        sourceTier: "university",
        schoolCode: r.school_code ?? "003",
        departmentCode: r.department_code ?? null,
        departmentName: r.department_name ?? null,
        quota: typeof r.quota === "number" ? r.quota : null,
        applicants: typeof r.applicants === "number" ? r.applicants : null,
        admitted: typeof r.primary_admitted === "number" ? r.primary_admitted : null,
        admissionChannel: r.admission_channel ?? null,
        dataType: r.data_type ?? "stage1_screening",
        verificationStatus: r.verification_status ?? "verified_result",
      });
    }
  } catch {
    // NCHU data not available, skip
  }

  // NCCU 114 admission stats
  const nccuPath = path.join(
    ROOT, "data", "processed", "results", "nccu-admission-114.json",
  );
  try {
    const nccu = JSON.parse(fs.readFileSync(nccuPath, "utf8"));
    for (const r of (nccu.records ?? [])) {
      records.push({
        sourceId: "nccu-114-admission-stats",
        sourceName: "NCCU 114 admission statistics PDF",
        sourceTier: "university",
        schoolCode: r.school_code ?? "006",
        departmentCode: r.department_code ?? null,
        departmentName: r.department_name ?? null,
        quota: typeof r.quota === "number" ? r.quota : null,
        applicants: null,
        admitted: typeof r.primary_admitted === "number" ? r.primary_admitted : null,
        admissionChannel: r.admission_channel ?? null,
        dataType: r.data_type ?? "admission_outcome",
        verificationStatus: r.verification_status ?? "verified_result",
      });
    }
  } catch {
    // NCCU data not available, skip
  }

  // NTU 114 multiadmit
  const ntuPath = path.join(
    ROOT, "data", "processed", "results", "ntu-multiadmit-114.json",
  );
  try {
    const ntu = JSON.parse(fs.readFileSync(ntuPath, "utf8"));
    for (const r of (ntu.records ?? [])) {
      records.push({
        sourceId: "ntu-114-multiadmit",
        sourceName: "NTU 114 multi-admit registration statistics",
        sourceTier: "university",
        schoolCode: r.school_code ?? "001",
        departmentCode: r.department_code ?? null,
        departmentName: r.department_name_raw ?? null,
        quota: null,
        applicants: null,
        admitted: typeof r.admitted === "number" ? r.admitted : null,
        admissionChannel: r.admission_channel ?? null,
        dataType: r.data_type ?? "admission_outcome",
        verificationStatus: r.verification_status ?? "verified_result",
      });
    }
  } catch {
    // NTU data not available, skip
  }

  return records;
}

function writeReport(report: Utw114ComparisonReport, outDir: string): {
  jsonPath: string;
  mdPath: string;
} {
  fs.mkdirSync(outDir, { recursive: true });

  const runId = require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(report) + report.generatedAt)
    .digest("hex")
    .slice(0, 12);

  const jsonPath = path.join(outDir, `p63-utw114-compare-${runId}.json`);
  const mdPath = path.join(outDir, `p63-utw114-compare-${runId}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");

  const md: string[] = [];
  md.push("# P6.3 UTW-114 第三方來源比對報告（114 年）");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`比對器版本：${report.comparatorVersion}`);
  md.push(`研究性質：research_only，第三方來源維持 third_party 層級，不升格為官方`);
  md.push("");

  md.push("## 比對彙總");
  md.push("");
  md.push("| 指標 | 數量 |");
  md.push("|------|------|");
  md.push(`| UTW-114 總列數 | ${report.totalUtwRows} |`);
  md.push(`| 官方來源記錄總數 | ${report.totalOfficialRecords} |`);
  md.push(`| 一致 (consistent) | ${report.byBucket.consistent} |`);
  md.push(`| 衝突 (inconsistent) | ${report.byBucket.inconsistent} |`);
  md.push(`| 無法配對 (unmatched) | ${report.byBucket.unmatched} |`);
  md.push(`| 證據不足 (insufficient_evidence) | ${report.byBucket.insufficient_evidence} |`);
  md.push("");

  md.push("### 官方來源分布");
  md.push("");
  const officialBySource: Record<string, number> = {};
  for (const r of report.records) {
    for (const m of r.officialMatches) {
      officialBySource[m.sourceId] = (officialBySource[m.sourceId] ?? 0) + 1;
    }
  }
  if (Object.keys(officialBySource).length === 0) {
    md.push("（無官方來源記錄）");
  } else {
    md.push("| 官方來源 | 比對筆數 |");
    md.push("|----------|----------|");
    for (const [sourceId, count] of Object.entries(officialBySource)) {
      md.push(`| ${sourceId} | ${count} |`);
    }
  }
  md.push("");

  md.push("## 比對結果細節");
  md.push("");
  md.push("### 一致（consistent）");
  md.push(`共 ${report.consistentRows.length} 筆`);
  if (report.consistentRows.length > 0) {
    md.push("| 代碼 | UTW 系名 | 官方來源 | 匹配筆數 |");
    md.push("|------|----------|----------|----------|");
    for (const r of report.consistentRows.slice(0, 50)) {
      const sources = r.officialMatches.map((m) => m.sourceId).join(", ");
      md.push(`| ${r.code} | ${r.utwName ?? "—"} | ${sources} | ${r.consistentCount} |`);
    }
    if (report.consistentRows.length > 50) {
      md.push(`（... 共 ${report.consistentRows.length} 筆，僅顯示前 50 筆）`);
    }
  }
  md.push("");

  md.push("### 衝突（inconsistent）");
  md.push(`共 ${report.inconsistentRows.length} 筆`);
  if (report.inconsistentRows.length > 0) {
    md.push("| 代碼 | UTW 系名 | 衝突原因 |");
    md.push("|------|----------|----------|");
    for (const r of report.inconsistentRows.slice(0, 50)) {
      md.push(`| ${r.code} | ${r.utwName ?? "—"} | ${r.basis.join("; ")} |`);
    }
    if (report.inconsistentRows.length > 50) {
      md.push(`（... 共 ${report.inconsistentRows.length} 筆，僅顯示前 50 筆）`);
    }
  }
  md.push("");

  md.push("### 無法配對（unmatched）");
  md.push(`共 ${report.unmatchedRows.length} 筆`);
  if (report.unmatchedRows.length > 0) {
    md.push("| 代碼 | UTW 系名 | 原因 |");
    md.push("|------|----------|------|");
    for (const r of report.unmatchedRows.slice(0, 50)) {
      md.push(`| ${r.code} | ${r.utwName ?? "—"} | ${r.basis.join("; ")} |`);
    }
    if (report.unmatchedRows.length > 50) {
      md.push(`（... 共 ${report.unmatchedRows.length} 筆，僅顯示前 50 筆）`);
    }
  }
  md.push("");

  md.push("### 證據不足（insufficient_evidence）");
  md.push(`共 ${report.insufficientEvidenceRows.length} 筆`);
  if (report.insufficientEvidenceRows.length > 0) {
    md.push("| 代碼 | UTW 系名 | 原因 |");
    md.push("|------|----------|------|");
    for (const r of report.insufficientEvidenceRows.slice(0, 50)) {
      md.push(`| ${r.code} | ${r.utwName ?? "—"} | ${r.basis.join("; ")} |`);
    }
    if (report.insufficientEvidenceRows.length > 50) {
      md.push(`（... 共 ${report.insufficientEvidenceRows.length} 筆，僅顯示前 50 筆）`);
    }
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
  md.push("- UTW-114 為第三方來源，維持 third_party 層級。");
  md.push("- 比對一致不代表升格為官方。");
  md.push("- 無法配對的列不得匯入正式表。");
  md.push("- 所有比對結果為研究用途，不宣稱準確率。");
  md.push("");

  fs.writeFileSync(mdPath, md.join("\n") + "\n");

  return { jsonPath, mdPath };
}

async function main(): Promise<void> {
  const utwPath = arg("--utw") ?? path.join(
    ROOT, "data", "research", "p5r", "acquired", "university-tw-114-results.tsv",
  );
  const outDir = arg("--out") ?? path.join("data", "research", "p63");

  console.log("P6.3 UTW-114 比對 CLI");
  console.log(`  UTW 檔案：${utwPath}`);
  console.log(`  輸出目錄：${outDir}`);
  console.log("");

  const utwRows = loadUtw114TsvFile(utwPath);
  console.log(`  UTW 列數：${utwRows.length}`);

  const officialRecords = loadOfficialRecordsFor114();
  console.log(`  官方來源記錄數：${officialRecords.length}`);

  const report = compareUtw114AgainstOfficial(utwRows, officialRecords);
  const { jsonPath, mdPath } = writeReport(report, outDir);

  console.log("");
  console.log("=== P6.3 UTW-114 比對結果 ===");
  console.log(`一致：${report.byBucket.consistent}`);
  console.log(`衝突：${report.byBucket.inconsistent}`);
  console.log(`無法配對：${report.byBucket.unmatched}`);
  console.log(`證據不足：${report.byBucket.insufficient_evidence}`);
  console.log("");
  console.log(`報告已輸出：`);
  console.log(`  JSON：${jsonPath}`);
  console.log(`  Markdown：${mdPath}`);
  console.log("");
  console.log("正式資料未變更（read-only）。");
}

main().catch((e: unknown) => {
  console.error("P6.3 UTW-114 比對失敗:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
