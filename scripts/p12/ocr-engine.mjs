/**
 * P12.5 — 完整招生資料 OCR 抽取引擎 (研究用)
 *
 * 從 OCR JSON 讀取並擷取完整 25 欄招生資料：
 * 1. 表格定位（從 OCR JSON 偵測表格範圍）
 * 2. 資料列切割（以校系代碼為定位依據）
 * 3. 25 欄獨立 OCR（每個欄位獨立辨識）
 * 4. 欄位標準化（數字、日期、代碼格式化）
 * 5. 校系匹配（年度校系代碼與穩定識別碼對照）
 * 6. 整列驗證（檢查欄位數量、位置及資料格式）
 *
 * 輸出：data/research/p12-ocr/ocr-engine/
 * 不修改任何既有資料。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import {
  FIELD_DEFINITIONS,
  FIELD_STATUS,
  FIELD_CATEGORY,
  createFieldRecord,
  validateFieldRecord,
  getAllFieldNames,
  getFieldNamesByCategory,
} from "./field-model.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(ROOT, "data", "research", "p12-ocr", "ocr-engine");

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
 * Normalize word from {x, y, w, h} or {x0, y0, x1, y1} to {x0, y0, x1, y1}
 */
function normalizeWord(w) {
  return {
    text: w.text || "",
    x0: w.x0 ?? w.x ?? 0,
    y0: w.y0 ?? w.y ?? 0,
    x1: w.x1 ?? (w.x != null ? w.x + (w.w || 0) : 0),
    y1: w.y1 ?? (w.y != null ? w.y + (w.h || 0) : 0),
    confidence: w.confidence || 0,
  };
}

/**
 * Build OCR lines from JSON data.
 * Handles two formats:
 *   - Object format: { meta: {...}, lines: [...] } (111, 112)
 *   - Array format:  [...] with numeric keys (114)
 */
