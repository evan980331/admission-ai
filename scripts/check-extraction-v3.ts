import fs from "node:fs";
import path from "node:path";

const dir = "D:/落點/data/research/p85-extracted-v3";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const latest = path.join(dir, files[files.length - 1]);
const data = JSON.parse(fs.readFileSync(latest, "utf8"));

console.log("=== 質量檢查 ===");
console.log("總圖片:", data.totalImages);
console.log("總系所:", data.totalDepartments);
console.log("有 mapping:", data.mappedDepartments, "(" + data.mappingCoverage + ")");
console.log("有 GT:", data.groundTruthDepartments, "(" + data.gtCoverage + ")");
console.log("有名額:", data.departmentsWithQuota, "(" + data.quotaCoverage + ")");
console.log("有名稱:", data.departmentsWithName, "(" + data.nameCoverage + ")");

// 檢查學校名稱
const withSchoolName = data.records.filter((r: any) => r.schoolName).length;
console.log("\n有學校名稱的圖片:", withSchoolName, "/", data.totalImages);

// 檢查部分記錄
const partialRecs = data.records.filter((r: any) => r.extractionStatus === "partial");
console.log("\n部分記錄數:", partialRecs.length);
if (partialRecs.length > 0) {
  console.log("樣本:", partialRecs.slice(0, 10).map((r: any) => `${r.year}_${r.schoolCode}`).join(", "));
}

// 檢查前幾個記錄的品質
console.log("\n=== 品質樣本 ===");
for (const r of data.records.slice(0, 3)) {
  console.log(`\n${r.year}_${r.schoolCode} ${r.fileName}`);
  console.log("  學校:", r.schoolName ?? "NULL");
  console.log("  來源:", r.dataSource, "狀態:", r.extractionStatus);
  console.log("  部門數:", r.departmentCount);
  for (const d of r.departments.slice(0, 3)) {
    console.log(`    代碼: ${d.code}, 名稱: "${d.name}", 來源: ${d.nameSource}, 名額: ${d.quota ?? "NULL"}, mapping: ${d.mappingStatus}`);
  }
}

// 檢查 unresolved 代碼 - 看看是否都是偽陽性
console.log("\n=== Unresolved 代碼樣本 ===");
const unresolved = data.records.flatMap((r: any) =>
  r.departments.filter((d: any) => !d.hasMapping).map((d: any) => ({ year: r.year, school: r.schoolCode, code: d.code }))
);
console.log("Unresolved 總數:", unresolved.length);
if (unresolved.length > 0) {
  console.log("樣本:", unresolved.slice(0, 20).map((u: any) => `${u.year}_${u.school}_${u.code}`).join(", "));
}

// 檢查重複代碼（同一學校同一年度出現多次）
console.log("\n=== 重複代碼檢查 ===");
const codeCounts: Record<string, number> = {};
for (const r of data.records) {
  for (const d of r.departments) {
    const key = `${r.year}|${r.schoolCode}|${d.code}`;
    codeCounts[key] = (codeCounts[key] || 0) + 1;
  }
  }
const dupes = Object.entries(codeCounts).filter(([, c]) => c > 1);
console.log("重複代碼數:", dupes.length);
if (dupes.length > 0) {
  console.log("樣本:", dupes.slice(0, 10).map(([k, c]) => `${k}(${c})`).join(", "));
}
