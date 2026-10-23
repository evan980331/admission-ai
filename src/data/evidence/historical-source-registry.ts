/**
 * P5.15 Historical source registry (111–114).
 *
 * Registers every known source for historical years with tier, status,
 * verification level, and import eligibility. Third-party sources never
 * auto-promote to official.
 */

import type { SourceRecord, SourceTier, SourceStatus, VerificationLevel } from "./source-registry";

export interface HistoricalSourceEntry extends SourceRecord {
  /** Year-specific coverage notes. */
  coverageNote: string | null;
  /** Whether two-stage items are present in this source. */
  hasTwoStageItems: boolean;
  /** Whether item names are present. */
  hasItemNames: boolean;
  /** Whether weights/ratios are present. */
  hasWeights: boolean;
  /** Cross-year mapping confidence. */
  crossYearMappingConfidence: "none" | "low" | "medium" | "high";
  /** Known gaps/limitations. */
  gaps: string[];
}

export interface HistoricalSourceReport {
  generatedAt: string;
  registryVersion: string;
  byYear: Record<number, HistoricalSourceEntry[]>;
  summary: {
    totalSources: number;
    officialSources: number;
    thirdPartySources: number;
    unverifiedSources: number;
    importEligible: number;
    yearsWithData: number[];
    yearsMissing: number[];
  };
  recommendations: string[];
}

export const HISTORICAL_SOURCE_REGISTRY_VERSION = "historical-source-registry-v0.1.0";

/**
 * Build the historical source registry from known acquired sources.
 * Reads existing p5r/acquired manifests where available.
 */
export function buildHistoricalSourceRegistry(): HistoricalSourceReport {
  const now = new Date().toISOString();
  const entries: HistoricalSourceEntry[] = [];

  // 114: UTW-114 TSV (acquired, third-party)
  entries.push({
    sourceId: "university-tw-114-results",
    sourceName: "university-tw-114-results.tsv (FingerTips mirror)",
    tier: "third_party",
    sourceUrl: "https://gsat.fingertipsuniverse.com/data/university-tw-114-results.tsv",
    academicYear: 114,
    contentHash: "cc54d3925b1f4f44e2cbd1d71120d9d20a49c5234c72e0480d4445111d904e0b",
    bytes: 416361,
    acquiredAt: "2026-10-15T16:22:24.341Z",
    parserVersion: "tsv-acquire-v0.1.0",
    status: "content_parsed",
    verificationLevel: "structural",
    importApproved: false,
    importBlockedReason: "third_party_source_not_official; no official cross-check",
    researchOnly: true,
    notes: "2674 rows, 2673 unique deps. Structure validated. Content not officially verified.",
    coverageNote: "64 standard schools + 59 j-codes (excluded). filter_excess positional agreement 42/42 on 008.",
    hasTwoStageItems: false,
    hasItemNames: false,
    hasWeights: true,
    crossYearMappingConfidence: "medium",
    gaps: ["no official cross-verification", "j-code semantics unknown", "181 empty enrollment_114"],
  });

  // 111-113: asserted-only FingerTips mirrors (not downloaded)
  for (const year of [111, 112, 113]) {
    entries.push({
      sourceId: `cac-${year}-sieve-results`,
      sourceName: `cac-${year}-sieve-results.tsv (FingerTips mirror, asserted)`,
      tier: "third_party",
      sourceUrl: null,
      academicYear: year,
      contentHash: null,
      bytes: null,
      acquiredAt: null,
      parserVersion: null,
      status: "source_exists",
      verificationLevel: "none",
      importApproved: false,
      importBlockedReason: "not_downloaded; hash_unverified; third_party",
      researchOnly: true,
      notes: "Asserted existence only. Not downloaded. Not byte-verified.",
      coverageNote: "Asserted row counts not verified locally.",
      hasTwoStageItems: null as unknown as boolean,
      hasItemNames: null as unknown as boolean,
      hasWeights: null as unknown as boolean,
      crossYearMappingConfidence: "none",
      gaps: ["file not acquired", "hash not verified", "content not parsed"],
    });
  }

  // 114: CAC official pages (unacquired, fail-closed)
  entries.push({
    sourceId: "cac-114-official-pages",
    sourceName: "CAC apply_his_report/114 official pages",
    tier: "official",
    sourceUrl: null,
    academicYear: 114,
    contentHash: null,
    bytes: null,
    acquiredAt: null,
    parserVersion: null,
    status: "source_exists",
    verificationLevel: "none",
    importApproved: false,
    importBlockedReason: "robots Disallow:/; fail-closed; not acquired",
    researchOnly: true,
    notes: "Official source exists but cannot be automatically acquired per project policy.",
    coverageNote: "CAC historical report pages for 114 year.",
    hasTwoStageItems: null as unknown as boolean,
    hasItemNames: null as unknown as boolean,
    hasWeights: null as unknown as boolean,
    crossYearMappingConfidence: "none",
    gaps: ["not acquired due to robots policy", "manual open required"],
  });

  // Group by year
  const byYear: Record<number, HistoricalSourceEntry[]> = { 111: [], 112: [], 113: [], 114: [] };
  for (const e of entries) {
    if (byYear[e.academicYear]) byYear[e.academicYear]!.push(e);
  }

  const yearsWithData = Object.entries(byYear)
    .filter(([, v]) => v.length > 0)
    .map(([k]) => Number(k));
  const yearsMissing = [111, 112, 113, 114].filter((y) => !yearsWithData.includes(y));

  const importEligible = entries.filter((e) => {
    if (e.tier !== "official" && e.tier !== "official_mirror") return false;
    if (e.status !== "rows_mapped" && e.status !== "evidence_verified") return false;
    return !e.importBlockedReason;
  }).length;

  const recommendations: string[] = [];
  for (const year of [111, 112, 113]) {
    recommendations.push(
      `Year ${year}: acquire CAC official pages manually (fail-closed), then parse and cross-check before any import consideration.`,
    );
  }
  recommendations.push(
    "Year 114 UTW-114: structural validation complete; content remains third-party. Do not import to formal tables without official cross-verification.",
  );

  return {
    generatedAt: now,
    registryVersion: HISTORICAL_SOURCE_REGISTRY_VERSION,
    byYear,
    summary: {
      totalSources: entries.length,
      officialSources: entries.filter((e) => e.tier === "official").length,
      thirdPartySources: entries.filter((e) => e.tier === "third_party").length,
      unverifiedSources: entries.filter((e) => e.tier === "unverified").length,
      importEligible,
      yearsWithData,
      yearsMissing,
    },
    recommendations,
  };
}

/**
 * Check import eligibility for a historical year. Returns detailed reasons.
 */
export function checkYearImportEligibility(year: number, registry: HistoricalSourceReport): {
  eligible: boolean;
  sources: HistoricalSourceEntry[];
  blockers: string[];
} {
  const sources = registry.byYear[year] ?? [];
  const blockers: string[] = [];
  let eligible = true;
  for (const s of sources) {
    if (s.tier !== "official" && s.tier !== "official_mirror") {
      blockers.push(`${s.sourceId}: tier=${s.tier} (not official)`);
      eligible = false;
    }
    if (s.importBlockedReason) {
      blockers.push(`${s.sourceId}: ${s.importBlockedReason}`);
      eligible = false;
    }
    if (s.status !== "rows_mapped" && s.status !== "evidence_verified") {
      blockers.push(`${s.sourceId}: status=${s.status} (not mapped/verified)`);
      eligible = false;
    }
  }
  return { eligible, sources, blockers };
}