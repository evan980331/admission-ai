/**
 * P12.5 — OCR 抽取引擎完整測試腳本
 * 測試 111、112、113、114 年的代表性圖片
 * 正確處理缺失的 OCR JSON 檔案，不會崩潰
 */

import path from "node:path";
import {
  processImage,
  findImagePairs,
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
  console.log("=== P12.5 OCR 抽取引擎完整測試 ===\n");

  const allResults = [];
  const skipped = [];

  for (const year of [111, 112, 113, 114]) {
    const pairs = findImagePairs(year);
    console.log(
      `年度 ${year}: 找到 ${pairs.length} 張圖片，其中 ${
        pairs.filter((p) => p.hasOcrJson).length
      } 張有 OCR JSON`
    );

    for (const pair of pairs.slice(0, 3)) {
      // 測試前 3 張圖片
      console.log(
        `\n  圖片: ${path.basename(pair.imagePath)} (${
          pair.hasOcrJson ? "有 OCR JSON" : "無 OCR JSON"
        })`
      );

      if (!pair.hasOcrJson) {
        console.log("  -> 跳過：缺少 OCR JSON 檔案");
        skipped.push({ year, imagePath: pair.imagePath, reason: "no_ocr_json" });
        continue;
      }

      try {
        const result = await processImage(pair.imagePath, pair.ocrJsonPath);
        allResults.push(result);

        console.log(`  SHA256: ${result.imageSha256}`);
        console.log(`  尺寸: ${result.imageWidth} x ${result.imageHeight}`);
        console.log(
          `  表格範圍: ${JSON.stringify(result.tableRange)}`
        );
        console.log(`  行數: ${result.lineCount}, 表格行數: ${result.tableLineCount}`);
        console.log(`  發現校系數: ${result.fieldResults.length}`);
        console.log(`  欄位記錄總數: ${result.fieldCount}`);

        // 顯示第一個校系的欄位
        if (result.fieldResults[0]) {
          console.log("  第 1 校系欄位:");
          const f = result.fieldResults[0].fields;
          f.forEach((field) => {
            const valStr =
              field.value === null ? "null" : JSON.stringify(field.value);
            console.log(
              `    ${field.fieldName.padEnd(25)} value=${valStr.padEnd(20)} status=${field.status.padEnd(15)} conf=${field.confidence.toFixed(2)}`
            );
          });
        }
      } catch (e) {
        console.error("  錯誤:", e.message);
        skipped.push({
          year,
          imagePath: pair.imagePath,
          reason: e.message,
        });
      }
      console.log("");
    }
  }

  console.log("=== 整體統計 ===");
  const totalDepts = allResults.reduce(
    (s, r) => s + r.fieldResults.length,
    0
  );
  const totalFields = allResults.reduce((s, r) => s + r.fieldCount, 0);
  console.log("處理圖片數:", allResults.length);
  console.log("校系總數:", totalDepts);
  console.log("欄位記錄總數:", totalFields);
  console.log("跳過數:", skipped.length);

  // 按欄位統計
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
      stats.total > 0 ? ((stats.recognized / stats.total) * 100).toFixed(1) : "N/A";
    console.log(
      fn.padEnd(25) +
        stats.recognized.toString().padEnd(8) +
        stats.unrecognized.toString().padEnd(10) +
        stats.empty.toString().padEnd(8) +
        stats.total.toString().padEnd(8) +
        rate
    );
  }

  if (skipped.length > 0) {
    console.log("\n跳過的圖片:");
    skipped.forEach((s) => {
      console.log(`  ${s.year}: ${s.imagePath} - ${s.reason}`);
    });
  }
}

main().catch((e) => {
  console.error("致命錯誤:", e);
  process.exit(1);
});