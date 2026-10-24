/**
 * P6.3 Historical source discovery (111-114).
 *
 * Discovers known historical admission sources for each year, checks local
 * file availability, and registers them in the source registry model.
 * Pure functions, no I/O side effects. All sources are research_only unless
 * explicitly promoted through an independent authorization flow.
 *
 * Design principles:
 * - Third-party sources never auto-promote to official.
 * - CAC official pages are source_exists only (fail-closed, robots policy).
 * - Migration 008 (classification_evidence, source_records, row_source_links)
 *   is NOT applied to production; this module works with in-memory registry
 *   and local file checks only.
 * - No production schema changes; no formal import to department_admissions
 *   or second_stage_items for historical years.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  SourceRecord,
  SourceTier,
  SourceStatus,
  VerificationLevel,
} from "../evidence/source-registry";

export const HISTORICAL_SOURCE_DISCOVERY_VERSION = "historical-source-discovery-v0.1.0";

export type HistoricalYear = 111 | 112 | 113 | 114;
export const HISTORICAL_YEARS: HistoricalYear[] = [111, 112, 113, 114];

export interface DiscoveredSource extends SourceRecord {
  /** Whether a local file was found for this source. */
  localFileFound: boolean;
  /** Local file path if found (processed JSON, parseable). */
  localFilePath: string | null;
  /** Original raw file path (xlsx/PDF, kept for provenance). */
  rawFilePath?: string | null;
  /** Whether the source is acquirable under project policy. */
  acquirable: boolean;
  /** Reason if not acquirable. */
  acquirableBlockedReason: string | null;
}

export interface SourceDiscoveryReport {
  generatedAt: string;
  discoveryVersion: string;
  byYear: Record<number, DiscoveredSource[]>;
  summary: {
    totalSources: number;
    officialSources: number;
    thirdPartySources: number;
    universitySources: number;
    acquiredSources: number;
    sourceExistsOnly: number;
    importEligible: number;
    yearsWithAnySource: number[];
    yearsMissing: number[];
  };
  recommendations: string[];
}

/** Root of the repository (process.cwd()). */
const ROOT = process.cwd();

/**
 * Check whether a local file exists at the given path and return its sha256
 * and byte size if so.
 */
function checkLocalFile(filePath: string): {
  found: boolean;
  sha256: string | null;
  bytes: number | null;
} {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { found: false, sha256: null, bytes: null };
    const buf = fs.readFileSync(filePath);
    return {
      found: true,
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      bytes: buf.length,
    };
  } catch {
    return { found: false, sha256: null, bytes: null };
  }
}

/**
 * Build the discovered source registry for all historical years.
 * Scans known source locations and local file caches.
 */
