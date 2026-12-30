/**
 * P6.3: Analyze the "unmapped" warnings in detail.
 * Look at what the unmapped arrays actually contain.
 */
import fs from "node:fs";
import path from "node:path";

const AUDIT_PATH = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-warning-audit.json");
const DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");

interface WarningEntry {
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  layoutVersion: string;
  check: string;
  detail: string;
  level: string;
}

const audit = JSON.parse(fs.readFileSync(AUDIT_PATH, "utf8")) as { allWarnings: WarningEntry[] };

// Look at a few detail files to see what unmapped contains
const sampleDepts = ["001012", "001022", "001032", "004332", "008432", "009432"];
console.log("=== Sample unmapped arrays ===");
for (const dept of sampleDepts) {
  const detailPath = path.join(DETAIL_DIR, `116_${dept}.json`);
  if (fs.existsSync(detailPath)) {
    const detail = JSON.parse(fs.readFileSync(detailPath, "utf8")) as any;
    console.log(`\n${dept} (${detail.schoolCode}): layout=${detail.rawFields ? "has rawFields" : "no"}, unmapped count=${detail.unmapped?.length ?? 0}`);
    if (detail.unmapped && detail.unmapped.length > 0) {
      for (const u of detail.unmapped.slice(0, 5)) {
        console.log(`  - ${u.slice(0, 150)}`);
      }
    }
    // Also show rawFields keys
    if (detail.rawFields) {
      const basicKeys = Object.keys(detail.rawFields).filter((k) => k.startsWith("basic:"));
      console.log(`  BASIC rawFields: ${basicKeys.join(", ")}`);
    }
  }
}

// Now analyze ALL unmapped entries from all detail files
const allUnmappedTypes: Record<string, { count: number; examples: string[]; depts: string[] }> = {};

const detailFiles = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));
for (const file of detailFiles) {
  const detailPath = path.join(DETAIL_DIR, file);
  const detail = JSON.parse(fs.readFileSync(detailPath, "utf8")) as any;
  const deptCode = detail.departmentCode;
  const schoolCode = detail.schoolCode;
  
  if (detail.unmapped && Array.isArray(detail.unmapped)) {
    for (const u of detail.unmapped) {
      // Categorize the unmapped message
      let category = "other";
      if (u.startsWith("BASIC label without mapping:")) category = "basic-unmapped";
      else if (u.includes("empty lines in layout-B grade lists")) category = "layout-b-empty";
      else if (u.includes("empty filler rows in grade matrix")) category = "layout-a-empty";
      else if (u.includes("grade subject without mapping")) category = "grade-subject-unmapped";
      else if (u.includes("tech 術科")) category = "tech-block";
      else if (u.includes("unexpected tech block shape")) category = "tech-shape";
      else if (u.includes("BASIC label without value cell")) category = "basic-no-value";
      else if (u.includes("APCS marker found without inner table")) category = "apcs-no-table";
      else if (u.includes("APCS marker present but no items parsed")) category = "apcs-no-items";
      else if (u.includes("notes section present but empty")) category = "notes-empty";
      else if (u.includes("multiple offshore-restriction candidates")) category = "offshore-multi";
      
      if (!allUnmappedTypes[category]) {
        allUnmappedTypes[category] = { count: 0, examples: [], depts: [] };
      }
      allUnmappedTypes[category].count++;
      if (!allUnmappedTypes[category].depts.includes(deptCode)) {
        allUnmappedTypes[category].depts.push(deptCode);
      }
      if (allUnmappedTypes[category].examples.length < 5) {
        allUnmappedTypes[category].examples.push(`${deptCode}: ${u.slice(0, 120)}`);
      }
    }
  }
}

console.log("\n=== All unmapped message categories ===");
const sortedTypes = Object.entries(allUnmappedTypes)
  .sort(([, a], [, b]) => b.count - a.count);
for (const [cat, info] of sortedTypes) {
  console.log(`\n${cat}: ${info.count} total, ${info.depts.length} depts`);
  for (const ex of info.examples) {
    console.log(`  ${ex}`);
  }
}

// Specifically look at "BASIC label without mapping" entries
console.log("\n=== BASIC label without mapping: unique labels ===");
const basicLabels: Record<string, { count: number; depts: string[] }> = {};
for (const file of detailFiles) {
  const detailPath = path.join(DETAIL_DIR, file);
  const detail = JSON.parse(fs.readFileSync(detailPath, "utf8")) as any;
  const deptCode = detail.departmentCode;
  
  if (detail.unmapped && Array.isArray(detail.unmapped)) {
    for (const u of detail.unmapped) {
      const match = u.match(/BASIC label without mapping: ([^=]+)=/);
      if (match) {
        const label = match[1];
        if (!basicLabels[label]) basicLabels[label] = { count: 0, depts: [] };
        basicLabels[label].count++;
        if (!basicLabels[label].depts.includes(deptCode)) {
          basicLabels[label].depts.push(deptCode);
        }
      }
    }
  }
}

const sortedBasic = Object.entries(basicLabels).sort(([, a], [, b]) => b.count - a.count);
console.log(`\nTotal unique unmapped BASIC labels: ${sortedBasic.length}`);
for (const [label, info] of sortedBasic.slice(0, 40)) {
  console.log(`  "${label}": ${info.count} occurrences, ${info.depts.length} depts`);
}
