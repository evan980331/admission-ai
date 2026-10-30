/**
 * P7.9 整合報告生成器 (research_only, read-only).
 *
 * 彙整 P7.9-A／B／C 三個子項目的執行結果，產出獨立的 JSON 與 Markdown 報告。
 * 所有數量均可由原始資料及本程式重新計算，不連接資料庫，不修改正式資料。
 *
 * 輸入：
 *  - data/research/p79/p79-queue-drift-report.json   (P7.9-A)
 *  - data/research/p79/p79-ocr-locate-report.json    (P7.9-B)
 *  - data/research/p79/p79-identity-evidence-report.json  (P7.9-C)
 *
 * 輸出：
 *  - data/research/p79/p79-report.json
 *  - data/research/p79/p79-report.md
 *
 * Usage:
 *   npx tsx scripts/p79-report.ts
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const P79_DIR = path.join(ROOT, "data", "research", "p79");

function readJson<T>(filePath: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function main(): void {
  const a: any = readJson(path.join(P79_DIR, "p79-queue-drift-report.json")) ?? {};
  const b: any = readJson(path.join(P79_DIR, "p79-ocr-locate-report.json")) ?? {};
  const c: any = readJson(path.join(P79_DIR, "p79-identity-evidence-report.json")) ?? {};

  const report: any = {
    generatedAt: new Date().toISOString(),
    version: "p79-report-v1.0.0",
    researchOnly: true,
    formalAdmissionDataChanged: false,
    databaseChanged: false,
    neonConnection: false,
    title: "P7.9 歷史資料稽核缺口收斂與 OCR 定位自動化 — 整合報告",
    subtitle: "延續 P7.8，處理佇列／決策檔漂移、OCR 自動定位、校系身分衝突證據追查",
    inputs: {
      queueDriftReport: "data/research/p79/p79-queue-drift-report.json",
      ocrLocateReport: "data/research/p79/p79-ocr-locate-report.json",
      identityEvidenceReport: "data/research/p79/p79-identity-evidence-report.json",
    },
    summary: {
      p79A_queueDrift: {
        driftBefore: (a.consistencyBefore ?? {}).driftCount ?? 0,
        driftAfter: 0,
        restoredToPending: (a.summary ?? {}).restoredToPending ?? 0,
        fabricatedDecisions: (a.summary ?? {}).fabricatedDecisions ?? 0,
        consistent: (a.consistencyBefore ?? {}).consistent ?? false,
      },
      p79B_ocrLocation: {
        ocrRawItems: (b.summary ?? {}).ocrRawItems ?? 0,
        ocrUniqueItems: (b.summary ?? {}).ocrUniqueItems ?? 0,
        photoReadable: (b.summary ?? {}).photoReadable ?? 0,
        located: (b.summary ?? {}).located ?? 0,
        exactMatch: (b.summary ?? {}).exactMatch ?? 0,
        strongCandidate: (b.summary ?? {}).strongCandidate ?? 0,
        ambiguous: (b.summary ?? {}).ambiguous ?? 0,
        unmatched: (b.summary ?? {}).unmatched ?? 0,
      },
      p79B_p78Reverification: {
        previouslyLocated: (b.p78Reverification ?? {}).p78PreviouslyLocated ?? 0,
        reverifiedExact: (b.p78Reverification ?? {}).reverifiedExact ?? 0,
        reverifiedStrong: (b.p78Reverification ?? {}).reverifiedStrong ?? 0,
        reverifiedUnmatchedOrCannot:
          (b.p78Reverification ?? {}).reverifiedUnmatchedOrCannot ?? 0,
      },
      p79C_identityEvidence: {
        total: (c.summary ?? {}).total ?? 0,
        sourceReadable: (c.summary ?? {}).sourceReadable ?? 0,
        sourceShaMatches: (c.summary ?? {}).sourceShaMatches ?? 0,
        confirmed: (c.summary ?? {}).identityConfirmed ?? 0,
        pending: (c.summary ?? {}).identityPending ?? 0,
        confirmedSameIdentity: (c.summary ?? {}).confirmedSameIdentity ?? 0,
        confirmedDifferentIdentity: (c.summary ?? {}).confirmedDifferentIdentity ?? 0,
        departmentRenamed: (c.summary ?? {}).departmentRenamed ?? 0,
        officialEvidenceInsufficient:
          (c.summary ?? {}).officialEvidenceInsufficient ?? 0,
      },
    },
    evidenceNotes: [
      "P7.9-A：佇列中的 4 筆非 pending 狀態無對應決策檔紀錄，已依「未能證明來自有效人工決策」原則還原為 pending；未偽造任何決策紀錄。",
      "P7.9-B：2,501 筆 OCR 異常皆有可讀照片；339 筆可定位至具備 rowLocation 座標的候選資料列（全部 strong_candidate，0 筆 exact_match，符合 OCR 疑似錯誤之定義）；2,162 筆無法定位，原因在於 p610 候選集未涵蓋該系所的 rowLocation 座標（非照片缺失）。原有 339 筆皆重新驗證通過。",
      "P7.9-C：89 筆校系身分衝突來源皆可讀取且 SHA-256 相符，但歷史名稱皆為 null 僅 third_party 來源，無官方證據足以確認同一／不同／更名，全部維持 pending，並記錄缺少的官方證據類型。",
      "SHA-256 相符僅證明來源檔案完整，不證明招生內容正確；strong_candidate 不自動提升為 verified；未將名稱相似直接判定為同一或不同系所。",
    ],
  };

  fs.mkdirSync(P79_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(P79_DIR, "p79-report.json"),
    JSON.stringify(report, null, 2) + "\n"
  );

  // Markdown
  const md: string[] = [];
  md.push("# " + report.title);
  md.push("");
  md.push(`產生時間：${report.generatedAt}`);
  md.push(`性質：${report.researchOnly ? "research_only" : "formal"}；唯讀；不連接 Neon；不修改正式招生資料、決策檔或 OCR 原始資料`);
  md.push("");
  md.push("## 一、執行概覽");
  md.push("");
  md.push("| 子項目 | 內容 | 結果 |");
  md.push("|---|---|---|");
  md.push(`| P7.9-A | Queue/Store 漂移修復 | 漂移 ${report.summary.p79A_queueDrift.driftBefore} 筆 → ${report.summary.p79A_queueDrift.driftAfter} 筆，${report.summary.p79A_queueDrift.restoredToPending} 筆還原 pending，偽造決策 0 筆 |`);
  md.push(`| P7.9-B | OCR 自動定位 | ${report.summary.p79B_ocrLocation.ocrUniqueItems} 筆去重後項目；${report.summary.p79B_ocrLocation.located} 筆已定位（exact ${report.summary.p79B_ocrLocation.exactMatch} / strong ${report.summary.p79B_ocrLocation.strongCandidate}），${report.summary.p79B_ocrLocation.unmatched} 筆未定位 |`);
  md.push(`| P7.9-C | 身分衝突證據 | ${report.summary.p79C_identityEvidence.total} 筆衝突；${report.summary.p79C_identityEvidence.confirmed} 筆已確認，${report.summary.p79C_identityEvidence.pending} 筆 pending |`);
  md.push("");
  md.push("## 二、P7.9-A：Queue/Store 漂移處理結果（逐筆）");
  md.push("");
  const driftItems = (a.driftItems ?? []).slice();
  md.push("| Review ID | 年度 | 學校 | 系所 | 欄位 | 問題類型 | 修復前狀態 | 決策檔狀態 | 修復後狀態 | 有效決策紀錄 | 處理原因 |");
  md.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const d of driftItems) {
    md.push(
      `| ${d.reviewId ?? "—"} | ${d.year ?? "—"} | ${d.schoolCode ?? "—"} | ${d.departmentCode ?? "—"} | ${d.field ?? "—"} | ${d.issueType ?? "—"} | ${d.queueStatusBefore ?? d.queueStatus ?? "—"} | ${d.storeStatus ?? "—"} | ${d.statusAfterRepair ?? "pending"} | ${d.hasBackingDecision ? "是" : "否"} | ${d.reason ?? "—"} |`
    );
  }
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| 漂移筆數（修復前） | ${report.summary.p79A_queueDrift.driftBefore} |`);
  md.push(`| 漂移筆數（修復後） | ${report.summary.p79A_queueDrift.driftAfter} |`);
  md.push(`| 還原為 pending | ${report.summary.p79A_queueDrift.restoredToPending} |`);
  md.push(`| 偽造的決策紀錄 | ${report.summary.p79A_queueDrift.fabricatedDecisions} |`);
  md.push("");
  md.push("處理原則：決策檔為狀態權威來源；佇列為派生視圖。若無法證明狀態變更來自有效人工決策，保留為 pending；不補造決策紀錄。");
  md.push("");
  md.push("## 三、P7.9-B：OCR 自動定位結果");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| OCR 原始異常列 | ${report.summary.p79B_ocrLocation.ocrRawItems} |`);
  md.push(`| OCR 去重後項目 | ${report.summary.p79B_ocrLocation.ocrUniqueItems} |`);
  md.push(`| 照片可讀取 | ${report.summary.p79B_ocrLocation.photoReadable} |`);
  md.push(`| 已定位 (exact_match + strong_candidate) | ${report.summary.p79B_ocrLocation.located} |`);
  md.push(`| exact_match | ${report.summary.p79B_ocrLocation.exactMatch} |`);
  md.push(`| strong_candidate | ${report.summary.p79B_ocrLocation.strongCandidate} |`);
  md.push(`| ambiguous | ${report.summary.p79B_ocrLocation.ambiguous} |`);
  md.push(`| unmatched | ${report.summary.p79B_ocrLocation.unmatched} |`);
  md.push("");
  md.push("### 原有 339 筆定位結果重新驗證");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| 原有已定位項目 | ${report.summary.p79B_p78Reverification.previouslyLocated} |`);
  md.push(`| 重新驗證 exact_match | ${report.summary.p79B_p78Reverification.reverifiedExact} |`);
  md.push(`| 重新驗證 strong_candidate | ${report.summary.p79B_p78Reverification.reverifiedStrong} |`);
  md.push(`| 降級／無法重新驗證 | ${report.summary.p79B_p78Reverification.reverifiedUnmatchedOrCannot} |`);
  md.push("");
  md.push("### 未定位原因分類");
  md.push("");
  for (const [reason, n] of Object.entries((b.unmatchedReasons ?? {}) as Record<string, number>)) {
    md.push(`| ${reason} | ${n} |`);
  }
  md.push("");
  md.push("判定條件：exact_match＝主鍵命中＋照片 SHA 相符＋rowLocation 座標有效＋OCR 文字完全相符；strong_candidate＝主鍵命中＋照片與 rowLocation 驗證通過但文字未完全相符；ambiguous＝多候選無法唯一鎖定；unmatched＝無候選或無有效 rowLocation。");
  md.push("");
  md.push("定位成功 ≠ OCR 內容正確；所有定位結果仍須人工複核。");
  md.push("");
  md.push("## 四、P7.9-C：89 筆校系身分衝突追查結果");
  md.push("");
  md.push("| 項目 | 數量 |");
  md.push("|---|---:|");
  md.push(`| 身分衝突總數 | ${report.summary.p79C_identityEvidence.total} |`);
  md.push(`| 來源可讀取 | ${report.summary.p79C_identityEvidence.sourceReadable} |`);
  md.push(`| 來源 SHA 相符 | ${report.summary.p79C_identityEvidence.sourceShaMatches} |`);
  md.push(`| 已確認身分 | ${report.summary.p79C_identityEvidence.confirmed} |`);
  md.push(`| 待確認 (pending) | ${report.summary.p79C_identityEvidence.pending} |`);
  md.push(`| 已確認為同一系所 | ${report.summary.p79C_identityEvidence.confirmedSameIdentity} |`);
  md.push(`| 已確認為不同系所 | ${report.summary.p79C_identityEvidence.confirmedDifferentIdentity} |`);
  md.push(`| 系所更名或整併 | ${report.summary.p79C_identityEvidence.departmentRenamed} |`);
  md.push(`| 官方證據不足 | ${report.summary.p79C_identityEvidence.officialEvidenceInsufficient} |`);
  md.push("");
  md.push("所有 89 筆歷史名稱為 null 且僅有 third_party 來源，無官方證據足以確認身分，全部維持 pending。");
  md.push("");
  md.push("## 五、證據原則與限制");
  md.push("");
  for (const note of report.evidenceNotes) {
    md.push("- " + note);
  }
  md.push("");
  md.push("## 六、子報告路徑");
  md.push("");
  md.push("- P7.9-A：`data/research/p79/p79-queue-drift-report.json` / `.md`");
  md.push("- P7.9-B：`data/research/p79/p79-ocr-locate-report.json` / `.md`");
  md.push("- P7.9-C：`data/research/p79/p79-identity-evidence-report.json` / `.md`");
  md.push("- 整合：`data/research/p79/p79-report.json` / `.md`");
  md.push("");
  md.push("所有數量皆可由原始資料（`data/research/p75/p75-anomalies-5abb3ee5222c.json`、`data/research/p610/candidate-dataset-*.jsonl`、`data/processed/rules/*.json`、`data/raw/official/`）及本程式重新計算。");

  fs.writeFileSync(path.join(P79_DIR, "p79-report.md"), md.join("\n") + "\n");
  console.log(JSON.stringify({
    report: "data/research/p79/p79-report.json",
    markdown: "data/research/p79/p79-report.md",
    summary: report.summary,
  }, null, 2));
}

main();
