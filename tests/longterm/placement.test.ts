// Adapted by longterm lane A from longterm/modules/tests/05-placement.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { analysePlacement } from "@/domain/placement/placement";
import { parseSieveStep, type HistoricalSieveStandard } from "@/domain/algorithm-ready/contracts";
import { emptyScores, type GsatScores } from "@/domain/shared/subjects";

function row(year: number, steps: string[], status: HistoricalSieveStandard["reviewStatus"] = "accepted"): HistoricalSieveStandard {
  return {
    academicYear: year, schoolCode: "001", deptCode: "001012", gender: "無",
    blockCategory: "general", quota: 20, checks: {}, multipliers: {},
    sieveSteps: steps.map(parseSieveStep), reviewStatus: status,
    provenance: { sourceFile: `${year}_001.png`, parserVersion: "v2" },
  };
}
const scores: GsatScores = { ...emptyScores(), chinese: 14, english: 12, social: 13 };

describe("analysePlacement", () => {
  it("above historical standards: band + margins, probability structurally null", () => {
    const r = analysePlacement(scores, [row(112, ["社會11", "英文9", "國文13"]), row(113, ["社會12", "國文13"])]);
    assert.ok(r.placement);
    assert.equal(r.placement.probability, null);
    assert.equal(r.placement.kind, "placement-non-probability");
    assert.equal(r.placement.yearsAbove, 2);
    assert.equal(r.placement.medianBindingMargin, 1);
    assert.equal(r.placement.band, "歷年標準之上");
  });
  it("below some step is reported per year", () => {
    const r = analysePlacement(scores, [row(113, ["國文15"])]);
    assert.ok(r.placement);
    assert.equal(r.placement.yearsBelow, 1);
    assert.equal(r.placement.band, "歷年標準之下");
  });
  it("no history -> null + reason, no invented band", () => {
    const r = analysePlacement(scores, []);
    assert.equal(r.placement, null);
    assert.match(r.reason ?? "", /資料不足/);
  });
  it("flagged OCR years excluded with reason; all-flagged -> null", () => {
    const r = analysePlacement(scores, [row(113, ["國文10"], "flagged")]);
    assert.equal(r.placement, null);
    assert.match(r.reason ?? "", /資料不足/);
  });
  it("missing student score -> unknown year, never treated as 0", () => {
    const partial: GsatScores = { ...emptyScores(), chinese: 14 };
    const r = analysePlacement(partial, [row(113, ["英文9", "國文13"])]);
    assert.equal(r.placement, null); // only year unknown -> insufficient
  });
  it("unparsed sieve step -> unknown, not guessed", () => {
    const r = analysePlacement(scores, [row(113, ["國英數A38"])]);
    assert.equal(r.placement, null);
  });
  it("repairA: same-year multi-subgroup rows excluded from median/yearsCompared", () => {
    const sub = (year: number, steps: string[], n: number): HistoricalSieveStandard =>
      ({ ...row(year, steps), subgroupCountSameYear: n, subgroupKey: `001012|${year}|other|無|1` });
    // 113 has 3 comparable subgroups (would triple-weight), 112 single.
    const r = analysePlacement(scores, [
      row(112, ["社會12", "國文13"]),
      sub(113, ["國文10"], 3), sub(113, ["國文10"], 3), sub(113, ["國文10"], 3),
    ]);
    assert.ok(r.placement);
    assert.equal(r.placement.yearsCompared, 1);
    assert.equal(r.placement.medianBindingMargin, 1);
    assert.ok(r.placement.excludedYears.some((e) => e.academicYear === 113));
  });
  it("repairA: all comparable years multi-subgroup -> null, no invented band", () => {
    const sub = (year: number, steps: string[]): HistoricalSieveStandard =>
      ({ ...row(year, steps), subgroupCountSameYear: 2 });
    const r = analysePlacement(scores, [sub(113, ["國文10"]), sub(113, ["國文11"])]);
    assert.equal(r.placement, null);
    assert.match(r.reason ?? "", /多子組/);
  });
  it("invalid score -> null + reason", () => {
    const r = analysePlacement({ ...scores, chinese: 99 }, [row(113, ["國文10"])]);
    assert.equal(r.placement, null);
    assert.match(r.reason ?? "", /不合法/);
  });
});
