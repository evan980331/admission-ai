/**
 * P11.0 — parse the four NCHU official XLSX workbooks (111–114) into a
 * provenance-complete JSON artifact. Read-only: no DB access.
 *
 * Usage: npm run p11:nchu-parse
 */

import fs from "node:fs";
import path from "node:path";
import {
  checkNchuConsistency,
  parseNchuWorkbook,
  type NchuYearParse,
} from "../../src/data/historical/nchu-official";

const RAW_DIR = path.join(process.cwd(), "data/raw/university/nchu");
const OUT_DIR = path.join(process.cwd(), "data/research/p10-official");
const YEARS = [111, 112, 113, 114] as const;

interface Meta {
  document_title: string;
  source_url: string;
  retrieved_at: string;
  sha256: string;
}

function loadMeta(year: number): Meta {
  const file = path.join(RAW_DIR, `S4-B${year}_selection_stats.xlsx.meta.json`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as Meta;
}

function main(): void {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const summary: Record<string, unknown>[] = [];
  let failed = false;

  for (const year of YEARS) {
    const filePath = path.join(RAW_DIR, `S4-B${year}_selection_stats.xlsx`);
    const meta = loadMeta(year);
    const parsed: NchuYearParse = parseNchuWorkbook({
      academicYear: year,
      filePath,
      documentTitle: meta.document_title,
      sourceUrl: meta.source_url,
      retrievedAt: meta.retrieved_at,
    });

    const issues = checkNchuConsistency(parsed);
    const missingCode = parsed.records.filter((r) => !r.departmentCode);
    const duplicateCode = new Map<string, number>();
    for (const r of parsed.records) {
      if (!r.departmentCode) continue;
      duplicateCode.set(r.departmentCode, (duplicateCode.get(r.departmentCode) ?? 0) + 1);
    }
    const dups = [...duplicateCode.entries()].filter(([, n]) => n > 1);

    console.log(`\n=== ${year} (${path.basename(filePath)}) ===`);
    console.log(`  sheets: ${parsed.sheets.join(" / ")}`);
    console.log(`  sha256: ${parsed.sha256}`);
    console.log(`  records: ${parsed.records.length}`);
    console.log(`  codes: 6-digit=${parsed.records.filter((r) => r.departmentCode).length}, missing=${missingCode.length}`);
    console.log(`  duplicate codes: ${dups.length}`);
    console.log(`  quota rows: ${parsed.records.filter((r) => r.quota != null).length}`);
    console.log(`  screening-standard rows: ${parsed.records.filter((r) => Object.keys(r.checkStandards).length > 0).length}`);
    console.log(`  outcome rows: ${parsed.records.filter((r) => r.regularAdmitted != null).length}`);
    console.log(`  cross-sheet issues: ${issues.length}`);
    for (const i of issues) console.log(`    ! ${i.departmentCode ?? "?"} ${i.field}: ${i.detail}`);
    console.log(`  unjoined names: ${parsed.unjoined.length}`);
    for (const u of parsed.unjoined.slice(0, 10)) console.log(`    ? ${u.sheet}: ${u.name}`);
    for (const w of parsed.warnings) console.log(`  warn: ${w}`);

    if (meta.sha256 !== parsed.sha256) {
      console.log(`  FAIL sha256 mismatch: meta=${meta.sha256}`);
      failed = true;
    }
    if (missingCode.length > 0 || dups.length > 0 || issues.length > 0) {
      failed = true;
    }

    fs.writeFileSync(
      path.join(OUT_DIR, `nchu-${year}.json`),
      JSON.stringify(parsed, null, 2) + "\n",
    );
    summary.push({
      year,
      sha256: parsed.sha256,
      sheets: parsed.sheets,
      records: parsed.records.length,
      withCode: parsed.records.filter((r) => r.departmentCode).length,
      withQuota: parsed.records.filter((r) => r.quota != null).length,
      withStandards: parsed.records.filter((r) => Object.keys(r.checkStandards).length > 0).length,
      withOutcome: parsed.records.filter((r) => r.regularAdmitted != null).length,
      issues: issues.length,
      unjoined: parsed.unjoined.length,
    });
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "nchu-summary.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), years: summary }, null, 2) + "\n",
  );

  console.log(`\nartifacts: ${path.relative(process.cwd(), OUT_DIR)}`);
  if (failed) {
    console.error("\nP11.0 NCHU parse FAILED (see issues above)");
    process.exit(1);
  }
  console.log("P11.0 NCHU parse OK");
}

main();
