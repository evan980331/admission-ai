/**
 * P12.4 Table locator prototype (research-only)
 * Reads existing OCR JSON output, performs table localization and field slicing.
 * Outputs results to data/research/p12-ocr/table-locator/
 * Does not modify any existing data.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  FIELD_DEFINITIONS,
  FIELD_STATUS,
  FIELD_CATEGORY,
  createFieldRecord,
  validateFieldRecord,
  getAllFieldNames,
} from "./field-model.mjs";

const ROOT = process.cwd();
const OUT_DIR = path.join(
  ROOT,
  "data",
  "research",
  "p12-ocr",
  "table-locator"
);

const SUBJECTS = ["國文", "英文", "數學A", "數學B", "社會", "自然", "英聽"];
const MULT_SUBJECTS = [
  "國文",
  "英文",
  "數學A",
  "數學B",
  "社會",
  "自然",
  "學測科目組合",
];

/**
 * Normalize word from {x, y, w, h} to {x0, y0, x1, y1}
 */
function normalizeWord(w) {
  return {
    text: w.text,
    x0: w.x0 ?? w.x,
    y0: w.y0 ?? w.y,
    x1: w.x1 ?? (w.x + (w.w || 0)),
    y1: w.y1 ?? (w.y + (w.h || 0)),
    confidence: w.confidence || 0,
  };
}

/**
 * Build OCR lines from JSON data
 */
function buildOcrLines(ocrData) {
  return (ocrData.lines || []).map((line) => {
    const words = (line.words || []).map(normalizeWord);
    const x0 = Math.min(...words.map((w) => w.x0));
    const y0 = Math.min(...words.map((w) => w.y0));
    const x1 = Math.max(...words.map((w) => w.x1));
    const y1 = Math.max(...words.map((w) => w.y1));
    return {
      text: line.text || words.map((w) => w.text).join(""),
      x0,
      y0,
      x1,
      y1,
      confidence:
        words.reduce((sum, w) => sum + w.confidence, 0) / words.length || 0,
      words,
    };
  });
}

/**
 * Detect table range: find lines with 6-digit department codes
 */
function detectTableRange(lines) {
  const deptCodeRegex = /(?:^|[\[|「])(\d{6})(?:\D|$)/;
  const tableLines = [];

  for (const line of lines) {
    if (deptCodeRegex.test(line.text.trim())) {
      tableLines.push(line);
    }
  }

  if (tableLines.length === 0) {
    return null;
  }

  const y0 = Math.min(...tableLines.map((l) => l.y0));
  const y1 = Math.max(...tableLines.map((l) => l.y1));
  const x0 = Math.min(...tableLines.map((l) => l.x0));
  const x1 = Math.max(...tableLines.map((l) => l.x1));

  return {
    x0: Math.max(0, x0 - 10),
    y0: Math.max(0, y0 - 10),
    x1: x1 + 10,
    y1: y1 + 10,
    lineCount: tableLines.length,
  };
}

/**
 * Split line text by pipe character to get fields
 */
function splitLineByPipe(line) {
  const parts = line.text.split("|");
  const fields = [];
  let currentX = line.x0;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const partText = part.trim();
    // Estimate x position based on text length proportion
    const partWidth =
      (part.length / line.text.length) * (line.x1 - line.x0);
    fields.push({
      fieldIndex: i,
      text: partText,
      x0: currentX,
      x1: currentX + partWidth,
      confidence: line.confidence,
    });
    currentX += partWidth + 2; // small gap for pipe
  }

  return fields;
}

/**
 * Split line into fields based on pipe character positions
 */
function splitLineIntoFields(lineText) {
  const parts = lineText.split("|");
  return parts.map((p, i) => ({
    fieldIndex: i,
    text: p.trim(),
    x0: 0,
    x1: 0,
    confidence: 0,
  }));
}

/**
 * Process a single image: read OCR JSON, table localization, field slicing,
 * field record creation
 */
