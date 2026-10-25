import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateScreening,
  type ScreeningRulesInput,
  type ScreeningStudentInput,
} from "../../src/domain/eligibility/rule-screening";
import { verifiedStandards } from "../../src/domain/eligibility/verified-standards";
import { TRUST_DEFAULT_UNVERIFIED } from "../../src/domain/eligibility/thresholds";

const officialStandards = verifiedStandards(115)!;

const researchOnlyStudent = (over: Partial<ScreeningStudentInput> = {}): ScreeningStudentInput => ({
  academicYear: 115,
  programType: "application",
  scores: { chinese: 12, english: 10 },
  listening: null,
  gender: null,
  stageScores: { 面試: 88 },
  ...over,
});

const activeSubject = (
  position: number,
  subject: string,
  requirement: string | null,
  multiplier: number | null = 2,
  scoreMethod: string | null = "*1.00",
) => ({
  position,
  subject,
  requirement,
  multiplier,
  scoreMethod,
  status: "active" as const,
  sourceText: `${requirement ?? ""}|${multiplier ?? "--"}|${scoreMethod ?? "--"}`,
});

const baseRules = (over: Partial<ScreeningRulesInput> = {}): ScreeningRulesInput => ({
  academicYear: 115,
  programType: "application",
  schoolCode: "001",
  departmentCode: "001012",
  departmentName: "中國文學系",
  quota: 10,
  identityMapping: "verified",
  source: {
    sourceType: "official",
    sourceName: "official-cac-detail",
    sourceUrl: "https://www.cac.edu.tw/115/001012",
    retrievedAt: "2026-10-25T00:00:00Z",
    parserVersion: "test-mechanics",
    dataVersion: "source-snapshot",
  },
  subjects: [
    activeSubject(1, "國文", "前標"),
    activeSubject(2, "英文", "均標", 3, "*1.50"),
  ],
  sequences: [
    { kind: "over_quota", position: 1, description: "一、學測國文、英文之級分總和", sourceText: "一、學測國文、英文之級分總和" },
    { kind: "tie_break", position: 1, description: "一、面試", sourceText: "一、面試" },
  ],
  hasTechScreening: false,
  hasApcsRequirement: false,
  secondStage: [],
  genderRequirement: null,
  genderRequirementStatus: "not_applicable",
  ...over,
});

function evaluate(
  rules: ScreeningRulesInput = baseRules(),
  student: ScreeningStudentInput = researchOnlyStudent(),
  trust: typeof officialStandards.trust = officialStandards.trust,
) {
  return evaluateScreening(rules, student, officialStandards.levels, trust);
}

