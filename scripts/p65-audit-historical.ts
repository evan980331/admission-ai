/**
 * P6.5 Historical data credibility audit & standard dataset CLI (research_only, read-only).
 *
 * End-to-end pipeline:
 *   1. Load P6.4 discovery + acquisition reports
 *   2. Audit historical data (deduplication, quality, statistical unit, eligibility)
 *   3. Verify SHA-256 integrity (raw vs processed artifact distinction)
 *   4. Audit cross-year department mappings (evidence strength, code reuse)
 *   5. Build standard dataset with research qualifications
 *   6. Produce JSON + Markdown reports
 *
 * Does NOT:
 *   - Access the network
 *   - Write to production database
 *   - Apply migrations
 *   - Promote third-party data to official
 *   - Train or claim model accuracy
 *
 * Usage:
 *   npx tsx scripts/p65-audit-historical.ts [--out data/research/p65]
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildDiscoveredSourceRegistry,
  type DiscoveredSource,
} from "../src/data/historical/source-discovery";
import {
  acquireAllSources,
  type ParsedSourceRecord,
  summarizeAcquisition,
} from "../src/data/historical/source-acquisition";
import {
  auditHistoricalData,
  type DataAuditReport,
} from "../src/data/historical/data-audit";
import {
  verifySourceHashes,
  type ShaVerificationReport,
} from "../src/data/historical/sha-verification";
import {
  buildDepartmentMappings,
  type DepartmentMappingReport,
} from "../src/data/historical/department-mapping";
import {
  auditDepartmentMappings,
  type MappingAuditReport,
} from "../src/data/historical/mapping-audit";
import {
  buildStandardDataset,
  type StandardDataset,
} from "../src/data/historical/standard-dataset";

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
  const outDir = arg("--out") ?? path.join("data", "research", "p65");

  console.log("P6.5 Historical data credibility audit & standard dataset CLI");
  console.log(`  Output directory: ${outDir}`);
  console.log("");

  // ── Step 1: Source discovery ──
  console.log("Step 1: Source discovery...");
  const discovery = buildDiscoveredSourceRegistry();
  console.log(`  Sources: ${discovery.summary.totalSources} (acquired: ${discovery.summary.acquiredSources})`);

  // ── Step 2: Source acquisition ──
  console.log("");
  console.log("Step 2: Source acquisition & parsing...");
  const allSources = Object.values(discovery.byYear).flat();
  const parsed = acquireAllSources(allSources);
  const acquisition = summarizeAcquisition(parsed);
  console.log(`  Parsed: ${acquisition.parsedCount}, Unparseable: ${acquisition.unparseableCount}, Damaged: ${acquisition.damagedCount}`);
  console.log(`  Total records: ${acquisition.totalRecords}`);

  // ── Step 3: Data audit ──
  console.log("");
  console.log("Step 3: Historical data audit...");
  const dataAudit = auditHistoricalData(parsed);
  console.log(`  Unique records: ${dataAudit.uniqueRecords} (duplicates removed: ${dataAudit.duplicateRecords})`);
  console.log(`  Quality: high=${dataAudit.recordsByQuality.high}, medium=${dataAudit.recordsByQuality.medium}, low=${dataAudit.recordsByQuality.low}, excluded=${dataAudit.recordsByQuality.excluded}`);
  console.log(`  Statistical units: school=${dataAudit.recordsByUnit.school}, department=${dataAudit.recordsByUnit.department}, program=${dataAudit.recordsByUnit.program}, unknown=${dataAudit.recordsByUnit.unknown}`);
  console.log(`  Eligibility: descriptive=${dataAudit.eligibility.descriptive}, trend=${dataAudit.eligibility.trend}, model_feature=${dataAudit.eligibility.model_feature}, model_training=${dataAudit.eligibility.model_training}`);

  // ── Step 4: SHA verification ──
  console.log("");
  console.log("Step 4: SHA-256 verification...");
  const shaReport = verifySourceHashes(allSources, parsed);
  console.log(`  Verified: ${shaReport.verified}, Expected mismatch: ${shaReport.mismatchExpected}, Unexpected mismatch: ${shaReport.mismatchUnexpected}, Unverifiable: ${shaReport.unverifiable}, Missing: ${shaReport.missing}`);

  // ── Step 5: Department mapping ──
  console.log("");
  console.log("Step 5: Cross-year department mapping...");
  const mappingReport = buildDepartmentMappings(parsed);
  console.log(`  Proposals: ${mappingReport.summary.totalProposals} (confirmed: ${mappingReport.summary.confirmed}, code_reuse: ${mappingReport.summary.codeReuseSuspected}, unresolved: ${mappingReport.summary.unresolved})`);

  // ── Step 6: Mapping audit ──
  console.log("");
  console.log("Step 6: Mapping evidence audit...");
  const mappingAudit = auditDepartmentMappings(mappingReport.proposals);
  console.log(`  Research-usable: ${mappingAudit.summary.researchUsable}, Needs human review: ${mappingAudit.summary.needsHumanReview}`);

  // ── Step 7: Standard dataset ──
  console.log("");
  console.log("Step 7: Standard dataset build...");
  const standardDataset = buildStandardDataset(dataAudit.records, mappingAudit.auditedMappings);
  console.log(`  Total: ${standardDataset.summary.totalRecords}, Model training: ${standardDataset.summary.modelTrainingRecords}, Model feature: ${standardDataset.summary.modelFeatureRecords}, Trend: ${standardDataset.summary.trendRecords}, Descriptive: ${standardDataset.summary.descriptiveRecords}, Excluded: ${standardDataset.summary.excludedRecords}`);

  // ── Write reports ──
  console.log("");
  console.log("Writing reports...");

  const discoveryJson = writeJsonReport(outDir, "p65-source-discovery", discovery);
  const acquisitionJson = writeJsonReport(outDir, "p65-acquisition", {
    generatedAt: new Date().toISOString(),
    acquisitionVersion: "source-acquisition-v0.1.0",
    summary: acquisition,
  });
  const auditJson = writeJsonReport(outDir, "p65-data-audit", dataAudit);
  const shaJson = writeJsonReport(outDir, "p65-sha-verification", shaReport);
  const mappingJson = writeJsonReport(outDir, "p65-department-mapping", mappingReport);
  const mappingAuditJson = writeJsonReport(outDir, "p65-mapping-audit", mappingAudit);
  const datasetJson = writeJsonReport(outDir, "p65-standard-dataset", standardDataset);

  // Markdown reports
  const auditMd = writeMarkdownReport(outDir, "p65-data-audit", [
    "# P6.5 Historical Data Credibility Audit Report",
    "",
    `Generated: ${dataAudit.generatedAt}`,
    `Version: ${dataAudit.auditVersion}`,
    "",
    "## Executive Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Total records (before dedup) | ${dataAudit.totalRecords} |`,
    `| Unique records | ${dataAudit.uniqueRecords} |`,
    `| Duplicate records removed | ${dataAudit.duplicateRecords} |`,
    `| High quality | ${dataAudit.recordsByQuality.high} |`,
    `| Medium quality | ${dataAudit.recordsByQuality.medium} |`,
    `| Low quality | ${dataAudit.recordsByQuality.low} |`,
    `| Excluded | ${dataAudit.recordsByQuality.excluded} |`,
    "",
    "## Records by Statistical Unit",
    "",
    "| Unit | Count |",
    "|------|-------|",
    `| School-level | ${dataAudit.recordsByUnit.school} |`,
    `| Department-level | ${dataAudit.recordsByUnit.department} |`,
    `| Program-level | ${dataAudit.recordsByUnit.program} |`,
    `| Unknown | ${dataAudit.recordsByUnit.unknown} |`,
    "",
    "## Records by Year",
    "",
    ...Object.entries(dataAudit.recordsByYear).map(([y, c]) => `| ${y} | ${c} |`),
    "",
    "## Records by Data Type",
    "",
    ...Object.entries(dataAudit.recordsByType).map(([t, c]) => `| ${t} | ${c} |`),
    "",
    "## Records by Source Tier",
    "",
    ...Object.entries(dataAudit.recordsByTier).map(([t, c]) => `| ${t} | ${c} |`),
    "",
    "## Research Eligibility",
    "",
    "| Use Case | Eligible Records |",
    "|----------|------------------|",
    `| Descriptive statistics | ${dataAudit.eligibility.descriptive} |`,
    `| Historical trend | ${dataAudit.eligibility.trend} |`,
    `| Rule reconstruction | ${dataAudit.eligibility.rule_reconstruction} |`,
    `| Model feature | ${dataAudit.eligibility.model_feature} |`,
    `| Model training | ${dataAudit.eligibility.model_training} |`,
    "",
    "## Field Issues",
    "",
    ...Object.entries(dataAudit.fieldIssues).map(([f, c]) => `| ${f} | ${c} |`),
    "",
    "## SHA-256 Verification",
    "",
    "| Status | Count |",
    "|--------|-------|",
    `| Verified | ${shaReport.verified} |`,
    `| Expected mismatch (raw vs processed) | ${shaReport.mismatchExpected} |`,
    `| Unexpected mismatch | ${shaReport.mismatchUnexpected} |`,
    `| Unverifiable | ${shaReport.unverifiable} |`,
    `| Missing | ${shaReport.missing} |`,
    "",
    "## Cross-Year Mapping Audit",
    "",
    "| Classification | Count |",
    "|--------------|-------|",
    `| Confirmed (strong) | ${mappingAudit.summary.confirmed_strong} |`,
    `| Confirmed (moderate) | ${mappingAudit.summary.confirmed_moderate} |`,
    `| Candidate (strong) | ${mappingAudit.summary.candidate_strong} |`,
    `| Candidate (moderate) | ${mappingAudit.summary.candidate_moderate} |`,
    `| Candidate (weak) | ${mappingAudit.summary.candidate_weak} |`,
    `| Code reuse (confirmed) | ${mappingAudit.summary.code_reuse_confirmed} |`,
    `| Code reuse (candidate) | ${mappingAudit.summary.code_reuse_candidate} |`,
    `| Unresolved | ${mappingAudit.summary.unresolved} |`,
    `| Research usable | ${mappingAudit.summary.researchUsable} |`,
    "",
    "## Standard Dataset",
    "",
    "| Qualification | Count |",
    "|---------------|-------|",
    `| Model training | ${standardDataset.summary.modelTrainingRecords} |`,
    `| Model feature | ${standardDataset.summary.modelFeatureRecords} |`,
    `| Trend analysis | ${standardDataset.summary.trendRecords} |`,
    `| Descriptive | ${standardDataset.summary.descriptiveRecords} |`,
    `| Excluded | ${standardDataset.summary.excludedRecords} |`,
    "",
    "## Recommendations",
    "",
    ...dataAudit.recommendations.map((r) => `- ${r}`),
    ...shaReport.recommendations.map((r) => `- ${r}`),
    ...mappingAudit.recommendations.map((r) => `- ${r}`),
    ...standardDataset.recommendations.map((r) => `- ${r}`),
    "",
    "## Policy",
    "",
    "- No production database writes (read-only).",
    "- Third-party and university sources remain research_only.",
    "- School-level records must not be aggregated with department-level records.",
    "- Model training requires official-tier evidence_verified sources; currently 0 records qualify.",
    "- SHA mismatch between raw file and processed artifact is expected; not evidence of corruption.",
  ]);

  const datasetMd = writeMarkdownReport(outDir, "p65-standard-dataset", [
    "# P6.5 Standard Historical Dataset Report",
    "",
    `Generated: ${standardDataset.generatedAt}`,
    `Version: ${standardDataset.datasetVersion}`,
    "",
    "## Dataset Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Total records | ${standardDataset.summary.totalRecords} |`,
    `| Model training eligible | ${standardDataset.summary.modelTrainingRecords} |`,
    `| Model feature eligible | ${standardDataset.summary.modelFeatureRecords} |`,
    `| Trend analysis eligible | ${standardDataset.summary.trendRecords} |`,
    `| Descriptive eligible | ${standardDataset.summary.descriptiveRecords} |`,
    `| Excluded | ${standardDataset.summary.excludedRecords} |`,
    "",
    "## Records by Statistical Unit",
    "",
    "| Unit | Count |",
    "|------|-------|",
    `| School-level | ${standardDataset.summary.recordsByUnit.school} |`,
    `| Department-level | ${standardDataset.summary.recordsByUnit.department} |`,
    `| Program-level | ${standardDataset.summary.recordsByUnit.program} |`,
    `| Unknown | ${standardDataset.summary.recordsByUnit.unknown} |`,
    "",
    "## Records by Qualification",
    "",
    "| Qualification | Count |",
    "|---------------|-------|",
    `| Model training | ${standardDataset.summary.recordsByQualification.model_training} |`,
    `| Model feature | ${standardDataset.summary.recordsByQualification.model_feature} |`,
    `| Trend | ${standardDataset.summary.recordsByQualification.trend} |`,
    `| Rule reconstruction | ${standardDataset.summary.recordsByQualification.rule_reconstruction} |`,
    `| Descriptive | ${standardDataset.summary.recordsByQualification.descriptive} |`,
    `| Excluded | ${standardDataset.summary.recordsByQualification.excluded} |`,
    "",
    "## Excluded Reasons",
    "",
    ...Object.entries(standardDataset.excludedReasons).map(([r, c]) => `| ${r} | ${c} |`),
    "",
    "## Recommendations",
    "",
    ...standardDataset.recommendations.map((r) => `- ${r}`),
    "",
    "## Policy",
    "",
    "- 0 records qualify for model training due to lack of official-tier verified sources.",
    "- University-tier records can serve as model features but not labels.",
    "- Third-party sources never auto-promote to official.",
    "- No production schema changes or data writes.",
  ]);

  console.log("");
  console.log("Reports written:");
  console.log(`  ${discoveryJson}`);
  console.log(`  ${acquisitionJson}`);
  console.log(`  ${auditJson}`);
  console.log(`  ${auditMd}`);
  console.log(`  ${shaJson}`);
  console.log(`  ${mappingJson}`);
  console.log(`  ${mappingAuditJson}`);
  console.log(`  ${datasetJson}`);
  console.log(`  ${datasetMd}`);

  console.log("");
  console.log("P6.5 complete. No production data modified.");
}

main().catch((e: unknown) => {
  console.error("P6.5 failed:", e instanceof Error ? e.message : String(e));
  process.exit(1);
});
