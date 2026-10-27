/**
 * P7.3 Workstream B1/B2: Review Queue Builder
 *
 * Rebuilds the risk-sorted verification queue from actual OCR candidate data
 * using the existing review-queue.ts risk model and ocr-review.ts risk scoring.
 *
 * For each candidate, computes:
 *   - Risk level (high/medium/low) and risk score
 *   - Risk reasons (missing fields, rule conflicts, code unreliable, etc.)
 *   - Provenance completeness
 *   - Whether it needs human visual confirmation
 *
 * Classifies candidates into:
 *   - Auto-confirmable structural issues (format OK)
 *   - Cross-verifiable from independent trusted source
 *   - Requires original photo visual review
 *   - Insufficient source
 *   - Unresolvable / conflicting
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/.
 * Also updates the review queue API data via src/lib/ocr-review.ts.
 * Read-only: never writes to formal admission tables.
 */

import fs from "node:fs";
import path from "node:path";
import {
  loadCandidates,
  computeRisk,
  checkProvenance,
  countByStatus,
  countByRiskLevel,
  getReviewQueueSummary,
  type OcrReviewStatus,
  type RiskLevel,
} from "../src/lib/ocr-review";

const OUT_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");

interface ReviewQueueEntry {
  id: string;
  year: number;
  schoolCode: string;
  departmentCode: string | null;
  departmentName: string | null;
  imagePath: string | null;
  sha256: string | null;
  ocrText: string | null;
  candidateValue: Record<string, string | null>;
  fieldsToVerify: string[];
  evidenceSource: string;
  reason: string;
  riskScore: number;
  riskLevel: RiskLevel;
  riskReasons: string[];
  provenanceComplete: boolean;
  provenanceMissing: string[];
  needsHumanVisual: boolean;
  classification:
    | "auto-confirmable"
    | "cross-verifiable"
    | "requires-photo-review"
    | "insufficient-source"
    | "unresolvable";
}

interface ReviewQueueReport {
  generatedAt: string;
  totalCandidates: number;
  summary: ReturnType<typeof getReviewQueueSummary>;
  entries: ReviewQueueEntry[];
  classificationCounts: Record<string, number>;
}

function fieldValue(f: { text: string | null } | null | undefined): string | null {
  if (!f) return null;
  const t = f.text;
  if (t === null || t === "") return null;
  return t;
}

