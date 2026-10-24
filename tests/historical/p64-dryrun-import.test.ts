/**
 * P6.4 Dry-run import tests.
 */
import { describe, expect, it } from "vitest";
import {
  generateDryRunImportReport,
  type ImportDisposition,
} from "../../src/data/historical/dryrun-import";
import { type ParsedSourceRecord } from "../../src/data/historical/source-acquisition";
import { type DepartmentMappingProposal } from "../../src/data/historical/department-mapping";

function mkParsedRecord(
  overrides: Partial<ParsedSourceRecord> = {},
): ParsedSourceRecord {
  return {
    sourceId: "test-source",
    sourceName: "Test Source",
    academicYear: 114,
    tier: "official",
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
    schoolCode: "001",
    schoolName: "Test School",
    departmentCode: "001012",
    departmentName: "Test Department",
    admissionChannel: "application",
    dataType: "admission_outcome",
    quota: 45,
    applicants: null,
    screened: null,
    secondStage: null,
    admitted: null,
    waitlisted: null,
    minimumScore: null,
    averageScore: null,
    sourceType: "official",
    sourceName: "test",
    sourceUrl: null,
    rawRow: null,
    mappingBasis: null,
    verificationStatus: "verified_result",
    ...overrides,
  };
}

describe("generateDryRunImportReport", () => {
  it("marks official verified records with confirmed mapping as eligible", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [
          mkRecord({
            departmentCode: "001012",
            verificationStatus: "verified_result",
          }),
        ],
      }),
    ];

    const mappings: DepartmentMappingProposal[] = [
      {
        schoolCode: "001",
        sourceDept: {
          schoolCode: "001",
          departmentCode: "001012",
          departmentName: "Test Department",
          year: 114,
          quota: 45,
          sourceId: "test-source",
          sourceName: "Test Source",
        },
        targetDept: {
          schoolCode: "001",
          departmentCode: "001012",
          departmentName: "Test Department",
          year: 114,
          quota: 45,
          sourceId: "test-source",
          sourceName: "Test Source",
        },
        classification: "confirmed",
        confidence: "high",
        evidence: [],
        conflicts: [],
        basis: ["same code 001012 in 114 and 114", "name+quota agree"],
        needsHumanReview: false,
      },
    ];

    const report = generateDryRunImportReport(parsed, mappings);
    expect(report.eligibleCount).toBe(1);
    expect(report.excludedCount).toBe(0);
    expect(report.byDisposition.eligible).toBe(1);
  });

  it("excludes third-party sources", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "third_party",
        parseStatus: "parsed",
        records: [mkRecord({ departmentCode: "001012" })],
      }),
    ];

    const report = generateDryRunImportReport(parsed, []);
    expect(report.byDisposition.excluded_not_official).toBe(1);
    expect(report.eligibleCount).toBe(0);
  });

  it("excludes non-verified sources", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "source_acquired", // not parsed
        records: [mkRecord({ departmentCode: "001012", verificationStatus: "unverified" })],
      }),
    ];

    const report = generateDryRunImportReport(parsed, []);
    expect(report.byDisposition.excluded_not_verified).toBe(1);
    expect(report.eligibleCount).toBe(0);
  });

  it("excludes test data", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [
          mkRecord({
            departmentCode: "001012",
            departmentName: "測試資料",
            verificationStatus: "verified_result",
          }),
        ],
      }),
    ];

    const report = generateDryRunImportReport(parsed, []);
    expect(report.byDisposition.excluded_test_data).toBe(1);
    expect(report.eligibleCount).toBe(0);
  });

  it("excludes records without confirmed mapping", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({ departmentCode: "001012", verificationStatus: "verified_result" })],
      }),
    ];

    const report = generateDryRunImportReport(parsed, []);
    expect(report.byDisposition.excluded_mapping_uncertain).toBe(1);
    expect(report.eligibleCount).toBe(0);
  });

  it("excludes duplicates within batch", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [
          mkRecord({ departmentCode: "001012", verificationStatus: "verified_result" }),
          mkRecord({ departmentCode: "001012", verificationStatus: "verified_result" }),
        ],
      }),
    ];

    const mappings: DepartmentMappingProposal[] = [
      {
        schoolCode: "001",
        sourceDept: {
          schoolCode: "001",
          departmentCode: "001012",
          departmentName: "Test Department",
          year: 114,
          quota: 45,
          sourceId: "test-source",
          sourceName: "Test Source",
        },
        targetDept: {
          schoolCode: "001",
          departmentCode: "001012",
          departmentName: "Test Department",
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

    const report = generateDryRunImportReport(parsed, mappings);
    expect(report.byDisposition.excluded_duplicate).toBe(1);
    expect(report.eligibleCount).toBe(1);
  });

  it("total candidates equals eligible + excluded", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [
          mkRecord({ departmentCode: "001012", verificationStatus: "verified_result" }),
          mkRecord({ departmentCode: "002012", verificationStatus: "unverified" }),
        ],
      }),
    ];

    const report = generateDryRunImportReport(parsed, []);
    expect(report.totalCandidates).toBe(
      report.eligibleCount + report.excludedCount,
    );
  });

  it("disposition values are valid", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        tier: "official",
        parseStatus: "parsed",
        records: [mkRecord({ departmentCode: "001012", verificationStatus: "verified_result" })],
      }),
    ];

    const report = generateDryRunImportReport(parsed, []);
    const valid: ImportDisposition[] = [
      "eligible",
      "excluded_test_data",
      "excluded_not_official",
      "excluded_not_verified",
      "excluded_mapping_uncertain",
      "excluded_duplicate",
      "excluded_conflict",
    ];
    for (const c of report.candidates) {
      expect(valid).toContain(c.disposition);
    }
  });
});
