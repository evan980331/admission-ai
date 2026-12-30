import fs from "node:fs";

const m = JSON.parse(fs.readFileSync("data/processed/official/116/application/116-detail-parse-manifest.json", "utf8")) as any;
const layoutA = m.entries.filter((e: any) => e.layoutVersion === "layout-A");
console.log("Layout-A entries:", layoutA.length);
layoutA.forEach((e: any) => console.log("  ", e.departmentCode, e.schoolCode, e.parseStatus));

// Also check which departments have subjects/stage2 warnings
const audit = JSON.parse(fs.readFileSync("data/processed/official/116/application/116-warning-audit.json", "utf8")) as any;
const subjectWarnings = audit.allWarnings.filter((w: any) => w.check === "subjects");
const stage2Warnings = audit.allWarnings.filter((w: any) => w.check === "stage2");
console.log("\nSubject warnings:");
subjectWarnings.forEach((w: any) => console.log("  ", w.departmentCode, w.schoolCode, w.layoutVersion));
console.log("\nStage2 warnings:");
stage2Warnings.forEach((w: any) => console.log("  ", w.departmentCode, w.schoolCode, w.layoutVersion));
