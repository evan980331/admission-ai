import fs from "node:fs";
import path from "node:path";

const SRC = "data/research/p610/candidate-dataset-2026-10-26T14-43-40-213Z.jsonl";
const BAK = "data/research/p610/candidate-dataset-2026-10-26T14-43-40-213Z.jsonl.bak-batch1-review";
const REPORT = "data/research/p12-ocr/batch-reports/batch-01-report.json";
const P86 = "data/research/p86-pipeline/historical_p86-2026-11-03T14-27-44-232Z.json";
const IMG_ROOT = "D:\\落點\\data\\raw\\official\\111\\apply-sieve\\report";

// 1. Back up old candidate dataset (clear old review data)
if (fs.existsSync(SRC) && !fs.existsSync(BAK)) {
  fs.copyFileSync(SRC, BAK);
  console.log("backed up old candidate dataset ->", BAK);
}
const oldLines = fs.existsSync(SRC)
  ? fs.readFileSync(SRC, "utf8").split(/\r?\n/).filter((l) => l.trim())
  : [];
console.log("old candidate records:", oldLines.length);

// 2. Load P8-6 111 for enrichment
const p86 = JSON.parse(fs.readFileSync(P86, "utf8")).records || [];
const byFile = {};
p86.forEach((r) => {
  byFile[r.fileName] = r;
});

// 3. Load batch-01 report entries, keep true anomalies only (exclude blank `missing` = category C)
const rep = JSON.parse(fs.readFileSync(REPORT, "utf8"));
const ents = (rep.reviewEntries || []).filter(
  (e) => e.status === "value_conflict" || e.status === "ocr_failed",
);
console.log("true anomalies (value_conflict+ocr_failed):", ents.length);

const now = new Date().toISOString();
const candidates = ents.map((e) => {
  const img = e.image; // '111_001'
  const p86rec = byFile[img + ".png"];
  const schoolName = p86rec ? p86rec.schoolName : null;
  const sha256 = p86rec ? p86rec.sha256 : null;
  let deptName = null;
  let p86ref = null;
  if (p86rec) {
    const d = p86rec.departments.find((x) => x.code === e.departmentCode);
    if (d) {
      deptName = d.name;
      p86ref = { quota: d.quota, gender: d.gender, mappingStatus: d.mappingStatus };
    }
  }
  const imagePath = path.join(IMG_ROOT, img + ".png");
  const identityKey = `111|${e.schoolCode}|${e.departmentCode}|${e.fieldName}`;
  return {
    research_only: true,
    academicYear: 111,
    schoolCode: e.schoolCode,
    schoolName,
    departmentCode: e.departmentCode,
    departmentName: deptName,
    programType: "application",
    identityKey,
    quota: p86ref ? String(p86ref.quota) : null,
    genderRequirement: p86ref ? p86ref.gender : null,
    checkStandards: {},
    multipliers: {},
    screeningOrder: null,
    eqFlag: null,
    needsReview: true,
    reviewReasons: [e.status, ...(e.reasons || [])],
    parserVersion: "p12.1-batch-ocr-v1.0.0",
    provenance: {
      sourceUrl: p86rec ? p86rec.dataSource : null,
      sourcePageUrl: null,
      capturedAt: now,
      sha256,
      parserVersion: "p12.1-batch-ocr-v1.0.0",
      originVerified: false,
      batchSource: "p12-batch-01-report",
      anomalyStatus: e.status,
      p86Reference: p86ref,
    },
    rowLocation: { imagePath, imageFile: img + ".png", batchNo: 1 },
    raw: {
      fields: [
        {
          semantic: e.fieldName,
          text: e.originalValue,
          kind: e.fieldName === "quota" ? "numeric" : "text",
          confidence: e.confidence || null,
          needsReview: true,
          reviewNote: e.status,
        },
      ],
      rawRowText: e.originalValue,
    },
    dataVersion: "p12-batch1-review-v1",
    datasetStatus: "needs_review",
    validationStatus: "ocr_flagged_pending_human_review",
    groundTruthStatus: "unverified",
    rawOcrPath: null,
    normalizationRunId: null,
    rawImagePath: imagePath,
    rawImageSha256: sha256,
    fieldName: e.fieldName,
    originalValue: e.originalValue,
    candidateValue: e.candidateValue,
    anomalyStatus: e.status,
    anomalyReasons: e.reasons || [e.status],
    confidence: e.confidence || null,
    image: img,
  };
});

fs.writeFileSync(SRC, candidates.map((c) => JSON.stringify(c)).join("\n") + "\n");
console.log("wrote", candidates.length, "batch-1 candidates ->", SRC);
console.log("sample:", JSON.stringify(candidates[0]).slice(0, 400));