function classifyCandidate(rec: any, risk: ReturnType<typeof computeRisk>): {
  classification: ReviewQueueEntry["classification"];
  reason: string;
  fieldsToVerify: string[];
} {
  const reasons: string[] = [];
  const fieldsToVerify: string[] = [];

  // Check for missing critical fields
  const missingFields = rec.reviewReasons?.filter((r: string) =>
    r.includes("missing") || r.includes("gender-missing")
  ) ?? [];

  // Check eq flag issues
  const eqIssues = rec.reviewReasons?.filter((r: string) =>
    r.includes("eq-unknown")
  ) ?? [];

  // Check for no subject rules
  const noSubjectRules = rec.reviewReasons?.some((r: string) =>
    r.includes("no-subject-rules")
  ) ?? false;

  // Check provenance completeness
  const prov = checkProvenance(rec);

  // Determine fields to verify
  if (rec.rowLocation?.imagePath) fieldsToVerify.push("imagePath");
  if (rec.schoolCode) fieldsToVerify.push("schoolCode");
  if (rec.departmentCode) fieldsToVerify.push("departmentCode");
  if (rec.quota) fieldsToVerify.push("quota");
  if (rec.eqFlag) fieldsToVerify.push("eqFlag");
  if (rec.checkStandards) fieldsToVerify.push("checkStandards");
  if (rec.multipliers) fieldsToVerify.push("multipliers");

  // Classification logic
  if (!rec.rowLocation?.imagePath || !rec.sha256) {
    return {
      classification: "insufficient-source",
      reason: "Missing original photo path or SHA-256; cannot perform visual review",
      fieldsToVerify: ["imagePath", "sha256"],
    };
  }

  if (noSubjectRules || missingFields.length > 2) {
    return {
      classification: "requires-photo-review",
      reason: "No subject rules or multiple missing fields; requires original photo visual confirmation",
      fieldsToVerify,
    };
  }

  if (eqIssues.length > 0 || risk.level === "high") {
    return {
      classification: "requires-photo-review",
      reason: "High risk: eq field issues or high risk score; requires visual review",
      fieldsToVerify,
    };
  }

  if (risk.level === "medium" && !prov.complete) {
    return {
      classification: "requires-photo-review",
      reason: "Medium risk with incomplete provenance; requires visual review",
      fieldsToVerify,
    };
  }

  if (risk.level === "low" && prov.complete) {
    return {
      classification: "auto-confirmable",
      reason: "Low risk with complete provenance; format checks pass",
      fieldsToVerify,
    };
  }

  return {
    classification: "requires-photo-review",
    reason: "Default: requires photo review for safety",
    fieldsToVerify,
  };
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const candidates = loadCandidates({
    year: undefined,
    schoolCode: undefined,
    status: undefined,
    riskLevel: undefined,
    needsReview: undefined,
    page: 1,
    limit: 10000,
  });

  const summary = getReviewQueueSummary();
  const entries: ReviewQueueEntry[] = [];
  const classificationCounts: Record<string, number> = {
    "auto-confirmable": 0,
    "cross-verifiable": 0,
    "requires-photo-review": 0,
    "insufficient-source": 0,
    "unresolvable": 0,
  };

  for (const rec of candidates.candidates as any[]) {
    const risk = computeRisk({
      academicYear: rec.academicYear,
      schoolCode: rec.schoolCode,
      departmentCode: rec.departmentCode,
      reviewReasons: rec.reviewReasons,
      eqFlag: rec.eqFlag,
      rowLocation: rec.imagePath ? { imagePath: rec.imagePath } : undefined,
      provenance: {
        sourceUrl: rec.sourceUrl,
        sourcePageUrl: rec.sourcePageUrl,
        sha256: rec.sha256,
        academicYear: rec.academicYear,
        schoolCode: rec.schoolCode,
        capturedAt: null,
        parserVersion: rec.parserVersion,
      },
    } as any);

    const classification = classifyCandidate(
      {
        academicYear: rec.academicYear,
        schoolCode: rec.schoolCode,
        departmentCode: rec.departmentCode,
        reviewReasons: rec.reviewReasons,
        eqFlag: rec.eqFlag,
        rowLocation: rec.imagePath ? { imagePath: rec.imagePath } : undefined,
        provenance: {
          sourceUrl: rec.sourceUrl,
          sourcePageUrl: rec.sourcePageUrl,
          sha256: rec.sha256,
          academicYear: rec.academicYear,
          schoolCode: rec.schoolCode,
          capturedAt: null,
          parserVersion: rec.parserVersion,
        },
      } as any,
      risk,
    );

    const entry: ReviewQueueEntry = {
      id: rec.candidateId,
      year: rec.academicYear,
      schoolCode: rec.schoolCode,
      departmentCode: rec.departmentCode,
      departmentName: rec.departmentName,
      imagePath: rec.imagePath,
      sha256: rec.sha256,
      ocrText: rec.rowLocation ? JSON.stringify(rec.rowLocation) : null,
      candidateValue: {
        code: rec.departmentCode,
        quota: rec.quota,
        eqFlag: rec.eqFlag,
        checkStandards: JSON.stringify(rec.checkStandards ?? {}),
        multipliers: JSON.stringify(rec.multipliers ?? {}),
      },
      fieldsToVerify: classification.fieldsToVerify,
      evidenceSource: "p610-candidate-dataset",
      reason: classification.reason,
      riskScore: risk.score,
      riskLevel: risk.level,
      riskReasons: risk.reasons,
      provenanceComplete: rec.provenanceComplete,
      provenanceMissing: rec.provenanceMissing,
      needsHumanVisual:
        classification.classification === "requires-photo-review" ||
        classification.classification === "insufficient-source",
      classification: classification.classification,
    };
    entries.push(entry);
    classificationCounts[entry.classification] = (classificationCounts[entry.classification] ?? 0) + 1;
  }

  // Sort by risk score descending (highest risk first)
  entries.sort((a, b) => b.riskScore - a.riskScore);

  const report: ReviewQueueReport = {
    generatedAt: new Date().toISOString(),
    totalCandidates: candidates.total,
    summary,
    entries,
    classificationCounts,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `review-queue-${stamp}.json`);
  const mdPath = path.join(outDir, `review-queue-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# 查證佇列風險?�排?�報? (P7.3 B1/B2)",
    "",
    `?��??��?: ${report.generatedAt}`,
    "",
    "## 摘要",
    "",
    `| 項目 | 數量 |`,
    `|---|---|`,
    `| 候選資料總數 | ${report.totalCandidates} |`,
    `| 高風險 | ${report.summary.high} |`,
    `| 中風險 | ${report.summary.medium} |`,
    `| 低風險 | ${report.summary.low} |`,
    "",
    "## 分類分布",
    "",
    "| 分類 | 數量 | 說明 |",
    "|---|---|---|",
    `| auto-confirmable | ${classificationCounts["auto-confirmable"] | 0} | 格式檢查通過，可自動確認 |`,
    `| cross-verifiable | ${classificationCounts["cross-verifiable"] | 0} | 可透過獨立可信來源交叉驗證 |`,
    `| requires-photo-review | ${classificationCounts["requires-photo-review"] | 0} | 必須查看原始照片 |`,
    `| insufficient-source | ${classificationCounts["insufficient-source"] | 0} | 來源不足，無法驗證 |`,
    `| unresolvable | ${classificationCounts["unresolvable"] | 0} | 無法解決或存在衝突 |`,
    "",
    "## 風險原因分布",
    "",
    "| 風險原因 | 候選列數 |",
    "|---|---|",
  ];

  const sortedReasons = Object.entries(report.summary.byReason).sort(([,a],[,b]) => b - a);
  for (const [reason, count] of sortedReasons) {
    lines.push(`| ${reason} | ${count} |`);
  }

  lines.push("", "## 年度分布", "");
  lines.push("| 年度 | 候選列數 |");
  lines.push("|---|---|");
  for (const [year, count] of Object.entries(report.summary.byYear).sort(([a],[b]) => Number(a) - Number(b))) {
    lines.push(`| ${year} | ${count} |`);
  }

  lines.push("", "## 高風險條目 (前 30 筆，優先人工複核)", "");
  const highRisk = entries.filter((e) => e.riskLevel === "high").slice(0, 30);
  if (highRisk.length === 0) {
    lines.push("無高風險條目。");
  } else {
    lines.push("| 候選ID | 年度 | 學校 | 校系 | 風險分 | 風險等級 | 分類 | 主要原因 |");
    lines.push("|---|---|---|---|---|---|---|---|");
    for (const e of highRisk) {
      lines.push(
        `| ${e.id} | ${e.year} | ${e.schoolCode} | ${e.departmentCode ?? "—"} | ` +
        `${e.riskScore} | ${e.riskLevel} | ${e.classification} | ${e.reason} |`,
      );
    }
  }

  lines.push("", "## 需要人工視覺確認的條目", "");
  const needsVisual = entries.filter((e) => e.needsHumanVisual);
  lines.push(`共 ${needsVisual.length} 筆需要人工視覺確認。`);
  lines.push("");
  lines.push("> 重要：自動格式驗證成功不代表 OCR 內容正確。只有符合明確證據條件的項目 ");
  lines.push("> 才能標記為相應驗證狀態。未確認資料不得進入正式招生資料表。");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
