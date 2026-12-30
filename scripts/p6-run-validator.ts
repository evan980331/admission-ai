/**
 * P6.3: Run validator on all 2161 parsed 116 detail files.
 * Classify warnings by rule, field, school, layout.
 * Output: data/processed/official/116/application/116-warning-audit.json
 */
import fs from "node:fs";
import path from "node:path";
import { validateDetail } from "@/data/importers/official/application115/detail/validator";

const DETAIL_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application", "detail");
const MANIFEST_PATH = path.join(process.cwd(), "data", "processed", "official", "116", "application", "116-detail-parse-manifest.json");
const OUT_DIR = path.join(process.cwd(), "data", "processed", "official", "116", "application");

interface WarningEntry {
  departmentCode: string;
  schoolCode: string;
  schoolName: string | null;
  departmentName: string | null;
  layoutVersion: string;
  check: string;
  detail: string;
  level: "error" | "warning";
  sourceHtmlSha256: string;
  sourceUrl: string;
  parserVersion: string;
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as {
    entries: Array<{ departmentCode: string; schoolCode: string; parseStatus: string; layoutVersion: string; sourceHtmlSha256: string; outputFile: string }>;
  };

  const entries = manifest.entries.filter((e) => e.parseStatus === "success");
  console.log(`Total success entries: ${entries.length}`);

  const warnings: WarningEntry[] = [];
  const errors: WarningEntry[] = [];
  let parseFailures = 0;

  for (const entry of entries) {
    const filePath = path.join(DETAIL_DIR, entry.outputFile);
    if (!fs.existsSync(filePath)) {
      parseFailures++;
      continue;
    }

    const detail = JSON.parse(fs.readFileSync(filePath, "utf8")) as any;

    // Run validator
    const issues = validateDetail(detail);
    for (const issue of issues) {
      const entryData: WarningEntry = {
        departmentCode: entry.departmentCode,
        schoolCode: entry.schoolCode,
        schoolName: detail.schoolName,
        departmentName: detail.departmentName,
        layoutVersion: entry.layoutVersion,
        check: issue.check,
        detail: issue.detail,
        level: issue.level,
        sourceHtmlSha256: entry.sourceHtmlSha256,
        sourceUrl: detail.sourceUrl ?? "",
        parserVersion: detail.parserVersion ?? "",
      };
      if (issue.level === "error") {
        errors.push(entryData);
      } else {
        warnings.push(entryData);
      }
    }

    // Also check parser-level issues stored in the detail file
    if (detail.issues && Array.isArray(detail.issues)) {
      for (const issue of detail.issues) {
        if (issue.level === "error" || issue.level === "warning") {
          const entryData: WarningEntry = {
            departmentCode: entry.departmentCode,
            schoolCode: entry.schoolCode,
            schoolName: detail.schoolName,
            departmentName: detail.departmentName,
            layoutVersion: entry.layoutVersion,
            check: issue.check,
            detail: issue.detail,
            level: issue.level,
            sourceHtmlSha256: entry.sourceHtmlSha256,
            sourceUrl: detail.sourceUrl ?? "",
            parserVersion: detail.parserVersion ?? "",
          };
          if (issue.level === "error") {
            errors.push(entryData);
          } else {
            warnings.push(entryData);
          }
        }
      }
    }
  }

  console.log(`Total warnings: ${warnings.length}`);
  console.log(`Total errors: ${errors.length}`);
  console.log(`Parse failures: ${parseFailures}`);

  // Classify by check type
  const byCheck: Record<string, { count: number; departments: string[]; schools: string[]; samples: WarningEntry[] }> = {};
  for (const w of warnings) {
    if (!byCheck[w.check]) {
      byCheck[w.check] = { count: 0, departments: [], schools: [], samples: [] };
    }
    byCheck[w.check].count++;
    if (!byCheck[w.check].departments.includes(w.departmentCode)) {
      byCheck[w.check].departments.push(w.departmentCode);
    }
    if (!byCheck[w.check].schools.includes(w.schoolCode)) {
      byCheck[w.check].schools.push(w.schoolCode);
    }
    if (byCheck[w.check].samples.length < 3) {
      byCheck[w.check].samples.push(w);
    }
  }

  // Classify by layout
  const byLayout: Record<string, { count: number; departments: string[] }> = {};
  for (const w of warnings) {
    if (!byLayout[w.layoutVersion]) {
      byLayout[w.layoutVersion] = { count: 0, departments: [] };
    }
    byLayout[w.layoutVersion].count++;
    if (!byLayout[w.layoutVersion].departments.includes(w.departmentCode)) {
      byLayout[w.layoutVersion].departments.push(w.departmentCode);
    }
  }

  // Classify by school
  const bySchool: Record<string, { count: number; departments: string[] }> = {};
  for (const w of warnings) {
    if (!bySchool[w.schoolCode]) {
      bySchool[w.schoolCode] = { count: 0, departments: [], schoolName: w.schoolName };
    }
    bySchool[w.schoolCode].count++;
    if (!bySchool[w.schoolCode].departments.includes(w.departmentCode)) {
      bySchool[w.schoolCode].departments.push(w.departmentCode);
    }
  }

  // Top warning types
  const topChecks = Object.entries(byCheck)
    .sort(([, a], [, b]) => b.count - a.count)
    .slice(0, 20);

  console.log("\n=== Top 20 warning types ===");
  for (const [check, info] of topChecks) {
    console.log(`${check}: ${info.count} warnings, ${info.departments.length} depts, ${info.schools.length} schools`);
  }

  console.log("\n=== By layout ===");
  for (const [layout, info] of Object.entries(byLayout)) {
    console.log(`${layout}: ${info.count} warnings, ${info.departments.length} depts`);
  }

  console.log("\n=== Top 10 schools by warning count ===");
  const topSchools = Object.entries(bySchool)
    .sort(([, a], [, b]) => b.count - a.count)
    .slice(0, 10);
  for (const [school, info] of topSchools) {
    console.log(`${school} (${info.schoolName}): ${info.count} warnings, ${info.departments.length} depts`);
  }

  // Build output
  const audit = {
    academicYear: 116,
    generatedAt: new Date().toISOString(),
    totalParsed: entries.length,
    totalWarnings: warnings.length,
    totalErrors: errors.length,
    parseFailures,
    warningBreakdownByCheck: Object.entries(byCheck).map(([check, info]) => ({
      check,
      count: info.count,
      affectedDepartments: info.departments.length,
      affectedSchools: info.schools.length,
      affectedDepartmentCodes: info.departments,
      affectedSchoolCodes: info.schools,
      representativeSamples: info.samples.map((s) => ({
        departmentCode: s.departmentCode,
        schoolCode: s.schoolCode,
        detail: s.detail,
      })),
    })),
    warningBreakdownByLayout: Object.entries(byLayout).map(([layout, info]) => ({
      layout,
      count: info.count,
      affectedDepartments: info.departments.length,
    })),
    warningBreakdownBySchool: Object.entries(bySchool).map(([school, info]) => ({
      schoolCode: school,
      schoolName: info.schoolName,
      count: info.count,
      affectedDepartments: info.departments.length,
    })),
    allWarnings: warnings,
    allErrors: errors,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, "116-warning-audit.json");
  fs.writeFileSync(outPath, JSON.stringify(audit, null, 2));
  console.log(`\nWarning audit written to: ${outPath}`);
}

main();
