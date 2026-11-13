/**
 * P6.9: Analyze 42 Layout-B 術科 attribution cases.
 * Find all departments with "tech 術科 second-stage not 1:1 attributable" warning.
 */
import fs from "node:fs";
import path from "node:path";

const DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const files = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));

const techCases: Array<{
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  unmapped: string[];
  techScreening: any;
  secondStageItems: any[];
  rawFields: Record<string, string>;
}> = [];

for (const f of files) {
  const detail = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8")) as any;
  const techWarning = detail.unmapped?.filter((u: string) => u.includes("tech 術科 second-stage not 1:1 attributable"));
  if (techWarning && techWarning.length > 0) {
    techCases.push({
      departmentCode: detail.departmentCode,
      schoolCode: detail.schoolCode,
      schoolName: detail.schoolName,
      departmentName: detail.departmentName,
      unmapped: detail.unmapped,
      techScreening: detail.techScreening,
      secondStageItems: detail.secondStageItems,
      rawFields: detail.rawFields,
    });
  }
}

console.log(`=== 42 Layout-B 術科 Attribution Cases ===`);
console.log(`Total found: ${techCases.length}\n`);

for (const c of techCases) {
  console.log(`\n${c.departmentCode} (${c.schoolCode}): ${c.schoolName} - ${c.departmentName}`);
  console.log(`  Unmapped: ${c.unmapped.join("; ")}`);
  console.log(`  Tech Screening: ${JSON.stringify(c.techScreening)}`);
  console.log(`  Second Stage Items: ${JSON.stringify(c.secondStageItems)}`);
  // Show raw tech fields
  const techFields = Object.entries(c.rawFields).filter(([k]) => k.startsWith("tech:"));
  console.log(`  Raw Tech Fields: ${JSON.stringify(Object.fromEntries(techFields))}`);
}

// Group by school
const bySchool: Record<string, { count: number; codes: string[] }> = {};
for (const c of techCases) {
  if (!bySchool[c.schoolCode]) {
    bySchool[c.schoolCode] = { count: 0, codes: [], schoolName: c.schoolName };
  }
  bySchool[c.schoolCode].count++;
  bySchool[c.schoolCode].codes.push(c.departmentCode);
}

console.log("\n=== By School ===");
for (const [code, info] of Object.entries(bySchool)) {
  console.log(`  ${code} (${info.schoolName}): ${info.count} cases - ${info.codes.join(", ")}`);
}
