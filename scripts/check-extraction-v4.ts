import fs from "node:fs";
import path from "node:path";

const dir = "D:/落點/data/research/p85-extracted-v4";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const latest = path.join(dir, files[files.length - 1]);
const data = JSON.parse(fs.readFileSync(latest, "utf8"));

console.log("=== 最終質量檢查 ===");
console.log("總圖片:", data.totalImages);
console.log("TSV:", data.tsvUsed, "OCR:", data.ocrUsed);
console.log("成功:", data.extractionSuccess, "部分:", data.extractionPartial);
console.log("總系所:", data.totalDepartments);
console.log("有學校名稱:", data.imagesWithSchoolName, "(" + data.schoolNameCoverage + ")");
console.log("有 mapping:", data.mappedDepartments, "(" + data.mappingCoverage + ")");
console.log("有 GT:", data.groundTruthDepartments, "(" + data.gtCoverage + ")");
console.log("有名額:", data.departmentsWithQuota, "(" + data.quotaCoverage + ")");
console.log("有名稱:", data.departmentsWithName, "(" + data.nameCoverage + ")");

// 檢查部分記錄
const partialRecs = data.records.filter((r: any) => r.extractionStatus === "partial");
console.log("\n部分記錄:", partialRecs.length);
if (partialRecs.length > 0) {
  console.log("樣本:", partialRecs.slice(0, 10).map((r: any) => `${r.year}_${r.schoolCode}`).join(", "));
}

// 檢查每個年度的部門數量是否合理
console.log("\n=== 年度詳細統計 ===");
for (const [y, s] of Object.entries(data.yearStats)) {
  console.log(`${y}年: 圖片=${s.total}, 成功=${s.success}, 部分=${s.partial}, 系所=${s.departments}, 映射=${s.mapped}, GT=${s.gt}, 名額=${s.quota}`);
}

// 檢查有名額但沒有名稱的系所
const quotaNoName = data.records.flatMap((r: any) =>
  r.departments.filter((d: any) => d.quota != null && !d.name).map((d: any) => ({ year: r.year, school: r.schoolCode, code: d.code }))
);
console.log("\n有名額無名稱的系所:", quotaNoName.length);

// 檢查有名稱但沒有名額的系所
const nameNoQuota = data.records.flatMap((r: any) =>
  r.departments.filter((d: any) => d.name != null && d.quota == null).map((d: any) => ({ year: r.year, school: r.schoolCode, code: d.code }))
);
console.log("有名稱無名額的系所:", nameNoQuota.length);

// 檢查 114 年 GT 對比
console.log("\n=== 114 年 GT 對比 ===");
const gtData = JSON.parse(fs.readFileSync("D:/落點/data/raw/official/114/apply-sieve/report/114_001.groundtruth.json", "utf8"));
console.log("GT 行數:", gtData.rows.length);
for (const row of gtData.rows) {
  if (row.code !== "?") {
    console.log(`  ${row.code}: ${row.name}, 名額=${row.quota}, s1=${row.s1}, eq=${row.eq}`);
  }
}