describe("rule-based first-stage screening", () => {
  it("computes published thresholds, multiplier capacity, and ordered tie-break scores without claiming selection", () => {
    const result = evaluate();
    expect(result.overallVerdict).toBe("clear-pass");
    expect(result.thresholdResults.map((item) => item.position)).toEqual([1, 2]);
    expect(result.screeningTargets.map((item) => item.candidateTarget)).toEqual([20, 30]);
    expect(result.sequenceResults.find((item) => item.kind === "over_quota")).toMatchObject({
      status: "computed",
      value: 27,
      subjects: ["國文", "英文"],
    });
    expect(result.selectionOutcome).toBe("not-determined-without-applicant-pool");
  });

  it("handles the published threshold boundary and a definite failure", () => {
    expect(evaluate(baseRules(), researchOnlyStudent({ scores: { chinese: 12, english: 10 } })).overallVerdict).toBe("clear-pass");
    const failed = evaluate(baseRules(), researchOnlyStudent({ scores: { chinese: 11, english: 10 } }));
    expect(failed.overallVerdict).toBe("clear-fail");
    expect(failed.thresholdResults[0]).toMatchObject({ verdict: "fail", score: 11 });
  });

  it("uses source order and score-method factors, not screening multipliers, for ranking arithmetic", () => {
    const result = evaluate();
    expect(result.sequenceResults[0]!.calculation).toContain("英文 10 × 1.5 = 15");
    expect(result.sequenceResults[0]!.value).toBe(27);
    expect(result.screeningTargets[1]!.candidateTarget).toBe(30);
  });

  it("distinguishes a genuine zero from a missing score", () => {
    const zero = evaluate(
      baseRules({ subjects: [activeSubject(1, "國文", "後標")] }),
      researchOnlyStudent({ scores: { chinese: 0 } }),
    );
    expect(zero.overallVerdict).toBe("clear-fail");
    expect(zero.thresholdResults[0]!.score).toBe(0);
    const missing = evaluate(
      baseRules({ subjects: [activeSubject(1, "國文", "後標")] }),
      researchOnlyStudent({ scores: { chinese: null } }),
    );
    expect(missing.overallVerdict).toBe("undecidable");
    expect(missing.missingData).toContain("國文 成績缺漏");
  });

  it("keeps unknown and not-applicable states distinct", () => {
    const missingRequirement = evaluate(
      baseRules({ subjects: [activeSubject(1, "國文", null)] }),
    );
    expect(missingRequirement.overallVerdict).toBe("rule-incomplete");
    expect(missingRequirement.thresholdResults[0]!.verdict).toBe("undecidable");

    const unknownToken = evaluate(
      baseRules({ subjects: [activeSubject(1, "國文", "--")] }),
    );
    expect(unknownToken.overallVerdict).toBe("rule-incomplete");
    expect(unknownToken.thresholdResults[0]!.verdict).toBe("undecidable");

    const notApplicable = evaluate(
      baseRules({
        subjects: [
          activeSubject(1, "國文", "前標"),
          { position: 2, subject: "英文", requirement: null, multiplier: null, scoreMethod: null, status: "not_applicable", sourceText: "--|--|--" },
        ],
      }),
    );
    expect(notApplicable.thresholdResults[1]!.verdict).toBe("pass");
    expect(notApplicable.overallVerdict).toBe("clear-pass");
  });

  it("returns undecidable for missing score, unverified standards, and missing stage scores", () => {
    const missingScore = evaluate(baseRules(), researchOnlyStudent({ scores: { chinese: 12 } }));
    expect(missingScore.overallVerdict).toBe("undecidable");
    expect(missingScore.missingData.some((item) => item.includes("英文"))).toBe(true);

    const unverified = evaluate(baseRules(), researchOnlyStudent(), TRUST_DEFAULT_UNVERIFIED);
    expect(unverified.overallVerdict).toBe("undecidable");
    expect(unverified.thresholdResults.every((item) => item.verdict === "undecidable")).toBe(true);

    const missingStage = evaluate(baseRules(), researchOnlyStudent({ stageScores: {} }));
    expect(missingStage.overallVerdict).toBe("undecidable");
    expect(missingStage.sequenceResults.find((item) => item.kind === "tie_break")!.status).toBe("undecidable");
  });

  it("marks missing multipliers, score transformations, and unknown sequences as incomplete", () => {
    expect(evaluate(baseRules({
      subjects: [activeSubject(1, "國文", "前標", null)],
    })).overallVerdict).toBe("rule-incomplete");

    expect(evaluate(baseRules({
      subjects: [activeSubject(1, "國文", "前標", 2, null)],
    })).overallVerdict).toBe("rule-incomplete");

    const unknownSequence = evaluate(baseRules({
      sequences: [
        { kind: "over_quota", position: 1, description: "一、未辨識欄位", sourceText: "一、未辨識欄位" },
        { kind: "tie_break", position: 1, description: "一、面試", sourceText: "一、面試" },
      ],
    }));
    expect(unknownSequence.overallVerdict).toBe("rule-incomplete");
    expect(unknownSequence.ruleIssues.join("\n")).toMatch(/無法由已驗證 parser 重建/);
  });

  it("rejects year, channel, and score-format mismatches", () => {
    expect(evaluate(baseRules(), researchOnlyStudent({ academicYear: 114 })).overallVerdict).toBe("invalid-input");
    expect(evaluate(baseRules(), researchOnlyStudent({ programType: "stars" })).overallVerdict).toBe("invalid-input");
    expect(evaluate(baseRules(), researchOnlyStudent({ scores: { chinese: 15.5 } })).overallVerdict).toBe("invalid-input");
  });

  it("does not decide an uncertain department mapping and detects conflicting rule positions", () => {
    const uncertain = evaluate(baseRules({ identityMapping: "uncertain" }));
    expect(uncertain.overallVerdict).toBe("rule-incomplete");
    expect(uncertain.ruleIssues.join("\n")).toMatch(/校系映射未確認/);

    const duplicate = evaluate(baseRules({
      subjects: [activeSubject(1, "國文", "前標"), activeSubject(1, "英文", "均標")],
    }));
    expect(duplicate.overallVerdict).toBe("rule-incomplete");
    expect(duplicate.ruleIssues.join("\n")).toMatch(/位置重複/);
  });

  it("handles decimal score factors without binary precision noise", () => {
    const result = evaluate(
      baseRules({
        subjects: [activeSubject(1, "國文", "頂標", 2, "*1.11")],
        sequences: [
          { kind: "over_quota", position: 1, description: "一、學測國文級分", sourceText: "一、學測國文級分" },
          { kind: "tie_break", position: 1, description: "一、面試", sourceText: "一、面試" },
        ],
      }),
      researchOnlyStudent({ scores: { chinese: 15 }, stageScores: { 面試: 1.1 } }),
    );
    expect(result.sequenceResults.find((item) => item.kind === "over_quota")!.value).toBe(16.65);
  });
});

describe("official 115 rule reconstruction", () => {
  it("matches stored CAC rule rows and preserves unsupported source criteria", () => {
    const fixturePath = path.join(process.cwd(), "tests", "fixtures", "eligibility", "official-115-001012-rules.json");
    const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as ScreeningRulesInput;
    expect(fixture.source.sourceType).toBe("official");
    expect(fixture.source.sourceUrl).toContain("115_001012.htm");
    expect(fixture.subjects.map((rule) => [rule.subject, rule.sourceText])).toEqual([
      ["國文", "前標|3|*1.50"],
      ["英文", "均標|6|*1.00"],
      ["數學A", "均標|--|--"],
      ["數學B", "均標|--|--"],
      ["社會", "均標|8|*1.00"],
    ]);
    const result = evaluate(fixture, researchOnlyStudent({
      scores: { chinese: 13, english: 10, math_a: 8, math_b: 8, social: 10 },
      stageScores: {},
    }));
    expect(result.sequenceResults.filter((sequence) => sequence.kind === "over_quota")).toHaveLength(3);
    expect(result.sequenceResults.find((sequence) => sequence.description === "一、學科能力測驗成績")!.status).toBe("undecidable");
    expect(result.sequenceResults.find((sequence) => sequence.description === "二、語文測驗筆試")!.status).toBe("rule-incomplete");
    expect(result.overallVerdict).toBe("rule-incomplete");
  });
});
