import fs from "node:fs";
import path from "node:path";

const base = "D:/落點/data/raw/official";
for (const year of ["111", "112", "113", "114"]) {
  const dir = path.join(base, year, "apply-sieve", "report");
  const files = fs.readdirSync(dir);
  const ocrJsons = files.filter(f => f.endsWith(".ocr.json"));
  const pngs = files.filter(f => f.endsWith(".png"));
  console.log(`${year}年: PNG=${pngs.length}, OCR JSON=${ocrJsons.length}`);
}

// Check p85-ocr results
const ocrDir = "D:/落點/data/research/p85-ocr/ocr-results";
const ocrResults = fs.readdirSync(ocrDir).filter(f => f.endsWith(".ocr.json"));
console.log(`\np85-ocr 結果文件數: ${ocrResults.length}`);

// Total OCR coverage
const totalOcr = 78 + 178; // existing + new
console.log(`\n總 OCR 覆蓋: 256 張圖片中有 ${totalOcr} 份 OCR 結果`);