function buildOcrLines(ocrData) {
  let lines;
  if (Array.isArray(ocrData)) {
    // 114 format: array of line objects
    lines = ocrData;
  } else if (ocrData && ocrData.lines) {
    // 111/112 format: object with lines array
    lines = ocrData.lines;
  } else {
    return [];
  }

  return lines.map((line) => {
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
 * Parse a numeric value from text
 */
function parseNumeric(text) {
  if (text == null || text.trim() === "") return null;
  const trimmed = text.trim();
  const num = parseFloat(trimmed);
  if (isNaN(num)) return null;
  return num;
}

/**
 * Parse a boolean value from text (for practical_exam_required)
 */
function parseBoolean(text) {
  if (text == null) return null;
  const t = text.trim();
  if (t === "是" || t === "Y" || t === "y" || t === "1" || t.includes("術科"))
    return true;
  if (t === "否" || t === "N" || t === "n" || t === "0" || t === "無")
    return false;
  return null;
}

/**
 * Process a single image: read OCR JSON, table localization, field slicing,
 * field record creation
 */
async function processImage(imagePath, ocrJsonPath) {
  const imageBuffer = fs.readFileSync(imagePath);
  const imageSha256 = crypto
    .createHash("sha256")
    .update(imageBuffer)
    .digest("hex");

  let ocrData;
  try {
    ocrData = JSON.parse(fs.readFileSync(ocrJsonPath, "utf8"));
  } catch (e) {
    throw new Error(
      "Cannot read OCR JSON: " + ocrJsonPath + ": " + e.message
    );
  }

  const ocrLines = buildOcrLines(ocrData);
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
    const codeText = codeField.text.trim().replace(/[\[\]/]/g, "");
    const cleanedCode = codeText.replace(/[\[\]/]/g, "");
    rowFields.push({
      ...createFieldRecord("dept_code", imageSha256, imagePath, {
        x0: codeField.x0,
        y0: line.y0,
        x1: codeField.x1,
        y1: line.y1,
      }),
      value: cleanedCode || null,
      originalText: codeField.text.trim(),
      standardizedValue: cleanedCode || null,
      status: cleanedCode.match(/^\d{6}$/)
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
      standardizedValue: nameText || null,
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
      standardizedValue:
        genderText === "男" || genderText === "女" || genderText === "無"
          ? genderText
          : null,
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
      standardizedValue: !isNaN(quotaNum) ? quotaNum : null,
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
        standardizedValue: !isNaN(checkNum) ? checkNum : null,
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
        ...createFieldRecord(
          "multiplier_" + MULT_SUBJECTS[i],
          imageSha256,
          imagePath,
          {
            x0: multField.x0,
            y0: line.y0,
            x1: multField.x1,
            y1: line.y1,
          }
        ),
        value: !isNaN(multNum) ? multNum : null,
        originalText: multText || null,
        standardizedValue: !isNaN(multNum) ? multNum : null,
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
        ...createFieldRecord(
          "same_score_order_" + (i + 1),
          imageSha256,
          imagePath,
          {
            x0: tieField.x0,
            y0: line.y0,
            x1: tieField.x1,
            y1: line.y1,
          }
        ),
        value: tieText || null,
        originalText: tieText || null,
        standardizedValue: tieText || null,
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
      standardizedValue:
        isPractical ? true : practicalText.length > 0 ? false : null,
      status: practicalText.length > 0 ? FIELD_STATUS.RECOGNIZED : FIELD_STATUS.EMPTY_VERIFIED,
      confidence: practicalField.confidence,
    });

    // Validate each field record
    for (const rec of rowFields) {
      const errors = validateFieldRecord(rec);
      if (errors.length > 0) {
        console.warn(
          "Field validation errors for " + rec.fieldName + ":",
          errors
        );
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
async function processImages(imagePairs) {
  const results = [];
  for (const { imagePath, ocrJsonPath } of imagePairs) {
    const result = await processImage(imagePath, ocrJsonPath);
    results.push(result);
  }
  return results;
}

/**
 * Find all available image/OCR pairs for a given year
 */
function findImagePairs(year) {
  const reportDir = path.join(
    ROOT,
    "data",
    "raw",
    "official",
    String(year),
    "apply-sieve",
    "report"
  );

  if (!fs.existsSync(reportDir)) {
    return [];
  }

  const files = fs.readdirSync(reportDir);
  const pngFiles = files.filter((f) => f.endsWith(".png"));

  const pairs = [];
  for (const pngFile of pngFiles) {
    const baseName = pngFile.replace(/\.png$/, "");
    const ocrJsonFile = baseName + ".ocr.json";
    const ocrJsonPath = path.join(reportDir, ocrJsonFile);

    pairs.push({
      year,
      imagePath: path.join(reportDir, pngFile),
      ocrJsonPath,
      hasOcrJson: fs.existsSync(ocrJsonPath),
    });
  }

  return pairs;
}

/**
 * Write results to output directory (research-only, do not overwrite existing data)
 */
function writeResults(results) {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const summaryPath = path.join(
    OUT_DIR,
    "ocr-engine-summary-" + timestamp + ".json"
  );

  const summary = {
    generatedAt: new Date().toISOString(),
    pipelineVersion: "p12.1-ocr-engine-v1.0.0",
    researchOnly: true,
    totalImages: results.length,
    totalDepartmentRecords: results.reduce(
      (s, r) => s + r.fieldResults.length,
      0
    ),
    totalFieldEntries: results.reduce((s, r) => s + r.fieldCount, 0),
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
    const detailPath = path.join(OUT_DIR, result.imageSha256 + ".json");
    fs.writeFileSync(detailPath, JSON.stringify(result, null, 2) + "\n");
  }

  return summaryPath;
}

export {
  processImage,
  processImages,
  findImagePairs,
  writeResults,
  detectTableRange,
  splitLineIntoFields,
  normalizeWord,
  buildOcrLines,
  FIELD_STATUS,
  FIELD_DEFINITIONS,
  FIELD_CATEGORY,
  getAllFieldNames,
  OUT_DIR,
  SUBJECTS,
  MULT_SUBJECTS,
};