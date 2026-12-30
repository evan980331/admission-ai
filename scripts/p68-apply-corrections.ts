/**
 * P6.8-B3 修正證據套用 (research_only, offline).
 *
 * 讀取 correction-evidence.json，將修正套用到 p67 standardized.json，
 * 保留原始 OCR 值到 raw 欄位，並更新 needsReview 與 reviewReasons。
 *
 * 輸出：data/research/p68-corrected/<runId>/standardized-corrected.json
 *       data/research/p68-corrected/correction-summary.json
 *
 * 用法：
 *   npx tsx scripts/p68-apply-corrections.ts [--evidence data/research/p68-verify/correction-evidence.json]
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readJson(p: string): any | null {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}

interface Correction {
  year: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string;
  field: string;
  ocrValue: string | null;
  verifiedValue: string | null;
  sourceUrl: string;
  sourceTitle: string;
  confidence: string;
  reason: string;
}

interface CorrectionEvidence {
  corrections: Correction[];
}

function main(): void {
  const evidencePath = arg("--evidence") ?? path.join(ROOT, "data", "research", "p68-verify", "correction-evidence.json");
  const evidence = readJson(evidencePath) as CorrectionEvidence | null;
  if (!evidence?.corrections) {
    console.error("找不到修正證據檔案或格式錯誤");
    process.exit(2);
  }

  const outRoot = path.join(ROOT, "data", "research", "p68-corrected");
  fs.mkdirSync(outRoot, { recursive: true });

  // 載入所有 p67 standardized 資料
  const p67Root = path.join(ROOT, "data", "research", "p67");
  const runDirs: string[] = [];
  if (fs.existsSync(p67Root)) {
    for (const d of fs.readdirSync(p67Root)) {
      const p = path.join(p67Root, d);
      if (fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, "standardized.json"))) {
        runDirs.push(p);
      }
    }
  }

  // 建立修正索引：schoolCode|departmentCode → corrections[]
  const correctionIndex = new Map<string, Correction[]>();
  for (const c of evidence.corrections) {
    const key = `${c.schoolCode}|${c.departmentCode}`;
    const arr = correctionIndex.get(key) ?? [];
    arr.push(c);
    correctionIndex.set(key, arr);
  }

  let totalApplied = 0;
  const summary: Array<{
    runId: string;
    school: string;
    total: number;
    corrected: number;
    fields: string[];
  }> = [];

  for (const runDir of runDirs) {
    const runId = path.basename(runDir);
    const stdPath = path.join(runDir, "standardized.json");
    const std = readJson(stdPath) as any[] | null;
    if (!std) continue;

    const school = std[0]?.schoolCode ?? "unknown";
    let corrected = 0;
    const correctedFields = new Set<string>();

    for (const r of std) {
      const key = `${r.schoolCode}|${r.departmentCode}`;
      const corrections = correctionIndex.get(key);
      if (!corrections) continue;

      // 建立修正前的快照（保留原始 OCR 值）
      if (!r.ocrOriginal) {
        r.ocrOriginal = {
          quota: r.quota,
          eqFlag: r.eqFlag,
          departmentName: r.departmentName,
          checkStandards: { ...r.checkStandards },
          multipliers: { ...r.multipliers },
        };
      }

      // 記錄修正證據
      if (!r.corrections) r.corrections = [];

      for (const c of corrections) {
        // 套用修正
        if (c.field === "quota") {
          r.quota = c.verifiedValue;
          r.reviewReasons = r.reviewReasons.filter((rr: string) => !rr.includes("quota-missing") && !rr.includes("quota-non-numeric"));
          correctedFields.add("quota");
        } else if (c.field === "eq") {
          r.eqFlag = c.verifiedValue;
          r.reviewReasons = r.reviewReasons.filter((rr: string) => !rr.includes("eq-unknown"));
          correctedFields.add("eq");
        } else if (c.field === "name") {
          r.departmentName = c.verifiedValue;
          r.reviewReasons = r.reviewReasons.filter((rr: string) => !rr.includes("name-mismatch"));
          correctedFields.add("name");
        } else if (c.field === "checkStandards") {
          try {
            const parsed = JSON.parse(c.verifiedValue ?? "{}");
            r.checkStandards = parsed;
            r.reviewReasons = r.reviewReasons.filter((rr: string) => !rr.includes("check-incomplete"));
            correctedFields.add("checkStandards");
          } catch { /* ignore parse error */ }
        } else if (c.field === "multipliers") {
          try {
            const parsed = JSON.parse(c.verifiedValue ?? "{}");
            r.multipliers = parsed;
            r.reviewReasons = r.reviewReasons.filter((rr: string) => !rr.includes("mult-missing"));
            correctedFields.add("multipliers");
          } catch { /* ignore parse error */ }
        }

        r.corrections.push({
          field: c.field,
          ocrValue: c.ocrValue,
          verifiedValue: c.verifiedValue,
          sourceUrl: c.sourceUrl,
          sourceTitle: c.sourceTitle,
          confidence: c.confidence,
          reason: c.reason,
          correctedAt: new Date().toISOString(),
          research_only: true,
        });
        corrected++;
      }

      // 重新評估 needsReview：若所有修正欄位已填且無剩餘問題，可降低 needsReview
      const remainingReasons = r.reviewReasons.filter(
        (rr: string) => !rr.includes("name-mismatch") && !rr.includes("quota-missing") &&
          !rr.includes("quota-non-numeric") && !rr.includes("eq-unknown") &&
          !rr.includes("raw-field-needs-review")
      );
      if (remainingReasons.length === 0) {
        r.needsReview = false;
      }
      r.reviewReasons = remainingReasons;
    }

    // 寫出修正後的 standardized
    const correctedDir = path.join(outRoot, runId);
    fs.mkdirSync(correctedDir, { recursive: true });
    fs.writeFileSync(path.join(correctedDir, "standardized-corrected.json"),
      JSON.stringify(std.map((r: any) => ({
        ...r,
        correctedBy: "p68-apply-corrections",
        correctionEvidence: "data/research/p68-verify/correction-evidence.json",
      })), null, 1) + "\n");

    summary.push({
      runId, school, total: std.length, corrected,
      fields: [...correctedFields],
    });
    totalApplied += corrected;

    console.log(`[p68-apply-corrections] ${runId} (${school}): ${std.length} 列，修正 ${corrected} 欄位（${[...correctedFields].join(", ")}）`);
  }

  // 寫出修正摘要
  fs.writeFileSync(path.join(outRoot, "correction-summary.json"), JSON.stringify({
    research_only: true,
    generatedAt: new Date().toISOString(),
    totalCorrectionsApplied: totalApplied,
    sourceEvidence: evidencePath,
    runs: summary,
    notes: [
      "原始 OCR 值保留於 ocrOriginal 欄位",
      "修正證據保留於 corrections 欄位",
      "所有修正僅適用於 research 資料集，不寫入正式 DB",
    ],
  }, null, 2) + "\n");

  console.log(`\n========================================`);
  console.log(`P6.8-B3 修正套用完成`);
  console.log(`總修正：${totalApplied} 筆`);
  console.log(`輸出目錄：${outRoot}`);
  console.log(`========================================`);
}

main();
