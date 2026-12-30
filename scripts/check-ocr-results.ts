import fs from "node:fs";
import path from "node:path";

const ocrDir = "D:/落點/data/research/p85-ocr/ocr-results";
const files = fs.readdirSync(ocrDir).filter(f => f.endsWith(".ocr.json")).sort();
console.log("總文件數:", files.length);
console.log("前 20 個:", files.slice(0, 20).join(", "));
console.log("後 20 個:", files.slice(-20).join(", "));

// 檢查幾個文件的內容結構
for (const f of files.slice(0, 3)) {
  const data = JSON.parse(fs.readFileSync(path.join(ocrDir, f), "utf8"));
  console.log(`\n=== ${f} ===`);
  console.log("year:", data.year, "schoolCode:", data.schoolCode);
  console.log("action:", data.action);
  console.log("attempts:", data.attempts?.length);
  if (data.attempts) {
    for (const a of data.attempts) {
      console.log(`  ${a.source}: success=${a.success}, conf=${a.confidence}, words=${a.wordCount}, elapsed=${a.elapsedMs}ms`);
      if (a.text) {
        console.log(`  text preview: ${a.text.substring(0, 200)}`);
      }
    }
  }
}
