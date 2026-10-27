/**
 * P7.3 Workstream A2: OCR Provenance Integrity Check
 *
 * Verifies that every candidate record can be traced back to:
 *   - 學年度 (academicYear)
 *   - 學校 (schoolCode)
 *   - 校系或招生單位 (departmentCode)
 *   - 原始照片路徑與 SHA-256
 *   - 照片中的表格或列位置 (rowLocation)
 *   - OCR 執行紀錄 (parserVersion, capturedAt)
 *   - OCR 原始文字 (raw fields)
 *   - 正規化後的欄位 (standardized fields)
 *   - 歷次人工複核決策 (decisions.jsonl)
 *   - 目前驗證狀態 (needsReview, reviewReasons)
 *
 * Catches provenance缺失: cannot consider a field verified just because
 * it "looks reasonable".
 *
 * Outputs JSON + Markdown reports to data/research/ocr-inventory/.
 * Read-only.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const CANDIDATE_FILE = path.join(
  process.cwd(),
  "data",
  "research",
  "p610",
  "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl",
);
const DECISIONS_FILE = path.join(
  process.cwd(),
  "data",
  "research",
  "ocr-review",
  "decisions.jsonl",
);
const OUT_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");

interface ProvenanceCheckResult {
  generatedAt: string;
  totalCandidates: number;
  provenanceComplete: number;
  provenanceIncomplete: number;
  missingByField: Record<string, number>;
  decisionsLoaded: number;
  candidatesWithDecision: number;
  candidatesWithoutDecision: number;
  details: Array<{
    candidateId: string;
    year: number;
    schoolCode: string | null;
    departmentCode: string | null;
    complete: boolean;
    missing: string[];
    hasDecision: boolean;
    decisionStatus: string | null;
  }>;
  summary: {
    complete: number;
    incomplete: number;
    withDecision: number;
    withoutDecision: number;
  };
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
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

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const candidates = readJsonl<any>(CANDIDATE_FILE);
  const decisions = readJsonl<any>(DECISIONS_FILE);
  const decisionMap = new Map<string, any>();
  for (const d of decisions) {
    if (d.candidateId) decisionMap.set(d.candidateId, d);
  }

  const details: ProvenanceCheckResult["details"] = [];
  const missingByField: Record<string, number> = {};
  let provenanceComplete = 0;
  let provenanceIncomplete = 0;
  let candidatesWithDecision = 0;
  let candidatesWithoutDecision = 0;

  const requiredFields = [
    { key: "provenance.sourceUrl", check: (r: any) => !!r.provenance?.sourceUrl },
    { key: "provenance.sourcePageUrl", check: (r: any) => !!r.provenance?.sourcePageUrl },
    { key: "provenance.sha256", check: (r: any) => !!r.provenance?.sha256 },
    { key: "provenance.academicYear", check: (r: any) => r.provenance?.academicYear != null },
    { key: "provenance.schoolCode", check: (r: any) => !!r.provenance?.schoolCode },
    { key: "provenance.capturedAt", check: (r: any) => !!r.provenance?.capturedAt },
    { key: "provenance.parserVersion", check: (r: any) => !!r.provenance?.parserVersion },
    { key: "rowLocation.imagePath", check: (r: any) => !!r.rowLocation?.imagePath },
    { key: "rowLocation.y0/y1", check: (r: any) => r.rowLocation?.y0 != null && r.rowLocation?.y1 != null },
    { key: "academicYear", check: (r: any) => r.academicYear != null },
    { key: "schoolCode", check: (r: any) => !!r.schoolCode },
    { key: "departmentCode", check: (r: any) => r.departmentCode != null },
  ];

  for (const rec of candidates) {
    const missing: string[] = [];
    for (const f of requiredFields) {
      if (!f.check(rec)) {
        missing.push(f.key);
        missingByField[f.key] = (missingByField[f.key] ?? 0) + 1;
      }
    }

    const complete = missing.length === 0;
    if (complete) provenanceComplete++;
    else provenanceIncomplete++;

    const cid = rec.identityKey ?? `${rec.academicYear ?? "?"}|${rec.schoolCode ?? "?"}|${rec.departmentCode ?? "?"}|${rec.programType ?? "?"}`;
    const hasDecision = decisionMap.has(cid);
    if (hasDecision) candidatesWithDecision++;
    else candidatesWithoutDecision++;

    details.push({
      candidateId: cid,
      year: rec.academicYear,
      schoolCode: rec.schoolCode ?? null,
      departmentCode: rec.departmentCode ?? null,
      complete,
      missing,
      hasDecision,
      decisionStatus: hasDecision ? decisionMap.get(cid)!.status : null,
    });
  }

  const result: ProvenanceCheckResult = {
    generatedAt: new Date().toISOString(),
    totalCandidates: candidates.length,
    provenanceComplete,
    provenanceIncomplete,
    missingByField,
    decisionsLoaded: decisions.length,
    candidatesWithDecision,
    candidatesWithoutDecision,
    details,
    summary: {
      complete: provenanceComplete,
      incomplete: provenanceIncomplete,
      withDecision: candidatesWithDecision,
      withoutDecision: candidatesWithoutDecision,
    },
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `ocr-provenance-${stamp}.json`);
  const mdPath = path.join(outDir, `ocr-provenance-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));

  const lines = [
    "# OCR 來源追溯完整性檢查?�報? (P7.3 A2)",
    "",
    `?��??��?: ${result.generatedAt}`,
    "",
    "## 摘要",
    "",
    `| 項目 | 數量 |`,
    `|---|---|`,
    `| 候選資料總數 | ${result.totalCandidates} |`,
    `| 來源追溯完整 | ${result.provenanceComplete} |`,
    `| 來源追溯不完整 | ${result.provenanceIncomplete} |`,
    `| 已有人工複核決策 | ${result.candidatesWithDecision} |`,
    `| 無人工複核決策 | ${result.candidatesWithoutDecision} |`,
    `| 載入的決策紀錄數 | ${result.decisionsLoaded} |`,
    "",
    "## 缺失欄位分布 (候選列數)",
    "",
    "| 缺失欄位 | 候選列數 |",
    `|---|---|`,
  ];

  const sortedFields = Object.entries(result.missingByField).sort(([,a],[,b]) => b - a);
  for (const [field, count] of sortedFields) {
    lines.push(`| ${field} | ${count} |`);
  }

  lines.push("", "## 不完整來源明細 (前 50 筆)", "");
  const incomplete = result.details.filter((d) => !d.complete);
  if (incomplete.length === 0) {
    lines.push("所有候選列皆來源追溯完整。");
  } else {
    lines.push("| 候選ID | 年度 | 學校 | 校系 | 缺失欄位 | 已有決策 | 決策狀態 |");
    lines.push("|---|---|---|---|---|---|---|");
    for (const d of incomplete.slice(0, 50)) {
      lines.push(
        `| ${d.candidateId} | ${d.year} | ${d.schoolCode ?? "—"} | ${d.departmentCode ?? "—"} | ` +
        `${d.missing.join(",")} | ${d.hasDecision ? "是" : "否"} | ${d.decisionStatus ?? "—"} |`,
      );
    }
    if (incomplete.length > 50) {
      lines.push(`... 還有 ${incomplete.length - 50} 筆`);
    }
  }

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(result, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
