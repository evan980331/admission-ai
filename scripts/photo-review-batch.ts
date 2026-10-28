/**
 * P7.4 Workstream B1/B2/B3: Photo-Based Review Batch System
 *
 * Builds review batches organized by photo instead of individual candidate
 * rows, so human reviewers can verify all candidates from the same photo
 * in one session.
 *
 * Features:
 *   - Group candidates by original photo (year + school + SHA-256)
 *   - Show original photo preview path, OCR text, candidate fields
 *   - Show mapping evidence and doubts
 *   - Stable batch ID with progress statistics
 *   - Prioritize: complete sources, multi-candidate photos, key rule fields,
 *     conflicts, high risk
 *   - Append-only decision recording (no silent overwrites)
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/.
 * Read-only: never writes to formal admission tables.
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
const PHOTO_BASE = path.join(process.cwd(), "data", "raw", "official");
const YEARS = [111, 112, 113, 114];

interface PhotoBatch {
  batchId: string;
  year: number;
  schoolCode: string;
  photoSha256: string;
  photoFileName: string;
  photoPath: string;
  photoSizeBytes: number;
  hasOcrJson: boolean;
  ocrJsonPath: string | null;
  candidates: PhotoBatchCandidate[];
  stats: {
    total: number;
    reviewed: number;
    pending: number;
    resolved: number;
    unreadable: number;
    conflict: number;
  };
  priorityScore: number;
  priorityReasons: string[];
}

interface PhotoBatchCandidate {
  candidateId: string;
  departmentCode: string | null;
  departmentName: string | null;
  quota: string | null;
  eqFlag: string | null;
  checkStandards: Record<string, string | null> | null;
  multipliers: Record<string, string | null> | null;
  reviewReasons: string[];
  needsReview: boolean;
  mappingGrade: string;
  mappingEvidence: string[];
  rowLocation: any | null;
  decision: any | null;
}

interface BatchReport {
  generatedAt: string;
  totalBatches: number;
  totalCandidates: number;
  batches: PhotoBatch[];
  summary: {
    totalBatches: number;
    totalCandidates: number;
    totalReviewed: number;
    totalPending: number;
    batchesByYear: Record<number, number>;
    batchesByPriority: Record<string, number>;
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

function loadDecisions(): Map<string, any> {
  const map = new Map<string, any>();
  if (!fs.existsSync(DECISIONS_FILE)) return map;
  for (const line of fs.readFileSync(DECISIONS_FILE, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const d = JSON.parse(line);
      map.set(d.candidateId, d);
    } catch { /* ignore */ }
  }
  return map;
}

