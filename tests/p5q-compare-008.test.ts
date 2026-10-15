/**
 * P5-Q compare core tests (pure functions only, no FS/DB/network).
 * Six-state semantics: "--" / "*" / "" / null / "無" must stay distinct.
 */
import { describe, expect, it } from "vitest";
import {
  compareRows, eqFlagOf, normalizeCell, summarize,
  type Ocr114Row, type Ref115,
} from "../src/data/sieve/p5q-compare";

const coordsOf = () => null;
const row = (cells: (string | null)[], code = "008012", occ = 0, table = 0): Ocr114Row => ({ code, occ, table, row: cells });
const ref = (quota: number | null): Ref115 => ({ code: "008012", quota, genderRequirement: null, subjectCount: 2, multipliers: [3, null] });
const refs = (quota: number | null) => new Map([["008012", ref(quota)]]);

describe("normalizeCell six-state", () => {
  it("keeps --, *, empty, null, 無 distinct", () => {
    expect(normalizeCell("--")).toBe("--");
    expect(normalizeCell("*")).toBe("*");
    expect(normalizeCell("")).toBe("");
    expect(normalizeCell(null)).toBe(null);
    expect(normalizeCell("無")).toBe("無");
    expect(normalizeCell("０")).toBe("0");
  });
  it("eqFlagOf skips trailing blanks/nulls", () => {
    expect(eqFlagOf(["a", null, "", "*"])).toBe("*");
    expect(eqFlagOf([null, ""])).toBeNull();
  });
});

describe("compareRows", () => {
  it("high-confidence on code+quota+eq agree without damage", () => {
    const [r] = compareRows({ rows114: [row(["008012", "x", "n", "68", "--", "*"])], refs115: refs(68), quotaIdx: 3, imageRef: "img", coordsOf });
    expect(r!.category).toBe("high_confidence_match");
    expect(r!.needsHumanReview).toBe(false);
    expect(r!.sourceUnverified).toBe(true);
  });
  it("quota difference is annual-change candidate, not OCR error", () => {
    const [r] = compareRows({ rows114: [row(["008012", "x", "n", "68", "--", "*"])], refs115: refs(70), quotaIdx: 3, imageRef: "img", coordsOf });
    expect(r!.category).toBe("suspected_annual_change");
    expect(r!.needsHumanReview).toBe(true);
  });
  it("any ? forces suspected_ocr_error", () => {
    const [r] = compareRows({ rows114: [row(["008012", "?", "n?", "68", "--", "*"])], refs115: refs(68), quotaIdx: 3, imageRef: "img", coordsOf });
    expect(r!.category).toBe("suspected_ocr_error");
  });
  it("unreadable 114 quota without damage is field_semantics_uncertain", () => {
    const [r] = compareRows({ rows114: [row(["008012", "x", "n", "abc", "--", "*"])], refs115: refs(68), quotaIdx: 3, imageRef: "img", coordsOf });
    expect(r!.category).toBe("field_semantics_uncertain");
  });
  it("115-only code is no_reference", () => {
    const rs = compareRows({
      rows114: [], refs115: new Map([["008432", { code: "008432", quota: 10, genderRequirement: null, subjectCount: 0, multipliers: [] }]]),
      quotaIdx: 3, imageRef: "img", coordsOf,
    });
    expect(rs).toHaveLength(1);
    expect(rs[0]!.category).toBe("no_reference");
    expect(rs[0]!.confidence).toBeNull();
  });
  it("summarize counts review load", () => {
    const rs = compareRows({ rows114: [row(["008012", "x", "n", "68", "--", "*"])], refs115: refs(68), quotaIdx: 3, imageRef: "img", coordsOf });
    expect(summarize(rs).human_review).toBe(0);
  });
});
