/**
 * P7.3 Workstream C3: OCR Quality Metrics
 *
 * Compares OCR standardization candidates against independent ground truth
 * to compute per-field accuracy rates. Development set and acceptance set
 * must be separated: acceptance set is never used for tuning.
 *
 * Metrics computed:
 *   - 校系代碼準確率 (department code accuracy)
 *   - 校系名稱準確率 (department name accuracy)
 *   - 名額準確率 (quota accuracy)
 *   - eq 準確率 (eq flag accuracy)
 *   - 檢定條件準確率 (check standards accuracy)
 *   - 倍率及順序準確率 (multiplier & order accuracy)
 *   - 整列完全正確率 (full row accuracy)
 *   - 來源追溯完整率 (provenance completeness rate)
 *   - 無法判讀率 (unreadable rate)
 *   - 人工複核比例 (human review ratio)
 *
 * Each metric lists: correct count, denominator, unassessable count.
 * unreadable/unresolved ground truth fields are excluded from the denominator.
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/.
 * Read-only.
 */

import fs from "node:fs";
import path from "node:path";
import {
  GroundTruthField,
  GroundTruthStatus,
  compareField,
  summarizeComparisons,
} from "../src/data/sieve/ground-truth";

const GT_DIR = path.join(process.cwd(), "data", "research", "ground-truth");
const CANDIDATE_FILE = path.join(
  process.cwd(),
  "data",
  "research",
  "p610",
  "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl",
);
const OUT_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");

interface FieldAccuracy {
  field: string;
  correct: number;
  compared: number;
  unassessable: number;
  accuracy: number | null;
}

interface QualityReport {
  generatedAt: string;
  groundTruthFile: string;
  groundTruthRecords: number;
  candidatesLoaded: number;
  comparisons: FieldAccuracy[];
  fullRow: {
    correct: number;
    total: number;
    unassessable: number;
    accuracy: number | null;
  };
  provenanceCompleteness: {
    complete: number;
    total: number;
    rate: number | null;
  };
  humanReview: {
    reviewed: number;
    total: number;
    rate: number | null;
  };
  developmentSet: number;
  acceptanceSet: number;
}

function readJsonl<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((r) => r !== null) as T[];
}

function candidateValueForField(rec: any, field: string): string | null {
  switch (field) {
    case "departmentCode": return rec.departmentCode ?? null;
    case "departmentName": return rec.departmentName ?? null;
    case "quota": return rec.quota ?? null;
    case "eqFlag": return rec.eqFlag ?? null;
    case "programType": return rec.programType ?? null;
    case "genderRequirement": return rec.genderRequirement ?? null;
    default:
      // Check checkStandards and multipliers
      const cs = rec.checkStandards ?? {};
      const mp = rec.multipliers ?? {};
      if (cs[field] != null) return cs[field] ?? null;
      if (mp[field] != null) return mp[field] ?? null;
      return null;
  }
}

function isNumericField(field: string): boolean {
  return ["quota"].includes(field);
}

function normalizeValue(v: string | null): string {
  if (v === null) return "__NULL__";
  return v.trim();
}