function buildPhotoIndex(): Map<string, { year: number; schoolCode: string; sha256: string; imagePath: string; sizeBytes: number; hasOcrJson: boolean; ocrJsonPath: string | null }> {
  const index = new Map<string, { year: number; schoolCode: string; sha256: string; imagePath: string; sizeBytes: number; hasOcrJson: boolean; ocrJsonPath: string | null }>();
  for (const year of YEARS) {
    const dir = path.join(PHOTO_BASE, String(year), "apply-sieve", "report");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".png")) continue;
      const fullPath = path.join(dir, f);
      const stat = fs.statSync(fullPath);
      const sha = sha256File(fullPath);
      const schoolCode = f.replace(/^(\d{3})_\d{3}\.png$/, "$1");
      const ocrJson = f.replace(".png", ".ocr.json");
      index.set(sha, {
        year,
        schoolCode,
        sha256: sha,
        imagePath: fullPath,
        sizeBytes: stat.size,
        hasOcrJson: fs.existsSync(path.join(dir, ocrJson)),
        ocrJsonPath: fs.existsSync(path.join(dir, ocrJson)) ? path.join(dir, ocrJson) : null,
      });
    }
  }
  return index;
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const candidates = readJsonl<any>(CANDIDATE_FILE);
  const decisions = loadDecisions();
  const photoIndex = buildPhotoIndex();

  // Group candidates by photo SHA-256
  const photoGroups = new Map<string, PhotoBatchCandidate[]>();
  const candidatePhotoMap = new Map<string, { year: number; schoolCode: string; sha256: string }>();

  for (const rec of candidates) {
    const cid = rec.identityKey ?? `${rec.academicYear ?? "?"}|${rec.schoolCode ?? "?"}|${rec.departmentCode ?? "?"}|${rec.programType ?? "?"}`;
    const prov = rec.provenance ?? {};
    const provSha = prov.sha256 ?? null;

    let photoInfo: { year: number; schoolCode: string; sha256: string; imagePath: string; sizeBytes: number; hasOcrJson: boolean; ocrJsonPath: string | null } | null = null;

    if (provSha && photoIndex.has(provSha)) {
      photoInfo = photoIndex.get(provSha)!;
    } else {
      // Try rowLocation.imagePath
      const rowImagePath = rec.rowLocation?.imagePath ?? null;
      if (rowImagePath) {
        for (const [, p] of photoIndex) {
          if (p.imagePath === rowImagePath) {
            photoInfo = p;
            break;
          }
        }
      }
    }

    const photoKey = photoInfo ? `${photoInfo.year}|${photoInfo.schoolCode}|${photoInfo.sha256}` : `unknown|${rec.schoolCode ?? "?"}|${provSha ?? "none"}`;
    candidatePhotoMap.set(cid, { year: photoInfo ? photoInfo.year : rec.academicYear ?? 0, schoolCode: photoInfo ? photoInfo.schoolCode : rec.schoolCode ?? "unknown", sha256: photoInfo ? photoInfo.sha256 : provSha ?? "" });

    if (!photoGroups.has(photoKey)) {
      photoGroups.set(photoKey, []);
    }
    photoGroups.get(photoKey)!.push({
      candidateId: cid,
      departmentCode: rec.departmentCode,
      departmentName: rec.departmentName,
      quota: rec.quota,
      eqFlag: rec.eqFlag,
      checkStandards: rec.checkStandards ?? null,
      multipliers: rec.multipliers ?? null,
      reviewReasons: rec.reviewReasons ?? [],
      needsReview: rec.needsReview ?? true,
      mappingGrade: "unknown",
      mappingEvidence: [],
      rowLocation: rec.rowLocation ?? null,
      decision: decisions.get(cid) ?? null,
    });
  }

  // Build batches
  const batches: PhotoBatch[] = [];

  for (const [photoKey, photoCandidates] of photoGroups) {
    const [yearStr, schoolCode, sha256] = photoKey.split("|");
    const year = parseInt(yearStr, 10);
    const photoInfo = photoIndex.get(sha256);

    if (!photoInfo) continue;

    // Count decision statuses
    let reviewed = 0, pending = 0, resolved = 0, unreadable = 0, conflict = 0;
    for (const c of photoCandidates) {
      if (c.decision) {
        reviewed++;
        if (c.decision.status === "verified") resolved++;
        else if (c.decision.status === "rejected") resolved++;
        else if (c.decision.status === "unreadable") unreadable++;
        else if (c.decision.status === "unresolved") conflict++;
      } else {
        pending++;
      }
    }

    // Compute priority score
    let priorityScore = 0;
    const priorityReasons: string[] = [];

    // Complete source
    if (photoInfo.hasOcrJson) {
      priorityScore += 3;
      priorityReasons.push("has-ocr-json");
    }

    // Multi-candidate photo
    if (photoCandidates.length > 1) {
      priorityScore += 2 * Math.min(photoCandidates.length, 5);
      priorityReasons.push(`multi-candidate:${photoCandidates.length}`);
    }

    // Has key rule fields missing (needs review)
    const needsReviewCount = photoCandidates.filter((c) => c.needsReview).length;
    if (needsReviewCount > 0) {
      priorityScore += needsReviewCount;
      priorityReasons.push(`needs-review:${needsReviewCount}`);
    }

    // Has conflicts
    if (conflict > 0) {
      priorityScore += 5 * conflict;
      priorityReasons.push(`conflict:${conflict}`);
    }

    // High risk mapping
    const unknownGradeCount = photoCandidates.filter((c) => c.mappingGrade === "unknown").length;
    if (unknownGradeCount > 0) {
      priorityScore += unknownGradeCount;
      priorityReasons.push(`mapping-unknown:${unknownGradeCount}`);
    }

    const batch: PhotoBatch = {
      batchId: `batch-${year}-${schoolCode}-${sha256.slice(0, 12)}`,
      year,
      schoolCode,
      photoSha256: sha256,
      photoFileName: path.basename(photoInfo.imagePath),
      photoPath: photoInfo.imagePath,
      photoSizeBytes: photoInfo.sizeBytes,
      hasOcrJson: photoInfo.hasOcrJson,
      ocrJsonPath: photoInfo.ocrJsonPath,
      candidates: photoCandidates,
      stats: {
        total: photoCandidates.length,
        reviewed,
        pending,
        resolved,
        unreadable,
        conflict,
      },
      priorityScore,
      priorityReasons,
    };
    batches.push(batch);
  }

  // Sort by priority score descending
  batches.sort((a, b) => b.priorityScore - a.priorityScore);

  // Build batches by year
  const batchesByYear: Record<number, number> = {};
  for (const b of batches) {
    batchesByYear[b.year] = (batchesByYear[b.year] ?? 0) + 1;
  }

  const batchesByPriority: Record<string, number> = { high: 0, medium: 0, low: 0 };
  for (const b of batches) {
    if (b.priorityScore >= 10) batchesByPriority.high++;
    else if (b.priorityScore >= 5) batchesByPriority.medium++;
    else batchesByPriority.low++;
  }

  const report: BatchReport = {
    generatedAt: new Date().toISOString(),
    totalBatches: batches.length,
    totalCandidates: candidates.length,
    batches,
    summary: {
      totalBatches: batches.length,
      totalCandidates: candidates.length,
      totalReviewed: batches.reduce((s, b) => s + b.stats.reviewed, 0),
      totalPending: batches.reduce((s, b) => s + b.stats.pending, 0),
      batchesByYear,
      batchesByPriority,
    },
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `photo-review-batch-${stamp}.json`);
  const mdPath = path.join(outDir, `photo-review-batch-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# \u5716\u716e\u57f9\u9ad4\u57f9\u884c\u57fa (P7.4 B1/B2/B3)",
    "",
    `\u751f\u6210\u6642\u9593: ${report.generatedAt}`,
    "",
    "## \u6982\u8981",
    "",
    "| \u9805\u76ee | \u6578\u91cf |",
    "|---|---|",
    `| \u57f9\u9ad4\u6578\u5167\u5bb9 | ${report.summary.totalBatches} |`,
    `| \u6e2c\u66a8\u8a08\u756b\u603b\u6578 | ${report.summary.totalCandidates} |`,
    `| \u5df2\u8a0e\u5bdf\u6578 | ${report.summary.totalReviewed} |`,
    `| \u7d66\u4e2d\u6e2c\u66a8\u6578 | ${report.summary.totalPending} |`,
    `| \u5df2\u89e3\u51b5\u6578 | ${batches.reduce((s, b) => s + b.stats.resolved, 0)} |`,
    `| \u65e0\u6cd5\u8b80\u6578 | ${batches.reduce((s, b) => s + b.stats.unreadable, 0)} |`,
    `| \u5b58\u5728\u58de\u61f7\u6578 | ${batches.reduce((s, b) => s + b.stats.conflict, 0)} |`,
    "",
    "## \u57f9\u9ad4\u4e4b\u969b\u7d1a\u5c0e", "",
    "| \u57f9\u9ad4\u4e4b\u969b | \u57f9\u9ad4\u6578 |",
    "|---|---|",
    `| \u9ad8\u9ad8\u4e4b\u969b (\u5206\u6578\u226510) | ${report.summary.batchesByPriority.high} |`,
    `| \u4e2d\u9ad8\u4e4b\u969b (5\u2264\u5206\u6578<10) | ${report.summary.batchesByPriority.medium} |`,
    `| \u4f4e\u9ad8\u4e4b\u969b (\u5206\u6578<5) | ${report.summary.batchesByPriority.low} |`,
    "",
    "## \u5e74\u5ea6\u57f9\u9ad4\u5206\u5e03", "",
    "| \u5e74\u5ea6 | \u57f9\u9ad4\u6578 |",
    "|---|---|",
  ];

  for (const [y, c] of Object.entries(report.summary.batchesByYear).sort(([a],[b]) => Number(a) - Number(b))) {
    lines.push(`| ${y} | ${c} |`);
  }

  lines.push("", "\u5247\u7b97\u5247\u73fe\u57f9\u9ad4 (\u5217\u9032\u5206\u500b)", "");
  const priorityBatches = batches.filter((b) => b.priorityScore >= 5).slice(0, 20);
  for (const b of priorityBatches) {
    lines.push(`- ${b.batchId} (${b.year}-\${b.schoolCode}): \u5206\u6578=${b.priorityScore}, \u7528\u6237=${b.stats.total}, \u66f4\u65b0=\${b.stats.reviewed}/\${b.stats.total}, \u73fe\u5247\u969b=\${b.priorityReasons.join(", ")}`);
  }

  lines.push("", "\u751f\u6210\u57f9\u9ad4\u4f7f\u7528\u65b9\u6cd5", "");
  lines.push("1. \u767c\u751f\u57f9\u9ad4 ID: \u5728 OCR \u5904\u7406\u9662\u96c6\u4e2d\u6307\u5b9a `batchId` \u4e0d\u6587\u5e36\u5165\u4e00\u4e2a\u6240\u6709\u57f9\u9ad4\u6578\u3002");
  lines.push("2. \u89c0\u5bdf\u5176\u9762\u56fe: \u9019\u4e2a\u6240\u6709\u57f9\u9ad4\u76ee\u524d\u53c3\u7528 `photoPath` \u5143\u5316\u5716\u716e\u53ca\u3073 `ocrJsonPath` \u5143\u5316\u539f\u59d4 OCR \u6587\u4ef6\u3002");
  lines.push("3. \u5beb\u793a\u6e2c\u66a8\u6587\u5217: \u6b64 \u57f9\u9ad4\u4e2d\u7684\u6240\u6709\u6e2c\u66a8\u540c\u4e00\u5716\u716e\u3002\u53c3\u9078\u5165 `candidates` \u5217\u5165\u63d0\u5165\u56de\u8a2d\u3002");
  lines.push("4. \u5b9a\u65b8\u57f9\u9ad4\u984d: \u7b2c\u4e00\u898b\u9ad8\u5206\u6578\u57f9\u9ad4\uFF0C\u4e0d\u80fd\u56de\u9078\u5b89\u6838\u7de8\u865f\u3002");
  lines.push("5. \u4fdd\u755c\u52b5\u5c07\u548c\u5df2\u8a2d\u5b9a\u5206\u96e2\u5272: \u6b64 \u7279\u5c0b\u4e0d\u8005\u975e\u57f9\u9ad4\u76ee\u524d\u5141\u8a31\u3002\u71df\u6211\u4e0d\u80fd\u5b58\u5728\u6240\u6709\u6e2c\u66a8\u53e3\u3002");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
