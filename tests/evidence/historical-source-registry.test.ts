/**
 * P5.15 Historical source registry tests.
 */
import { describe, expect, it } from "vitest";
import {
  buildHistoricalSourceRegistry,
  checkYearImportEligibility,
} from "../../src/data/evidence/historical-source-registry";

describe("buildHistoricalSourceRegistry", () => {
  it("returns entries for 111-114", () => {
    const r = buildHistoricalSourceRegistry();
    expect(r.registryVersion).toBe("historical-source-registry-v0.1.0");
    expect([111, 112, 113, 114].every((y) => Array.isArray(r.byYear[y]))).toBe(true);
    expect(r.summary.yearsWithData).toContain(114);
  });

  it("114 UTW is third_party, not import eligible", () => {
    const r = buildHistoricalSourceRegistry();
    const utw = r.byYear[114]!.find((e) => e.sourceId === "university-tw-114-results");
    expect(utw?.tier).toBe("third_party");
    expect(utw?.importApproved).toBe(false);
    expect(utw?.importBlockedReason).toContain("third_party");
  });

  it("111-113 are source_exists only, not acquired", () => {
    const r = buildHistoricalSourceRegistry();
    for (const y of [111, 112, 113]) {
      const e = r.byYear[y]![0] as any;
      expect(e.status).toBe("source_exists");
      expect(e.acquiredAt).toBeNull();
      expect(e.importBlockedReason).toContain("not_downloaded");
    }
  });

  it("no historical year is import eligible", () => {
    const r = buildHistoricalSourceRegistry();
    expect(r.summary.importEligible).toBe(0);
  });
});

describe("checkYearImportEligibility", () => {
  it("114 not eligible with blockers", () => {
    const r = buildHistoricalSourceRegistry();
    const result = checkYearImportEligibility(114, r);
    expect(result.eligible).toBe(false);
    expect(result.blockers.length).toBeGreaterThan(0);
  });
  it("111 not eligible", () => {
    const r = buildHistoricalSourceRegistry();
    const result = checkYearImportEligibility(111, r);
    expect(result.eligible).toBe(false);
  });
});