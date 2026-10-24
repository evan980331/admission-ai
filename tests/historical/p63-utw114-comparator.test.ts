/**
 * P6.3 UTW-114 comparator tests.
 */
import { describe, expect, it } from "vitest";
import {
  parseUtw114Tsv,
  compareUtw114AgainstOfficial,
  type Utw114Row,
  type OfficialSourceRecord,
  type ComparisonBucket,
} from "../../src/data/historical/utw114-comparator";

function mkUtwRow(overrides: Partial<Utw114Row> = {}): Utw114Row {
  return {
    code: "001012",
    name: "中國文學系",
    schoolCode: "001",
    departmentCode: "001012",
    enrollment114: "45",
    filter1: null,
    filter2: null,
    filter3: null,
    excess: null,
    rawRow: ["001012", "中國文學系", "001", "001012", "45"],
    ...overrides,
  };
}

function mkOfficial(overrides: Partial<OfficialSourceRecord> = {}): OfficialSourceRecord {
  return {
    sourceId: "test-official",
    sourceName: "Test Official Source",
    sourceTier: "university",
    schoolCode: "001",
    departmentCode: "001012",
    departmentName: "中國文學系",
    quota: 45,
    applicants: null,
    admitted: null,
    admissionChannel: "application",
    dataType: "admission_outcome",
    verificationStatus: "verified_result",
    ...overrides,
  };
}

describe("parseUtw114Tsv", () => {
  it("parses valid TSV rows", () => {
    const lines = [
      "001012\t中國文學系\t001\t001012\t45\t11\t12\t13\t*",
      "002032\t資訊工程學系\t002\t002032\t30\t\t\t\t--",
      "",
      "invalid",
    ];
    const rows = parseUtw114Tsv(lines);
    expect(rows.length).toBe(2);
    expect(rows[0].code).toBe("001012");
    expect(rows[0].name).toBe("中國文學系");
    expect(rows[0].enrollment114).toBe("45");
    expect(rows[1].code).toBe("002032");
    expect(rows[1].enrollment114).toBe("30");
  });

  it("skips rows with invalid codes", () => {
    const lines = ["abc\tName\t001\t001\t45", "001012\tName\t001\t001012\t45"];
    const rows = parseUtw114Tsv(lines);
    expect(rows.length).toBe(1);
    expect(rows[0].code).toBe("001012");
  });

  it("returns empty array for empty input", () => {
    expect(parseUtw114Tsv([])).toEqual([]);
    expect(parseUtw114Tsv(["", "  "])).toEqual([]);
  });
});

describe("compareUtw114AgainstOfficial", () => {
  it("classifies matching row as consistent", () => {
    const utwRows = [mkUtwRow()];
    const official = [mkOfficial()];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(report.totalUtwRows).toBe(1);
    expect(report.byBucket.consistent).toBe(1);
    expect(report.records[0].bucket).toBe("consistent");
    expect(report.records[0].consistentCount).toBe(1);
  });

  it("classifies enrollment mismatch as inconsistent", () => {
    const utwRows = [mkUtwRow({ enrollment114: "99" })];
    const official = [mkOfficial({ quota: 45 })];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(report.byBucket.inconsistent).toBe(1);
    expect(report.records[0].bucket).toBe("inconsistent");
  });

  it("classifies name mismatch as inconsistent", () => {
    const utwRows = [mkUtwRow({ name: "其他學系" })];
    const official = [mkOfficial({ departmentName: "中國文學系" })];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(report.byBucket.inconsistent).toBe(1);
    expect(report.records[0].bucket).toBe("inconsistent");
  });

  it("classifies no official coverage as unmatched", () => {
    const utwRows = [mkUtwRow({ schoolCode: "999", departmentCode: "999999" })];
    const official = [mkOfficial({ schoolCode: "001", departmentCode: "001012" })];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(report.byBucket.unmatched).toBe(1);
    expect(report.records[0].bucket).toBe("unmatched");
  });

  it("classifies insufficient evidence when quota blank on both sides", () => {
    const utwRows = [mkUtwRow({ enrollment114: null })];
    const official = [mkOfficial({ quota: null })];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(report.byBucket.insufficient_evidence).toBe(1);
    expect(report.records[0].bucket).toBe("insufficient_evidence");
  });

  it("handles multiple official sources", () => {
    const utwRows = [mkUtwRow()];
    const official = [
      mkOfficial({ sourceId: "src-a", quota: 45 }),
      mkOfficial({ sourceId: "src-b", quota: 45 }),
    ];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(report.byBucket.consistent).toBe(1);
    expect(report.records[0].officialCount).toBe(2);
  });

  it("no official records means all unmatched", () => {
    const utwRows = [mkUtwRow(), mkUtwRow({ code: "002032" })];
    const report = compareUtw114AgainstOfficial(utwRows, []);
    expect(report.byBucket.unmatched).toBe(2);
    expect(report.totalOfficialRecords).toBe(0);
  });

  it("recommendations include third_party retention notice", () => {
    const utwRows = [mkUtwRow()];
    const official = [mkOfficial()];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    expect(
      report.recommendations.some((r) => r.includes("third_party")),
    ).toBe(true);
  });

  it("byBucket sums to totalUtwRows", () => {
    const utwRows = [
      mkUtwRow({ code: "001012" }),
      mkUtwRow({ code: "002032" }),
      mkUtwRow({ code: "003012" }),
    ];
    const official = [mkOfficial({ quota: 45 })];
    const report = compareUtw114AgainstOfficial(utwRows, official);
    const sum =
      report.byBucket.consistent +
      report.byBucket.inconsistent +
      report.byBucket.unmatched +
      report.byBucket.insufficient_evidence;
    expect(sum).toBe(report.totalUtwRows);
  });
});
