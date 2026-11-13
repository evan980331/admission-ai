/**
 * P6.9: Re-verify 742 warnings count by running validator on all 2,162 parsed detail files.
 */
import fs from "node:fs";
import path from "node:path";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const files = fs.readdirSync(DETAIL_DIR).filter((f) => f.endsWith(".json"));

interface WarningEntry {
  departmentCode: string;
  schoolCode: string;
  check: string;
  detail: string;
}

const allWarnings: WarningEntry[] = [];

for (const f of files) {
  const detail = JSON.parse(fs.readFileSync(path.join(DETAIL_DIR, f), "utf8")) as any;
  const issues = validateDetail(detail);
  for (const issue of issues) {
    if (issue.level === "warning") {
      allWarnings.push({
        departmentCode: detail.departmentCode,
        schoolCode: detail.schoolCode,
        check: issue.check,
        detail: issue.detail,
      });
    }
  }
}

// Classify by check type
const byCheck: Record<string, { count: number; departments: string[]; samples: WarningEntry[] }> = {};
for (const w of allWarnings) {
  if (!byCheck[w.check]) {
    byCheck[w.check] = { count: 0, departments: [], samples: [] };
  }
  byCheck[w.check].count++;
  if (!byCheck[w.check].departments.includes(w.departmentCode)) {
    byCheck[w.check].departments.push(w.departmentCode);
  }
  if (byCheck[w.check].samples.length < 3) {
    byCheck[w.check].samples.push(w);
  }
}

console.log(`=== Warning Verification ===\n`);
console.log(`Total detail files: ${files.length}`);
console.log(`Total warnings: ${allWarnings.length}`);
console.log(`\nBy check type:`);

const sorted = Object.entries(byCheck).sort(([,a],[,b]) => b.count - a.count);
for (const [check, info] of sorted) {
  console.log(`  ${check}: ${info.count} warnings, ${info.departments.length} depts`);
  for (const s of info.samples) {
    console.log(`    - ${s.departmentCode} (${s.schoolCode}): ${s.detail.slice(0, 100)}`);
  }
}

// Compare with expected
console.log(`\n=== Comparison ===\n`);
console.log(`P5-D original: 749 warnings`);
console.log(`P6 after reparse: 742 warnings`);
console.log(`Current re-validation: ${allWarnings.length} warnings`);
console.log(`\nReduction from P5-D: ${749 - allWarnings.length} warnings`);
console.log(`Reduction from P6: ${742 - allWarnings.length} warnings`);

// Expected breakdown based on our classification:
// Category A (legitimate null): 16 (notes empty)
// Category C (parser gap - combined subjects, now fixed): 0 (fixed)
// Category C (parser gap - tech block): 42 (still needs modeling decision)
// Category D (format anomaly): 1 (empty lines)
// Category C (Layout-A tbody, now fixed): 0 (fixed)
// Category E (other): 2
// Plus tiebreak missing (Category A): some number
// Plus section missing (Category A): some number

console.log(`\nExpected breakdown:`);
console.log(`  Category A (legitimate null - notes empty, tiebreak missing, section missing): ~16+`);
console.log(`  Category C (tech block shared weight): 42`);
console.log(`  Category D (format anomaly - empty lines): 1`);
console.log(`  Category E (other): 2`);
