/**
 * P6.4 UTW-114 cross-check tests.
 */
import { describe, expect, it } from "vitest";
import {
  parseUtw114Tsv,
  compareUtw114AgainstOfficial,
  type Utw114Row,
  type OfficialSourceRecord,
} from "../../src/data/historical/utw114-crosscheck";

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
    sourceName: "Test Official",
    sourceTier: "official",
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
    expect(rows[0].enrollment114).toBe("45");
    expect(rows[1].code).toBe("002032");
    expect(rows[1].enrollment114).toBe("30");
  });

  it("skips invalid codes", () => {
    const lines = ["abc\tName\t001\t001\t45", "001012\tName\t001\t001012\t45"];
    const rows = parseUtw114Tsv(lines);
    expect(rows.length).toBe(1);
    expect(rows[0].code).toBe("001012");
  });

  it("returns empty for empty input", () => {
    expect(parseUtw114Tsv([])).toEqual([]);
  });
});

describe("compareUtw114AgainstOfficial", () => {
  it("classifies matching row as consistent", () => {
    const report = compareUtw114AgainstOfficial([mkUtwRow()], [mkOfficial()]);
    expect(report.byBucket.consistent).toBe(1);
    expect(report.records[0].bucket).toBe("consistent");
  });

  it("classifies enrollment mismatch as inconsistent", () => {
    const report = compareUtw114AgainstOfficial(
      [mkUtwRow({ enrollment114: "99" })],
      [mkOfficial({ quota: 45 })],
    );
    expect(report.byBucket.inconsistent).toBe(1);
    expect(report.records[0].bucket).toBe("inconsistent");
  });

  it("classifies name mismatch as inconsistent", () => {
    const report = compareUtw114AgainstOfficial(
      [mkUtwRow({ name: "其他學系" })],
      [mkOfficial({ departmentName: "中國文學系" })],
    );
    expect(report.byBucket.inconsistent).toBe(1);
  });

  it("classifies no official coverage as unmatched", () => {
    const report = compareUtw114AgainstOfficial(
      [mkUtwRow({ schoolCode: "999", departmentCode: "999999" })],
      [mkOfficial({ schoolCode: "001", departmentCode: "001012" })],
    );
    expect(report.byBucket.unmatched).toBe(1);
  });

  it("classifies insufficient evidence when both blank", () => {
    const report = compareUtw114AgainstOfficial(
      [mkUtwRow({ enrollment114: null })],
      [mkOfficial({ quota: null })],
    );
    expect(report.byBucket.insufficient_evidence).toBe(1);
  });

  it("byBucket sums to totalUtwRows", () => {
    const rows = [
      mkUtwRow({ code: "001012" }),
      mkUtwRow({ code: "002032" }),
      mkUtwRow({ code: "003012" }),
    ];
    const report = compareUtw114AgainstOfficial(rows, [mkOfficial()]);
    const sum =
      report.byBucket.consistent +
      report.byBucket.inconsistent +
      report.byBucket.unmatched +
      report.byBucket.insufficient_evidence;
    expect(sum).toBe(report.totalUtwRows);
  });

  it("recommendations include third_party retention notice", () => {
    const report = compareUtw114AgainstOfficial([mkUtwRow()], [mkOfficial()]);
    expect(
      report.recommendations.some((r) => r.includes("third_party")),
    ).toBe(true);
  });

  it("handles multiple official sources", () => {
    const report = compareUtw114AgainstOfficial(
      [mkUtwRow()],
      [mkOfficial({ sourceId: "a", quota: 45 }), mkOfficial({ sourceId: "b", quota: 45 })],
    );
    expect(report.byBucket.consistent).toBe(1);
    expect(report.records[0].officialCount).toBe(2);
  });
});
