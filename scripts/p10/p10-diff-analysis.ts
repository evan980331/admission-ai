// P10.0 Diff Analysis Module
// Investigates the 151 record difference between P8.5/P8.6 (2,474) and P9.7 (2,323)
// Read-only: No DB writes, no modifications to original files.

import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = process.cwd();
const P86_DIR = path.join(ROOT, "data", "research", "p86-pipeline-v2");
const P97_OUTPUT_DIR = path.join(ROOT, "data", "research", "p97-photo-forensics", "output");
const OUT_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "output");
const REPORTS_DIR = path.join(ROOT, "data", "research", "p10-field-completeness", "reports");

const YEARS = [111, 112, 113, 114];

// Load the latest P8.6 results
function loadP86Results(): any {
  const files = fs.readdirSync(P86_DIR).filter(f => f.startsWith('historical_p86-') && f.endsWith('.json'));
  if (files.length === 0) {
    throw new Error(`No P8.6 results found in ${P86_DIR}`);
  }
  files.sort();
  const latestFile = files[files.length - 1];
  const data = JSON.parse(fs.readFileSync(path.join(P86_DIR, latestFile), 'utf8'));
  console.log(`Loaded P8.6 results from: ${latestFile}`);
  console.log(`P8.6 total departments: ${data.totalDepartments}`);
  return data;
}

// Load the latest P9.7 results
function loadP97Results(): any {
  const files = fs.readdirSync(P97_OUTPUT_DIR).filter(f => f.startsWith('parsed-improved-results') && f.endsWith('.json'));
  if (files.length === 0) {
    throw new Error(`No P9.7 results found in ${P97_OUTPUT_DIR}`);
  }
  files.sort();
  const latestFile = files[files.length - 1];
  const data = JSON.parse(fs.readFileSync(path.join(P97_OUTPUT_DIR, latestFile), 'utf8'));
  console.log(`Loaded P9.7 results from: ${latestFile}`);
  console.log(`P9.7 total records: ${data.totalParsed}`);
  return data;
}

// Build lookup maps
function buildP86Lookup(p86Data: any): Map<string, any> {
  const lookup = new Map<string, any>();
  for (const rec of p86Data.records) {
    const { year, schoolCode, departments } = rec;
    for (const dept of departments) {
      const key = `${year}|${schoolCode}|${dept.code}`;
      lookup.set(key, { ...dept, year, schoolCode, source: 'p86' });
    }
  }
  return lookup;
}

function buildP97Lookup(p97Data: any): Map<string, any> {
  const lookup = new Map<string, any>();
  for (const rec of p97Data.results) {
    const { admission_year, school_code, dept_code } = rec;
    const key = `${admission_year}|${school_code}|${dept_code}`;
    // If duplicate, keep the one with higher confidence
    const existing = lookup.get(key);
    if (!existing || rec.confidence > existing.confidence) {
      lookup.set(key, { ...rec, source: 'p97' });
    }
  }
  return lookup;
}

// Run diff analysis
export function runDiffAnalysis(): any {
  const p86Data = loadP86Results();
  const p97Data = loadP97Results();

  const p86Lookup = buildP86Lookup(p86Data);
  const p97Lookup = buildP97Lookup(p97Data);

  const p86Keys = new Set(p86Lookup.keys());
  const p97Keys = new Set(p97Lookup.keys());

  // In P8.6 but not in P9.7
  const inP86NotP97 = [...p86Keys].filter(k => !p97Keys.has(k));
  // In P9.7 but not in P8.6
  const inP97NotP86 = [...p97Keys].filter(k => !p86Keys.has(k));
  // In both
  const inBoth = [...p86Keys].filter(k => p97Keys.has(k));

  console.log(`\n=== Diff Analysis ===`);
  console.log(`P8.6 total: ${p86Keys.size}`);
  console.log(`P9.7 total: ${p97Keys.size}`);
  console.log(`In P8.6 but not P9.7: ${inP86NotP97.length}`);
  console.log(`In P9.7 but not P8.6: ${inP97NotP86.length}`);
  console.log(`In both: ${inBoth.length}`);

  // Categorize the differences
  const p86NotP97ByYear: Record<number, number> = { 111: 0, 112: 0, 113: 0, 114: 0 };
  const p86NotP97BySchool: Record<string, number> = {};
  const p86NotP97Details: any[] = [];

  for (const key of inP86NotP97) {
    const [yearStr, schoolCode, deptCode] = key.split('|');
    const year = parseInt(yearStr);
    p86NotP97ByYear[year] = (p86NotP97ByYear[year] || 0) + 1;
    p86NotP97BySchool[schoolCode] = (p86NotP97BySchool[schoolCode] || 0) + 1;
    p86NotP97Details.push({
      year,
      school_code: schoolCode,
      department_code: deptCode,
      p86_data: p86Lookup.get(key),
      reason: 'in_p86_not_p97',
    });
  }

  const p97NotP86ByYear: Record<number, number> = { 111: 0, 112: 0, 113: 0, 114: 0 };
  const p97NotP86Details: any[] = [];

  for (const key of inP97NotP86) {
    const [yearStr, schoolCode, deptCode] = key.split('|');
    const year = parseInt(yearStr);
    p97NotP86ByYear[year] = (p97NotP86ByYear[year] || 0) + 1;
    p97NotP86Details.push({
      year,
      school_code: schoolCode,
      department_code: deptCode,
      p97_data: p97Lookup.get(key),
      reason: 'in_p97_not_p86',
    });
  }

  // Analyze in-both records for field-level differences
  const fieldDiffDetails: any[] = [];
  for (const key of inBoth) {
    const p86Rec = p86Lookup.get(key);
    const p97Rec = p97Lookup.get(key);
    
    // Compare key fields
    const fieldsToCompare = ['quota', 'gender', 'name'];
    for (const field of fieldsToCompare) {
      const p86Val = p86Rec[field];
      const p97Val = p97Rec[field === 'name' ? 'dept_name' : field];
      if (p86Val !== p97Val) {
        fieldDiffDetails.push({
          key,
          field,
          p86_value: p86Val,
          p97_value: p97Val,
        });
      }
    }
  }

  const result = {
    generatedAt: new Date().toISOString(),
    version: 'p10-diff-analysis-v1',
    p86_total: p86Keys.size,
    p97_total: p97Keys.size,
    difference: p86Keys.size - p97Keys.size,
    in_both: inBoth.length,
    in_p86_not_p97: inP86NotP97.length,
    in_p97_not_p86: inP97NotP86.length,
    p86_not_p97_by_year: p86NotP97ByYear,
    p86_not_p97_by_school: p86NotP97BySchool,
    p97_not_p86_by_year: p97NotP86ByYear,
    p86_not_p97_details: p86NotP97Details,
    p97_not_p86_details: p97NotP86Details,
    field_diff_count: fieldDiffDetails.length,
    field_diff_details: fieldDiffDetails.slice(0, 50), // Limit to 50 for report
  };

  // Ensure output dirs exist
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  // Write results
  const outPath = path.join(OUT_DIR, `diff-analysis-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));

  console.log(`\nDiff analysis complete. Output: ${outPath}`);
  console.log(`P8.6 not in P9.7 by year:`, p86NotP97ByYear);
  console.log(`P9.7 not in P8.6 by year:`, p97NotP86ByYear);
  console.log(`Field-level differences: ${fieldDiffDetails.length}`);

  return result;
}

if (require.main === module) {
  runDiffAnalysis();
}
