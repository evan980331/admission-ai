// Adapted by longterm lane A from longterm/modules/tests/06-suitability.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { assessSuitability, orderForDisplay, type DepartmentProfile } from "@/domain/suitability/assess";

const dept: DepartmentProfile = {
  schoolCode: "001", schoolName: "範例大學", deptCode: "001012",
  deptName: "資訊工程學系", region: "北部", tags: null, description: null,
};

describe("assessSuitability", () => {
  it("exact + synonym matches are labelled by type", () => {
    const r = assessSuitability({ keywords: ["資訊工程", "程式", "歷史"] }, dept);
    assert.equal(r.probability, null);
    assert.deepEqual(r.matchedKeywords, ["資訊工程", "程式"]);
    assert.equal(r.matches[0].matchType, "name-exact");
    assert.equal(r.matches[1].matchType, "name-synonym");
    assert.deepEqual(r.unmatchedKeywords, ["歷史"]);
    assert.equal(r.coverage, 2 / 3);
  });
  it("no interests -> coverage null, not 0", () => {
    assert.equal(assessSuitability({ keywords: [] }, dept).coverage, null);
  });
  it("null tags/description are evidence gaps, not negative evidence", () => {
    const r = assessSuitability({ keywords: ["資訊"] }, dept);
    assert.ok(r.evidenceGaps.some((g) => g.includes("標籤未採集")));
    assert.deepEqual(r.matchedKeywords, ["資訊"]); // synonym 資訊工程 still matches name
  });
  it("exclusion keyword and region are flags, entry is kept", () => {
    const r = assessSuitability(
      { keywords: ["資訊"], excludeKeywords: ["工程"], excludedRegions: ["北部"] }, dept);
    assert.deepEqual(r.excludedByKeyword, ["工程"]);
    assert.equal(r.regionExcluded, true);
    assert.equal(orderForDisplay([r]).length, 1);
  });
  it("tag match works when tags collected", () => {
    const r = assessSuitability({ keywords: ["人工智慧"] }, { ...dept, tags: ["人工智慧", "機器學習"] });
    assert.equal(r.matches[0]?.matchType, "tag");
  });
});
