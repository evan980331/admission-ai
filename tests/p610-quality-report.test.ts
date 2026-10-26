import { describe, expect, it } from "vitest";
import {
  addMetric,
  benchmarkGroundTruthRows,
  serializeJsonl,
} from "../scripts/p610-quality-report";

describe("P6.10 independent benchmark eligibility", () => {
  const truth = {
    rows: [
      { code: "008012", status: "verified-visual", quotaGt: "68" },
      { code: "008022", status: "quota-cross-checked", quotaGt: "12" },
      { code: "008032", status: "unresolved", quotaGt: "20" },
      { code: "008042", status: "unresolved-absent-in-114", quotaGt: "3" },
      { code: "?", status: "verified-visual", quotaGt: "4" },
    ],
  };

  it("uses only visually confirmed rows from the frozen 008 ground truth", () => {
    expect(benchmarkGroundTruthRows("008", truth).map((row) => row.code)).toEqual(["008012"]);
  });

  it("keeps valid manually transcribed 001 rows eligible without status metadata", () => {
    const manual = {
      rows: [
        { code: "001012", quota: "23" },
        { code: "?", quota: "4" },
      ],
    };

    expect(benchmarkGroundTruthRows("001", manual).map((row) => row.code)).toEqual(["001012"]);
  });

  it("compares empty, null, marker, zero, and star values without coercion", () => {
    const metrics: Record<string, { correct: number; total: number }> = {};
    addMetric(metrics, "empty", "", "");
    addMetric(metrics, "missing", "", null);
    addMetric(metrics, "dash", "--", "--");
    addMetric(metrics, "zero", "0", "0");
    addMetric(metrics, "star", "*", "*");

    expect(metrics).toEqual({
      empty: { correct: 1, total: 1 },
      missing: { correct: 0, total: 1 },
      dash: { correct: 1, total: 1 },
      zero: { correct: 1, total: 1 },
      star: { correct: 1, total: 1 },
    });
  });

  it("writes an empty JSONL dataset as an empty file, not a blank record", () => {
    expect(serializeJsonl([])).toBe("");
    expect(serializeJsonl([{ status: "pending" }])).toBe('{"status":"pending"}\n');
  });
});
