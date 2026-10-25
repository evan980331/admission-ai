import { describe, expect, it } from "vitest";
import { suitabilityFor } from "../src/domain/suitability/heuristic";

describe("suitability heuristic (structurally separate, unvalidated)", () => {
  it("counts keyword overlap without scores or probabilities", () => {
    const v = suitabilityFor(
      { interests: ["歷史", "文學"], regions: [], excludedRegions: [] },
      { schoolCode: "001", schoolName: "國立臺灣大學", departmentCode: "001032", departmentName: "歷史學系" },
    );
    expect(v.overlapCount).toBe(1);
    expect(v.matchedKeywords).toEqual(["歷史"]);
    // No numeric probability fields exist; the only 機率 mention is the disclaimer.
    expect(Object.keys(v).filter((k) => /prob/i.test(k))).toEqual([]);
    expect(v.warnings.join()).toMatch(/非錄取機率/);
  });
  it("every verdict carries the unvalidated warning", () => {
    const v = suitabilityFor(
      { interests: [], regions: [], excludedRegions: ["離島"] },
      { schoolCode: "001", schoolName: null, departmentCode: "001032", departmentName: null },
    );
    expect(v.overlapCount).toBe(0);
    expect(v.warnings.join()).toMatch(/未驗證/);
    expect(v.notes.some((n) => n.kind === "unvalidated")).toBe(true);
    expect(v.notes.some((n) => n.kind === "region-note")).toBe(true);
  });
  it("short keywords never match (no single-character noise)", () => {
    const v = suitabilityFor(
      { interests: ["系", "學"], regions: [], excludedRegions: [] },
      { schoolCode: "001", schoolName: "S", departmentCode: "001032", departmentName: "歷史學系" },
    );
    expect(v.overlapCount).toBe(0);
  });
});