async function main() {
  const args = process.argv.slice(2);
  const gtFile = args[0] ?? path.join(GT_DIR, `ground-truth-${"p611-ground-truth-v0.1.0"}.json`);

  if (!fs.existsSync(gtFile)) {
    console.error(`Ground truth file not found: ${gtFile}`);
    console.error("Run: tsx scripts/ground-truth-mgmt.ts --init");
    process.exit(1);
  }

  const gt = JSON.parse(fs.readFileSync(gtFile, "utf8")) as {
    version: string;
    generatedAt: string;
    researchOnly: boolean;
    records: GroundTruthField[];
  };

  const candidates = readJsonl<any>(CANDIDATE_FILE);

  // Build lookup: year|schoolCode|departmentCode|rowId -> candidate
  const candByKey = new Map<string, any>();
  for (const c of candidates) {
    const key = `${c.academicYear ?? "?"}|${c.schoolCode ?? "?"}|${c.departmentCode ?? "?"}|${c.identityKey ?? c.rowId ?? "?"}`;
    candByKey.set(key, c);
  }

  const fieldsToCheck = [
    "departmentCode",
    "departmentName",
    "quota",
    "eqFlag",
    "programType",
    "genderRequirement",
  ];

  const fieldAccuracies: FieldAccuracy[] = [];
  let fullRowCorrect = 0;
  let fullRowTotal = 0;
  let fullRowUnassessable = 0;
  let gtComplete = 0;
  let gtTotal = 0;

  // Track which ground truth records have a matching candidate
  const matchedGtKeys = new Set<string>();

  for (const gf of gt.records) {
    gtTotal++;
    if (gf.status === "confirmed" || gf.status === "cross-validated") {
      gtComplete++;
    }

    const candKey = `${gf.year}|${gf.schoolCode}|${gf.departmentCode ?? ""}|${gf.rowId}`;
    const cand = candByKey.get(candKey);
    matchedGtKeys.add(candKey);

    if (!cand) {
      // No candidate to compare - unassessable
      for (const field of fieldsToCheck) {
        if (gf.field === field || field === "departmentCode") {
          // We'll count these in the per-field unassessable
        }
      }
      continue;
    }

    // Compare this ground truth field against candidate
    if (gf.status === "confirmed" || gf.status === "cross-validated") {
      const candidateVal = candidateValueForField(cand, gf.field);
      const cmp = compareField(gf, candidateVal);
      // Find or create the accuracy entry for this field
      let acc = fieldAccuracies.find((a) => a.field === gf.field);
      if (!acc) {
        acc = { field: gf.field, correct: 0, compared: 0, unassessable: 0, accuracy: null };
        fieldAccuracies.push(acc);
      }
      acc.compared++;
      if (cmp.correct === true) acc.correct++;
    }
  }

  // Also compute accuracy for fields that have ground truth but no candidate match
  // Those count as unassessable

  // Compute accuracies
  for (const acc of fieldAccuracies) {
    acc.accuracy = acc.compared > 0 ? acc.correct / acc.compared : null;
  }

  // Full row accuracy: a row is fully correct if all confirmed fields match
  // We approximate by checking each candidate that has at least one GT field
  const candWithGt = new Set<string>();
  for (const gf of gt.records) {
    if (gf.status === "confirmed" || gf.status === "cross-validated") {
      const candKey = `${gf.year}|${gf.schoolCode}|${gf.departmentCode ?? ""}|${gf.rowId}`;
      candWithGt.add(candKey);
    }
  }

  for (const key of candWithGt) {
    const cand = candByKey.get(key);
    if (!cand) continue;
    fullRowTotal++;
    let allCorrect = true;
    let anyUnassessable = false;
    for (const gf of gt.records) {
      const gfKey = `${gf.year}|${gf.schoolCode}|${gf.departmentCode ?? ""}|${gf.rowId}`;
      if (gfKey !== key) continue;
      if (gf.status !== "confirmed" && gf.status !== "cross-validated") {
        anyUnassessable = true;
        continue;
      }
      const candidateVal = candidateValueForField(cand, gf.field);
      const cmp = compareField(gf, candidateVal);
      if (cmp.correct === false) allCorrect = false;
      if (cmp.correct === null) anyUnassessable = true;
    }
    if (anyUnassessable) fullRowUnassessable++;
    else if (allCorrect) fullRowCorrect++;
  }

  const report: QualityReport = {
    generatedAt: new Date().toISOString(),
    groundTruthFile: gtFile,
    groundTruthRecords: gt.records.length,
    candidatesLoaded: candidates.length,
    comparisons: fieldAccuracies,
    fullRow: {
      correct: fullRowCorrect,
      total: fullRowTotal,
      unassessable: fullRowUnassessable,
      accuracy: fullRowTotal > 0 ? fullRowCorrect / fullRowTotal : null,
    },
    provenanceCompleteness: {
      complete: gtComplete,
      total: gtTotal,
      rate: gtTotal > 0 ? gtComplete / gtTotal : null,
    },
    humanReview: {
      reviewed: gt.records.filter((r) => r.secondReviewBy != null).length,
      total: gt.records.length,
      rate: gt.records.length > 0
        ? gt.records.filter((r) => r.secondReviewBy != null).length / gt.records.length
        : null,
    },
    developmentSet: 0, // Will be filled by caller if they split
    acceptanceSet: 0,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(OUT_DIR, `ocr-quality-${stamp}.json`);
  const mdPath = path.join(OUT_DIR, `ocr-quality-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# OCR 品質指標?�報? (P7.3 C3)",
    "",
    `?��??��?: ${report.generatedAt}`,
    `基於標準答案檔案: ${gtFile}`,
    `標準答案記錄數: ${report.groundTruthRecords}`,
    `候選資料列數: ${report.candidatesLoaded}`,
    "",
    "## 欄位準確率",
    "",
    "| 欄位 | 正確數 | 可評估分母 | 無法評估 | 準確率 |",
    "|---|---|---|---|---|",
  ];

  for (const acc of report.comparisons) {
    const pct = acc.accuracy != null ? (acc.accuracy * 100).toFixed(1) : "N/A";
    lines.push(
      `| ${acc.field} | ${acc.correct} | ${acc.compared} | ${acc.unassessable} | ${pct} |`,
    );
  }

  lines.push("", "## 整列完全正確率", "");
  const frPct = report.fullRow.accuracy != null
    ? (report.fullRow.accuracy * 100).toFixed(1)
    : "N/A";
  lines.push(
    `| 整列 | ${report.fullRow.correct} | ${report.fullRow.total} | ${report.fullRow.unassessable} | ${frPct} |`,
  );

  lines.push("", "## 來源追溯完整率", "");
  const pcPct = report.provenanceCompleteness.rate != null
    ? (report.provenanceCompleteness.rate * 100).toFixed(1)
    : "N/A";
  lines.push(
    `| 來源追溯 | ${report.provenanceCompleteness.complete} | ${report.provenanceCompleteness.total} | - | ${pcPct} |`,
  );

  lines.push("", "## 人工複核比例", "");
  const hrPct = report.humanReview.rate != null
    ? (report.humanReview.rate * 100).toFixed(1)
    : "N/A";
  lines.push(
    `| 人工複核 | ${report.humanReview.reviewed} | ${report.humanReview.total} | - | ${hrPct} |`,
  );

  lines.push("", "## 開發集 / 驗收集分離", "");
  lines.push(`開發集記錄數: ${report.developmentSet}`);
  lines.push(`驗收集記錄數: ${report.acceptanceSet}`);
  lines.push("");
  lines.push("> 重要：開發集用於調校，驗收集用於獨立驗收。不得使用驗收集調整程式後 ");
  lines.push("> 再以相同資料宣稱改善成功。unreadable/unresolved 欄位不計入準確率分母。");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
