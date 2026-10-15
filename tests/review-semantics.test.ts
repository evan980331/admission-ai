/**
 * P4.4-C semantics tests: the six states (SQL NULL / JSON null / literal "--" /
 * empty string / OCR-unreadable / unsurveyed-or-uncertain) must never merge.
 * validateSubmit accepts synthetic DeptEntry lists, so no FS/DB is touched.
 */
import { describe, expect, it } from "vitest";
import {
  nullToDashNeedsReason, validateSubmit,
  type DeptEntry,
} from "../src/server/review/store";
import { compareRows, normalizeCell } from "../src/data/sieve/p5q-compare";

const dept = (row: (string | null)[]): DeptEntry[] => [{
  report: "114-008", school: "008", code: "008012", occ: 0, table: 0,
  labels: row.map((_, i) => `col${i}`), row, sourceFile: "synthetic",
}];

describe("nullToDashNeedsReason", () => {
  it("true only for null raw corrected to literal --", () => {
    expect(nullToDashNeedsReason(null, "--")).toBe(true);
    expect(nullToDashNeedsReason(null, "*")).toBe(false);
    expect(nullToDashNeedsReason("--", "--")).toBe(false);
    expect(nullToDashNeedsReason("", "--")).toBe(false);
    expect(nullToDashNeedsReason(null, "")).toBe(false);
  });
});

describe("validateSubmit silence guard", () => {
  it("rejects null -> -- without reason, accepts with reason", () => {
    const d = dept(["008012", null]);
    expect(validateSubmit({ code: "008012", field: 1, action: "correct", value: "--" }, d))
      .toMatch(/silence/);
    expect(validateSubmit({ code: "008012", field: 1, action: "correct", value: "--", reason: "dash printed in image" }, d))
      .toBeNull();
  });
  it("leaves non-null raw corrections untouched", () => {
    const d = dept(["008012", "--"]);
    expect(validateSubmit({ code: "008012", field: 1, action: "correct", value: "--", reason: "r" }, d)).toBeNull();
    expect(validateSubmit({ code: "008012", field: 1, action: "confirm" }, d)).toBeNull();
  });
});

describe("automation never converts states", () => {
  it("normalizeCell keeps null/--/empty distinct end to end", () => {
    expect([normalizeCell(null), normalizeCell("--"), normalizeCell(""), normalizeCell("無")])
      .toEqual([null, "--", "", "無"]);
  });
  it("compareRows passes null quota through as null (never 0, never --)", () => {
    const [r] = compareRows({
      rows114: [{ code: "008012", occ: 0, table: 0, row: ["008012", "x", "n", null, "--", "*"] }],
      refs115: new Map([["008012", { code: "008012", quota: 68, genderRequirement: null, subjectCount: 1, multipliers: [null] }]]),
      quotaIdx: 3, imageRef: "img", coordsOf: () => null,
    });
    expect(r!.quota114).toBeNull();
    expect(r!.category).not.toBe("high_confidence_match");
  });
});