async function processImage(imagePath, ocrJsonPath) {
  const imageBuffer = fs.readFileSync(imagePath);
  const imageSha256 = crypto.createHash("sha256").update(imageBuffer).digest("hex");

  let ocrData;
  try {
    ocrData = JSON.parse(fs.readFileSync(ocrJsonPath, "utf8"));
  } catch (e) {
    throw new Error("Cannot read OCR JSON: " + ocrJsonPath + ": " + e.message);
  }

  const ocrLines = buildOcrLines(ocrData);

  // Detect table range
  const tableRange = detectTableRange(ocrLines);

  // Process each line: split fields by pipe
  const fieldResults = [];

  for (const line of ocrLines) {
    const codeMatch = line.text.trim().match(/(?:^|[\[|「])(\d{6})/);
    if (!codeMatch) continue;

    const deptCode = codeMatch[1];
    const lineFields = splitLineIntoFields(line.text);

    // Map fields to 25-field schema by position
    const rowFields = [];

    // Field 0: dept_code (index 0)
    const codeField = lineFields[0] || { text: deptCode, confidence: 0 };
    rowFields.push({
      ...createFieldRecord("dept_code", imageSha256, imagePath, {
        x0: codeField.x0,
        y0: line.y0,
        x1: codeField.x1,
        y1: line.y1,
      }),
      value: codeField.text.trim().replace(/[\[\]/]/g, ""),
      originalText: codeField.text.trim(),
      status: codeField.text.trim().match(/^\d{6}$/)
        ? FIELD_STATUS.RECOGNIZED
        : FIELD_STATUS.UNRECOGNIZED,
      confidence: codeField.confidence,
    });

    // Field 1: dept_name (index 1)
    const nameField = lineFields[1] || { text: "", confidence: 0 };
    const nameText = nameField.text.trim();
    rowFields.push({
      ...createFieldRecord("dept_name", imageSha256, imagePath, {
        x0: nameField.x0,
        y0: line.y0,
        x1: nameField.x1,
        y1: line.y1,
      }),
      value: nameText || null,
      originalText: nameText || null,
      status:
        nameText.length > 0 ? FIELD_STATUS.RECOGNIZED : FIELD_STATUS.EMPTY_VERIFIED,
      confidence: nameField.confidence,
    });

    // Field 2: gender_requirement (index 2)
    const genderField = lineFields[2] || { text: "", confidence: 0 };
    const genderText = genderField.text.trim();
    rowFields.push({
      ...createFieldRecord("gender_requirement", imageSha256, imagePath, {
        x0: genderField.x0,
        y0: line.y0,
        x1: genderField.x1,
        y1: line.y1,
      }),
      value:
        genderText === "男" || genderText === "女" || genderText === "無"
          ? genderText
          : null,
      originalText: genderText || null,
      status:
        genderText === "男" || genderText === "女" || genderText === "無"
          ? FIELD_STATUS.RECOGNIZED
          : genderText.length > 0
            ? FIELD_STATUS.UNRECOGNIZED
            : FIELD_STATUS.EMPTY_VERIFIED,
      confidence: genderField.confidence,
    });

    // Field 3: quota (index 3)
    const quotaField = lineFields[3] || { text: "", confidence: 0 };
    const quotaText = quotaField.text.trim();
    const quotaNum = parseInt(quotaText, 10);
    rowFields.push({
      ...createFieldRecord("quota", imageSha256, imagePath, {
        x0: quotaField.x0,
        y0: line.y0,
        x1: quotaField.x1,
        y1: line.y1,
      }),
      value: !isNaN(quotaNum) ? quotaNum : null,
      originalText: quotaText || null,
      status: !isNaN(quotaNum)
        ? FIELD_STATUS.RECOGNIZED
        : quotaText.length > 0
          ? FIELD_STATUS.UNRECOGNIZED
          : FIELD_STATUS.EMPTY_VERIFIED,
      confidence: quotaField.confidence,
    });

    // Fields 4-10: check standards 7 subjects (indices 4-10)
    for (let i = 0; i < SUBJECTS.length; i++) {
      const fieldIndex = 4 + i;
      const checkField = lineFields[fieldIndex] || { text: "", confidence: 0 };
      const checkText = checkField.text.trim();
      const checkNum = parseInt(checkText, 10);
      rowFields.push({
        ...createFieldRecord("check_" + SUBJECTS[i], imageSha256, imagePath, {
          x0: checkField.x0,
          y0: line.y0,
          x1: checkField.x1,
          y1: line.y1,
        }),
        value: !isNaN(checkNum) ? checkNum : null,
        originalText: checkText || null,
        status: !isNaN(checkNum)
          ? FIELD_STATUS.RECOGNIZED
          : checkText.length > 0
            ? FIELD_STATUS.UNRECOGNIZED
            : FIELD_STATUS.EMPTY_VERIFIED,
        confidence: checkField.confidence,
      });
    }

    // Fields 11-17: screening multipliers 7 subjects (indices 11-17)
    for (let i = 0; i < MULT_SUBJECTS.length; i++) {
      const fieldIndex = 11 + i;
      const multField = lineFields[fieldIndex] || { text: "", confidence: 0 };
      const multText = multField.text.trim();
      const multNum = parseFloat(multText);
      rowFields.push({
        ...createFieldRecord("multiplier_" + MULT_SUBJECTS[i], imageSha256, imagePath, {
          x0: multField.x0,
          y0: line.y0,
          x1: multField.x1,
          y1: line.y1,
        }),
        value: !isNaN(multNum) ? multNum : null,
        originalText: multText || null,
        status: !isNaN(multNum)
          ? FIELD_STATUS.RECOGNIZED
          : multText.length > 0
            ? FIELD_STATUS.UNRECOGNIZED
            : FIELD_STATUS.EMPTY_VERIFIED,
        confidence: multField.confidence,
      });
    }

    // Fields 18-23: tie break order 6 items (indices 18-23)
    for (let i = 0; i < 6; i++) {
      const fieldIndex = 18 + i;
      const tieField = lineFields[fieldIndex] || { text: "", confidence: 0 };
      const tieText = tieField.text.trim();
      rowFields.push({
        ...createFieldRecord("same_score_order_" + (i + 1), imageSha256, imagePath, {
          x0: tieField.x0,
          y0: line.y0,
          x1: tieField.x1,
          y1: line.y1,
        }),
        value: tieText || null,
        originalText: tieText || null,
        status: tieText.length > 0 ? FIELD_STATUS.RECOGNIZED : FIELD_STATUS.EMPTY_VERIFIED,
        confidence: tieField.confidence,
      });
    }

    // Field 24: practical_exam_required (index 24)
    const practicalField = lineFields[24] || { text: "", confidence: 0 };
    const practicalText = practicalField.text.trim();
    const isPractical =
      practicalText.includes("術科") ||
      practicalText.includes("術科考試") ||
      practicalText === "是" ||
      practicalText === "Y";
    rowFields.push({
      ...createFieldRecord("practical_exam_required", imageSha256, imagePath, {
        x0: practicalField.x0,
        y0: line.y0,
        x1: practicalField.x1,
        y1: line.y1,
      }),
      value: isPractical ? true : practicalText.length > 0 ? false : null,
      originalText: practicalText || null,
      status: practicalText.length > 0 ? FIELD_STATUS.RECOGNIZED : FIELD_STATUS.EMPTY_VERIFIED,
      confidence: practicalField.confidence,
    });

    // Validate each field record
    for (const rec of rowFields) {
      const errors = validateFieldRecord(rec);
      if (errors.length > 0) {
        console.warn("Field validation errors for " + rec.fieldName + ":", errors);
      }
    }

    fieldResults.push({
      deptCode,
      lineY0: line.y0,
      lineY1: line.y1,
      fields: rowFields,
    });
  }

  return {
    imageSha256,
    imagePath,
    ocrJsonPath,
    imageWidth: ocrData.meta?.width || null,
    imageHeight: ocrData.meta?.height || null,
    tableRange,
    columnBoundaries: null,
    lineCount: ocrLines.length,
    tableLineCount: tableRange ? tableRange.lineCount : 0,
    fieldResults,
    rawText: ocrData.lines
      ? ocrData.lines.map((l) => l.text).join("\n")
      : "",
    fieldCount: fieldResults.reduce((s, r) => s + r.fields.length, 0),
  };
}

/**
 * Process multiple images
 */
async function processImages(imagePairs, worker) {
  const results = [];
  for (const { imagePath, ocrJsonPath } of imagePairs) {
    const result = await processImage(imagePath, ocrJsonPath);
    results.push(result);
  }
  return results;
}

/**
 * Write results to output directory (research-only, do not overwrite existing data)
 */
function writeResults(results) {
  ensureDir(OUT_DIR);

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const summaryPath = path.join(
    OUT_DIR,
    "table-locator-summary-" + timestamp + ".json"
  );

  const summary = {
    generatedAt: new Date().toISOString(),
    pipelineVersion: "p12.1-table-locator-v1.0.0",
    researchOnly: true,
    totalImages: results.length,
    totalFieldRecords: results.reduce((s, r) => s + r.fieldResults.length, 0),
    totalFieldEntries: results.reduce(
      (s, r) => s + r.fieldCount,
      0
    ),
    results: results.map((r) => ({
      imageSha256: r.imageSha256,
      imagePath: r.imagePath,
      ocrJsonPath: r.ocrJsonPath,
      imageWidth: r.imageWidth,
      imageHeight: r.imageHeight,
      tableRange: r.tableRange,
      columnBoundaries: r.columnBoundaries,
      lineCount: r.lineCount,
      tableLineCount: r.tableLineCount,
      departments: r.fieldResults.map((f) => f.deptCode),
      fieldCount: r.fieldCount,
    })),
  };

  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");

  for (const result of results) {
    const detailPath = path.join(
      OUT_DIR,
      result.imageSha256 + ".json"
    );
    fs.writeFileSync(detailPath, JSON.stringify(result, null, 2) + "\n");
  }

  return summaryPath;
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

export {
  processImage,
  processImages,
  writeResults,
  detectTableRange,
  splitLineIntoFields,
  normalizeWord,
  OUT_DIR,
};
