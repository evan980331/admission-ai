/**
 * P6.3 Historical source discovery tests.
 */
import { describe, expect, it } from "vitest";
import {
  buildDiscoveredSourceRegistry,
  checkYearDiscoveryEligibility,
  type SourceDiscoveryReport,
} from "../../src/data/historical/source-discovery";

describe("buildDiscoveredSourceRegistry", () => {
  it("returns entries for all 4 historical years", () => {
    const report = buildDiscoveredSourceRegistry();
    expect(report.discoveryVersion).toBe("historical-source-discovery-v0.1.0");
    expect([111, 112, 113, 114].every((y) => Array.isArray(report.byYear[y]))).toBe(true);
  });

  it("114 has UTW-114 as third_party", () => {
    const report = buildDiscoveredSourceRegistry();
    const utw = report.byYear[114]!.find((e) => e.sourceId === "university-tw-114-results");
    expect(utw).toBeDefined();
    expect(utw!.tier).toBe("third_party");
    expect(utw!.importApproved).toBe(false);
    expect(utw!.importBlockedReason).toContain("third_party");
  });

  it("111-113 CAC official pages are source_exists only", () => {
    const report = buildDiscoveredSourceRegistry();
    for (const y of [111, 112, 113]) {
      const e = report.byYear[y]!.find((x) => x.sourceId === `cac-${y}-official-pages`);
      expect(e).toBeDefined();
      expect(e!.status).toBe("source_exists");
      expect(e!.acquiredAt).toBeNull();
      expect(e!.acquirable).toBe(false);
      expect(e!.acquirableBlockedReason).toContain("robots");
    }
  });

  it("112-113 CEEC five-standard XLSX may be source_acquired if local file exists", () => {
    const report = buildDiscoveredSourceRegistry();
    for (const y of [112, 113]) {
      const e = report.byYear[y]!.find((x) => x.sourceId === `ceec-${y}-five-standards`);
      expect(e).toBeDefined();
      expect(e!.tier).toBe("official");
      expect(e!.importApproved).toBe(false);
    }
  });

  it("no historical year is import eligible", () => {
    const report = buildDiscoveredSourceRegistry();
    expect(report.summary.importEligible).toBe(0);
  });

  it("summary counts are consistent", () => {
    const report = buildDiscoveredSourceRegistry();
    const total = Object.values(report.byYear).reduce((sum, arr) => sum + arr.length, 0);
    expect(report.summary.totalSources).toBe(total);
    expect(
      report.summary.officialSources +
        report.summary.thirdPartySources +
        report.summary.universitySources,
    ).toBe(total);
    expect(report.summary.yearsWithAnySource.length).toBeGreaterThan(0);
    expect(report.summary.yearsMissing.length).toBe(0);
  });

  it("recommendations are non-empty", () => {
    const report = buildDiscoveredSourceRegistry();
    expect(report.recommendations.length).toBeGreaterThan(0);
    expect(report.recommendations.some((r) => r.includes("research_only"))).toBe(true);
  });
});

describe("checkYearDiscoveryEligibility", () => {
  it("returns blockers for each year", () => {
    const report = buildDiscoveredSourceRegistry();
    for (const y of [111, 112, 113, 114]) {
      const result = checkYearDiscoveryEligibility(y, report);
      expect(result.eligible).toBe(false);
      expect(result.blockers.length).toBeGreaterThan(0);
      expect(Array.isArray(result.acquirableSources)).toBe(true);
      expect(Array.isArray(result.blockedSources)).toBe(true);
    }
  });

  it("114 has acquirable university sources", () => {
    const report = buildDiscoveredSourceRegistry();
    const result = checkYearDiscoveryEligibility(114, report);
    expect(result.acquirableSources.length).toBeGreaterThan(0);
  });
});
