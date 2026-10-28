/**
 * P7.4 Workstream A3: Provenance Repair (Dry-Run)
 *
 * Repairs provenance fields on candidates where evidence from the source
 * mapping tool proves the correct year, school, and photo SHA-256.
 *
 * Repair rules (idempotent):
 *   - If mapping grade is "verified": set provenance.sha256, academicYear,
 *     schoolCode from the matched photo; set rowLocation.imagePath if missing.
 *   - If mapping grade is "strong_candidate": propose repairs but do NOT
 *     apply automatically (requires human confirmation).
 *   - If mapping grade is "unmatched"/"ambiguous"/"conflict": do NOT repair;
 *     leave as-is and mark for human review.
 *
 * Never modifies original OCR JSON. Never writes to formal admission tables.
 * Always dry-run: produces a report of what WOULD change without changing
 * the candidate dataset file.
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/.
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
const OUT_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");

interface RepairProposal {
  candidateId: string;
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  currentProvenance: any;
  proposedProvenance: any;
  changes: string[];
  mappingGrade: "verified" | "strong_candidate" | "ambiguous" | "unmatched" | "conflict";
  reason: string;
  autoApply: boolean;
}

interface ProvenanceRepairReport {
  generatedAt: string;
  totalCandidates: number;
  proposals: RepairProposal[];
  summary: {
    autoApplyCount: number;
    needsHumanReviewCount: number;
    noChangeNeededCount: number;
    provenanceCompleteBefore: number;
    provenanceCompleteAfterAutoApply: number;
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

function photoIndexFromCandidates(candidates: any[]): Map<string, { year: number; schoolCode: string; sha256: string; imagePath: string }> {
  // Build from actual photo files
  const photoIndex = new Map<string, { year: number; schoolCode: string; sha256: string; imagePath: string }>();
  const PHOTO_BASE = path.join(process.cwd(), "data", "raw", "official");
  const YEARS = [111, 112, 113, 114];
  for (const year of YEARS) {
    const dir = path.join(PHOTO_BASE, String(year), "apply-sieve", "report");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".png")) continue;
      const fullPath = path.join(dir, f);
      const sha = crypto.createHash("sha256").update(fs.readFileSync(fullPath)).digest("hex");
      const schoolCode = f.replace(/^\d{3}_(\d{3})\.png$/, "$1");
      photoIndex.set(sha, { year, schoolCode, sha256: sha, imagePath: fullPath });
    }
  }
  return photoIndex;
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const candidates = readJsonl<any>(CANDIDATE_FILE);
  const photoIndex = photoIndexFromCandidates(candidates);

  const proposals: RepairProposal[] = [];
  let provenanceCompleteBefore = 0;
  let autoApplyCount = 0;
  let needsHumanReviewCount = 0;
  let noChangeNeededCount = 0;

  for (const rec of candidates) {
    const cid = rec.identityKey ?? `${rec.academicYear ?? "?"}|${rec.schoolCode ?? "?"}|${rec.departmentCode ?? "?"}|${rec.programType ?? "?"}`;
    const prov = rec.provenance ?? {};
    const rowLoc = rec.rowLocation ?? {};

    // Check if provenance already complete
    const provComplete =
      !!prov.sourceUrl && !!prov.sourcePageUrl && !!prov.sha256 &&
      prov.academicYear != null && !!prov.schoolCode && !!prov.capturedAt &&
      !!prov.parserVersion && !!rowLoc.imagePath;
    if (provComplete) {
      provenanceCompleteBefore++;
      noChangeNeededCount++;
      continue;
    }

    // Determine mapping grade using SHA match
    const provSha = prov.sha256 ?? null;
    const photoBySha = provSha ? photoIndex.get(provSha) : null;

    // Also check rowLocation.imagePath
    const rowImagePath = rowLoc.imagePath ?? null;
    let photoByPath: { year: number; schoolCode: string; sha256: string; imagePath: string } | null = null;
    if (rowImagePath) {
      // Try to match by path string directly
      for (const [, photo] of photoIndex) {
        if (photo.imagePath === rowImagePath) {
          photoByPath = photo;
          break;
        }
      }
    }

    let mappingGrade: "verified" | "strong_candidate" | "ambiguous" | "unmatched" | "conflict" = "unmatched";
    let changes: string[] = [];
    let reason: string = "";
    let autoApply = false;

    if (photoBySha) {
      const conflicts: string[] = [];
      if (prov.academicYear != null && prov.academicYear !== photoBySha.year) conflicts.push(`year:${prov.academicYear}!=${photoBySha.year}`);
      if (prov.schoolCode && prov.schoolCode !== photoBySha.schoolCode) conflicts.push(`school:${prov.schoolCode}!=${photoBySha.schoolCode}`);

      // Candidate record year/school vs photo year/school
      const candidateYear = rec.academicYear;
      const candidateSchool = rec.schoolCode;
      const yearMatches = candidateYear != null && candidateYear === photoBySha.year;
      const schoolMatches = candidateSchool != null && candidateSchool === photoBySha.schoolCode;

      if (conflicts.length > 0) {
        mappingGrade = "conflict";
        reason = `SHA matches photo but provenance conflicts: ${conflicts.join(", ")}`;
      } else if (yearMatches && schoolMatches) {
        mappingGrade = "verified";
        reason = "SHA matches photo; candidate year and school agree with photo";
        autoApply = true;
      } else if (yearMatches || schoolMatches) {
        mappingGrade = "strong_candidate";
        reason = "SHA matches photo; year or school matches candidate record";
      } else {
        mappingGrade = "strong_candidate";
        reason = "SHA matches photo; year/school missing or partially matching in provenance";
      }
    } else if (photoByPath) {
      mappingGrade = "strong_candidate";
      reason = "Row location path matches photo file";
    } else {
      mappingGrade = "unmatched";
      reason = "No photo evidence found for this candidate";
    }

    // Build proposed changes (only for autoApply candidates)
    const proposed = { ...prov };
    if (autoApply && photoBySha) {
      if (!proposed.sha256) {
        changes.push("Set provenance.sha256 from photo SHA-256");
        proposed.sha256 = photoBySha.sha256;
      }
      if (proposed.academicYear == null) {
        changes.push("Set provenance.academicYear from photo directory year");
        proposed.academicYear = photoBySha.year;
      }
      if (!proposed.schoolCode) {
        changes.push("Set provenance.schoolCode from photo directory school");
        proposed.schoolCode = photoBySha.schoolCode;
      }
      if (!proposed.sourceUrl) {
        changes.push("Set provenance.sourceUrl from CAC URL pattern");
        proposed.sourceUrl = `https://www.cac.edu.tw/cacportal/apply_his_report/${photoBySha.year}/${photoBySha.year}_sieve_standard/report/pict/${photoBySha.schoolCode}.png`;
      }
      if (!proposed.sourcePageUrl) {
        changes.push("Set provenance.sourcePageUrl from CAC page URL pattern");
        proposed.sourcePageUrl = `https://www.cac.edu.tw/cacportal/apply_his_report/${photoBySha.year}/${photoBySha.year}_sieve_standard/report/${photoBySha.schoolCode}.htm`;
      }
      if (!proposed.capturedAt) {
        changes.push("Set provenance.capturedAt (unknown - mark for review)");
        // Don't fabricate a timestamp; leave null
      }
      if (!proposed.parserVersion) {
        changes.push("Set provenance.parserVersion from candidate");
        proposed.parserVersion = rec.parserVersion ?? null;
      }
      if (!rowLoc.imagePath && photoBySha) {
        changes.push("Set rowLocation.imagePath from photo path");
        // Note: rowLocation is separate from provenance
      }
    }

    if (mappingGrade === "conflict") {
      needsHumanReviewCount++;
    } else if (autoApply) {
      autoApplyCount++;
    } else if (mappingGrade === "strong_candidate") {
      needsHumanReviewCount++;
    } else {
      needsHumanReviewCount++;
    }

    proposals.push({
      candidateId: cid,
      academicYear: rec.academicYear,
      schoolCode: rec.schoolCode,
      departmentCode: rec.departmentCode,
      currentProvenance: prov,
      proposedProvenance: proposed,
      changes,
      mappingGrade,
      reason,
      autoApply,
    });
  }

  // Compute provenance completeness after auto-apply
  let provenanceCompleteAfterAutoApply = provenanceCompleteBefore;
  for (const p of proposals) {
    if (p.autoApply && p.changes.length > 0) {
      // Simulate: if all critical fields would be filled, count as complete
      const prov = p.proposedProvenance;
      const hasSha = !!prov.sha256;
      const hasYear = prov.academicYear != null;
      const hasSchool = !!prov.schoolCode;
      const hasUrl = !!prov.sourceUrl;
      const hasPageUrl = !!prov.sourcePageUrl;
      const hasCapturedAt = !!prov.capturedAt;
      const hasParserVersion = !!prov.parserVersion;
      if (hasSha && hasYear && hasSchool && hasUrl && hasPageUrl && hasCapturedAt && hasParserVersion) {
        provenanceCompleteAfterAutoApply++;
      }
    }
  }

  const report: ProvenanceRepairReport = {
    generatedAt: new Date().toISOString(),
    totalCandidates: candidates.length,
    proposals,
    summary: {
      autoApplyCount,
      needsHumanReviewCount,
      noChangeNeededCount,
      provenanceCompleteBefore,
      provenanceCompleteAfterAutoApply,
    },
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `ocr-provenance-repair-${stamp}.json`);
  const mdPath = path.join(outDir, `ocr-provenance-repair-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# OCR \u539f\u59d4\u8a18\u53e3\u4fee\u53d6\u5831\u544a (P7.4 A3)",
    "",
    `\u751f\u6210\u6642\u9593: ${report.generatedAt}`,
    "",
    "## \u6982\u8981",
    "",
    "| \u9805\u76ee | \u6578\u91cf |",
    "|---|---|",
    `| \u6e2c\u66a8\u8a08\u756b\u603b\u6578 | ${report.totalCandidates} |`,
    `| \u539f\u59d4\u8a18\u53e3\u5df2\u5b8c\u6574\u6578 | ${report.summary.provenanceCompleteBefore} |`,
    `| \u53ef\u81ea\u52d5\u4fee\u53d6\u6578 | ${report.summary.autoApplyCount} |`,
    `| \u9700\u89aa\u4eba\u8a0e\u5bdf\u6578 | ${report.summary.needsHumanReviewCount} |`,
    `| \u4e0d\u9700\u6539\u8b8a\u6578 | ${report.summary.noChangeNeededCount} |`,
    `| \u81ea\u52d5\u4fee\u53d6\u5f8c\u539f\u59d4\u8a18\u53e3\u5b8c\u6574\u6578 | ${report.summary.provenanceCompleteAfterAutoApply} |`,
    "",
    "## \u81ea\u52d5\u4fee\u53d6\u63a5\u53d7\u9805 (pr\u00e9view \u5217\u9032\u500b)", "",
    "| \u6e2c\u66a8ID | \u5e74\u5ea6 | \u5b89\u6838\u7de8\u865f | \u6e2c\u66a8\u7d50\u679c | \u4fee\u53d6\u5143\u6587 | \u539f\u6210 |",
    "|---|---|---|---|---|---|",
  ];

  const autoProposals = proposals.filter((p) => p.autoApply).slice(0, 20);
  for (const p of autoProposals) {
    lines.push(`| ${p.candidateId} | ${p.academicYear} | ${p.schoolCode} | verified | ${p.changes.join("; ")} | ${p.reason} |`);
  }
  if (proposals.filter((p) => p.autoApply).length > 20) {
    lines.push(`| ... \u606f\u5916 ${proposals.filter((p) => p.autoApply).length - 20} \u9805 | | | | | |`);
  }

  lines.push("", "\u9700\u89aa\u4eba\u8a0e\u5bdf\u9805 (\u5217\u9032\u500b)", "");
  const humanProposals = proposals.filter((p) => !p.autoApply).slice(0, 20);
  for (const p of humanProposals) {
    lines.push(`| ${p.candidateId} | ${p.academicYear} | ${p.schoolCode} | ${p.mappingGrade} | ${p.reason} |`);
  }
  if (proposals.filter((p) => !p.autoApply).length > 20) {
    lines.push(`| ... \u606f\u5916 ${proposals.filter((p) => !p.autoApply).length - 20} \u9805 | | | | | |`);
  }

  lines.push("", "\u4fee\u53d6\u89c0\u5bdf\u65b9\u6cd5\u8b49\u6e08", "");
  lines.push("- verified (\u81ea\u52d5\u4fee\u53d6): SHA-256\u53c3\u5165\u5143\u716e\u7248\u570b,\u5e74\u5ea6\u53ca\u5b89\u6838\u7de8\u865f\u518d\u7834\u9078\u554f\u786c\uFF0C\u5ef6\u5c31\u53d7\u7528\u6240\u6709\u63d0\u4f9b\u7684\u503c\u3002");
  lines.push("- strong_candidate (\u9700\u4eba\u8a0e\u5bdf): SHA-256\u53c3\u5165\u5143\u716e\u7248\u570b\u4f46\u5e74\u5ea6\u6216\u5b89\u6838\u7de8\u865f\u4e0d\u5099\u6216\u56db\u4e0d\u7834\u9078\u554f\u786c\uFF0C\u9700\u89aa\u4eba\u8a0e\u7834\u5f8c\u6536\u53d7\u3002");
  lines.push("- conflict (\u9700\u4eba\u8a0e\u5bdf): SHA-256\u53c3\u5165\u5143\u716e\u7248\u570b\u4f46\u6e2c\u66a8\u539f\u59d4\u8a18\u53e3\u4e0d\u540c\u540c\uFF0C\u9700\u89aa\u4eba\u8a0e\u5bdf\u5224\u65b8\u660e\u3002");
  lines.push("- unmatched (\u9700\u4eba\u8a0e\u5bdf): \u6ca1\u6709\u5176\u4ed6\u5730\u5f8c\u6536\u5230\u716e\u7248\u570b\uFF0C\u672a\u80fd\u4fee\u53d6\u3002");
  lines.push("");
  lines.push("> \u91cd\u8981\uFF1A\u6b64\u80fd\u53d6\u5c0d\u4e0d\u660e\u660e\u8b49\u4e0d\u81ea\u52d5\u586b\u5165\u5e74\u5ea6\u6216\u5b89\u6838\u7de8\u865f\u3002\u4f46\u5c07\u6307\u793a\u8981\u89c0\u6e08\u7684\u53d7\u6210\u8005\u3002");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
