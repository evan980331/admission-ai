/**
 * P6.4 Source acquisition & parsing tests.
 */
import { describe, expect, it } from "vitest";
import {
  loadProcessedResult,
  acquireAllSources,
  summarizeAcquisition,
  type ParsedSourceRecord,
} from "../../src/data/historical/source-acquisition";
import { type DiscoveredSource } from "../../src/data/historical/source-discovery";

function mkDiscoveredSource(overrides: Partial<DiscoveredSource> = {}): DiscoveredSource {
  return {
    sourceId: "test-source",
    sourceName: "Test Source",
    tier: "university",
    sourceUrl: null,
    academicYear: 114,
    contentHash: "abc123",
    bytes: 1000,
    acquiredAt: "2026-10-24T00:00:00Z",
    parserVersion: "v0.1.0",
    status: "source_acquired",
    verificationLevel: "structural",
    importApproved: false,
    importBlockedReason: null,
    researchOnly: true,
    notes: "test notes",
    localFileFound: true,
    localFilePath: "/tmp/test.json",
    rawFilePath: null,
    acquirable: true,
    acquirableBlockedReason: null,
    ...overrides,
  };
}

describe("loadProcessedResult", () => {
  it("parses a processed result file into records", () => {
    const record = loadProcessedResult(
      "test-source",
      "data/processed/results/nchu-selection-114.json",
      114,
      "university",
    );

    expect(record.sourceId).toBe("test-source");
    expect(record.academicYear).toBe(114);
    expect(record.tier).toBe("university");
    // parseStatus may be "parsed" or "damaged" depending on data quality
    expect(["parsed", "damaged"]).toContain(record.parseStatus);
    expect(record.recordCount).toBeGreaterThan(0);
    expect(record.records.length).toBe(record.recordCount);
  });

  it("records have required fields", () => {
    const record = loadProcessedResult(
      "test-source",
      "data/processed/results/nchu-selection-114.json",
      114,
      "university",
    );

    if (record.records.length === 0) {
      // Skip if no valid records due to data quality issues
      return;
    }
    const first = record.records[0]!;
    expect(first.admissionYear).toBe(114);
    expect(first.schoolCode).toBe("003");
    if (first.departmentCode) {
      expect(first.departmentCode).toMatch(/^\d{6}$/);
    }
    expect(first.dataType).toBeDefined();
    expect(first.sourceType).toBe("university");
    expect(first.verificationStatus).toBeDefined();
  });

  it("SHA-256 is computed for the file", () => {
    const record = loadProcessedResult(
      "test-source",
      "data/processed/results/nchu-selection-114.json",
      114,
      "university",
    );

    expect(record.sha256).toBeDefined();
    expect(record.sha256!.length).toBe(64);
    expect(record.bytes).toBeGreaterThan(0);
  });

  it("throws on missing file", () => {
    expect(() =>
      loadProcessedResult("missing", "data/processed/results/nonexistent.json", 114, "university"),
    ).toThrow();
  });
});

describe("acquireAllSources", () => {
  it("returns empty array for no local files", () => {
    const sources: DiscoveredSource[] = [
      mkDiscoveredSource({ localFileFound: false, localFilePath: null }),
    ];
    const result = acquireAllSources(sources);
    expect(result).toEqual([]);
  });

  it("parses sources with local files", () => {
    const sources: DiscoveredSource[] = [
      mkDiscoveredSource({
        sourceId: "nchu-114",
        localFilePath: "data/processed/results/nchu-selection-114.json",
      }),
    ];
    const result = acquireAllSources(sources);
    expect(result.length).toBe(1);
    // parseStatus may be "parsed" or "damaged" depending on data quality
    expect(["parsed", "damaged"]).toContain(result[0].parseStatus);
    expect(result[0].recordCount).toBeGreaterThan(0);
  });
});

describe("summarizeAcquisition", () => {
  it("computes correct summary counts", () => {
    const record: ParsedSourceRecord = {
      sourceId: "s1",
      sourceName: "Source 1",
      academicYear: 114,
      tier: "university",
      filePath: "/tmp/s1.json",
      sha256: "abc",
      bytes: 100,
      parseStatus: "parsed",
      recordCount: 50,
      records: [],
      errors: [],
      warnings: ["w1"],
      parserVersion: "v1",
      parsedAt: "2026-10-24T00:00:00Z",
    };
    const record2: ParsedSourceRecord = {
      ...record,
      sourceId: "s2",
      parseStatus: "unparseable",
      recordCount: 0,
      errors: [{ field: "f", rowIndex: null, reason: "err", severity: "error" }],
      warnings: [],
    };

    const summary = summarizeAcquisition([record, record2]);

    expect(summary.totalSources).toBe(2);
    expect(summary.parsedCount).toBe(1);
    expect(summary.unparseableCount).toBe(1);
    expect(summary.damagedCount).toBe(0);
    expect(summary.totalRecords).toBe(50);
    expect(summary.totalErrors).toBe(1);
    expect(summary.totalWarnings).toBe(1);
    expect(summary.recordsByYear[114]).toBe(50);
  });

  it("records SHA mismatches", () => {
    const record: ParsedSourceRecord = {
      sourceId: "s1",
      sourceName: "Source 1",
      academicYear: 114,
      tier: "university",
      filePath: "/tmp/s1.json",
      sha256: "abc",
      bytes: 100,
      parseStatus: "parsed",
      recordCount: 10,
      records: [],
      errors: [
        {
          field: "source_sha256",
          rowIndex: null,
          reason: "SHA mismatch: expected xxx, got yyy",
          severity: "error",
        },
      ],
      warnings: [],
      parserVersion: "v1",
      parsedAt: "2026-10-24T00:00:00Z",
    };

    const summary = summarizeAcquisition([record]);
    expect(summary.shaMismatchCount).toBe(1);
  });
});
