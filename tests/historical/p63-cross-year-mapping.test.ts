/**
 * P6.3 Cross-year mapping tests.
 */
import { describe, expect, it } from "vitest";
import {
  buildCrossYearMapping,
  type YearRow,
  type MappingStatus,
  type MappingConfidence,
} from "../../src/data/historical/cross-year-mapping";

function mkRow(overrides: Partial<YearRow> = {}): YearRow {
  return {
    year: 113,
    schoolCode: "001",
    departmentCode: "001012",
    departmentName: "中國文學系",
    quota: 45,
    applicants: 100,
    sourceId: "test-source",
    ...overrides,
  };
}

describe("buildCrossYearMapping", () => {
  it("returns empty proposals when no rows", () => {
    const report = buildCrossYearMapping([]);
    expect(report.mappingVersion).toBe("cross-year-mapping-v0.1.0");
    expect(report.proposals).toEqual([]);
    expect(report.summary.totalProposals).toBe(0);
  });

  it("proposes confirmed mapping when same code and name+quota agree", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", quota: 45 }),
      mkRow({ year: 113, departmentCode: "001012", quota: 45 }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    expect(report.summary.totalProposals).toBe(1);
    expect(report.proposals[0].status).toBe("confirmed");
    expect(report.proposals[0].confidence).toBe("high");
    expect(report.proposals[0].needsHumanReview).toBe(false);
  });

  it("proposes code_reuse_suspected when code differs but name+quota agree", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", quota: 45, departmentName: "中國文學系" }),
      mkRow({ year: 113, departmentCode: "001013", quota: 45, departmentName: "中國文學系" }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    expect(report.summary.codeReuseSuspected).toBe(1);
    expect(report.proposals[0].status).toBe("code_reuse_suspected");
    expect(report.proposals[0].needsHumanReview).toBe(true);
  });

  it("detects code reuse cases across years", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", departmentName: "中國文學系" }),
      mkRow({ year: 113, departmentCode: "001012", departmentName: "外國語文學系" }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    expect(report.codeReuseCases.length).toBe(1);
    expect(report.codeReuseCases[0].code).toBe("001012");
    expect(report.codeReuseCases[0].years).toEqual([112, 113]);
  });

  it("unresolved when no target matches", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", quota: 45 }),
      mkRow({ year: 113, departmentCode: "002012", quota: 99 }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    expect(report.summary.unresolved).toBe(1);
    expect(report.proposals[0].status).toBe("unresolved");
    expect(report.proposals[0].needsHumanReview).toBe(true);
  });

  it("summary counts sum correctly", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", quota: 45 }),
      mkRow({ year: 113, departmentCode: "001012", quota: 45 }),
      mkRow({ year: 112, departmentCode: "002012", quota: 30 }),
      mkRow({ year: 113, departmentCode: "002013", quota: 30, departmentName: "same name" }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    const sum =
      report.summary.confirmed +
      report.summary.probable +
      report.summary.unresolved +
      report.summary.conflict +
      report.summary.codeReuseSuspected;
    expect(sum).toBe(report.summary.totalProposals);
  });

  it("default year pairs cover 111-112, 112-113, 113-114", () => {
    const rows: YearRow[] = [
      mkRow({ year: 111, schoolCode: "001", departmentCode: "001012", quota: 45 }),
      mkRow({ year: 112, schoolCode: "001", departmentCode: "001012", quota: 45 }),
      mkRow({ year: 112, schoolCode: "002", departmentCode: "002012", quota: 30 }),
      mkRow({ year: 113, schoolCode: "002", departmentCode: "002012", quota: 30 }),
      mkRow({ year: 113, schoolCode: "003", departmentCode: "003012", quota: 20 }),
      mkRow({ year: 114, schoolCode: "003", departmentCode: "003012", quota: 20 }),
    ];
    const report = buildCrossYearMapping(rows);
    expect(report.summary.totalProposals).toBe(3);
  });

  it("confidence levels are valid", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", quota: 45 }),
      mkRow({ year: 113, departmentCode: "001012", quota: 45 }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    const valid: MappingConfidence[] = ["none", "low", "medium", "high"];
    for (const p of report.proposals) {
      expect(valid).toContain(p.confidence);
    }
  });

  it("status values are valid", () => {
    const rows: YearRow[] = [
      mkRow({ year: 112, departmentCode: "001012", quota: 45 }),
      mkRow({ year: 113, departmentCode: "001012", quota: 45 }),
    ];
    const report = buildCrossYearMapping(rows, [[112, 113]]);
    const valid: MappingStatus[] = ["confirmed", "probable", "unresolved", "conflict", "code_reuse_suspected"];
    for (const p of report.proposals) {
      expect(valid).toContain(p.status);
    }
  });
});
