/**
 * P12.5 — OCR 抽取引擎完整測試腳本
 * 處理所有年份的所有圖片，生成完整統計報告
 * 正確處理缺失的 OCR JSON 檔案，不會崩潰
 */

import path from "node:path";
import fs from "node:fs";
import {
  processImage,
  findImagePairs,
  writeResults,
  FIELD_STATUS,
  getAllFieldNames,
} from "./ocr-engine.mjs";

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

async function main() {
  console.log("=== P12.5 OCR 抽取引擎完整測試（所有圖片）===\n");

  const allResults = [];
  const skipped = [];

  for (const year of [111, 112, 113, 114]) {
    const pairs = findImagePairs(year);
    const withOcr = pairs.filter((p) => p.hasOcrJson);
    const withoutOcr = pairs.filter((p) => !p.hasOcrJson);
    console.log(
      `年度 ${year}: ${pairs.length} 張圖片，${withOcr.length} 張有 OCR JSON，${withoutOcr.length} 張無 OCR JSON`
    );

    for (const pair of withOcr) {
      try {
        const result = await processImage(pair.imagePath, pair.ocrJsonPath);
        allResults.push(result);
      } catch (e) {
        console.error(`  錯誤處理 ${pair.imagePath}:`, e.message);
        skipped.push({
          year,
          imagePath: pair.imagePath,
          reason: e.message,
        });
      }
    }

    for (const pair of withoutOcr) {
      skipped.push({
        year,
        imagePath: pair.imagePath,
        reason: "no_ocr_json",
      });
    }
  }

  console.log("\n=== 整體統計 ===");
  const totalDepts = allResults.reduce(
    (s, r) => s + r.fieldResults.length,
    0
  );
  const totalFields = allResults.reduce((s, r) => s + r.fieldCount, 0);
  console.log("處理圖片數:", allResults.length);
  console.log("校系總數:", totalDepts);
  console.log("欄位記錄總數:", totalFields);
  console.log("跳過數:", skipped.length);

  // Per-year breakdown
  console.log("\n=== 各年度處理情況 ===");
  for (const year of [111, 112, 113, 114]) {
    const yearResults = allResults.filter((r) => {
      // Extract year from path (handle both / and \ separators)
      return r.imagePath.includes(`official\\${year}\\`) || r.imagePath.includes(`official/${year}/`);
    });
    const yearDepts = yearResults.reduce(
      (s, r) => s + r.fieldResults.length,
      0
    );
    const yearFields = yearResults.reduce((s, r) => s + r.fieldCount, 0);
    const yearSkipped = skipped.filter(
      (s) => s.year === year
    ).length;
    console.log(
      `  ${year}年: ${yearResults.length} 張圖片，${yearDepts} 個校系，${yearFields} 個欄位，${yearSkipped} 個跳過`
    );
  }

  // Per-field statistics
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
  let totalRecognized = 0;
  let totalUnrecognized = 0;
  let totalEmpty = 0;
  let grandTotal = 0;
  for (const [fn, stats] of Object.entries(fieldStats)) {
    const rate =
      stats.total > 0 ? ((stats.recognized / stats.total) * 100).toFixed(1) : "N/A";
    console.log(
      fn.padEnd(25) +
        stats.recognized.toString().padEnd(8) +
        stats.unrecognized.toString().padEnd(10) +
        stats.empty.toString().padEnd(8) +
        stats.total.toString().padEnd(8) +
        rate
    );
    totalRecognized += stats.recognized;
    totalUnrecognized += stats.unrecognized;
    totalEmpty += stats.empty;
    grandTotal += stats.total;
  }
  const overallRate =
    grandTotal > 0 ? ((totalRecognized / grandTotal) * 100).toFixed(1) : "N/A";
  console.log(
    "總計".padEnd(25) +
      totalRecognized.toString().padEnd(8) +
      totalUnrecognized.toString().padEnd(10) +
      totalEmpty.toString().padEnd(8) +
      grandTotal.toString().padEnd(8) +
      overallRate
  );

  if (skipped.length > 0) {
    console.log("\n跳過的圖片（前 20 個）:");
    skipped.slice(0, 20).forEach((s) => {
      console.log(`  ${s.year}: ${path.basename(s.imagePath)} - ${s.reason}`);
    });
    if (skipped.length > 20) {
      console.log(`  ... 還有 ${skipped.length - 20} 個`);
    }
  }

  // Write results to output directory
  const summaryPath = writeResults(allResults);
  console.log("\n結果已寫入:", summaryPath);
}

main().catch((e) => {
  console.error("致命錯誤:", e);
  process.exit(1);
});