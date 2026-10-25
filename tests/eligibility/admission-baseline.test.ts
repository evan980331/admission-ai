import { describe, expect, it } from "vitest";
import {
  evaluateAdmissionBaseline,
  evaluateAdmissionBaselineBatch,
  formatBaselineSummary,
  type BaselineRulesInput,
} from "../../src/domain/eligibility/admission-baseline";
import type { ScreeningStudentInput } from "../../src/domain/eligibility/rule-screening";
import { verifiedStandards } from "../../src/domain/eligibility/verified-standards";

const verified = verifiedStandards(115)!;
const student = (over: Partial<ScreeningStudentInput> = {}): ScreeningStudentInput => ({
  academicYear: 115,
  programType: "application",
  scores: { chinese: 12, english: 10 },
  listening: null,
  gender: null,
  stageScores: { 面試: 85 },
  ...over,
});

const rules = (over: Partial<BaselineRulesInput> = {}): BaselineRulesInput => ({
  academicYear: 115,
  programType: "application",
  schoolCode: "001",
  departmentCode: "001012",
  departmentName: "中國文學系",
  quota: 10,
  identityMapping: "verified",
  sourceType: "official",
  sourceName: "official-cac-detail",
  sourceUrl: "https://www.cac.edu.tw/115/001012",
  dataVersion: "rules-v1",
  retrievedAt: "2026-10-25T00:00:00Z",
  parserVersion: "parser-v1",
  subjects: [
    { subject: "國文", requirement: "前標", multiplier: 2, scoreMethod: "*1.00", status: "active" },
    { subject: "英文", requirement: "均標", multiplier: 3, scoreMethod: "*1.50", status: "active" },
  ],
  screeningSubjects: [
    { position: 1, subject: "國文", requirement: "前標", multiplier: 2, scoreMethod: "*1.00", status: "active", sourceText: "前標|2|*1.00" },
    { position: 2, subject: "英文", requirement: "均標", multiplier: 3, scoreMethod: "*1.50", status: "active", sourceText: "均標|3|*1.50" },
  ],
  sequences: [
    { kind: "over_quota", position: 1, description: "一、學測國文、英文之級分總和", sourceText: "一、學測國文、英文之級分總和" },
    { kind: "tie_break", position: 1, description: "一、面試", sourceText: "一、面試" },
  ],
  secondStage: [{ name: "審查資料", requirement: null, weight: "40%" }],
  genderRequirement: null,
  genderRequirementStatus: "not_applicable",
  hasTechScreening: false,
  hasApcsRequirement: false,
  ...over,
});

describe("integrated rule-based baseline", () => {
  it("separates known-threshold compliance from competitive first-stage selection", () => {
    const result = evaluateAdmissionBaseline(rules(), student(), verified.levels, verified.trust);
    expect(result.baselineVerdict).toBe("meets-known-thresholds-selection-undetermined");
    expect(result.screening.selectionOutcome).toBe("not-determined-without-applicant-pool");
    expect(result.screening.sequenceResults[0]!.status).toBe("computed");
    expect(result.explanation.join("\n")).toMatch(/沒有同屆考生分布與官方截點/);
    expect(result).not.toHaveProperty("probability");
    expect(formatBaselineSummary(result)).toContain("不提供錄取機率");
  });

  it("reports a clear failure without converting the score into a probability", () => {
    const result = evaluateAdmissionBaseline(
      rules(),
      student({ scores: { chinese: 11, english: 10 } }),
      verified.levels,
      verified.trust,
    );
    expect(result.baselineVerdict).toBe("fails-known-threshold");
    expect(result.conditionsFailed).toHaveLength(1);
  });

  it("keeps missing rules, missing scores, and provenance gaps visible", () => {
    const incomplete = evaluateAdmissionBaseline(
      rules({
        screeningSubjects: [
          { position: 1, subject: "國文", requirement: null, multiplier: null, scoreMethod: null, status: "active", sourceText: "--|--|--" },
        ],
        retrievedAt: null,
        parserVersion: null,
      }),
      student({ scores: { chinese: null } }),
      verified.levels,
      verified.trust,
    );
    expect(incomplete.baselineVerdict).toBe("rule-incomplete");
    expect(incomplete.dataLimitations).toContain("source retrieved_at missing");
    expect(incomplete.dataLimitations).toContain("parser_version missing");
    expect(incomplete.ruleLimitations.some((issue) => issue.includes("倍率缺漏"))).toBe(true);
    expect(incomplete.conditionsUndecidable.length).toBeGreaterThan(0);
  });

  it("rejects mismatched year and channel and preserves mapping uncertainty", () => {
    const wrongYear = evaluateAdmissionBaseline(
      rules(),
      student({ academicYear: 114 }),
      verified.levels,
      verified.trust,
    );
    expect(wrongYear.baselineVerdict).toBe("invalid-input");

    const wrongChannel = evaluateAdmissionBaseline(
      rules(),
      student({ programType: "stars" }),
      verified.levels,
      verified.trust,
    );
    expect(wrongChannel.baselineVerdict).toBe("invalid-input");

    const uncertain = evaluateAdmissionBaseline(
      rules({ identityMapping: "uncertain" }),
      student(),
      verified.levels,
      verified.trust,
    );
    expect(uncertain.baselineVerdict).toBe("rule-incomplete");
  });

  it("supports a batch while keeping departments independently explainable", () => {
    const result = evaluateAdmissionBaselineBatch(
      [rules(), rules({ departmentCode: "001022", departmentName: "外國語文學系" })],
      student(),
      verified.levels,
      verified.trust,
    );
    expect(result).toHaveLength(2);
    expect(result.map((item) => item.departmentCode)).toEqual(["001012", "001022"]);
    expect(result.every((item) => item.screening.selectionOutcome === "not-determined-without-applicant-pool")).toBe(true);
  });
});
