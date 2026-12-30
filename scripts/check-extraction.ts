import fs from "node:fs";
import path from "node:path";

const dir = "D:/落點/data/research/p85-extracted";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const latest = path.join(dir, files[files.length - 1]);
const data = JSON.parse(fs.readFileSync(latest, "utf8"));

console.log("總圖片:", data.totalImages);
console.log("成功:", data.extractionSuccess);
console.log("部分:", data.extractionPartial);
console.log("失敗:", data.extractionFail);

// 檢查前幾個成功的記錄
const successRecs = data.records.filter((r: any) => r.extractionStatus === "success");
for (const r of successRecs.slice(0, 3)) {
  console.log(`\n=== ${r.year}_${r.schoolCode} ${r.fileName} ===`);
  console.log("學校:", r.schoolName);
  console.log("部門數:", r.departmentCount);
  for (const d of r.departments) {
    console.log(`  代碼: ${d.code}, 名稱: ${d.name}, 名額: ${d.quota}, 性別: ${d.gender}`);
    console.log(`  檢定: ${d.check.join(",")}, 倍率: ${d.mult.join(",")}`);
    console.log(`  s1: ${d.s1}, eq: ${d.eq}`);
    console.log(`  mapping: ${d.mappingStatus}`);
  }
}

// 檢查部分提取的記錄（看看為什麼沒提取到部門）
const partialRecs = data.records.filter((r: any) => r.extractionStatus === "partial");
console.log(`\n部分提取記錄數: ${partialRecs.length}`);
for (const r of partialRecs.slice(0, 3)) {
  console.log(`\n=== ${r.year}_${r.schoolCode} ${r.fileName} ===`);
  console.log("學校:", r.schoolName);
  console.log("部門數:", r.departmentCount);
  console.log("OCR 來源:", r.ocrSource, "置信度:", r.ocrConfidence);
  console.log("原始文字長度:", r.rawTextLength);
  // 顯示原始文本前 500 字符
  // 需要重新讀取 OCR 結果來查看
}
