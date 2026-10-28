/**
 * P7.4 Workstream D: Review Queue Rebuild with Mapping Status
 *
 * Rebuilds the risk-sorted verification queue incorporating mapping status
 * from the source mapping tool (P7.4 Workstream A). Candidates are no longer
 * all stuck in "insufficient-source"; they are reclassified based on:
 *   - Mapping grade (verified / strong_candidate / ambiguous / unmatched / conflict)
 *   - Provenance completeness
 *   - Field-level risk (eq, quota, check standards, etc.)
 *   - Human review decisions already made
 *
 * Classification:
 *   - auto-confirmable: verified mapping + complete provenance + no field risks
 *   - cross-verifiable: strong_candidate mapping + independent source agreement
 *   - requires-photo-review: mapping issues or field risks needing visual check
 *   - insufficient-source: no photo evidence at all
 *   - unresolvable: conflicting evidence that cannot be auto-resolved
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/.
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

const CANDIDATE_FILE = path.join(
  process.cwd(),
  "data",
  "research",
  "p610",
  "candidate-dataset-2026-10-26T14-43-40-213Z.jsonl",
);
const MAPPING_FILE_GLOB = "ocr-source-mapping-*.json";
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
  mappingGrade: "verified" | "strong_candidate" | "ambiguous" | "unmatched" | "conflict" | "unknown";
  needsHumanVisual: boolean;
  classification:
    | "auto-confirmable"
    | "cross-verifiable"
    | "requires-photo-review"
    | "insufficient-source"
    | "unresolvable";
  decision: any | null;
}

interface ReviewQueueReport {
  generatedAt: string;
  totalCandidates: number;
  summary: ReturnType<typeof getReviewQueueSummary>;
  mappingGradeCounts: Record<string, number>;
  classificationCounts: Record<string, number>;
  entries: ReviewQueueEntry[];
}

function findLatestMappingFile(): string | null {
  const dir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir)
    .filter((f) => f.startsWith("ocr-source-mapping-") && f.endsWith(".json"))
    .sort()
    .reverse();
  return files.length > 0 ? path.join(dir, files[0]) : null;
}

function loadMappingGrades(): Map<string, { grade: string; evidence: string[]; conflicts: string[] }> {
  const map = new Map<string, { grade: string; evidence: string[]; conflicts: string[] }>();
  const mappingFile = findLatestMappingFile();
  if (!mappingFile) return map;
  try {
    const report = JSON.parse(fs.readFileSync(mappingFile, "utf8")) as any;
    for (const m of report.mappings ?? []) {
      map.set(m.candidateId, {
        grade: m.mappingGrade,
        evidence: m.evidence ?? [],
        conflicts: m.conflicts ?? [],
      });
    }
  } catch { /* ignore */ }
  return map;
}

