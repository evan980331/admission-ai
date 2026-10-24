/**
 * P6.5 Data audit tests.
 */
import { describe, expect, it } from "vitest";
import {
  auditHistoricalData,
  type StatisticalUnit,
  type RecordQuality,
} from "../../src/data/historical/data-audit";
import type { ParsedSourceRecord } from "../../src/data/historical/source-acquisition";
import type { DepartmentMappingProposal } from "../../src/data/historical/department-mapping";

function mkParsedRecord(
  overrides: Partial<ParsedSourceRecord> = {},
): ParsedSourceRecord {
  return {
    sourceId: "test-source",
    sourceName: "Test Source",
    academicYear: 114,
    tier: "university",
    filePath: "/tmp/test.json",
    sha256: "abc",
    bytes: 100,
    parseStatus: "parsed",
    recordCount: 0,
    records: [],
    errors: [],
    warnings: [],
    parserVersion: "v1",
    parsedAt: "2026-10-24T00:00:00Z",
    ...overrides,
  };
}

function mkRecord(
  overrides: Record<string, unknown> = {},
): ParsedSourceRecord["records"][number] {
  return {
    admissionYear: 114,
    schoolCode: "003",
    schoolName: "NCHU",
    departmentCode: "003012",
    departmentName: "中國文學系",
    admissionChannel: "application",
    dataType: "admission_outcome",
    quota: 45,
    applicants: 100,
    screened: null,
    secondStage: null,
    admitted: 40,
    waitlisted: null,
    minimumScore: null,
    averageScore: null,
    sourceType: "university",
    sourceName: "test",
    sourceUrl: null,
    rawRow: null,
    mappingBasis: null,
    verificationStatus: "verified_result",
    ...overrides,
  };
}

describe("auditHistoricalData", () => {
  it("returns empty report for no records", () => {
    const report = auditHistoricalData([]);
    expect(report.auditVersion).toBe("data-audit-v0.1.0");
    expect(report.totalRecords).toBe(0);
    expect(report.uniqueRecords).toBe(0);
    expect(report.duplicateRecords).toBe(0);
    expect(report.eligibility.model_training).toBe(0);
  });

  it("audits a high-quality record correctly", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({
          departmentCode: "003012",
          quota: 45,
          admitted: 40,
          verificationStatus: "verified_result",
        })],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    expect(report.uniqueRecords).toBe(1);
    const r = report.records[0]!;
    // admissionChannel + departmentCode => program unit
    expect(r.statisticalUnit).toBe("program");
    expect(r.quality).toBe("high");
    expect(r.eligibility.descriptive).toBe(true);
    expect(r.shaVerified).toBe(true);
  });

  it("identifies school-level records correctly", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "university",
        parseStatus: "parsed",
        records: [mkRecord({
          departmentCode: null,
          departmentName: null,
          dataType: "year_total",
          quota: 1000,
          admitted: null,
        })],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    expect(report.records[0]!.statisticalUnit).toBe("school");
  });

  it("excludes unverified non-official records", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "university",
        parseStatus: "parsed",
        records: [mkRecord({
          departmentCode: "003012",
          quota: 45,
          admitted: 40,
          verificationStatus: "unverified",
        })],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    expect(report.records[0]!.quality).toBe("excluded");
    expect(report.records[0]!.eligibility.model_training).toBe(false);
  });

  it("detects duplicate records", () => {
    const rec = mkRecord({ departmentCode: "003012", quota: 45 });
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [rec, { ...rec }], // Same record twice
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    expect(report.duplicateRecords).toBe(1);
    expect(report.uniqueRecords).toBe(1);
  });

  it("detects field issues", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({
          quota: null,
          admitted: null,
          verificationStatus: "verified_result",
        })],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    expect(report.records[0]!.fieldIssues.length).toBeGreaterThan(0);
    expect(report.records[0]!.quality).toBe("low");
  });

  it("admitted exceeding quota is flagged", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({
          quota: 45,
          admitted: 50,
          verificationStatus: "verified_result",
        })],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    const quotaIssue = report.records[0]!.fieldIssues.find((f) => f.field === "admitted");
    expect(quotaIssue).toBeDefined();
    expect(quotaIssue!.issue).toBe("out_of_range");
  });

  it("mapping support is correctly checked", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({
          departmentCode: "003012",
          quota: 45,
          admitted: 40,
          verificationStatus: "verified_result",
        })],
      }),
    ];

    const mappings: DepartmentMappingProposal[] = [
      {
        schoolCode: "003",
        sourceDept: {
          schoolCode: "003",
          departmentCode: "003012",
          departmentName: "中國文學系",
          year: 114,
          quota: 45,
          sourceId: "test-source",
          sourceName: "Test Source",
        },
        targetDept: {
          schoolCode: "003",
          departmentCode: "003012",
          departmentName: "中國文學系",
          year: 114,
          quota: 45,
          sourceId: "test-source",
          sourceName: "Test Source",
        },
        classification: "confirmed",
        confidence: "high",
        evidence: [],
        conflicts: [],
        basis: ["same code"],
        needsHumanReview: false,
      },
    ];

    const report = auditHistoricalData(parsed, mappings);
    expect(report.records[0]!.mappingSupported).toBe(true);
  });

  it("quality counts sum correctly", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [
          mkRecord({ departmentCode: "003012", quota: 45, admitted: 40, verificationStatus: "verified_result" }),
          mkRecord({ departmentCode: "003022", quota: null, admitted: null, verificationStatus: "verified_result" }),
        ],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    const sum =
      report.recordsByQuality.high +
      report.recordsByQuality.medium +
      report.recordsByQuality.low +
      report.recordsByQuality.excluded;
    expect(sum).toBe(report.uniqueRecords);
  });

  it("eligibility counts are consistent", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({ departmentCode: "003012", quota: 45, admitted: 40, verificationStatus: "verified_result" })],
      }),
    ];

    const report = auditHistoricalData(parsed, []);
    if (report.records[0]!.eligibility.descriptive) {
      expect(report.eligibility.descriptive).toBeGreaterThanOrEqual(1);
    }
  });
});
