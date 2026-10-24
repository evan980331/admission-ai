/**
 * P6.4 Department mapping tests.
 */
import { describe, expect, it } from "vitest";
import {
  buildDepartmentMappings,
  type DepartmentIdentity,
} from "../../src/data/historical/department-mapping";
import { type ParsedSourceRecord } from "../../src/data/historical/source-acquisition";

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

function mkIdentity(overrides: Partial<DepartmentIdentity> = {}): DepartmentIdentity {
  return {
    schoolCode: "003",
    departmentCode: "003012",
    departmentName: "中國文學系",
    year: 114,
    quota: 45,
    sourceId: "test-source",
    sourceName: "Test Source",
    ...overrides,
  };
}

describe("buildDepartmentMappings", () => {
  it("returns empty when no identities", () => {
    const report = buildDepartmentMappings([]);
    expect(report.mappingVersion).toBe("department-mapping-v0.1.0");
    expect(report.proposals).toEqual([]);
    expect(report.summary.totalProposals).toBe(0);
  });

  it("confirms mapping when same code + name + quota across years", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        academicYear: 112,
        records: [
          {
            admissionYear: 112,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003012",
            departmentName: "中國文學系",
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
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
      mkParsedRecord({
        academicYear: 113,
        records: [
          {
            admissionYear: 113,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003012",
            departmentName: "中國文學系",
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
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
    ];

    const report = buildDepartmentMappings(parsed);
    expect(report.summary.confirmed).toBeGreaterThan(0);
    const confirmed = report.proposals.find(
      (p) => p.classification === "confirmed",
    );
    expect(confirmed).toBeDefined();
    expect(confirmed!.confidence).toBe("high");
    expect(confirmed!.needsHumanReview).toBe(false);
  });

  it("flags code reuse when same code, different name across years", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        academicYear: 112,
        records: [
          {
            admissionYear: 112,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003242",
            departmentName: "資訊科學與工程學系",
            admissionChannel: "application",
            dataType: "admission_outcome",
            quota: 40,
            applicants: null,
            screened: null,
            secondStage: null,
            admitted: null,
            waitlisted: null,
            minimumScore: null,
            averageScore: null,
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
      mkParsedRecord({
        academicYear: 113,
        records: [
          {
            admissionYear: 113,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003242",
            departmentName: "完全不同學系",
            admissionChannel: "application",
            dataType: "admission_outcome",
            quota: 40,
            applicants: null,
            screened: null,
            secondStage: null,
            admitted: null,
            waitlisted: null,
            minimumScore: null,
            averageScore: null,
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
    ];

    const report = buildDepartmentMappings(parsed);
    expect(report.summary.codeReuseSuspected).toBeGreaterThan(0);
  });

  it("unresolved when no target matches", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        academicYear: 112,
        records: [
          {
            admissionYear: 112,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003012",
            departmentName: "中國文學系",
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
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
      // No 113 records for this department
    ];

    const report = buildDepartmentMappings(parsed);
    expect(report.summary.unresolved).toBeGreaterThan(0);
  });

  it("detects code reuse cases", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        academicYear: 112,
        records: [
          {
            admissionYear: 112,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003242",
            departmentName: "系甲",
            admissionChannel: "application",
            dataType: "admission_outcome",
            quota: 40,
            applicants: null,
            screened: null,
            secondStage: null,
            admitted: null,
            waitlisted: null,
            minimumScore: null,
            averageScore: null,
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
      mkParsedRecord({
        academicYear: 113,
        records: [
          {
            admissionYear: 113,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003242",
            departmentName: "系乙",
            admissionChannel: "application",
            dataType: "admission_outcome",
            quota: 40,
            applicants: null,
            screened: null,
            secondStage: null,
            admitted: null,
            waitlisted: null,
            minimumScore: null,
            averageScore: null,
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
    ];

    const report = buildDepartmentMappings(parsed);
    expect(report.codeReuseCases.length).toBeGreaterThan(0);
    expect(report.codeReuseCases[0].departmentCode).toBe("003242");
    expect(report.codeReuseCases[0].years).toContain(112);
    expect(report.codeReuseCases[0].years).toContain(113);
  });

  it("summary counts sum correctly", () => {
    const parsed: ParsedSourceRecord[] = [
      mkParsedRecord({
        academicYear: 112,
        records: [
          {
            admissionYear: 112,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003012",
            departmentName: "中國文學系",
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
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
      mkParsedRecord({
        academicYear: 113,
        records: [
          {
            admissionYear: 113,
            schoolCode: "003",
            schoolName: "NCHU",
            departmentCode: "003012",
            departmentName: "中國文學系",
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
            sourceType: "university",
            sourceName: "test",
            sourceUrl: null,
            rawRow: null,
            mappingBasis: null,
            verificationStatus: "verified_result",
          },
        ],
      }),
    ];

    const report = buildDepartmentMappings(parsed);
    const sum =
      report.summary.confirmed +
      report.summary.probable +
      report.summary.codeReuseSuspected +
      report.summary.unresolved;
    expect(sum).toBe(report.summary.totalProposals);
  });
});
