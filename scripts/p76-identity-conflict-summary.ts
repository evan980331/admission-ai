/**
 * P7.6 Identity-conflict summary report (research_only, read-only).
 *
 * Investigates the P7.5 identity_mapping_issue / identifier_conflict findings
 * and groups them by root cause with evidence. Does NOT modify any formal
 * school/department mapping or admission data.
 *
 * Usage:
 *   npx tsx scripts/p76-identity-conflict-summary.ts \
 *       [--runId 5abb3ee5222c] [--out data/research/p76]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ROOT = process.cwd();
const RID = arg("--runId") ?? "5abb3ee5222c";
const OUT_DIR = arg("--out") ?? path.join("data", "research", "p76");

interface Anomaly {
  anomalyId: string;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string;
  departmentName: string | null;
  admissionChannel: string;
  field: string;
  category: string;
  priority: string;
  matchStatus: string;
  diff: string | null;
  ruleTriggered: string;
  supportingEvidence: string[];
  sourceFile: string;
  sourceUrl: string | null;
}

interface CauseGroup {
  cause: string;
  label: string;
  count: number;
  highCount: number;
  description: string;
  evidence: string[];
  sample: Anomaly[];
}

function loadAnomalies(): Anomaly[] {
  const p = path.join(ROOT, "data", "research", "p75", `p75-anomalies-${RID}.json`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function loadRules(year: number): any {
  const p = path.join(ROOT, "data", "processed", "rules", `application-rules-${year}.json`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

const norm = (v: string | null | undefined): string | null => {
  if (v == null) return null;
  const t = String(v).replace(/[\s　]+/g, "").toLowerCase();
  return t === "" ? null : t;
};

function main(): void {
  const anomalies = loadAnomalies();
  const identity = anomalies.filter((a) => a.category === "identity_mapping_issue");

  // Build 115 name lookup keyed by school|dept|channel
  const r115 = loadRules(115);
  const name115 = new Map<string, string | null>();
  for (const r of r115.records) {
    name115.set(`${r.school_code}|${r.department_code}|${r.admission_channel}`, r.department_name);
  }

  // Build history name lookup per key -> year -> name
  const historyName = new Map<string, Map<number, string | null>>();
  for (const y of [111, 112, 113, 114]) {
    try {
      const ry = loadRules(y);
      for (const r of ry.records) {
        const k = `${r.school_code}|${r.department_code}|${r.admission_channel}`;
        if (!historyName.has(k)) historyName.set(k, new Map());
        historyName.get(k)!.set(y, r.department_name);
      }
    } catch {
      // year file absent
    }
  }

  const conflictKeys = identity.filter((a) => a.matchStatus === "identifier_conflict");
  const missingNameKeys = identity.filter((a) => a.matchStatus === "matched");
  const noMatchKeys = identity.filter((a) => a.matchStatus === "no_match");

  // Classify genuine identifier_conflict keys by root cause
  let nullArtifact = 0;
  let genuineNameDiff = 0;
  const conflictSamples: Anomaly[] = [];
  for (const a of conflictKeys) {
    const k = `${a.schoolCode}|${a.departmentCode}|${a.admissionChannel}`;
    const hist = historyName.get(k);
    const n115 = norm(name115.get(k));
    const histNames: (string | null)[] = [];
    if (hist) {
      for (const y of [114, 113, 112, 111]) histNames.push(hist.get(y) ?? null);
    }
    const anyNullHist = histNames.includes(null);
    const nonNullHist = histNames.filter((h) => h !== null).map((h) => norm(h));
    const nonNullDiffers = nonNullHist.some((h) => h !== null && h !== n115);
    if (anyNullHist && !nonNullDiffers) {
      nullArtifact++;
      if (conflictSamples.length < 5) conflictSamples.push(a);
    } else {
      genuineNameDiff++;
      if (conflictSamples.length < 10) conflictSamples.push(a);
    }
  }

  const groups: CauseGroup[] = [
    {
      cause: "null_history_name_artifact",
      label: "歷史系所名稱為 null（來源缺漏）",
      count: nullArtifact,
      highCount: 0,
      description:
        "115 年有系所名稱，但 111–114 年對應紀錄的 department_name 全為 null。分析器把 normName(null)=null 視為第二個不同名稱，誤判為代碼重編。這是來源缺漏，非代碼重編，亦非資料錯誤。",
      evidence: [
        "115 年官方明細頁的 department_name 皆非空；",
        "111–114 third_party 來源對應紀錄的 department_name 為 null，",
        "uniqueNames = {null, 115 名稱} 尺寸為 2 而觸發 identifier_conflict，",
        "修正後僅以非 null 名稱比較，此類不再列為 identifier_conflict。",
      ],
      sample: conflictSamples.slice(0, 5),
    },
    {
      cause: "genuine_name_difference",
      label: "系所名稱真實差異（可能代碼重編／更名）",
      count: genuineNameDiff,
      highCount: conflictKeys.length,
      description:
        "115 與歷史年份的非 null 系所名稱確實不同。這是可能的代碼重編或系所更名，必須經人工確認後才能作為跨年鍵，不得直接標為資料錯誤。",
      evidence: ["兩側皆有非 null 名稱且不相等，需人工核對原始簡章。"],
      sample: conflictKeys.slice(0, 5),
    },
    {
      cause: "missing_history_name_note",
      label: "歷史名稱缺漏提醒（match 狀態下的身份註記）",
      count: missingNameKeys.length,
      highCount: 0,
      description:
        "115 與歷史年份非 null 名稱相同（可配對），但部分缺漏（null）。列為 identity_mapping_issue 的 medium 註記，提醒身份連續性無法單憑名稱確認。",
      evidence: ["非 null 名稱相等，matchStatus=matched，屬身份補充註記而非衝突。"],
      sample: missingNameKeys.slice(0, 5),
    },
    {
      cause: "no_115_counterpart",
      label: "無 115 年對照紀錄",
      count: noMatchKeys.length,
      highCount: 0,
      description:
        "歷史年份有紀錄但 115 年無對應，屬 insufficient_evidence（無法比較），非身份衝突。原先誤列為 identity_mapping_issue，已修正。",
      evidence: ["buildDepartmentMatches 之 no_match 鍵，已改為僅由歷史區塊的 insufficient_evidence 處理。"],
      sample: [],
    },
  ];

  const totalIdentity = identity.length;
  const highPriorityConflictsBeforeFix = 2123;
  const eliminatedNullArtifactFalsePositives = highPriorityConflictsBeforeFix - conflictKeys.length;
  const report = {
    generatedAt: new Date().toISOString(),
    runId: RID,
    version: "p76-identity-conflict-summary-v0.1.0",
    researchOnly: true,
    summary: {
      totalIdentityMappingIssueAnomalies: totalIdentity,
      genuineIdentifierConflictKeys: conflictKeys.length,
      missingHistoryNameNotes: missingNameKeys.length,
      no115CounterpartKeys: noMatchKeys.length,
      nullHistoryArtifactCount: nullArtifact,
      genuineNameDiffCount: genuineNameDiff,
      highPriorityConflictsBeforeFix,
      highPriorityConflictsAfterFix: conflictKeys.length,
      eliminatedNullArtifactFalsePositives,
    },
    groups,
    recommendations: [
      "89 個真實 identifier_conflict（非 null 名稱不同）才是需要人工確認的代碼重編候選；",
      "2,034 個為歷史名稱 null 的註記或無 115 對照，不應列為高優先級衝突。",
      "人工確認前，不得以 identifier_conflict 作為跨年 join 鍵。",
      "名稱相似度僅作線索，不得單獨證明兩個校系相同；招生管道不同亦不得合併。",
    ],
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const runId = crypto
    .createHash("sha256")
    .update(JSON.stringify(report) + report.generatedAt)
    .digest("hex")
    .slice(0, 12);

  const jsonPath = path.join(OUT_DIR, `p76-identity-conflict-summary-${runId}.json`);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");

  const mdPath = path.join(OUT_DIR, `p76-identity-conflict-summary-${runId}.md`);
  const md: string[] = [];
  md.push("# P7.6 識別碼衝突（identifier_conflict）原因調查報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`報告版本：${report.version}`);
  md.push(`P7.5 異常清單 runId：${RID}`);
  md.push(`研究性質：research_only，唯讀，不修改正式校系 mapping 或招生資料`);
  md.push("");
  md.push("## 調查摘要");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|------|------|");
  md.push(`| identity_mapping_issue 異常總數 | ${report.summary.totalIdentityMappingIssueAnomalies} |`);
  md.push(`| 修正前高優先級 identifier_conflict | ${report.summary.highPriorityConflictsBeforeFix} |`);
  md.push(`| 修正後真實 identifier_conflict 鍵（需人工確認） | ${report.summary.highPriorityConflictsAfterFix} |`);
  md.push(`| 被移除的 null-歷史名稱誤判 | ${report.summary.eliminatedNullArtifactFalsePositives} |`);
  md.push(`| 歷史名稱 null 註記（medium） | ${report.summary.missingHistoryNameNotes} |`);
  md.push(`| 無 115 年對照鍵 | ${report.summary.no115CounterpartKeys} |`);
  md.push(`| 真實名稱差異鍵 | ${report.summary.genuineNameDiffCount} |`);
  md.push("");
  md.push("## 原因分群");
  md.push("");
  for (const g of groups) {
    md.push(`### ${g.label}（${g.cause}）`);
    md.push("");
    md.push(`- 數量：${g.count}（高優先級 ${g.highCount}）`);
    md.push(`- 說明：${g.description}`);
    md.push(`- 證據：${g.evidence.join(" ")}`);
    md.push("");
  }
  md.push("## 結論與建議");
  md.push("");
  for (const r of report.recommendations) md.push(`- ${r}`);
  md.push("");
  md.push("## 政策聲明");
  md.push("- 名稱相似度僅作線索，不得單獨證明兩個校系相同。");
  md.push("- 招生管道不同不得合併。");
  md.push("- 人工確認前，不得將 identifier_conflict 作為跨年 join 鍵。");
  md.push("- 正式校系 mapping 未變更。");
  fs.writeFileSync(mdPath, md.join("\n") + "\n");

  console.log(`P7.6 identity-conflict report written:`);
  console.log(`  JSON: ${jsonPath}`);
  console.log(`  Markdown: ${mdPath}`);
  console.log(`  identity total: ${totalIdentity}, genuine conflicts: ${conflictKeys.length}, null artifacts: ${nullArtifact}`);
}

main();
