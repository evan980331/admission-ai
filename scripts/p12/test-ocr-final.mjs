/**
 * P12.5 — OCR 抽取引擎完整測試腳本
 * 測試 111、112、113、114 年的代表性圖片
 * 使用絕對路徑避免中文路徑問題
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

async function processImage(imagePath, ocrJsonPath) {
  const imageBuffer = fs.readFileSync(imagePath);
  const imageSha256 = crypto.createHash("sha256").update(imageBuffer).digest("hex");

  let ocrData;
  try {
    ocrData = JSON.parse(fs.readFileSync(ocrJsonPath, "utf8"));
  } catch (e) {
    throw new Error("無法讀取 OCR JSON: " + ocrJsonPath + ": " + e.message);
  }

  const ocrLines = buildOcrLines(ocrData);
  const tableRange = detectTableRange(ocrLines);
  const fieldResults = [];

  for (const line of ocrLines) {
    const codeMatch = line.text.trim().match(/(?:^|[\[|「])(\d{6})/);
    if (!codeMatch) continue;

    const deptCode = codeMatch[1];
    const lineFields = splitLineIntoFields(line.text);
    const rowFields = [];

    // Field 0: dept_code
    const codeField = lineFields[0] || { text: deptCode, confidence: 0 };
    const codeText = codeField.text.trim().replace(/[\[\]/]/g, "");
    rowFields.push({
      ...createFieldRecord("dept_code", imageSha256, imagePath, {
        x0: codeField.x0,
        y0: line.y0,
        x1: codeField.x1,
        y1: line.y1,
      }),
      value: codeText || null,
      originalText: codeField.text.trim(),
      standardizedValue: codeText.trim().replace(/[\[\]/]/g, "") || null,
      status: codeField.text.trim().match(/^\d{6}$/)
        ? FIELD_STATUS.RECOGNIZED
        : FIELD_STATUS.UNRECOGNIZED,
      confidence: codeField.confidence,
    });

    // Field 1: dept_name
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

    // Field 2: gender_requirement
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

    // Field 3: quota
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

    // Fields 4-10: check standards 7 subjects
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

    // Fields 11-17: screening multipliers 7 subjects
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
        standardizedValue: !isNaN(multNum) ? multNum : null,
        status: !isNaN(multNum)
          ? FIELD_STATUS.RECOGNIZED
          : multText.length > 0
            ? FIELD_STATUS.UNRECOGNIZED
            : FIELD_STATUS.EMPTY_VERIFIED,
        confidence: multField.confidence,
      });
    }

    // Fields 18-23: tie break order 6 items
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
        standardizedValue: tieText || null,
        status: tieText.length > 0 ? FIELD_STATUS.RECOGNIZED : FIELD_STATUS.EMPTY_VERIFIED,
        confidence: tieField.confidence,
      });
    }

    // Field 24: practical_exam_required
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
        console.warn("欄位驗證錯誤 " + rec.fieldName + ":", errors);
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
    fieldCount: fieldResults.reduce((s, r) => s + r.fields.length, 0),
  };
}

const TEST_CASES = [
  {
    year: 111,
    schoolCode: "001",
    imagePath:
      "D:\\落點\\data\\raw\\official\\111\\apply-sieve\\report\\111_001.png",
    ocrJsonPath:
      "D:\\落點\\data\\raw\\official\\111\\apply-sieve\\report\\111_001.ocr.json",
  },
  {
    year: 112,
    schoolCode: "001",
    imagePath:
      "D:\\落點\\data\\raw\\official\\112\\apply-sieve\\report\\112_001.png",
    ocrJsonPath:
      "D:\\落點\\data\\raw\\official\\112\\apply-sieve\\report\\112_001.ocr.json",
  },
  {
    year: 113,
    schoolCode: "001",
    imagePath:
      "D:\\落點\\data\\raw\\official\\113\\apply-sieve\\report\\113_001.png",
    ocrJsonPath:
      "D:\\落點\\data\\raw\\official\\113\\apply-sieve\\report\\113_001.ocr.json",
  },
  {
    year: 114,
    schoolCode: "001",
    imagePath:
      "D:\\落點\\data\\raw\\official\\114\\apply-sieve\\report\\114_001.png",
    ocrJsonPath:
      "D:\\落點\\data\\raw\\official\\114\\apply-sieve\\report\\114_001.ocr.json",
  },
];

async function main() {
  console.log("=== P12.5 OCR 抽取引擎完整測試 ===\n");

  const allResults = [];

  for (const tc of TEST_CASES) {
    console.log(
      `\n=== 年度 ${tc.year}，學校 ${tc.schoolCode}，圖片 ${tc.imagePath.split("\\").pop()} ===\n`
    );

    try {
      const result = await processImage(tc.imagePath, tc.ocrJsonPath);

      console.log("圖片 SHA256:", result.imageSha256);
      console.log("圖片尺寸:", result.imageWidth, "x", result.imageHeight);
      console.log("表格範圍:", JSON.stringify(result.tableRange));
      console.log("行數:", result.lineCount, "表格行數:", result.tableLineCount);
      console.log("發現校系數:", result.fieldResults.length);
      console.log("欄位記錄總數:", result.fieldCount);

      if (result.fieldResults[0]) {
        console.log("\n  第 1 校系欄位:");
        const f = result.fieldResults[0].fields;
        f.forEach((field) => {
          const valStr =
            field.value === null ? "null" : JSON.stringify(field.value);
          console.log(
            `    ${f.fieldName.padEnd(25)} value=${valStr.padEnd(20)} status=${f.status.padEnd(15)} conf=${f.confidence.toFixed(2)}`
          );
        });
      }
    } catch (e) {
      console.error("錯誤:", e.message);
    }
    console.log("");

    allResults.push(result);
  }

  // 整體統計
  console.log("=== 整體統計 ===");
  const totalDepts = allResults.reduce(
    (s, r) => s + r.fieldResults.length,
    0
  );
  const totalFields = allResults.reduce(
    (s, r) => s + r.fieldCount,
    0
  );
  console.log("處理圖片數:", allResults.length);
  console.log("校系總數:", totalDepts);
  console.log("欄位記錄總數:", totalFields);

  const fieldStats = {};
  getAllFieldNames().forEach((fn) => {
    fieldStats[fn] = { recognized: 0, unrecognized: 0, empty: 0, total: 0 };
  });

  allResults.forEach((r) => {
    r.fieldResults.forEach((fr) => {
      fr.fields.forEach((f) => {
        const stat = fieldStats[f.fieldName];
        if (stat) {
          stat.total++;
          if (f.status === FIELD_STATUS.RECOGNIZED) stat.recognized++;
          else if (f.status === FIELD_STATUS.EMPTY_VERIFIED) stat.empty++;
          else stat.unrecognized++;
        }
      });
    });
  });

  console.log("\n各欄位辨識統計:");
  console.log(
    "欄位名稱".padEnd(25) +
      "辨識".padEnd(8) +
      "未辨識".padEnd(10) +
      "空白".padEnd(8) +
      "總數".padEnd(8) +
      "辨識率"
  );
  for (const [fn, stats] of Object.entries(fieldStats)) {
    const rate =
      stats.total > 0
        ? ((stats.recognized / stats.total) * 100).toFixed(1)
        : "N/A";
    console.log(
      fn.padEnd(25) +
        stats.recognized.toString().padEnd(8) +
        stats.unrecognized.toString().padEnd(10) +
        stats.empty.toString().padEnd(8) +
        stats.total.toString().padEnd(8) +
        rate
    );
  }
}

main().catch((e) => {
  console.error("致命錯誤:", e);
  process.exit(1);
});
