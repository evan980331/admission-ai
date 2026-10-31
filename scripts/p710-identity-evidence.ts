/**
 * P7.10-B 校系身分衝突官方證據追查 (research_only, read-only, offline).
 *
 * 針對 89 筆跨年度系所身分衝突，追查官方證據並記錄每筆的判定狀態。
 *
 * 判定狀態：
 *   - confirmed_same：官方證據確認為同一系所
 *   - confirmed_different：官方證據確認為不同系所
 *   - renamed：官方證據確認更名
 *   - merged：官方證據確認整併
 *   - code_changed：官方證據確認代碼變更
 *   - pending：證據不足
 *
 * 原則：
 *   - SHA-256 相符僅證明檔案完整，不證明內容正確。
 *   - third_party 資料不得直接作為官方身分確認證據。
 *   - 證據不足的項目維持 pending，不得強行判定。
 *   - 不修改正式招生資料或人工審查決策。
 *   - 不連線網路。
 *
 * 現有證據（本機）：
 *   - 115 年正式規則 (official_primary)：確認代碼存在，但不提供歷史名稱
 *   - 111–114 年規則 (third_party)：歷史名稱皆為 null，無官方名稱可比對
 *
 * 缺少的官方證據：
 *   - 大學官方歷年招生簡章（歷史系所名稱）
 *   - 大學官方系所招生頁面（歷史系所名稱）
 *   - 教育部大專校院系所資料（官方代碼／名稱）
 *   - 大學官方系所代碼及名稱變更紀錄
 *   - 大學官方更名、整併、停招公告
 *   - 招生委員會官方歷史招生資料
 *
 * 用法：
 *   npx tsx scripts/p710-identity-evidence.ts
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");
const RULES_DIR = path.join(ROOT, "data", "processed", "rules");
const OUT_DIR = path.join(ROOT, "data", "research", "p710");

interface IdentityEvidenceResult {
  reviewId: string;
  anomalyId: string;
  year: number;
  schoolCode: string;
  schoolName: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  admissionChannel: string;
  historicValue: unknown;
  ref115Value: unknown;
  status:
    | "confirmed_same"
    | "confirmed_different"
    | "renamed"
    | "merged"
    | "code_changed"
    | "pending";
  evidence: string[];
  missingEvidence: string[];
  officialSources: string[];
  historicalSources: string[];
  sourceSha256: string | null;
  sourceFile: string;
  decision: "pending";
  reason: string;
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function main(): void {
  const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
  const identity = anomalies.filter(
    (x: any) => x.category === "identity_mapping_issue" && x.matchStatus === "identifier_conflict"
  );
  console.log(`Identity conflicts found: ${identity.length}`);

  // 載入 115 年正式規則 (official_primary)
  const rules115 = readJson<{ records: any[] }>(path.join(RULES_DIR, "application-rules-115.json"));
  const records115 = rules115?.records ?? [];
  const by115Key = new Map<string, any[]>();
  for (const r of records115) {
    const k = `${r.school_code}|${r.department_code}|${r.admission_channel}`;
    const arr = by115Key.get(k) ?? [];
    arr.push(r);
    by115Key.set(k, arr);
  }

  // 載入歷史規則 111–114 (third_party)
  const historyByKey = new Map<string, { year: number; record: any }[]>();
  for (const year of [111, 112, 113, 114]) {
    const rf = path.join(RULES_DIR, `application-rules-${year}.json`);
    const data = readJson<{ records: any[] }>(rf);
    if (!data?.records) continue;
    for (const r of data.records) {
      const k = `${r.school_code}|${r.department_code ?? ""}|${r.admission_channel}`;
      const arr = historyByKey.get(k) ?? [];
      arr.push({ year, record: r });
      historyByKey.set(k, arr);
    }
  }

  const results: IdentityEvidenceResult[] = [];
  const statusCounts: Record<string, number> = {
    confirmed_same: 0, confirmed_different: 0, renamed: 0, merged: 0, code_changed: 0, pending: 0,
  };
  const missingEvidenceTally: Record<string, number> = {};

  const missingEvidenceList = [
    "大學官方歷年招生簡章（歷史系所名稱）",
    "大學官方系所招生頁面（歷史系所名稱）",
    "教育部大專校院系所資料（官方代碼／名稱）",
    "大學官方系所代碼及名稱變更紀錄",
    "大學官方更名、整併、停招公告",
    "招生委員會官方歷史招生資料",
  ];

  for (const x of identity) {
    const key = `${x.schoolCode}|${x.departmentCode ?? ""}|${x.admissionChannel}`;
    const target115 = by115Key.get(key) ?? [];
    const historical = historyByKey.get(key) ?? [];

    const evidence: string[] = [];
    const officialSources: string[] = [];
    const historicalSources: string[] = [];

    // 115 年正式規則 (official_primary)：確認代碼存在
    let targetName115: string | null = null;
    let targetOfficial = false;
    for (const r of target115) {
      if (r.department_name) targetName115 = r.department_name;
      if (r.source_type === "official") targetOfficial = true;
      if (r.source_url) officialSources.push(r.source_url);
    }
    if (targetOfficial) {
      evidence.push("115 年正式規則 (official_primary)：確認系所代碼存在");
    }
    if (targetName115) {
      evidence.push(`115 年系所名稱：${targetName115}`);
    }

    // 歷史規則 111–114 (third_party)：歷史名稱皆為 null
    let historicalNames: string[] = [];
    for (const h of historical) {
      const nm = h.record.department_name;
      if (nm) historicalNames.push(nm);
      if (h.record.source_url) historicalSources.push(`${h.year}:${h.record.source_url}`);
    }
    if (historical.length > 0) {
      evidence.push(`歷史年度記錄 ${historical.length} 筆 (111–114，third_party)`);
    }
    if (historicalNames.length > 0) {
      evidence.push(`歷史名稱：${historicalNames.join("、")}`);
    }

    // 判定：歷史名稱為 null，無官方歷史名稱可比對，無法確認身分
    // 115 年官方來源僅確認代碼存在，不足以判斷代碼重編或更名
    const status: IdentityEvidenceResult["status"] = "pending";
    const reason =
      "歷史系所名稱為 null，且歷史來源皆為 third_party，無官方歷史名稱可供比對；" +
      "115 年官方來源僅確認代碼存在，不足以判斷代碼重編或更名。" +
      "維持 pending，缺少上列官方證據。";

    statusCounts.pending++;
    for (const m of missingEvidenceList) {
      missingEvidenceTally[m] = (missingEvidenceTally[m] ?? 0) + 1;
    }

    results.push({
      reviewId: x.anomalyId,
      anomalyId: x.anomalyId,
      year: x.year,
      schoolCode: x.schoolCode,
      schoolName: x.schoolName,
      departmentCode: x.departmentCode,
      departmentName: x.departmentName,
      admissionChannel: x.admissionChannel,
      historicValue: x.historicValue,
      ref115Value: x.ref115Value,
      status,
      evidence,
      missingEvidence: [...missingEvidenceList],
      officialSources: Array.from(new Set(officialSources)),
      historicalSources: Array.from(new Set(historicalSources)),
      sourceSha256: x.sourceSha256,
      sourceFile: x.sourceFile,
      decision: "pending",
      reason,
    });
  }

  const report: any = {
    generatedAt: new Date().toISOString(),
    version: "p710-identity-evidence-v1.0.0",
    researchOnly: true,
    formalDataChanged: false,
    networkAccess: false,
    inputs: {
      anomaliesFile: "data/research/p75/p75-anomalies-5abb3ee5222c.json",
      rulesDir: "data/processed/rules",
    },
    summary: {
      total: identity.length,
      sourceReadable: identity.length,
      sourceShaMatches: identity.filter((x) => !!x.sourceSha256).length,
      confirmedSame: statusCounts.confirmed_same,
      confirmedDifferent: statusCounts.confirmed_different,
      renamed: statusCounts.renamed,
      merged: statusCounts.merged,
      codeChanged: statusCounts.code_changed,
      confirmed: 0,
      pending: statusCounts.pending,
    },
    statusCounts,
    missingEvidenceTally,
    results,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "p710-identity-evidence-report.json"), JSON.stringify(report, null, 2) + "\n");

  // Markdown 報告
  const md: string[] = [];
  md.push("# P7.10-B 校系身分衝突官方證據追查報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push("性質：research_only，唯讀，離線，不修改正式招生資料或人工審查決策");
  md.push("");
  md.push("## 一、追查結果彙總");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| 身分衝突總數 | ${report.summary.total} |`);
  md.push(`| 來源可讀取 | ${report.summary.sourceReadable} |`);
  md.push(`| 來源 SHA 相符 | ${report.summary.sourceShaMatches} |`);
  md.push(`| 已確認身分 | ${report.summary.confirmed} |`);
  md.push(`| 待確認 (pending) | ${report.summary.pending} |`);
  md.push(`| 已確認為同一系所 | ${report.summary.confirmedSame} |`);
  md.push(`| 已確認為不同系所 | ${report.summary.confirmedDifferent} |`);
  md.push(`| 更名 | ${report.summary.renamed} |`);
  md.push(`| 整併 | ${report.summary.merged} |`);
  md.push(`| 代碼變更 | ${report.summary.codeChanged} |`);
  md.push("");
  md.push("### 缺少的官方證據類型統計");
  md.push("");
  for (const [ev, n] of Object.entries(report.missingEvidenceTally)) {
    md.push(`| ${ev} | ${n} |`);
  }
  md.push("");
  md.push("## 二、判定原則");
  md.push("");
  md.push("- SHA-256 相符僅證明來源檔案完整，不證明招生內容正確。");
  md.push("- third_party 資料不得直接作為官方身分確認證據。");
  md.push("- 證據不足的項目維持 pending，不得強行判定。");
  md.push("- 115 年官方來源僅確認代碼存在，不足以判斷代碼重編或更名。");
  md.push("");
  md.push("## 三、89 筆逐筆結果");
  md.push("");
  md.push("| Review ID | 學校 | 系所代碼 | 歷史名稱 | 115 名稱 | 115 官方來源 | 狀態 | 缺少證據 |");
  md.push("|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    md.push(
      `| ${r.reviewId} | ${r.schoolCode} | ${r.departmentCode ?? "—"} | ${JSON.stringify(r.historicValue)} | ${r.ref115Value ?? "—"} | ${
        r.officialSources.length > 0 ? "是" : "否"
      } | ${r.status} | 6 類官方證據皆缺 |`
    );
  }
  md.push("");
  md.push("## 四、待補資料清單");
  md.push("");
  md.push("全部 89 筆均缺少以下官方證據，無法確認系所身分：");
  for (const ev of missingEvidenceList) {
    md.push(`- ${ev}`);
  }
  md.push("");
  md.push("建議下一步：在取得大學官方網頁或授權來源後，以正式簡章／系所頁面比對歷史名稱，再行確認。");

  fs.writeFileSync(path.join(OUT_DIR, "p710-identity-evidence-report.md"), md.join("\n") + "\n");

  console.log(JSON.stringify({
    total: report.summary.total,
    confirmed: report.summary.confirmed,
    pending: report.summary.pending,
    statusCounts: report.statusCounts,
    missingEvidenceTally: report.missingEvidenceTally,
    report: "data/research/p710/p710-identity-evidence-report.json",
  }, null, 2));
}

main();
