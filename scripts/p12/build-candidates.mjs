/**
 * 從 dedup 輸出建立 ocr-review 候選資料集（JSONL），供 src/lib/ocr-review loadCandidates 讀取。
 * 取代 data/research/p610/candidate-dataset-*.jsonl 僅為 Batch 1 的 119 筆去重後異常。
 */
import fs from "node:fs";
import path from "node:path";

const DEDUP = "data/research/p12-ocr/batch-01-dedup.json";
const OUT = "data/research/p610/candidate-dataset-2026-10-26T14-43-40-213Z.jsonl";
const BAK = "data/research/p610/candidate-dataset-2026-10-26T14-43-40-213Z.jsonl.bak-batch1-dedup";

function main() {
  const d = JSON.parse(fs.readFileSync(DEDUP, "utf8"));
  const records = d.records || [];
  console.log("dedup records:", records.length);

  // Backup current candidate file if not already backed up under this name
  if (fs.existsSync(OUT) && !fs.existsSync(BAK)) {
    fs.copyFileSync(OUT, BAK);
    console.log("backed up current candidate file ->", BAK);
  }

  const now = new Date().toISOString();
  let written = 0;
  const lines = [];
  for (const r of records) {
    const rec = {
      research_only: true,
      academicYear: r.academicYear,
      schoolCode: r.schoolCode,
      schoolName: r.schoolName,
      departmentCode: r.departmentCode,
      departmentName: r.departmentName,
      groupName: null,
      programType: r.programType,
      identityKey: r.identityKey,
      quota: r.candidateValues
        .find((c) => String(c.value || "").match(/^\d+$/))
        ?.value ?? null,
      genderRequirement: null,
      checkStandards: {},
      multipliers: {},
      screeningOrder: null,
      eqFlag: null,
      needsReview: true,
      reviewReasons: r.reviewReasons,
      parserVersion: r.parserVersion,
      provenance: {
        sourceUrl: null,
        sourcePageUrl: null,
        capturedAt: r.createdAt || now,
        sha256: r.rawImageSha256,
        parserVersion: r.parserVersion,
        originVerified: false,
        batchSource: "p12-batch-01-dedup",
        anomalyStatus: r.anomalyStatus,
        p86Reference: null,
      },
      rowLocation: {
        imagePath: r.rawImagePath,
        imageFile: r.image + ".png",
        batchNo: 1,
      },
      raw: {
        fields: r.candidateValues.map((c) => ({
          semantic: r.fieldName,
          text: c.value == null ? null : String(c.value),
          kind: r.fieldName === "quota" ? "numeric" : "text",
          confidence: c.confidence ?? null,
          needsReview: true,
          reviewNote: r.anomalyStatus,
          source: c.source,
          occurrences: c.occurrences,
        })),
        rawRowText: r.originalValue == null ? null : String(r.originalValue),
      },
      dataVersion: r.dataVersion,
      datasetStatus: r.datasetStatus,
      validationStatus: "ocr_flagged_pending_human_review",
      groundTruthStatus: "unverified",
      rawOcrPath: null,
      normalizationRunId: null,
      rawImagePath: r.rawImagePath,
      rawImageSha256: r.rawImageSha256,
      // P12 OCR detail for review UI
      fieldName: r.fieldName,
      originalValue: r.originalValue,
      candidateValue: r.candidateValues.map((c) => c.value),
      anomalyStatus: r.anomalyStatus,
      anomalyReasons: r.reviewReasons,
      confidence: r.confidence,
      image: r.image,
      anomalyDescription: r.anomalyDescription,
      hasRealConflict: r.hasRealConflict,
      candidateValues: r.candidateValues,
      _dupInfo: r._dupInfo,
    };
    lines.push(JSON.stringify(rec));
    written++;
  }
  fs.writeFileSync(OUT, lines.join("\n") + "\n");
  console.log("wrote", written, "candidates ->", OUT);
}
main();
