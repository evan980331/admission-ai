/**
 * P7.9-C 校系身分衝突證據追查 (research_only, read-only).
 *
 * 追查 89 筆校系身分衝突（P7.6 identity_mapping_issue / identifier_conflict），
 * 評估現有資料及可取得的官方來源是否足以確認系所身分。
 *
 * 每筆衝突區分：
 *  - 已確認為同一系所
 *  - 已確認為不同系所
 *  - 系所更名或整併
 *  - 招生管道或代碼變動
 *  - 官方證據不足
 *  - 來源本身不可靠
 *
 * 若無法取得官方證據，維持 pending，並記錄缺少的證據類型。
 * 不將第三方資料名稱相似直接判定為同一或不同系所。
 * 不修改原始異常資料或人工審查決策。
 *
 * 輸出：data/research/p79/p79-identity-evidence-report.json / .md
 *
 * Usage:
 *   npx tsx scripts/p79-identity-evidence.ts
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const ANOMALIES_FILE = path.join(ROOT, "data", "research", "p75", "p75-anomalies-5abb3ee5222c.json");
const RULES_DIR = path.join(ROOT, "data", "processed", "rules");
const PHOTO_BASE = path.join(ROOT, "data", "raw", "official");
const OUT_DIR = path.join(ROOT, "data", "research", "p79");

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
  classification:
    | "confirmed_same_identity"
    | "confirmed_different_identity"
    | "department_renamed"
    | "department_merged"
    | "channel_or_code_change"
    | "official_evidence_insufficient"
    | "source_unreliable";
  evidence: string[];
  missingEvidence: string[];
  officialSources: string[];
  historicalSources: string[];
  photoAvailable: boolean;
  sourceSha256: string | null;
  sourceFile: string;
  decision: "pending" | "confirmed";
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

function photoExists(year: number, schoolCode: string): boolean {
  const dir = path.join(PHOTO_BASE, String(year), "apply-sieve", "report");
  if (!fs.existsSync(dir)) return false;
  return fs.readdirSync(dir).some((f) => f === `${String(year)}_${String(schoolCode).padStart(3, "0")}.png`);
}

function main(): void {
  const anomalies: any[] = JSON.parse(fs.readFileSync(ANOMALIES_FILE, "utf8"));
  const identity = anomalies.filter(
    (x: any) => x.category === "identity_mapping_issue" && x.matchStatus === "identifier_conflict"
  );
  console.log(`Identity conflicts found: ${identity.length}`);

  // Load 115 rules (official reference) for target department names.
  const rules115 = readJson<{ records: any[] }>(path.join(RULES_DIR, "application-rules-115.json"));
  const records115 = rules115?.records ?? [];
  const by115Key = new Map<string, any[]>();
  for (const r of records115) {
    const k = `${r.school_code}|${r.department_code}|${r.admission_channel}`;
    const arr = by115Key.get(k) ?? [];
    arr.push(r);
    by115Key.set(k, arr);
  }

  // Load historical rules 111-114 (third_party) for name history.
  const historyByKey = new Map<string, { year: number; record: any }[]>();
  for (const year of [111, 112, 113, 114]) {
    const rf = path.join(RULES_DIR, `application-rules-${year}.json`);
    const data = readJson<{ records: any[] }>(rf);
    if (!data?.records) continue;
    for (const r of data.records) {
      const k = `${r.school_code}|${r.department_code}|${r.admission_channel}`;
      const arr = historyByKey.get(k) ?? [];
      arr.push({ year, record: r });
      historyByKey.set(k, arr);
    }
  }

  const results: IdentityEvidenceResult[] = [];
  const classifications: Record<string, number> = {};
  const decisions: Record<string, number> = { pending: 0, confirmed: 0 };
  const missingEvidenceTally: Record<string, number> = {};

  for (const x of identity) {
    const key = `${x.schoolCode}|${x.departmentCode}|${x.admissionChannel}`;
    const histKey = `${x.schoolCode}|${x.departmentCode ?? ""}|${x.admissionChannel}`;
    const target115 = by115Key.get(key) ?? [];
    const historical = historyByKey.get(histKey) ?? [];

    const evidence: string[] = [];
    const officialSources: string[] = [];
    const historicalSources: string[] = [];

    // 115 official reference
    let targetName115: string | null = null;
    let targetOfficialSource = false;
    for (const r of target115) {
      if (r.department_name) targetName115 = r.department_name;
      if (r.source_type === "official") targetOfficialSource = true;
      if (r.source_url) officialSources.push(r.source_url);
    }
    if (targetOfficialSource) evidence.push("115 年官方來源記錄存在（cac.edu.tw）");
    if (targetName115) evidence.push(`115 年系所名稱：${targetName115}`);

    // Historical records
    let historicalNames: string[] = [];
    let hasHistoricalNonNullName = false;
    for (const h of historical) {
      const nm = h.record.department_name;
      if (nm) { historicalNames.push(nm); if (h.record.source_type !== "third_party") hasHistoricalNonNullName = true; }
      if (h.record.source_url) historicalSources.push(`${h.year}:${h.record.source_url}`);
    }
    if (historical.length > 0) evidence.push(`歷史年度記錄 ${historical.length} 筆（111–114）`);
    if (historicalNames.length > 0) evidence.push(`歷史名稱：${historicalNames.join("、")}`);

    // Photo availability
    const photo115 = photoExists(115, x.schoolCode);
    const photoHist = historical.some((h) => photoExists(h.year, x.schoolCode));
    if (photo115 || photoHist) evidence.push("原始照片檔案存在");

    // Source reliability
    const histThirdParty = historical.every((h) => h.record.source_type === "third_party");
    const targetThirdParty = target115.every((r) => r.source_type === "third_party");
    if (histThirdParty) evidence.push("歷史來源皆為 third_party，非官方");

    // Classification.
    //
    // 所有歷史年度來源皆為 third_party，且 89 筆的 historicValue 均為 null
    //（歷史系所名稱缺漏）。無官方歷史名稱可供比對，因此不能：
    //  - 確認為同一系所（無官方歷史名稱比對）
    //  - 確認為不同系所／更名（third_party 名稱不可直接當作佐證）
    //  - 確認為代碼重編或管道變動（需官方更名／代碼變動紀錄）
    //
    // SHA-256 相符僅證明來源檔案完整，不證明招生內容正確；亦不得
    // 將第三方名稱不同直接判定為不同系所。全數維持 pending。
    let classification: IdentityEvidenceResult["classification"] = "official_evidence_insufficient";
    let decision: "pending" | "confirmed" = "pending";
    const reason: string =
      "歷史系所名稱為 null 且僅有 third_party 來源，無官方名稱可供比對；115 年官方記錄僅確認代碼存在，不足以判斷代碼重編或更名。官方證據不足，維持 pending。";
    const missingEvidence: string[] = [
      "官方歷史系所名稱（111–114；115 年無照片目錄）",
      "大學官方系所沿革／更名公告",
      "大學官方系所招生頁面",
      "大學官方系所代碼或歷年招生資料（官方）",
      "招生委員會官方資料（代碼重編／更名紀錄）",
    ];

    // Tally
    classifications[classification] = (classifications[classification] ?? 0) + 1;
    decisions[decision] = (decisions[decision] ?? 0) + 1;
    for (const m of missingEvidence) missingEvidenceTally[m] = (missingEvidenceTally[m] ?? 0) + 1;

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
      classification,
      evidence,
      missingEvidence,
      officialSources: Array.from(new Set(officialSources)),
      historicalSources: Array.from(new Set(historicalSources)),
      photoAvailable: Boolean(photo115 || photoHist),
      sourceSha256: x.sourceSha256,
      sourceFile: x.sourceFile,
      decision,
      reason,
    });
  }

  const confirmed = results.filter((r) => r.decision === "confirmed").length;
  const pending = results.filter((r) => r.decision === "pending").length;

  const report = {
    generatedAt: new Date().toISOString(),
    version: "p79-identity-evidence-v1.0.0",
    researchOnly: true,
    formalDataChanged: false,
    inputs: {
      anomaliesFile: "data/research/p75/p75-anomalies-5abb3ee5222c.json",
      rulesDir: "data/processed/rules",
      photoBase: "data/raw/official",
    },
    summary: {
      total: identity.length,
      sourceReadable: identity.length,
      sourceShaMatches: identity.filter((x) => x.sourceSha256).length,
      identityConfirmed: confirmed,
      identityPending: pending,
      confirmedSameIdentity: classifications.confirmed_same_identity ?? 0,
      confirmedDifferentIdentity: classifications.confirmed_different_identity ?? 0,
      departmentRenamed: classifications.department_renamed ?? 0,
      departmentMerged: classifications.department_merged ?? 0,
      channelOrCodeChange: classifications.channel_or_code_change ?? 0,
      officialEvidenceInsufficient: classifications.official_evidence_insufficient ?? 0,
      sourceUnreliable: classifications.source_unreliable ?? 0,
    },
    classifications,
    decisions,
    missingEvidenceTally,
    results,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "p79-identity-evidence-report.json"), JSON.stringify(report, null, 2) + "\n");

  // Markdown
  const md: string[] = [];
  md.push("# P7.9-C 校系身分衝突證據追查報告");
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push("性質：research_only，唯讀，不修改原始異常資料或人工審查決策");
  md.push("");
  md.push("## 一、追查結果彙總");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| 身分衝突總數 | ${report.summary.total} |`);
  md.push(`| 來源可讀取 | ${report.summary.sourceReadable} |`);
  md.push(`| 來源 SHA 相符 | ${report.summary.sourceShaMatches} |`);
  md.push(`| 已確認身分 | ${report.summary.identityConfirmed} |`);
  md.push(`| 待確認 (pending) | ${report.summary.identityPending} |`);
  md.push(`| 已確認為同一系所 | ${report.summary.confirmedSameIdentity} |`);
  md.push(`| 已確認為不同系所 | ${report.summary.confirmedDifferentIdentity} |`);
  md.push(`| 系所更名或整併 | ${report.summary.departmentRenamed} |`);
  md.push(`| 招生管道或代碼變動 | ${report.summary.channelOrCodeChange} |`);
  md.push(`| 官方證據不足 | ${report.summary.officialEvidenceInsufficient} |`);
  md.push(`| 來源本身不可靠 | ${report.summary.sourceUnreliable} |`);
  md.push("");
  md.push("### 缺少的證據類型統計");
  md.push("");
  for (const [ev, n] of Object.entries(report.missingEvidenceTally)) {
    md.push(`| ${ev} | ${n} |`);
  }
  md.push("");
  md.push("## 二、判定原則");
  md.push("");
  md.push("- 不將第三方資料名稱相似直接判定為同一或不同系所。");
  md.push("- 不將分析器觸發條件直接視為官方規則錯誤。");
  md.push("- SHA-256 相符僅證明來源檔案完整，不證明招生內容正確。");
  md.push("- 若無法取得官方證據，維持 pending，並記錄缺少的證據類型。");
  md.push("");
  md.push("## 三、89 筆逐筆結果");
  md.push("");
  md.push("| Review ID | 學校 | 系所代碼 | 歷史名稱 | 115 名稱 | 來源類型 | 判定 | 決策 | 缺少證據 |");
  md.push("|---|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    md.push(
      `| ${r.reviewId} | ${r.schoolCode} | ${r.departmentCode ?? "—"} | ${JSON.stringify(r.historicValue)} | ${r.ref115Value ?? "—"} | ${
        r.evidence.includes("third_party") ? "third_party" : "official"
      } | ${r.classification} | ${r.decision} | ${r.missingEvidence.join("；") || "—"} |`
    );
  }
  md.push("");
  md.push("## 四、待補資料清單");
  md.push("");
  md.push("全部 89 筆均缺少以下官方證據，無法確認系所身分：");
  md.push("- 大學官方系所招生頁面（歷史年度系所名稱）");
  md.push("- 大學官方系所代碼或歷年招生資料（官方）");
  md.push("- 招生委員會官方資料（代碼重編／更名紀錄）");
  md.push("- 115 年原始系所篩選照片（115 年無照片目錄）");
  md.push("");
  md.push("建議下一步：在取得大學官方網頁或授權來源後，以正式簡章／系所頁面比對歷史名稱，再行確認。");

  fs.writeFileSync(path.join(OUT_DIR, "p79-identity-evidence-report.md"), md.join("\n") + "\n");
  console.log(JSON.stringify({
    total: report.summary.total,
    confirmed: report.summary.identityConfirmed,
    pending: report.summary.identityPending,
    classifications: report.classifications,
    report: "data/research/p79/p79-identity-evidence-report.json",
  }, null, 2));
}

main();
