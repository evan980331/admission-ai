// Adapted by longterm lane A from longterm/modules/tests/04-contracts.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import {
  parseSieveStep, validateHistoricalStandard, isUsableStandard, validateEligibilityInput,
  type HistoricalSieveStandard,
} from "@/domain/algorithm-ready/contracts";
import { validateScores } from "@/domain/shared/subjects";

const baseRow: HistoricalSieveStandard = {
  academicYear: 113, schoolCode: "001", deptCode: "001012", gender: "無",
  blockCategory: "general", quota: 21,
  checks: { chinese: "前標", english: "均標" },
  multipliers: { chinese: 3, english: 6 },
  sieveSteps: [parseSieveStep("社會11"), parseSieveStep("英文9"), parseSieveStep("國文15")],
  reviewStatus: "accepted",
  provenance: { sourceFile: "113_001.png", parserVersion: "v2" },
};

describe("parseSieveStep", () => {
  it("parses single-subject steps incl. 數學A", () => {
    assert.deepEqual(parseSieveStep("國文15"), { kind: "single", subject: "chinese", minLevel: 15, raw: "國文15" });
    assert.equal(parseSieveStep("數學A12").kind, "single");
  });
  it("'--' and null are none, distinct from unparsed", () => {
    assert.equal(parseSieveStep("--").kind, "none");
    assert.equal(parseSieveStep(null).kind, "none");
  });
  it("parses labelled combos, refuses abbreviated combos", () => {
    const combo = parseSieveStep("國文+英文28");
    assert.equal(combo.kind, "combo");
    if (combo.kind === "combo") assert.equal(combo.minTotal, 28);
    // Parenthesised combo is the dominant shape in sieve_standard_ocr
    // (Neon read-only check 2026-12-31: 2,088 cells); raw kept verbatim.
    assert.deepEqual(parseSieveStep("(國文+英文)28"), {
      kind: "combo", subjects: ["chinese", "english"], minTotal: 28, raw: "(國文+英文)28",
    });
    assert.equal(parseSieveStep("(國文+英)28").kind, "unparsed"); // abbreviated label still refused
    assert.equal(parseSieveStep("國英數A38").kind, "unparsed"); // never guessed
    assert.equal(parseSieveStep("???").kind, "unparsed");
  });
});

describe("validateHistoricalStandard / isUsableStandard", () => {
  it("clean accepted row is usable", () => {
    assert.equal(isUsableStandard(baseRow), true);
  });
  it("flagged/rejected rows are never usable evidence", () => {
    assert.equal(isUsableStandard({ ...baseRow, reviewStatus: "flagged" }), false);
    assert.equal(isUsableStandard({ ...baseRow, reviewStatus: "rejected" }), false);
  });
  it("null deptCode is an error, not backfilled", () => {
    const issues = validateHistoricalStandard({ ...baseRow, deptCode: null });
    assert.ok(issues.some((i) => i.field === "deptCode" && i.level === "error"));
    assert.equal(isUsableStandard({ ...baseRow, deptCode: null }), false);
  });
  it("implausible quota/multiplier warn but keep original values", () => {
    const issues = validateHistoricalStandard({ ...baseRow, quota: 123456, multipliers: { chinese: 3015 } });
    assert.ok(issues.some((i) => i.field === "quota" && i.level === "warning"));
    assert.ok(issues.some((i) => i.field === "multipliers.chinese"));
  });
  it("out-of-range sieve level is an error", () => {
    const issues = validateHistoricalStandard({ ...baseRow, sieveSteps: [parseSieveStep("國文99")] });
    assert.ok(issues.some((i) => i.level === "error"));
  });
});

describe("validateScores / validateEligibilityInput", () => {
  it("null scores are valid-missing; 16 and 1.5 are errors", () => {
    assert.equal(validateScores({ chinese: null, english: 15 }).length, 0);
    assert.equal(validateScores({ chinese: 16 }).length, 1);
    assert.equal(validateScores({ chinese: 1.5 }).length, 1);
  });
  it("QUARANTINE cannot enter eligibility; duplicate subjects error", () => {
    const issues = validateEligibilityInput({
      academicYear: 115, schoolCode: "001", departmentCode: "001012",
      qualityStatus: "QUARANTINE", hasApcsRequirement: false, hasTechScreening: false,
      rules: [
        { subject: "chinese", requirement: "前標", multiplier: 3, position: 1, applicability: "active" },
        { subject: "chinese", requirement: "均標", multiplier: 2, position: 2, applicability: "active" },
      ],
    });
    assert.ok(issues.some((i) => i.field === "qualityStatus" && i.level === "error"));
    assert.ok(issues.some((i) => i.message.includes("重複")));
  });
});
