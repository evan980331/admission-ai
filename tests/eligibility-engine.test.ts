import { describe, expect, it } from "vitest";
import {
  checkSubjectLevel,
  listeningMeets,
  parseThreshold,
  weightedScreeningTotal,
} from "../src/domain/eligibility/thresholds";
import { evaluateEligibility, type AdmissionRulesInput } from "../src/domain/eligibility/engine";
import type { LevelStandards } from "../src/domain/eligibility/thresholds";
import { TRUST_TEST_DEFAULT } from "../src/domain/eligibility/thresholds";
// P0-A.2: trusted-path tests MUST pass trust explicitly; omitted trust is
// unverified (fail-closed) and would degrade every verdict below.
const TRUSTED = TRUST_TEST_DEFAULT;

const STD: Record<string, LevelStandards | null> = {
  chinese: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
  english: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
  math_a: { top: 12, high: 11, average: 9, low: 7, bottom: 5 },
  math_b: null,
  social: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
  science: { top: 13, high: 12, average: 10, low: 8, bottom: 6 },
};

const student = (over: Record<string, number | null> = {}, listening: string | null = "B") => ({
  scores: { chinese: 13, english: 12, math_a: 11, math_b: null, social: 12, science: 11, ...over },
  listening,
  gender: null,
});

const rules = (over: Partial<AdmissionRulesInput> = {}): AdmissionRulesInput => ({
  academicYear: 115, schoolCode: "001", departmentCode: "001032", departmentName: "歷史學系",
  sourceUrl: "https://www.cac.edu.tw/x", dataVersion: "v",
  subjects: [
    { subject: "國文", requirement: "前標", multiplier: 2 },
    { subject: "英文", requirement: "均標", multiplier: 2 },
  ],
  secondStage: [{ name: "審查資料", requirement: null, weight: "40%" }],
  genderRequirement: null,
  hasTechScreening: false,
  ...over,
});

describe("threshold checks (hard, explicit)", () => {
  it("pass and fail are exact against published 五標", () => {
    expect(checkSubjectLevel("國文", "前標", STD.chinese, 12).verdict).toBe("pass");
    expect(checkSubjectLevel("國文", "前標", STD.chinese, 11).verdict).toBe("fail");
    expect(checkSubjectLevel("國文", "頂標", STD.chinese, 13).verdict).toBe("pass");
  });
  it("missing score is undecidable, never zero-filled", () => {
    const c = checkSubjectLevel("社會", "均標", STD.social, null);
    expect(c.verdict).toBe("undecidable");
    expect(c.reason).toMatch(/missing/);
  });
  it("unknown requirement text or missing standards never assume pass", () => {
    expect(checkSubjectLevel("國文", "自訂標", STD.chinese, 15).verdict).toBe("undecidable");
    expect(checkSubjectLevel("國文", "前標", null, 15).verdict).toBe("undecidable");
    expect(checkSubjectLevel("火星語", null, null, 15).verdict).toBe("undecidable");
  });
  it("only explicit not-applicable status passes without a threshold", () => {
    expect(checkSubjectLevel("國文", null, STD.chinese, null).verdict).toBe("undecidable");
    expect(checkSubjectLevel("國文", null, STD.chinese, null, "not_applicable").verdict).toBe("pass");
  });
  it("listening grades compare A>B>C>F; null is undecidable", () => {
    expect(listeningMeets("A", "B")).toBe(true);
    expect(listeningMeets("C", "B")).toBe(false);
    expect(listeningMeets("F", "C")).toBe(false);
    expect(listeningMeets(null, "B")).toBeNull();
    expect(listeningMeets("B", null)).toBeNull();
    expect(listeningMeets("B", "A+")).toBeNull();
  });
  it("parseThreshold never fabricates (null/--/garbage stay null)", () => {
    expect(parseThreshold(null)).toBeNull();
    expect(parseThreshold("--")).toBeNull();
    expect(parseThreshold("abc")).toBeNull();
    expect(parseThreshold("12")).toBe(12);
  });
});