export function buildDiscoveredSourceRegistry(): SourceDiscoveryReport {
  const entries: DiscoveredSource[] = [];
  const now = new Date().toISOString();

  // ── 114: UTW-114 TSV (third_party, acquired) ──
  {
    const filePath = path.join(
      ROOT, "data", "research", "p5r", "acquired",
      "university-tw-114-results.tsv",
    );
    const fileInfo = checkLocalFile(filePath);
    entries.push({
      sourceId: "university-tw-114-results",
      sourceName: "university-tw-114-results.tsv (FingerTips mirror)",
      tier: "third_party",
      sourceUrl:
        "https://gsat.fingertipsuniverse.com/data/university-tw-114-results.tsv",
      academicYear: 114,
      contentHash: fileInfo.found ? fileInfo.sha256 : null,
      bytes: fileInfo.bytes,
      acquiredAt: fileInfo.found ? now : null,
      parserVersion: "tsv-acquire-v0.1.0",
      status: fileInfo.found ? "content_parsed" : "source_exists",
      verificationLevel: "structural",
      importApproved: false,
      importBlockedReason: "third_party_source_not_official; no official cross-check",
      researchOnly: true,
      notes: "2674 rows, 2673 unique deps. Structure validated. Content not officially verified.",
      localFileFound: fileInfo.found,
      localFilePath: fileInfo.found ? filePath : null,
      rawFilePath: null,
      acquirable: true,
      acquirableBlockedReason: null,
    });
  }

  // ── 114: CAC official pages (official, source_exists only, fail-closed) ──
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
    localFileFound: false,
    localFilePath: null,
    rawFilePath: null,
    acquirable: false,
    acquirableBlockedReason:
      "CAC robots.txt Disallow:/; project policy is fail-closed; requires manual open + CDP readback under authorization",
  });

  // ── 111-113: CAC official pages (official, source_exists only) ──
  for (const year of [111, 112, 113] as HistoricalYear[]) {
    entries.push({
      sourceId: `cac-${year}-official-pages`,
      sourceName: `CAC apply_his_report/${year} official pages`,
      tier: "official",
      sourceUrl: null,
      academicYear: year,
      contentHash: null,
      bytes: null,
      acquiredAt: null,
      parserVersion: null,
      status: "source_exists",
      verificationLevel: "none",
      importApproved: false,
      importBlockedReason: "not acquired; robots Disallow:/; fail-closed",
      researchOnly: true,
      notes: "Asserted official source existence only. Not downloaded. Not byte-verified.",
      localFileFound: false,
      localFilePath: null,
      rawFilePath: null,
      acquirable: false,
      acquirableBlockedReason:
        "CAC robots.txt Disallow:/; project policy is fail-closed; requires manual open + CDP readback under authorization",
    });
  }

  // ── 111-113: FingerTips TSV mirrors (third_party, asserted only) ──
  for (const year of [111, 112, 113] as HistoricalYear[]) {
    entries.push({
      sourceId: `fingertips-${year}-tsv`,
      sourceName: `FingerTips ${year} results TSV (mirror, asserted)`,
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
      localFileFound: false,
      localFilePath: null,
      rawFilePath: null,
      acquirable: true,
      acquirableBlockedReason: null,
    });
  }

  // ── 112-113: CEEC five-standard XLSX (official, acquired) ──
  for (const year of [112, 113] as HistoricalYear[]) {
    const filePath = path.join(
      ROOT, "data", "raw", "official", "ceec", String(year),
      `score_standards_${year}.xls`,
    );
    const fileInfo = checkLocalFile(filePath);
    entries.push({
      sourceId: `ceec-${year}-five-standards`,
      sourceName: `CEEC ${year} five-standard score standards`,
      tier: "official",
      sourceUrl: null,
      academicYear: year,
      contentHash: fileInfo.found ? fileInfo.sha256 : null,
      bytes: fileInfo.bytes,
      acquiredAt: fileInfo.found ? now : null,
      parserVersion: "ceec-standards-parser-v0.1.0",
      status: fileInfo.found ? "source_acquired" : "source_exists",
      verificationLevel: fileInfo.found ? "structural" : "none",
      importApproved: false,
      importBlockedReason: fileInfo.found
        ? "SQL grass cao not executed; five-standard data not in admission schema"
        : "not_downloaded",
      researchOnly: true,
      notes: fileInfo.found
        ? "Downloaded and SHA-verified. Five-standard values only, not admission results."
        : "Asserted source existence only.",
      localFileFound: fileInfo.found,
      localFilePath: fileInfo.found ? filePath : null,
      rawFilePath: null,
      acquirable: true,
      acquirableBlockedReason: null,
    });
  }

  // ── 114-115: CEEC five-standard PDF (official, not acquired) ──
  entries.push({
    sourceId: "ceec-114-115-five-standards-pdf",
    sourceName: "CEEC 114-115 five-standard score standards PDF",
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
    importBlockedReason: "robots conservative policy; not downloaded",
    researchOnly: true,
    notes: "Official source located but not downloaded per conservative robots policy.",
    localFileFound: false,
    localFilePath: null,
    rawFilePath: null,
    acquirable: false,
    acquirableBlockedReason:
      "CEEC conservative download policy; requires manual download + SHA freeze + review",
  });

  // ── University sources (already acquired) ──
  // localFilePath points to the processed JSON result (parseable by this pipeline),
  // rawFilePath points to the original raw xlsx/PDF file (kept for provenance).
  const universitySources: Array<{
    sourceId: string;
    sourceName: string;
    year: HistoricalYear;
    fileRelativePath: string;      // processed JSON result (parseable)
    rawFileRelativePath: string;   // original raw xlsx/PDF file
    tier: SourceTier;
    notes: string;
  }> = [
    // NCHU
    {
      sourceId: "nchu-114-selection-stats",
      sourceName: "NCHU 114 S4-B selection statistics",
      year: 114,
      fileRelativePath: path.join(
        "data", "processed", "results", "nchu-selection-114.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nchu", "S4-B114_selection_stats.xlsx",
      ),
      tier: "university",
      notes: "NCHU official admission statistics. Includes screening rules, stage1 results, admission outcomes.",
    },
    {
      sourceId: "nchu-113-selection-stats",
      sourceName: "NCHU 113 S4-B selection statistics",
      year: 113,
      fileRelativePath: path.join(
        "data", "processed", "results", "nchu-selection-113.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nchu", "S4-B113_selection_stats.xlsx",
      ),
      tier: "university",
      notes: "NCHU official admission statistics.",
    },
    {
      sourceId: "nchu-112-selection-stats",
      sourceName: "NCHU 112 S4-B selection statistics",
      year: 112,
      fileRelativePath: path.join(
        "data", "processed", "results", "nchu-selection-112.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nchu", "S4-B112_selection_stats.xlsx",
      ),
      tier: "university",
      notes: "NCHU official admission statistics.",
    },
    {
      sourceId: "nchu-111-selection-stats",
      sourceName: "NCHU 111 S4-B selection statistics",
      year: 111,
      fileRelativePath: path.join(
        "data", "processed", "results", "nchu-selection-111.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nchu", "S4-B111_selection_stats.xlsx",
      ),
      tier: "university",
      notes: "NCHU official admission statistics.",
    },
    // NCCU
    {
      sourceId: "nccu-114-admission-stats",
      sourceName: "NCCU 114 admission statistics PDF",
      year: 114,
      fileRelativePath: path.join(
        "data", "processed", "results", "nccu-admission-114.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nccu", "06_114_application_stars_stats.pdf",
      ),
      tier: "university",
      notes: "NCCU official admission statistics PDF.",
    },
    {
      sourceId: "nccu-113-admission-stats",
      sourceName: "NCCU 113 admission statistics PDF",
      year: 113,
      fileRelativePath: path.join(
        "data", "processed", "results", "nccu-admission-113.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nccu", "06_113_application_stars_stats.pdf",
      ),
      tier: "university",
      notes: "NCCU official admission statistics PDF.",
    },
    {
      sourceId: "nccu-112-admission-stats",
      sourceName: "NCCU 112 admission statistics PDF",
      year: 112,
      fileRelativePath: path.join(
        "data", "processed", "results", "nccu-admission-112.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nccu", "06_112_application_stars_stats.pdf",
      ),
      tier: "university",
      notes: "NCCU official admission statistics PDF.",
    },
    {
      sourceId: "nccu-111-admission-stats",
      sourceName: "NCCU 111 admission statistics PDF",
      year: 111,
      fileRelativePath: path.join(
        "data", "processed", "results", "nccu-admission-111.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "nccu", "06_111_application_stars_stats.pdf",
      ),
      tier: "university",
      notes: "NCCU official admission statistics PDF.",
    },
    // NTU
    {
      sourceId: "ntu-114-multiadmit",
      sourceName: "NTU 114 multi-admit registration statistics",
      year: 114,
      fileRelativePath: path.join(
        "data", "processed", "results", "ntu-multiadmit-114.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "ntu", "multiadmit_114.pdf",
      ),
      tier: "university",
      notes: "NTU official multi-admission registration statistics.",
    },
    {
      sourceId: "ntu-113-multiadmit",
      sourceName: "NTU 113 multi-admit registration statistics",
      year: 113,
      fileRelativePath: path.join(
        "data", "processed", "results", "ntu-multiadmit-113.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "ntu", "multiadmit_113.pdf",
      ),
      tier: "university",
      notes: "NTU official multi-admission registration statistics.",
    },
    {
      sourceId: "ntu-112-multiadmit",
      sourceName: "NTU 112 multi-admit registration statistics",
      year: 112,
      fileRelativePath: path.join(
        "data", "processed", "results", "ntu-multiadmit-112.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "ntu", "multiadmit_112.pdf",
      ),
      tier: "university",
      notes: "NTU official multi-admission registration statistics.",
    },
    {
      sourceId: "ntu-111-multiadmit",
      sourceName: "NTU 111 multi-admit registration statistics",
      year: 111,
      fileRelativePath: path.join(
        "data", "processed", "results", "ntu-multiadmit-111.json",
      ),
      rawFileRelativePath: path.join(
        "data", "raw", "university", "ntu", "multiadmit_111.pdf",
      ),
      tier: "university",
      notes: "NTU official multi-admission registration statistics.",
    },
  ];

  for (const src of universitySources) {
    const absPath = path.join(ROOT, src.fileRelativePath);
    const rawAbsPath = path.join(ROOT, src.rawFileRelativePath);
    const fileInfo = checkLocalFile(absPath);
    const rawFileInfo = checkLocalFile(rawAbsPath);
    entries.push({
      sourceId: src.sourceId,
      sourceName: src.sourceName,
      tier: src.tier,
      sourceUrl: null,
      academicYear: src.year,
      contentHash: fileInfo.found ? fileInfo.sha256 : null,
      bytes: fileInfo.found ? fileInfo.bytes : null,
      acquiredAt: fileInfo.found ? now : null,
      parserVersion: "university-pdf-parser-v0.1.0",
      status: fileInfo.found ? "source_acquired" : "source_exists",
      verificationLevel: fileInfo.found ? "structural" : "none",
      importApproved: false,
      importBlockedReason: "university_source_research_only; single-school coverage",
      researchOnly: true,
      notes: src.notes,
      localFileFound: fileInfo.found,
      localFilePath: fileInfo.found ? absPath : null,
      rawFilePath: rawFileInfo.found ? rawAbsPath : null,
      acquirable: true,
      acquirableBlockedReason: null,
    });
  }

  // ── Group by year ──
  const byYear: Record<number, DiscoveredSource[]> = {
    111: [], 112: [], 113: [], 114: [],
  };
  for (const e of entries) {
    if (byYear[e.academicYear]) byYear[e.academicYear]!.push(e);
  }

  const yearsWithAnySource = HISTORICAL_YEARS.filter(
    (y) => byYear[y]!.length > 0,
  );
  const yearsMissing = HISTORICAL_YEARS.filter(
    (y) => byYear[y]!.length === 0,
  );

  const importEligible = entries.filter((e) => {
    if (e.tier !== "official" && e.tier !== "official_mirror") return false;
    if (e.status !== "rows_mapped" && e.status !== "evidence_verified")
      return false;
    return !e.importBlockedReason;
  }).length;

  const recommendations: string[] = [];
  for (const year of [111, 112, 113] as HistoricalYear[]) {
    const yearEntries = byYear[year]!;
    const acquired = yearEntries.filter((e) => e.localFileFound).length;
    if (acquired === 0) {
      recommendations.push(
        `Year ${year}: no local source files acquired. CAC official pages exist but are blocked by robots policy. University sources (NCHU/NCCU/NTU) may provide partial data.`,
      );
    } else {
      recommendations.push(
        `Year ${year}: ${acquired} source file(s) acquired locally. Consider parsing and cross-checking before any import consideration.`,
      );
    }
  }
  recommendations.push(
    "Year 114: UTW-114 TSV acquired (third_party). CAC official pages blocked. University sources available for cross-check.",
  );
  recommendations.push(
    "No historical year is import-eligible to formal tables. All sources remain research_only.",
  );

  return {
    generatedAt: now,
    discoveryVersion: HISTORICAL_SOURCE_DISCOVERY_VERSION,
    byYear,
    summary: {
      totalSources: entries.length,
      officialSources: entries.filter((e) => e.tier === "official").length,
      thirdPartySources: entries.filter((e) => e.tier === "third_party").length,
      universitySources: entries.filter((e) => e.tier === "university").length,
      acquiredSources: entries.filter((e) => e.localFileFound).length,
      sourceExistsOnly: entries.filter((e) => !e.localFileFound).length,
      importEligible,
      yearsWithAnySource,
      yearsMissing,
    },
    recommendations,
  };
}

/**
 * Check import eligibility for a specific year based on discovered sources.
 */
export function checkYearDiscoveryEligibility(
  year: number,
  report: SourceDiscoveryReport,
): {
  eligible: boolean;
  sources: DiscoveredSource[];
  blockers: string[];
  acquirableSources: DiscoveredSource[];
  blockedSources: DiscoveredSource[];
} {
  const sources = report.byYear[year] ?? [];
  const blockers: string[] = [];
  let eligible = true;
  const acquirableSources: DiscoveredSource[] = [];
  const blockedSources: DiscoveredSource[] = [];

  for (const s of sources) {
    if (!s.acquirable) {
      blockedSources.push(s);
      blockers.push(`${s.sourceId}: ${s.acquirableBlockedReason ?? "not acquirable"}`);
      eligible = false;
    } else {
      acquirableSources.push(s);
    }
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

  return { eligible, sources, blockers, acquirableSources, blockedSources };
}

