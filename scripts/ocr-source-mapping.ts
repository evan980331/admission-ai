/**
 * P7.4 Workstream A1/A2: OCR Source Mapping & Evidence-Graded Provenance Repair
 *
 * Rebuilds the true relationship between 1,603 standardized candidates and
 * original photos, years, schools, and row locations using actual file
 * evidence (filenames, directory structure, SHA-256 hashes, OCR metadata).
 *
 * Evidence grading for each mapping:
 *   - verified: Direct evidence proves the mapping (SHA-256 matches photo,
 *     filename pattern matches year+school, rowLocation.imagePath exists).
 *   - strong_candidate: Multiple supporting evidences but not yet confirmed
 *     (e.g., provenance SHA matches a photo file, but year/school in
 *     provenance doesn't match filename).
 *   - ambiguous: Multiple reasonable mappings exist.
 *   - unmatched: No reliable source found.
 *   - conflict: Different evidences contradict each other.
 *
 * Outputs JSON + Markdown to data/research/ocr-inventory/.
 * Read-only: never writes to formal admission tables, never modifies photos.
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
const PHOTO_BASE = path.join(process.cwd(), "data", "raw", "official");
const OUT_DIR = path.join(process.cwd(), "data", "research", "ocr-inventory");
const YEARS = [111, 112, 113, 114];

interface PhotoRecord {
  year: number;
  schoolCode: string;
  fileName: string;
  fullPath: string;
  sha256: string;
  sizeBytes: number;
  hasOcrJson: boolean;
  ocrJsonPath: string | null;
  metaPath: string | null;
}

interface CandidateMapping {
  candidateId: string;
  academicYear: number;
  schoolCode: string;
  departmentCode: string | null;
  identityKey: string;
  photo: PhotoRecord | null;
  mappingGrade: "verified" | "strong_candidate" | "unmatched" | "conflict";
  evidence: string[];
  conflicts: string[];
  rowLocationYear: number | null;
  rowLocationSchool: string | null;
  provenanceYear: number | null;
  provenanceSchool: string | null;
  filenameYear: number | null;
  filenameSchool: string | null;
}

interface SourceMappingReport {
  generatedAt: string;
  totalCandidates: number;
  gradeCounts: Record<string, number>;
  yearCoverage: Record<number, { total: number; verified: number; strong: number; ambiguous: number; unmatched: number; conflict: number }>;
  schoolCoverage: Record<string, { total: number; verified: number; strong: number; ambiguous: number; unmatched: number; conflict: number }>;
  provenanceRepairable: number;
  provenanceAlreadyComplete: number;
  provenanceStillMissing: number;
  mappings: CandidateMapping[];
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

function buildPhotoIndex(): { bySha: Map<string, PhotoRecord>; byPath: Map<string, PhotoRecord> } {
  const bySha = new Map<string, PhotoRecord>();
  const byPath = new Map<string, PhotoRecord>();

  for (const year of YEARS) {
    const dir = path.join(PHOTO_BASE, String(year), "apply-sieve", "report");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".png")) continue;
      const fullPath = path.join(dir, f);
      const stat = fs.statSync(fullPath);
      const sha = sha256File(fullPath);
      const schoolCode = f.replace(/^\d{3}_(\d{3})\.png$/, "$1");
      const ocrJson = f.replace(".png", ".ocr.json");
      const metaJson = f.replace(".png", ".png.meta.json");
      const photo: PhotoRecord = {
        year,
        schoolCode,
        fileName: f,
        fullPath,
        sha256: sha,
        sizeBytes: stat.size,
        hasOcrJson: fs.existsSync(path.join(dir, ocrJson)),
        ocrJsonPath: fs.existsSync(path.join(dir, ocrJson)) ? path.join(dir, ocrJson) : null,
        metaPath: fs.existsSync(path.join(dir, metaJson)) ? path.join(dir, metaJson) : null,
      };
      bySha.set(sha, photo);
      byPath.set(fullPath, photo);
    }
  }
  return { bySha, byPath };
}

function parseFilenameSchool(fileName: string): string | null {
  const m = fileName.match(/^\d{3}_(\d{3})\.png$/);
  return m ? m[1] : null;
}

function parseFilenameYear(fileName: string): number | null {
  const m = fileName.match(/^(\d{3})_\d{3}\.png$/);
  return m ? parseInt(m[1], 10) : null;
}

async function main() {
  const outDir = path.join(process.cwd(), "data", "research", "ocr-inventory");
  fs.mkdirSync(outDir, { recursive: true });

  const photoIndex = buildPhotoIndex();
  const photoBySha = photoIndex.bySha;
  const photoByPath = photoIndex.byPath;

  // Load candidates
  let candidates: any[] = [];
  if (fs.existsSync(CANDIDATE_FILE)) {
    candidates = fs
      .readFileSync(CANDIDATE_FILE, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((r) => r !== null);
  }

  const mappings: CandidateMapping[] = [];
  const gradeCounts: Record<string, number> = {
    verified: 0, strong_candidate: 0, ambiguous: 0, unmatched: 0, conflict: 0,
  };
  const yearCoverage: Record<number, { total: number; verified: number; strong: number; ambiguous: number; unmatched: number; conflict: number }> = {};
  const schoolCoverage: Record<string, { total: number; verified: number; strong: number; ambiguous: number; unmatched: number; conflict: number }> = {};
  let provenanceRepairable = 0;
  let provenanceAlreadyComplete = 0;
  let provenanceStillMissing = 0;

  for (const rec of candidates) {
    const cid = rec.identityKey ?? `${rec.academicYear ?? "?"}|${rec.schoolCode ?? "?"}|${rec.departmentCode ?? "?"}|${rec.programType ?? "?"}`;
    const evidence: string[] = [];
    const conflicts: string[] = [];

    const prov = rec.provenance ?? {};
    const provSha = prov.sha256 ?? null;
    const provYear = prov.academicYear ?? null;
    const provSchool = prov.schoolCode ?? null;

    const rowLoc = rec.rowLocation ?? {};
    const rowImagePath = rowLoc.imagePath ?? null;
    const rowYear = rec.academicYear ?? null;
    const rowSchool = rec.schoolCode ?? null;

    // Determine filename-based year/school from rowLocation.imagePath
    let filenameYear: number | null = null;
    let filenameSchool: string | null = null;
    if (rowImagePath) {
      const baseName = path.basename(rowImagePath);
      filenameSchool = parseFilenameSchool(baseName);
      // Year comes from directory, not filename
      const dirMatch = rowImagePath.match(/raw\\official\\(\d{3})\\/);
      if (dirMatch) filenameYear = parseInt(dirMatch[1], 10);
    }

    const photoByShaMatch = provSha ? photoBySha.get(provSha) : null;
    const photoByPathMatch = rowImagePath ? photoByPath.get(rowImagePath) : null;

    // Determine mapping grade
    let grade: CandidateMapping["mappingGrade"] = "unmatched";

    // Check for conflicts
    let hasConflict = false;

    // SHA match is strong evidence
    if (provSha && photoByShaMatch) {
      evidence.push(`provenance-sha-matches-photo:${photoByShaMatch.fileName}`);
      // If provenance year/school don't match photo directory, that's a conflict
      if (provYear !== null && provYear !== photoByShaMatch.year) {
        conflicts.push(`provenance-year-${provYear} != photo-year-${photoByShaMatch.year}`);
        hasConflict = true;
      }
      if (provSchool !== null && provSchool !== photoByShaMatch.schoolCode) {
        conflicts.push(`provenance-school-${provSchool} != photo-school-${photoByShaMatch.schoolCode}`);
        hasConflict = true;
      }
    }

    // Row location path match
    if (rowImagePath && photoByPathMatch) {
      evidence.push(`row-location-path-matches-photo:${photoByPathMatch.fileName}`);
      if (rowYear !== null && rowYear !== photoByPathMatch.year) {
        conflicts.push(`row-year-${rowYear} != photo-year-${photoByPathMatch.year}`);
        hasConflict = true;
      }
      if (rowSchool !== null && rowSchool !== photoByPathMatch.schoolCode) {
        conflicts.push(`row-school-${rowSchool} != photo-school-${photoByPathMatch.schoolCode}`);
        hasConflict = true;
      }
    }

    // Filename/directory year/school consistency
    if (filenameYear !== null && provYear !== null && filenameYear !== provYear) {
      conflicts.push(`filename-year-${filenameYear} != provenance-year-${provYear}`);
      hasConflict = true;
    }
    if (filenameSchool !== null && provSchool !== null && filenameSchool !== provSchool) {
      conflicts.push(`filename-school-${filenameSchool} != provenance-school-${provSchool}`);
      hasConflict = true;
    }

    // Grade assignment
    if (hasConflict) {
      grade = "conflict";
    } else if (provSha && photoByShaMatch && provYear === photoByShaMatch.year && provSchool === photoByShaMatch.schoolCode) {
      grade = "verified";
    } else if ((provSha && photoByShaMatch) || (rowImagePath && photoByPathMatch)) {
      grade = "strong_candidate";
    } else if (filenameYear !== null && filenameSchool !== null && provYear === filenameYear && provSchool === filenameSchool) {
      grade = "strong_candidate";
      evidence.push(`provenance-matches-filename-pattern`);
    } else {
      grade = "unmatched";
    }

    if (grade === "conflict") gradeCounts.conflict++;
    else if (grade === "verified") gradeCounts.verified++;
    else if (grade === "strong_candidate") gradeCounts.strong_candidate++;
    else if (grade === "unmatched") gradeCounts.unmatched++;
    else gradeCounts.ambiguous++;

    // Track year coverage
    const recYear = rec.academicYear ?? 0;
    if (!yearCoverage[recYear]) yearCoverage[recYear] = { total: 0, verified: 0, strong: 0, ambiguous: 0, unmatched: 0, conflict: 0 };
    yearCoverage[recYear].total++;
    switch (grade) {
      case "verified": yearCoverage[recYear].verified++; break;
      case "strong_candidate": yearCoverage[recYear].strong++; break;
      case "unmatched": yearCoverage[recYear].unmatched++; break;
      case "conflict": yearCoverage[recYear].conflict++; break;
    }

    // Track school coverage
    const recSchool = rec.schoolCode ?? "unknown";
    if (!schoolCoverage[recSchool]) schoolCoverage[recSchool] = { total: 0, verified: 0, strong: 0, ambiguous: 0, unmatched: 0, conflict: 0 };
    schoolCoverage[recSchool].total++;
    switch (grade) {
      case "verified": schoolCoverage[recSchool].verified++; break;
      case "strong_candidate": schoolCoverage[recSchool].strong++; break;
      case "unmatched": schoolCoverage[recSchool].unmatched++; break;
      case "conflict": schoolCoverage[recSchool].conflict++; break;
    }

    // Provenance repairability
    const provCheck = {
      missingSourceUrl: !prov.sourceUrl,
      missingSourcePageUrl: !prov.sourcePageUrl,
      missingSha256: !prov.sha256,
      missingAcademicYear: !prov.academicYear,
      missingSchoolCode: !prov.schoolCode,
      missingCapturedAt: !prov.capturedAt,
      missingParserVersion: !prov.parserVersion,
      missingRowImagePath: !rowImagePath,
    };
    const missingCount = Object.values(provCheck).filter(Boolean).length;
    if (missingCount === 0) {
      provenanceAlreadyComplete++;
    } else if (grade === "verified" || grade === "strong_candidate") {
      provenanceRepairable++;
    } else {
      provenanceStillMissing++;
    }

    mappings.push({
      candidateId: cid,
      academicYear: rec.academicYear,
      schoolCode: rec.schoolCode,
      departmentCode: rec.departmentCode,
      identityKey: rec.identityKey ?? cid,
      photo: photoByShaMatch ?? photoByPathMatch ?? null,
      mappingGrade: grade,
      evidence,
      conflicts,
      rowLocationYear: rowYear,
      rowLocationSchool: rowSchool,
      provenanceYear: provYear,
      provenanceSchool: provSchool,
      filenameYear,
      filenameSchool,
    });
  }

  const report: SourceMappingReport = {
    generatedAt: new Date().toISOString(),
    totalCandidates: candidates.length,
    gradeCounts,
    yearCoverage,
    schoolCoverage,
    provenanceRepairable,
    provenanceAlreadyComplete,
    provenanceStillMissing,
    mappings,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `ocr-source-mapping-${stamp}.json`);
  const mdPath = path.join(outDir, `ocr-source-mapping-${stamp}.md`);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const lines = [
    "# OCR \u6d88\u606f\u6e2c\u66a8\u5efa\u7bc4\u5831\u544a (P7.4 A1/A2)",
    "",
    `\u751f\u6210\u6642\u9593: ${report.generatedAt}`,
    "",
    "## \u6982\u8981",
    "",
    "| \u9805\u76ee | \u6578\u91cf |",
    "|---|---|",
    `| \u6e2c\u66a8\u8a08\u756b\u603b\u6578 | ${report.totalCandidates} |`,
    `| verified | ${report.gradeCounts.verified} |`,
    `| strong_candidate | ${report.gradeCounts.strong_candidate} |`,
    `| ambiguous | ${report.gradeCounts.ambiguous} |`,
    `| unmatched | ${report.gradeCounts.unmatched} |`,
    `| conflict | ${report.gradeCounts.conflict} |`,
    `| \u539f\u59d4\u8a18\u53e3\u53ef\u4fee\u53d6 | ${report.provenanceRepairable} |`,
    `| \u539f\u59d4\u8a18\u53e3\u5df2\u5b8c\u6574 | ${report.provenanceAlreadyComplete} |`,
    `| \u539f\u59d4\u8a18\u53e3\u4e0d\u53d7\u53d7\u6279 | ${report.provenanceStillMissing} |`,
    "",
    "## \u5e74\u5ea6\u5f62\u614b\u89c0",
    "",
    "| \u5e74\u5ea6 | \u603b\u6578 | verified | strong_candidate | ambiguous | unmatched | conflict |",
    "|---|---|---|---|---|---|---|",
  ];

  for (const [y, c] of Object.entries(report.yearCoverage).sort(([a],[b]) => Number(a) - Number(b))) {
    lines.push(`| ${y} | ${c.total} | ${c.verified} | ${c.strong} | ${c.ambiguous} | ${c.unmatched} | ${c.conflict} |`);
  }

  lines.push("", "\u5b89\u6838\u89c0\u5f62\u614b\u89c0", "");
  lines.push("| \u5b89\u6838\u7de8\u865f | \u603b\u6578 | verified | strong_candidate | ambiguous | unmatched | conflict |");
  lines.push("|---|---|---|---|---|---|---|");

  const topSchools = Object.entries(report.schoolCoverage).sort(([,a],[,b]) => b.total - a.total).slice(0, 20);
  for (const [school, c] of topSchools) {
    lines.push(`| ${school} | ${c.total} | ${c.verified} | ${c.strong} | ${c.ambiguous} | ${c.unmatched} | ${c.conflict} |`);
  }
  if (Object.keys(report.schoolCoverage).length > 20) {
    lines.push(`| ... \u606f\u5916 ${Object.keys(report.schoolCoverage).length - 20} \u6587 | | | | | | |`);
  }

  lines.push("", "\u539f\u59d4\u8a18\u53e3\u4fee\u53d6\u80fd\u529b", "");
  lines.push(`- \u5df2\u5b8c\u6574: ${report.provenanceAlreadyComplete} \u5e02`);
  lines.push(`- \u53ef\u4fee\u53d6: ${report.provenanceRepairable} \u5e02 (\u8aaa\u660e\u6709\u8b49\u53c3\u4e0e verified/strong_candidate)`);
  lines.push(`- \u4e0d\u80fd\u4fee\u53d6: ${report.provenanceStillMissing} \u5e02`);
  lines.push("");
  lines.push("> \u91cd\u89c1\uFF1A\u81ea\u52d5\u628a\u679c\u7d20\u5f71\u672c\u76f8\u540c\u5c0d\u5c6c\u70ba\u53ef\u4fee\u53d6\u6982\u5ff5\uFF0C\u4e0d\u53d7\u660e\u660e\u8b49\u660e\u7684\u8b49\u660e\u4e0d\u80fd\u81ea\u52d5\u586b\u5165\u865f\u6b64\u5e8f\u6216\u5b89\u6838\u7de8\u865f\u3002");

  fs.writeFileSync(mdPath, lines.join("\n"));

  console.log(JSON.stringify(report, null, 2));
  console.log(`Report: ${jsonPath}`);
  console.log(`Markdown: ${mdPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