describe("engine verdicts (no probability claims)", () => {
  it("meets-thresholds with computable tier and provenance", () => {
    const v = evaluateEligibility(rules(), student(), STD, TRUSTED);
    expect(v.status).toBe("meets-thresholds");
    expect(v.computability).toBe("computable");
    expect(v.checks).toHaveLength(2);
    expect(v.provenance).toEqual({ sourceUrl: "https://www.cac.edu.tw/x", dataVersion: "v", standardsTrust: { status: "official-verified", detail: expect.any(String), evidence: { values: true, file: false, imported: false } } });
    expect(v.risks.join("\n")).toMatch(/倍率代表篩選名額比例，不是分數權重/);
    expect(v.risks.join("\n")).toMatch(/二階.*不在本引擎判定範圍/);
  });
  it("hard fail is explicit, never a fuzzy score", () => {
    const v = evaluateEligibility(rules(), student({ chinese: 8 }), STD, TRUSTED);
    expect(v.status).toBe("fails-thresholds");
    expect(v.checks.find((c) => c.subject === "國文")).toMatchObject({ verdict: "fail" });
  });
  it("missing scores degrade tiers, never pass-by-default", () => {
    const partial = evaluateEligibility(rules(), student({ english: null }), STD, TRUSTED);
    expect(partial.status).toBe("insufficient-data");
    expect(partial.computability).toBe("partial");
    expect(partial.missingData.length).toBeGreaterThan(0);
    const none = evaluateEligibility(rules(), student({ chinese: null, english: null }), STD, TRUSTED);
    expect(none.computability).toBe("insufficient");
    const empty = evaluateEligibility(
      rules(), { scores: { chinese: null, english: null, math_a: null, math_b: null, social: null, science: null }, listening: null, gender: null }, STD, TRUSTED,
    );
    expect(empty.computability).toBe("insufficient");
  });
  it("tech-only and empty-rule departments are insufficient-data", () => {
    const tech = evaluateEligibility(rules({ subjects: [], hasTechScreening: true }), student(), STD, TRUSTED);
    expect(tech.status).toBe("insufficient-data");
    expect(tech.missingData.join()).toMatch(/pure-tech/);
  });
  it("unknown subject labels and restrictive gender notes are surfaced", () => {
    const v = evaluateEligibility(
      rules({ subjects: [{ subject: "火星語", requirement: "前標", multiplier: null }], genderRequirement: "限男生" }),
      student(), STD, TRUSTED,
    );
    expect(v.status).toBe("insufficient-data");
    expect(v.risks.join("\n")).toMatch(/性別要求/);
  });
});

describe("weighted reference total (informational only)", () => {
  it("computes steps with skipped reasons; never claims screening pass", () => {
    const w = weightedScreeningTotal(
      [{ subject: "國文", scoreMethod: "*1.50" }, { subject: "英文", scoreMethod: null }, { subject: "數學A", scoreMethod: "*1.00" }],
      { "國文": 13, "英文": 12, "數學A": null },
    );
    expect(w.steps).toEqual([{ subject: "國文", level: 13, scoreMethod: "*1.50", factor: 1.5, product: 19.5 }]);
    expect(w.total).toBe(19.5);
    expect(w.skipped.join("\n")).toMatch(/英文.*score method missing|數學A.*score missing/);
    const empty = weightedScreeningTotal([{ subject: "國文", scoreMethod: null }], { "國文": 13 });
    expect(empty.total).toBeNull();
  });
});

describe("P0-A.2 omitted trust is fail-closed", () => {
  it("no trust argument yields unverified undecidable, never verified judgments", () => {
    const v = evaluateEligibility(rules(), student(), STD);
    expect(v.status).toBe("insufficient-data");
    expect(v.checks.every((c) => c.verdict === "undecidable")).toBe(true);
    expect(v.provenance.standardsTrust).toMatchObject({ status: "unverified" });
    expect(v.risks.join("\n")).toMatch(/五標未驗證/);
  });
  it("only explicit verified trust executes threshold judgments", () => {
    const trusted = evaluateEligibility(rules(), student(), STD, TRUSTED);
    expect(trusted.status).toBe("meets-thresholds");
    const omitted = evaluateEligibility(rules(), student(), STD);
    expect(omitted.status).not.toBe("meets-thresholds");
  });
});

describe("P0-A.1 standards trust (explicit param)", () => {
  it("explicit unverified trust degrades requirement checks to undecidable", () => {
    const v = evaluateEligibility(rules(), student(), STD, { status: "unverified", detail: "TEST seed values" });
    expect(v.status).toBe("insufficient-data");
    expect(v.checks.every((c) => c.verdict === "undecidable")).toBe(true);
    expect(v.checks[0]!.reason).toMatch(/五標未驗證/);
    expect(v.provenance.standardsTrust).toMatchObject({ status: "unverified" });
    expect(v.risks.join("\n")).toMatch(/五標未驗證/);
  });
  it("explicit missing trust degrades the same way (never fail, never pass)", () => {
    const v = evaluateEligibility(rules(), student(), STD, { status: "missing", detail: "no rows" });
    expect(v.status).toBe("insufficient-data");
    expect(v.checks.some((c) => c.verdict === "fail" || c.verdict === "pass")).toBe(false);
  });
});

describe("P0-G centralized gate (status + evidence claim)", () => {
  it("bare official-verified without evidence is NOT trusted", () => {
    const v = evaluateEligibility(rules(), student(), STD, { status: "official-verified", detail: "forged?" });
    expect(v.status).toBe("insufficient-data");
    expect(v.checks.every((c) => c.verdict === "undecidable")).toBe(true);
  });
  it("official-verified with values:false is NOT trusted", () => {
    const v = evaluateEligibility(rules(), student(), STD, {
      status: "official-verified", detail: "values unchecked",
      evidence: { values: false, file: false, imported: false },
    });
    expect(v.status).toBe("insufficient-data");
  });
  it("official-verified with values:true executes judgments", () => {
    const v = evaluateEligibility(rules(), student(), STD, {
      status: "official-verified", detail: "checked",
      evidence: { values: true, file: false, imported: false },
    });
    expect(v.status).toBe("meets-thresholds");
  });
});
