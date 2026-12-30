import fs from "node:fs";
import path from "node:path";

const dir = "D:/落點/data/research/p85-extracted-v2";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const latest = path.join(dir, files[files.length - 1]);
const data = JSON.parse(fs.readFileSync(latest, "utf8"));

console.log("總圖片:", data.totalImages);
console.log("TSV:", data.tsvUsed, "OCR:", data.textUsed);
console.log("成功:", data.extractionSuccess, "部分:", data.extractionPartial);
console.log("總系所:", data.totalDepartments, "已映射:", data.mappedDepartments);

// 檢查學校名稱提取
const withSchoolName = data.records.filter((r: any) => r.schoolName).length;
console.log("\n有學校名稱的記錄:", withSchoolName);

// 顯示前 5 個記錄的詳細內容
for (const r of data.records.slice(0, 5)) {
  console.log(`\n=== ${r.year}_${r.schoolCode} ${r.fileName} ===`);
  console.log("學校:", r.schoolName);
  console.log("部門數:", r.departmentCount);
  for (const d of r.departments.slice(0, 5)) {
    console.log(`  代碼: ${d.code}, 名稱: "${d.name}", 名額: ${d.quota}, 性別: ${d.gender}, mapping: ${d.mappingStatus}, nameFromMapping: ${d.nameFromMapping}`);
  }
}

// 檢查沒有學校名稱的記錄
const noSchoolName = data.records.filter((r: any) => !r.schoolName);
console.log(`\n無學校名稱的記錄數: ${noSchoolName.length}`);
if (noSchoolName.length > 0) {
  console.log("樣本:", noSchoolName.slice(0, 3).map((r: any) => `${r.year}_${r.schoolCode}`).join(", "));
}

// 檢查部分記錄
const partialRecs = data.records.filter((r: any) => r.extractionStatus === "partial");
console.log(`\n部分記錄數: ${partialRecs.length}`);
for (const r of partialRecs.slice(0, 5)) {
  console.log(`  ${r.year}_${r.schoolCode}: 部門數=${r.departmentCount}, 問題=${r.issues.join(",")}`);
}
