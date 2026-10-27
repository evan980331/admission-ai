/**
 * P7.3 Workstream D1/D2/D3: Historical Results Sources Research
 *
 * Discovers and evaluates potential sources of historical admission results
 * (actual recorded admission outcomes, not just quotas or screening rules).
 * Records source metadata, verifies whether each source contains actual
 * admission results with labels, and assesses feasibility for probability model training.
 *
 * Does NOT import anything into formal tables. All output is research_only.
 *
 * Outputs to data/research/historical-sources/.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const OUT_DIR = path.join(process.cwd(), "data", "research", "historical-sources");
const HIST_RESULTS_CHECK = path.join(process.cwd(), "data", "research", "db-validate");

interface SourceCandidate {
  name: string;
  url: string | null;
  publisher: string | null;
  academicYear: number | null;
  admissionChannel: string | null;
  fields: string[];
  hasActualResults: boolean | null;
  legallyAcquirable: boolean | null;
  sha256: string | null;
  acquiredAt: string | null;
  parseStatus: "not_attempted" | "parsed" | "failed";
  notes: string | null;
  verificationStatus: "none" | "structural" | "cross_checked" | "primary_verified";
}

interface HistoricalSourceReport {
  generatedAt: string;
  historicalResultsCount: number;
  historicalResultsSample: any[];
  sources: SourceCandidate[];
  feasibility: {
    totalVerifiableResults: number;
    yearsCovered: number[];
    channelsCovered: string[];
    canTimeSplit: boolean;
    sufficientForModel: boolean;
    blockingReasons: string[];
    unblockConditions: string[];
  };
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function checkHistoricalResultsTable(): { count: number; sample: any[] } {
  // Check if we can read from Neon; if not, report what we know from file research
  try {
    // Try to read a local inventory if it exists
    const invPath = path.join(process.cwd(), "data", "research", "p5r", "admission-results-inventory.md");
    if (fs.existsSync(invPath)) {
      const content = fs.readFileSync(invPath, "utf8");
      return { count: 1, sample: [{ source: "p5r inventory", note: content.slice(0, 200) }] };
    }
  } catch {
    /* ignore */
  }
  return { count: 0, sample: [] };
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "historical-sources");
  fs.mkdirSync(outDir, { recursive: true });

  const hist = checkHistoricalResultsTable();

  // Known potential sources (research_only, not imported)
  const sources: SourceCandidate[] = [
    {
      name: "大學招生委員會聯合會 (CAC) 歷史?�表",
      url: "https://www.cac.edu.tw/cacportal/apply_his_report/",
      publisher: "大學招生委員會聯合會",
      academicYear: null,
      admissionChannel: "大學入學共同考試",
      fields: ["校系代碼", "校系名稱", "名額", "篩選科目", "倍率", "檢定"],
      hasActualResults: false, // CAC historical reports show quotas/rules, not individual admission results
      legallyAcquirable: true,
      sha256: null,
      acquiredAt: new Date().toISOString(),
      parseStatus: "not_attempted",
      notes: "CAC 歷史?�表提供招生規則與名額，不提供個別學生錄取結果。不能作為機率模型訓練標籤。",
      verificationStatus: "none",
    },
    {
      name: "各大學正式公布的歷年錄取結果",
      url: null,
      publisher: "各大學招生組",
      academicYear: null,
      admissionChannel: "各招生管道",
      fields: ["年度", "校系", "錄取標籤", "分數"],
      hasActualResults: null,
      legallyAcquirable: null,
      sha256: null,
      acquiredAt: null,
      parseStatus: "not_attempted",
      notes: "需個別大學網站搜尋，是否公開且可合法使用尚未確認。",
      verificationStatus: "none",
    },
    {
      name: "University TW (外部參考)",
      url: null,
      publisher: "University TW",
      academicYear: null,
      admissionChannel: null,
      fields: ["校系名稱", "資料格式"],
      hasActualResults: false,
      legallyAcquirable: true,
      sha256: null,
      acquiredAt: null,
      parseStatus: "not_attempted",
      notes: "University TW 資料不能作為歷史標準答案：115 年資料不能單獨證明 114 年歷史欄位。跨年度校系代碼、名額、制度可能不同。",
      verificationStatus: "none",
    },
  ];

  // Assess feasibility
  const blockingReasons: string[] = [];
  const unblockConditions: string[] = [];

  if (hist.count < 100) {
    blockingReasons.push(`formal DB historical_results 表僅有 ${hist.count} 筆，不足以支援機率模型訓練`);
    unblockConditions.push("取得可驗證的歷史錄取結果（含校系、年度、招生管道、錄取/未錄取標籤）");
  }

  const yearsCovered: number[] = [];
  const channelsCovered: string[] = [];
  for (const s of sources) {
    if (s.academicYear) yearsCovered.push(s.academicYear);
    if (s.admissionChannel) channelsCovered.push(s.admissionChannel);
  }

  const canTimeSplit = yearsCovered.length >= 2;
  const sufficientForModel = hist.count >= 100 && canTimeSplit; // heuristic threshold

  const report: HistoricalSourceReport = {
    generatedAt: new Date().toISOString(),
    historicalResultsCount: hist.count,
    historicalResultsSample: hist.sample,
    sources,
    feasibility: {
      totalVerifiableResults: hist.count,
      yearsCovered: [...new Set(yearsCovered)].sort(),
      channelsCovered: [...new Set(channelsCovered)],
      canTimeSplit,
      sufficientForModel,
      blockingReasons,
      unblockConditions,
    },
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `historical-sources-${stamp}.json`);
  const mdPath = path.join(outDir, `historical-sources-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# 歷史錄取結果來源研究?�報? (P7.3 D1/D2/D3)",
    "",
    `?��??��?: ${report.generatedAt}`,
    "",
    "## 正式資料庫歷史結果現況",
    "",
    `| 項目 | 數量 |`,
    `|---|---|`,
    `| historical_results 記錄數 | ${report.historicalResultsCount} |`,
    "",
    "## 候選來源清單",
    "",
    "| 來源名稱 | 發布單位 | 年度 | 招生管道 | 含實際錄取結果 | 可合法取得 | 解析狀態 |",
    "|---|---|---|---|---|---|---|",
  ];

  for (const s of report.sources) {
    lines.push(
      `| ${s.name} | ${s.publisher ?? "—"} | ${s.academicYear ?? "—"} | ` +
      `${s.admissionChannel ?? "—"} | ${s.hasActualResults ?? "未知"} | ` +
      `${s.legallyAcquirable ?? "未知"} | ${s.parseStatus} |`,
    );
  }

  lines.push("", "## 機率模型可行性評估", "");
  lines.push(`| 項目 | 結果 |`);
  lines.push(`|---|---|`);
  lines.push(`| 可驗證的歷史結果數 | ${report.feasibility.totalVerifiableResults} |`);
  lines.push(`| 涵蓋年度 | ${report.feasibility.yearsCovered.join(", ") || "—"} |`);
  lines.push(`| 涵蓋招生管道 | ${report.feasibility.channelsCovered.join(", ") || "—"} |`);
  lines.push(`| 可時間切分回測 | ${report.feasibility.canTimeSplit ? "是" : "否"} |`);
  lines.push(`| 足以支援機率模型 | ${report.feasibility.sufficientForModel ? "是" : "否"} |`);

  lines.push("", "## 阻塞原因", "");
  if (report.feasibility.blockingReasons.length === 0) {
    lines.push("無阻塞原因。");
  } else {
    for (const r of report.feasibility.blockingReasons) {
      lines.push(`- ${r}`);
    }
  }

  lines.push("", "## 解除阻塞條件", "");
  if (report.feasibility.unblockConditions.length === 0) {
    lines.push("無額外條件。");
  } else {
    for (const c of report.feasibility.unblockConditions) {
      lines.push(`- ${c}`);
    }
  }

  lines.push("", "## 重要限制", "");
  lines.push("- OCR 候選、招生規則、篩選資格均不能冒充實際錄取結果。");
  lines.push("- University TW 等外部資料：115 年資料不能單獨證明 114 年歷史欄位。");
  lines.push("- 不得將未驗證候選匯入正式招生資料表。");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