function classifyCandidate(
  rec: any,
  risk: ReturnType<typeof computeRisk>,
  mapping: { grade: string; evidence: string[]; conflicts: string[] } | null,
): {
  classification: ReviewQueueEntry["classification"];
  reason: string;
  fieldsToVerify: string[];
} {
  const reasons: string[] = [];
  const fieldsToVerify: string[] = [];

  const mappingGrade = mapping?.grade ?? "unknown";
  const hasConflict = mapping?.conflicts?.length ?? 0 > 0;

  // Collect fields to verify
  if (rec.rowLocation?.imagePath) fieldsToVerify.push("imagePath");
  if (rec.schoolCode) fieldsToVerify.push("schoolCode");
  if (rec.departmentCode) fieldsToVerify.push("departmentCode");
  if (rec.quota) fieldsToVerify.push("quota");
  if (rec.eqFlag) fieldsToVerify.push("eqFlag");
  if (rec.checkStandards) fieldsToVerify.push("checkStandards");
  if (rec.multipliers) fieldsToVerify.push("multipliers");

  // Classification logic - mapping status takes priority
  if (hasConflict) {
    return {
      classification: "unresolvable",
      reason: `Conflicting evidence: ${mapping!.conflicts!.join(", ")}; requires human adjudication`,
      fieldsToVerify: ["imagePath", "schoolCode", "departmentCode"],
    };
  }

  if (mappingGrade === "unmatched") {
    return {
      classification: "insufficient-source",
      reason: "No photo evidence found; cannot perform visual review",
      fieldsToVerify: ["imagePath", "sha256"],
    };
  }

  if (mappingGrade === "ambiguous") {
    return {
      classification: "requires-photo-review",
      reason: "Multiple reasonable mappings; requires original photo visual confirmation",
      fieldsToVerify,
    };
  }

  if (mappingGrade === "strong_candidate") {
    return {
      classification: "cross-verifiable",
      reason: "SHA matches photo; year/school partially matching; cross-verify with independent source",
      fieldsToVerify,
    };
  }

  if (mappingGrade === "verified") {
    // Check provenance completeness
    const prov = checkProvenance(rec);
    if (!prov.complete) {
      return {
        classification: "requires-photo-review",
        reason: "Mapping verified but provenance incomplete; needs field-level confirmation",
        fieldsToVerify: [...fieldsToVerify, ...prov.missing],
      };
    }
    // Check field-level risks
    const hasFieldRisk = risk.score > 0;
    if (hasFieldRisk) {
      return {
        classification: "requires-photo-review",
        reason: "Mapping verified but field-level risks present; visual confirmation recommended",
        fieldsToVerify,
      };
    }
    return {
      classification: "auto-confirmable",
      reason: "Mapping verified, provenance complete, no field risks; format checks pass",
      fieldsToVerify,
    };
  }

  // Unknown mapping grade - default to photo review
  return {
    classification: "requires-photo-review",
    reason: "Mapping grade unknown; requires photo review for safety",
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
  const mappingGrades = loadMappingGrades();

  const entries: ReviewQueueEntry[] = [];
  const mappingGradeCounts: Record<string, number> = {
    verified: 0, strong_candidate: 0, ambiguous: 0, unmatched: 0, conflict: 0, unknown: 0,
  };
  const classificationCounts: Record<string, number> = {
    "auto-confirmable": 0,
    "cross-verifiable": 0,
    "requires-photo-review": 0,
    "insufficient-source": 0,
    "unresolvable": 0,
  };

  for (const rec of candidates.candidates as any[]) {
    const cid = rec.candidateId;
    const mapping = mappingGrades.get(cid);
    const mappingGrade = (mapping?.grade as ReviewQueueEntry["mappingGrade"]) ?? "unknown";

    mappingGradeCounts[mappingGrade] = (mappingGradeCounts[mappingGrade] ?? 0) + 1;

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

    const classification = classifyCandidate(rec, risk, mapping ?? null);

    const entry: ReviewQueueEntry = {
      id: cid,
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
      evidenceSource: "p610-candidate-dataset + source-mapping",
      reason: classification.reason,
      riskScore: risk.score,
      riskLevel: risk.level,
      riskReasons: risk.reasons,
      provenanceComplete: rec.provenanceComplete,
      provenanceMissing: rec.provenanceMissing,
      mappingGrade,
      needsHumanVisual:
        classification.classification === "requires-photo-review" ||
        classification.classification === "insufficient-source" ||
        classification.classification === "unresolvable",
      classification: classification.classification,
      decision: rec.decision,
    };
    entries.push(entry);
    classificationCounts[entry.classification] = (classificationCounts[entry.classification] ?? 0) + 1;
  }

  // Sort by: classification priority (unresolvable first), then risk score desc
  const classificationPriority: Record<string, number> = {
    unresolvable: 5,
    "insufficient-source": 4,
    "requires-photo-review": 3,
    "cross-verifiable": 2,
    "auto-confirmable": 1,
  };
  entries.sort((a, b) => {
    const pa = classificationPriority[a.classification] ?? 0;
    const pb = classificationPriority[b.classification] ?? 0;
    if (pb !== pa) return pb - pa;
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    if (a.year !== b.year) return a.year - b.year;
    return (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });

  const report: ReviewQueueReport = {
    generatedAt: new Date().toISOString(),
    totalCandidates: candidates.total,
    summary,
    mappingGradeCounts,
    classificationCounts,
    entries,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `review-queue-rebuild-${stamp}.json`);
  const mdPath = path.join(outDir, `review-queue-rebuild-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# \u67e5\u8a02\u968a\u5efa\u66f4\u65b0\u5831\u544a (P7.4 D)",
    "",
    `\u751f\u6210\u6642\u9593: ${report.generatedAt}`,
    "",
    "## \u6982\u8981",
    "",
    "| \u9805\u76ee | \u6578\u91cf |",
    "|---|---|",
    `| \u6e2c\u66a8\u8a08\u756b\u603b\u6578 | ${report.totalCandidates} |`,
    `| \u9ad8\u9ad8\u4e4b\u969b | ${report.summary.high} |`,
    `| \u4e2d\u9ad8\u4e4b\u969b | ${report.summary.medium} |`,
    `| \u4f4e\u9ad8\u4e4b\u969b | ${report.summary.low} |`,
    "",
    "## \u57f9\u9ad4\u7d50\u679c\u5206\u5e03", "",
    "| \u57f9\u9ad4\u7d50\u679c | \u6578\u91cf |",
    "|---|---|",
  ];

  for (const [g, c] of Object.entries(report.mappingGradeCounts).sort(([a],[,b]) => Number(b) - Number(a))) {
    lines.push(`| ${g} | ${c} |`);
  }

  lines.push("", "## \u5206\u7c7b\u5206\u5e03", "");
  lines.push("| \u5206\u7c7b | \u6578\u91cf | \u8aaa\u6608 |", "");
  lines.push("|---|---|---|", "");
  const classDescriptions: Record<string, string> = {
    "auto-confirmable": "\u57f9\u9ad4\u78ba\u5b9a\uFF0C\u539f\u59d4\u8a18\u53e3\u5b8f\u6574\uFF0C\u6ca1\u6709\u57f9\u9ad4\u6b78\u5f15\u3002",
    "cross-verifiable": "\u53c3\u7528\u5176\u4ed6\u7279\u6709\u8a0e\u8b49\u4ea4\u9a57\u984d\u5e36\u786c\u5167\u3002",
    "requires-photo-review": "\u9700\u89aa\u539f\u5716\u716e\u8996\u786c\u786c\u8b49",
    "insufficient-source": "\u672a\u627e\u5230\u716e\u7248\u8bc1\u4e0d\u80fd\u884c\u5716\u716e\u8a0e\u56de",
    "unresolvable": "\u5b58\u5728\u58de\u61f7\u8bc1\u7528\u4eba\u8a0e\u5bdf\u5f15\u6b63\u5ea7",
  };
  for (const [c, n] of Object.entries(report.classificationCounts).sort(([a],[,b]) => Number(b) - Number(a))) {
    lines.push(`| ${c} | ${n} | ${classDescriptions[c] || ""} |`);
  }

  lines.push("", "\u57f9\u9ad4\u73ed\u9762\u529f\u80fd\u79cd\u5224", "");
  lines.push("- \u5df2\u9ad4\u5bdf (auto-confirmable): \u53ef\u81ea\u52d5\u9ad4\u5bdf\uFF0C\u9700\u89aa\u4eba\u8a0e\u5bdf\u7684\u6709\u969b\u5c07\u4e0d\u660e\u4e4b\u3002");
  lines.push("- \u53f6\u73fe\u9a57\u9a57 (cross-verifiable): \u53c3\u7528\u5176\u4ed6\u8bc1\u4e0d\u8b49\u6e08\u4ea4\u9a57\u984d\u5167\u3002");
  lines.push("- \u9700\u89aa\u5716\u716e\u8a0e (requires-photo-review): \u9700\u89aa\u539f\u5716\u716e\u786c\u786c\u8b49\u5f8c\u53d7\u6210\u3002");
  lines.push("- \u672a\u80fd\u4e8b\u529b (insufficient-source): \u6ca1\u6709\u716e\u7248\u8bc1\u6587\uFF0C\u672a\u80fd\u8a0e\u56de\u3002");
  lines.push("- \u7121\u6587\u89e3 (unresolvable): \u5b58\u5728\u58de\u61f7\u8bc1\u9867\u5167\u3002\u9700\u89aa\u4eba\u8a0e\u5bdf\u5f15\u6b63\u6574\u3002");
  lines.push("");
  lines.push("> \u91cd\u8981\uFF1A\u81ea\u52d5\u57f9\u9ad4\u4e0d\u4f7f\u7528\u6e2c\u66a8\u51fa\u51fa\u7684\u503c\u6210\u4e3a\u4eba\u8a0e verified\u3002\u4e0d\u7834\u6e90\u6e08\u4e0d\u7834\u6e05\u660e\u4f46\u4e0d\u5141\u8a31\u57f9\u9ad4\u3002");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
