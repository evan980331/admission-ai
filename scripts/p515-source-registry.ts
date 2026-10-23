/**
 * P5.15 Source registry report (read-only).
 * Builds the historical source registry (111-114) and reports
 * import eligibility per year.
 *
 * Usage: npx tsx scripts/p515-source-registry.ts
 *
 * Output: data/research/p5r/p515-source-registry.json
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildHistoricalSourceRegistry, checkYearImportEligibility } from "../src/data/evidence/historical-source-registry";

const ROOT = process.cwd();
const OUT_PATH = join(ROOT, "data", "research", "p5r", "p515-source-registry.json");

function main(): void {
  const registry = buildHistoricalSourceRegistry();
  const yearChecks: Record<number, { eligible: boolean; blockers: string[] }> = {};
  for (const year of [111, 112, 113, 114]) {
    yearChecks[year] = checkYearImportEligibility(year, registry);
  }

  const out = {
    generatedAt: new Date().toISOString(),
    registryVersion: registry.registryVersion,
    summary: registry.summary,
    byYear: Object.fromEntries(
      Object.entries(registry.byYear).map(([y, entries]) => [y, entries.map((e) => ({
        sourceId: e.sourceId,
        sourceName: e.sourceName,
        tier: e.tier,
        status: e.status,
        verificationLevel: e.verificationLevel,
        importApproved: e.importApproved,
        importBlockedReason: e.importBlockedReason,
        coverageNote: e.coverageNote,
        gaps: e.gaps,
      }))])
    ),
    yearImportEligibility: yearChecks,
    recommendations: registry.recommendations,
    note: "Third-party sources never auto-promote to official. No formal import eligible for any historical year.",
  };

  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify({
    totalSources: out.summary.totalSources,
    importEligible: out.summary.importEligible,
    yearsWithData: out.summary.yearsWithData,
    yearsMissing: out.summary.yearsMissing,
    yearImportEligibility: yearChecks,
    outPath: OUT_PATH,
  }, null, 2));
}

main();