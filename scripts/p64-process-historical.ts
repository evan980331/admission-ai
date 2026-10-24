/**
 * P6.4 Historical data acquisition & integration CLI (research_only, read-only).
 *
 * End-to-end pipeline:
 *   1. Source discovery (P6.3) — verify local files exist
 *   2. Source acquisition & parsing — parse locally-acquired raw files
 *   3. Department mapping — cross-year school/department mapping with evidence
 *   4. UTW-114 cross-check — third-party vs official comparison (if TSV available)
 *   5. Dry-run import report — what would be imported without writing to DB
 *
 * Outputs JSON and Markdown reports to data/research/p64/.
 *
 * Does NOT:
 *   - Access the network
 *   - Write to production database
 *   - Apply migrations
 *   - Promote third-party data to official
 *
 * Usage:
 *   npx tsx scripts/p64-process-historical.ts [--out data/research/p64] [--utw data/.../utw-114.tsv]
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildDiscoveredSourceRegistry,
  type DiscoveredSource,
} from "../src/data/historical/source-discovery";
import {
  acquireAllSources,
  SOURCE_ACQUISITION_VERSION,
  type ParsedSourceRecord,
  summarizeAcquisition,
} from "../src/data/historical/source-acquisition";
import {
  buildDepartmentMappings,
  type DepartmentMappingReport,
} from "../src/data/historical/department-mapping";
import {
  loadUtw114TsvFile,
  extractOfficialRecords,
  compareUtw114AgainstOfficial,
  type Utw114CrosscheckReport,
} from "../src/data/historical/utw114-crosscheck";
import {
  generateDryRunImportReport,
  type DryRunImportReport,
} from "../src/data/historical/dryrun-import";

const ROOT = process.cwd();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function writeJsonReport(
  outDir: string,
  prefix: string,
  data: unknown,
): string {
  fs.mkdirSync(outDir, { recursive: true });
  const runId = require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(data) + new Date().toISOString())
    .digest("hex")
    .slice(0, 12);
  const filePath = path.join(outDir, `${prefix}-${runId}.json`);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n");
  return filePath;
}

function writeMarkdownReport(
  outDir: string,
  prefix: string,
  lines: string[],
): string {
  fs.mkdirSync(outDir, { recursive: true });
  const runId = require("node:crypto")
    .createHash("sha256")
    .update(lines.join("\n") + new Date().toISOString())
    .digest("hex")
    .slice(0, 12);
  const filePath = path.join(outDir, `${prefix}-${runId}.md`);
  fs.writeFileSync(filePath, lines.join("\n") + "\n");
  return filePath;
}

async function main(): Promise<void> {
  const outDir = arg("--out") ?? path.join("data", "research", "p64");
  const utwPath = arg("--utw");

  console.log("P6.4 Historical data acquisition & integration CLI");
  console.log(`  Output directory: ${outDir}`);
  console.log(`  UTW-114 TSV: ${utwPath ?? "not provided (skipping cross-check)"}`);
  console.log("");

  // ── Step 1: Source discovery ──
  console.log("Step 1: Source discovery...");
  const discovery = buildDiscoveredSourceRegistry();
  console.log(`  Sources discovered: ${discovery.summary.totalSources}`);
  console.log(`  Locally acquired: ${discovery.summary.acquiredSources}`);
  console.log(`  Source exists only: ${discovery.summary.sourceExistsOnly}`);
  console.log(`  Import eligible: ${discovery.summary.importEligible}`);

  // ── Step 2: Source acquisition & parsing ──
  console.log("");
  console.log("Step 2: Source acquisition & parsing...");
  const allSources = Object.values(discovery.byYear).flat();
  const parsed = acquireAllSources(allSources);
  const acquisition = summarizeAcquisition(parsed);
  console.log(`  Sources parsed: ${acquisition.parsedCount}`);
  console.log(`  Unparseable: ${acquisition.unparseableCount}`);
  console.log(`  Damaged: ${acquisition.damagedCount}`);
  console.log(`  Total records: ${acquisition.totalRecords}`);
  console.log(`  Total errors: ${acquisition.totalErrors}`);
  console.log(`  Total warnings: ${acquisition.totalWarnings}`);
  console.log(`  SHA mismatches: ${acquisition.shaMismatchCount}`);
  console.log(`  Records by year: ${JSON.stringify(acquisition.recordsByYear)}`);
  console.log(`  Records by type: ${JSON.stringify(acquisition.recordsByType)}`);
  console.log(`  Records by tier: ${JSON.stringify(acquisition.recordsByTier)}`);

  // ── Step 3: Department mapping ──
  console.log("");
  console.log("Step 3: Cross-year department mapping...");
  const mappingReport = buildDepartmentMappings(parsed);
  console.log(`  Mapping proposals: ${mappingReport.summary.totalProposals}`);
  console.log(`  Confirmed: ${mappingReport.summary.confirmed}`);
  console.log(`  Probable: ${mappingReport.summary.probable}`);
  console.log(`  Code reuse suspected: ${mappingReport.summary.codeReuseSuspected}`);
  console.log(`  Unresolved: ${mappingReport.summary.unresolved}`);
  console.log(`  Needs human review: ${mappingReport.summary.needsHumanReview}`);
  console.log(`  Code reuse cases: ${mappingReport.codeReuseCases.length}`);

  // ── Step 4: UTW-114 cross-check ──
  console.log("");
  console.log("Step 4: UTW-114 cross-check...");
  let utwCrosscheck: Utw114CrosscheckReport | null = null;
  if (utwPath) {
    const utwRows = loadUtw114TsvFile(utwPath);
    console.log(`  UTW-114 rows loaded: ${utwRows.length}`);
    const officialRecords = extractOfficialRecords(parsed);
    console.log(`  Official source records (year 114): ${officialRecords.length}`);
    utwCrosscheck = compareUtw114AgainstOfficial(utwRows, officialRecords);
    console.log(`  Consistent: ${utwCrosscheck.byBucket.consistent}`);
    console.log(`  Inconsistent: ${utwCrosscheck.byBucket.inconsistent}`);
    console.log(`  Unmatched: ${utwCrosscheck.byBucket.unmatched}`);
    console.log(`  Insufficient evidence: ${utwCrosscheck.byBucket.insufficient_evidence}`);
  } else {
    console.log("  Skipped (no UTW-114 TSV path provided)");
  }

  // ── Step 5: Dry-run import report ──
  console.log("");
  console.log("Step 5: Dry-run import report...");
  const dryRun = generateDryRunImportReport(parsed, mappingReport.proposals);
  console.log(`  Total candidates: ${dryRun.totalCandidates}`);
  console.log(`  Eligible: ${dryRun.eligibleCount}`);
  console.log(`  Excluded: ${dryRun.excludedCount}`);
  console.log(`  By disposition: ${JSON.stringify(dryRun.byDisposition)}`);
  console.log(`  By year: ${JSON.stringify(dryRun.byYear)}`);
  console.log(`  By tier: ${JSON.stringify(dryRun.byTier)}`);

  // ── Write reports ──
  console.log("");
  console.log("Writing reports...");

  const discoveryJson = writeJsonReport(outDir, "p64-source-discovery", discovery);
  const acquisitionJson = writeJsonReport(outDir, "p64-acquisition", {
    generatedAt: new Date().toISOString(),
    acquisitionVersion: "source-acquisition-v0.1.0",
    summary: acquisition,
    sources: parsed.map((p) => ({
      sourceId: p.sourceId,
      sourceName: p.sourceName,
      academicYear: p.academicYear,
      tier: p.tier,
      parseStatus: p.parseStatus,
      recordCount: p.recordCount,
      errors: p.errors.length,
      warnings: p.warnings.length,
      sha256: p.sha256,
      bytes: p.bytes,
      parserVersion: p.parserVersion,
    })),
  });
  const mappingJson = writeJsonReport(outDir, "p64-department-mapping", mappingReport);
  const dryrunJson = writeJsonReport(outDir, "p64-dryrun-import", dryRun);

  let utwJson: string | null = null;
  if (utwCrosscheck) {
    utwJson = writeJsonReport(outDir, "p64-utw114-crosscheck", utwCrosscheck);
  }

  // Markdown reports
  const discoveryMd = writeMarkdownReport(outDir, "p64-source-discovery", [
    "# P6.4 Source Discovery Report",
    "",
    `Generated: ${discovery.generatedAt}`,
    `Version: ${discovery.discoveryVersion}`,
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Total sources | ${discovery.summary.totalSources} |`,
    `| Official sources | ${discovery.summary.officialSources} |`,
    `| Third-party sources | ${discovery.summary.thirdPartySources} |`,
    `| University sources | ${discovery.summary.universitySources} |`,
    `| Locally acquired | ${discovery.summary.acquiredSources} |`,
    `| Source exists only | ${discovery.summary.sourceExistsOnly} |`,
    `| Import eligible | ${discovery.summary.importEligible} |`,
    "",
    "## By Year",
    "",
    "| Year | Sources | Acquired | Exists Only |",
    "|------|---------|----------|-------------|",
    ...[111, 112, 113, 114].map((y) => {
      const entries = discovery.byYear[y] ?? [];
      const acquired = entries.filter((e) => e.localFileFound).length;
      return `| ${y} | ${entries.length} | ${acquired} | ${entries.length - acquired} |`;
    }),
    "",
    "## Recommendations",
    "",
    ...discovery.recommendations.map((r) => `- ${r}`),
    "",
    "## Policy",
    "",
    "- Third-party sources never auto-promote to official.",
    "- All sources remain research_only.",
    "- No production schema changes or data writes.",
  ]);

  const acquisitionMd = writeMarkdownReport(outDir, "p64-acquisition", [
    "# P6.4 Source Acquisition & Parsing Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    `Version: ${SOURCE_ACQUISITION_VERSION}`,
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Sources processed | ${acquisition.totalSources} |`,
    `| Parsed successfully | ${acquisition.parsedCount} |`,
    `| Unparseable | ${acquisition.unparseableCount} |`,
    `| Damaged | ${acquisition.damagedCount} |`,
    `| Total records | ${acquisition.totalRecords} |`,
    `| Total errors | ${acquisition.totalErrors} |`,
    `| Total warnings | ${acquisition.totalWarnings} |`,
    `| SHA mismatches | ${acquisition.shaMismatchCount} |`,
    "",
    "## Records by Year",
    "",
    ...Object.entries(acquisition.recordsByYear).map(
      ([y, c]) => `| ${y} | ${c} |`,
    ),
    "",
    "## Records by Type",
    "",
    ...Object.entries(acquisition.recordsByType).map(
      ([t, c]) => `| ${t} | ${c} |`,
    ),
    "",
    "## Records by Tier",
    "",
    ...Object.entries(acquisition.recordsByTier).map(
      ([t, c]) => `| ${t} | ${c} |`,
    ),
    "",
    "## Source Details",
    "",
    "| Source ID | Year | Tier | Status | Records | Errors | SHA-256 |",
    "|-----------|------|------|--------|---------|--------|---------|",
    ...parsed.map(
      (p) =>
        `| ${p.sourceId} | ${p.academicYear} | ${p.tier} | ${p.parseStatus} | ${p.recordCount} | ${p.errors.length} | ${p.sha256 ?? "null"} |`,
    ),
    "",
    "## Policy",
    "",
    "- No production database writes.",
    "- All sources remain research_only.",
    "- SHA-256 verified against source files.",
  ]);

  const mappingMd = writeMarkdownReport(outDir, "p64-department-mapping", [
    "# P6.4 Cross-Year Department Mapping Report",
    "",
    `Generated: ${mappingReport.generatedAt}`,
    `Version: ${mappingReport.mappingVersion}`,
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Total proposals | ${mappingReport.summary.totalProposals} |`,
    `| Confirmed | ${mappingReport.summary.confirmed} |`,
    `| Probable | ${mappingReport.summary.probable} |`,
    `| Code reuse suspected | ${mappingReport.summary.codeReuseSuspected} |`,
    `| Unresolved | ${mappingReport.summary.unresolved} |`,
    `| Needs human review | ${mappingReport.summary.needsHumanReview} |`,
    `| Schools covered | ${mappingReport.summary.schoolsCovered} |`,
    "",
    "## Code Reuse Cases",
    "",
    mappingReport.codeReuseCases.length > 0
      ? "| School | Department Code | Years | Departments |"
      : "(no code reuse cases detected)",
    ...(mappingReport.codeReuseCases.length > 0
      ? mappingReport.codeReuseCases.map((c) => {
          const depts = c.departments
            .map((d) => `${d.year}: ${d.departmentName ?? "null"}`)
            .join("; ");
          return `| ${c.schoolCode} | ${c.departmentCode} | ${c.years.join(", ")} | ${depts} |`;
        })
      : []),
    "",
    "## Policy",
    "",
    "- Same 6-digit code with different department names = code_reuse_suspected.",
    "- Name + quota agreement across years = confirmed mapping.",
    "- No production schema changes.",
  ]);

  const dryrunMd = writeMarkdownReport(outDir, "p64-dryrun-import", [
    "# P6.4 Dry-Run Import Report",
    "",
    `Generated: ${dryRun.generatedAt}`,
    `Version: ${dryRun.importVersion}`,
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Total candidates | ${dryRun.totalCandidates} |`,
    `| Eligible | ${dryRun.eligibleCount} |`,
    `| Excluded | ${dryRun.excludedCount} |`,
    "",
    "## By Disposition",
    "",
    ...Object.entries(dryRun.byDisposition).map(
      ([d, c]) => `| ${d} | ${c} |`,
    ),
    "",
    "## By Year",
    "",
    ...Object.entries(dryRun.byYear).map(
      ([y, v]) => `| ${y} | Eligible: ${v.eligible} | Excluded: ${v.excluded} |`,
    ),
    "",
    "## By Tier",
    "",
    ...Object.entries(dryRun.byTier).map(
      ([t, v]) => `| ${t} | Eligible: ${v.eligible} | Excluded: ${v.excluded} |`,
    ),
    "",
    "## Recommendations",
    "",
    ...dryRun.recommendations.map((r) => `- ${r}`),
    "",
    "## Policy",
    "",
    "- No production database writes (dry-run only).",
    "- Third-party sources never auto-promote to official.",
    "- Evidence-verified sources and confirmed mappings required for import.",
  ]);

  console.log("");
  console.log("Reports written:");
  console.log(`  ${discoveryJson}`);
  console.log(`  ${discoveryMd}`);
  console.log(`  ${acquisitionJson}`);
  console.log(`  ${acquisitionMd}`);
  console.log(`  ${mappingJson}`);
  console.log(`  ${mappingMd}`);
  console.log(`  ${dryrunJson}`);
  console.log(`  ${dryrunMd}`);
  if (utwJson) console.log(`  ${utwJson}`);

  console.log("");
  console.log("P6.4 complete. No production data modified.");
}

main().catch((e: unknown) => {
  console.error("P6.4 failed:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
