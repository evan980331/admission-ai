import fs from "node:fs";
import path from "node:path";

const dir = "D:/落點/data/research/p85-extracted";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const latest = path.join(dir, files[files.length - 1]);
const data = JSON.parse(fs.readFileSync(latest, "utf8"));

console.log("總圖片:", data.totalImages);
console.log("成功:", data.extractionSuccess);
console.log("部分:", data.extractionPartial);

// 檢查成功記錄的質量
const successRecs = data.records.filter((r: any) => r.extractionStatus === "success");
console.log("\n=== 成功記錄樣本 ===");
for (const r of successRecs.slice(0, 5)) {
  console.log(`\n${r.year}_${r.schoolCode} ${r.fileName}`);
  console.log("  學校:", r.schoolName);
  console.log("  OCR 置信度:", r.ocrConfidence);
  console.log("  部門數:", r.departmentCount);
  for (const d of r.departments.slice(0, 3)) {
    console.log(`    代碼: ${d.code}, 名稱: ${d.name}, 名額: ${d.quota}, 性別: ${d.gender}`);
    console.log(`    檢定: ${JSON.stringify(d.check)}, 倍率: ${JSON.stringify(d.mult)}`);
    console.log(`    s1: ${d.s1}, eq: ${d.eq}, mapping: ${d.mappingStatus}`);
  }
}

// 檢查部分記錄 - 看看為什麼沒提取到部門
console.log("\n=== 部分記錄樣本 (查看 OCR 文本) ===");
const partialRecs = data.records.filter((r: any) => r.extractionStatus === "partial");
for (const r of partialRecs.slice(0, 5)) {
  console.log(`\n${r.year}_${r.schoolCode} ${r.fileName}`);
  console.log("  學校:", r.schoolName);
  console.log("  OCR 來源:", r.ocrSource, "置信度:", r.ocrConfidence);
  
  // 讀取 OCR 結果查看原始文本
  let ocrData: any = null;
  const p85Path = path.join("D:/落點/data/research/p85-ocr/ocr-results", r.fileName.replace(".png", "") + ".ocr.json");
  if (fs.existsSync(p85Path)) {
    ocrData = JSON.parse(fs.readFileSync(p85Path, "utf8"));
  } else if (r.ocrJsonPath && fs.existsSync(r.ocrJsonPath)) {
    ocrData = JSON.parse(fs.readFileSync(r.ocrJsonPath, "utf8"));
  }
  
  if (ocrData) {
    let text = "";
    if (ocrData.attempts) {
      for (const a of ocrData.attempts) {
        if (a.success) { text = a.text; break; }
      }
    } else if (ocrData.meta && ocrData.lines) {
      text = ocrData.lines.map((l: any) => l.text).join("\n");
    } else if (Array.isArray(ocrData)) {
      text = ocrData.map((i: any) => i.text).join("\n");
    }
    console.log("  OCR 文本前 300 字:", text.substring(0, 300).replace(/\n/g, " | "));
  }
}
