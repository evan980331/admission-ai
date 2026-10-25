import { evaluateEligibility, type AdmissionRulesInput, type EligibilityVerdict } from "./engine";
import {
  evaluateScreening,
  type ScreeningResult,
  type ScreeningSequenceRule,
  type ScreeningStudentInput,
  type ScreeningSubjectRule,
} from "./rule-screening";
import type { LevelStandards, StandardsTrustInfo } from "./thresholds";
import { TRUST_DEFAULT_UNVERIFIED } from "./thresholds";

export interface BaselineRulesInput extends AdmissionRulesInput {
  programType: string;
  quota: number | null;
  identityMapping: "verified" | "uncertain";
  sourceType: string | null;
  sourceName: string | null;
  retrievedAt: string | null;
  parserVersion: string | null;
  genderRequirementStatus: "active" | "not_applicable" | "unknown";
  screeningSubjects: ScreeningSubjectRule[];
  sequences: ScreeningSequenceRule[];
}

export type BaselineVerdictLabel =
  | "meets-known-thresholds-selection-undetermined"
  | "fails-known-threshold"
  | "undecidable"
  | "rule-incomplete"
  | "invalid-input";

export interface BaselineVerdict {
  academicYear: number;
  programType: string;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  baselineVerdict: BaselineVerdictLabel;
  eligibility: EligibilityVerdict;
  screening: ScreeningResult;
  explanation: string[];
  conditionsMet: string[];
  conditionsFailed: string[];
  conditionsUndecidable: string[];
  sourceUrl: string | null;
  dataVersion: string | null;
  dataLimitations: string[];
  ruleLimitations: string[];
}

export function evaluateAdmissionBaseline(
  rules: BaselineRulesInput,
  student: ScreeningStudentInput,
  standardsBySubject: Record<string, LevelStandards | null>,
  trust: StandardsTrustInfo = TRUST_DEFAULT_UNVERIFIED,
): BaselineVerdict {
  const screening = evaluateScreening(
    {
      academicYear: rules.academicYear,
      programType: rules.programType,
      schoolCode: rules.schoolCode,
      departmentCode: rules.departmentCode,
      departmentName: rules.departmentName,
      quota: rules.quota,
      identityMapping: rules.identityMapping,
      source: {
        sourceType: rules.sourceType,
        sourceName: rules.sourceName,
        sourceUrl: rules.sourceUrl,
        retrievedAt: rules.retrievedAt,
        parserVersion: rules.parserVersion,
        dataVersion: rules.dataVersion,
      },
      subjects: rules.screeningSubjects,
      sequences: rules.sequences,
      hasTechScreening: rules.hasTechScreening,
      hasApcsRequirement: rules.hasApcsRequirement === true,
      secondStage: rules.secondStage,
      genderRequirement: rules.genderRequirement,
      genderRequirementStatus: rules.genderRequirementStatus,
    },
    student,
    standardsBySubject,
    trust,
  );

  const eligibilityRules: AdmissionRulesInput = {
    ...rules,
    subjects: rules.screeningSubjects.map((subject) => ({
      subject: subject.subject,
      requirement: subject.requirement,
      multiplier: subject.multiplier,
      scoreMethod: subject.scoreMethod,
      status: subject.status,
    })),
  };
  const eligibility = evaluateEligibility(
    eligibilityRules,
    {
      scores: student.scores,
      listening: student.listening,
      gender: student.gender,
    },
    standardsBySubject,
    trust,
  );

  const conditionsMet: string[] = [];
  const conditionsFailed: string[] = [];
  const conditionsUndecidable: string[] = [];
  for (const condition of screening.thresholdResults) {
    if (condition.verdict === "pass") conditionsMet.push(condition.reason);
    else if (condition.verdict === "fail") conditionsFailed.push(condition.reason);
    else conditionsUndecidable.push(condition.reason);
  }
  for (const sequence of screening.sequenceResults) {
    if (sequence.status === "undecidable") conditionsUndecidable.push(sequence.reason);
  }

  const baselineVerdict: BaselineVerdictLabel =
    screening.overallVerdict === "invalid-input"
      ? "invalid-input"
      : screening.overallVerdict === "clear-fail"
        ? "fails-known-threshold"
        : screening.overallVerdict === "rule-incomplete"
          ? "rule-incomplete"
          : screening.overallVerdict === "undecidable"
            ? "undecidable"
            : "meets-known-thresholds-selection-undetermined";

  const explanation = [
    `依 ${rules.academicYear} 學年度 ${rules.programType} 管道規則評估；校系代碼 ${rules.schoolCode}/${rules.departmentCode}。`,
    `已知檢定條件：${screening.overallVerdict}；規則完整度：${screening.ruleCompleteness}。`,
    ...screening.screeningTargets.map((target) => target.calculation),
    ...screening.sequenceResults.map((sequence) =>
      `${sequence.kind} 第 ${sequence.position} 項「${sequence.description}」：${sequence.calculation ?? sequence.reason}`,
    ),
    "倍率和超額／同分序列只可重建規則或排序參考；沒有同屆考生分布與官方截點時，不判定是否正式通過篩選。",
    "結果不是最終錄取，也不是錄取機率。",
  ];

  return {
    academicYear: rules.academicYear,
    programType: rules.programType,
    schoolCode: rules.schoolCode,
    departmentCode: rules.departmentCode,
    departmentName: rules.departmentName,
    baselineVerdict,
    eligibility,
    screening,
    explanation,
    conditionsMet,
    conditionsFailed,
    conditionsUndecidable,
    sourceUrl: rules.sourceUrl,
    dataVersion: rules.dataVersion,
    dataLimitations: [...new Set([
      ...screening.missingData,
      ...eligibility.missingData,
      ...[
        !rules.retrievedAt ? "source retrieved_at missing" : null,
        !rules.parserVersion ? "parser_version missing" : null,
        !rules.dataVersion ? "data_version missing" : null,
      ].filter((entry): entry is string => entry !== null),
    ])],
    ruleLimitations: [...new Set([...screening.ruleIssues, ...eligibility.risks])],
  };
}

export function evaluateAdmissionBaselineBatch(
  rulesList: BaselineRulesInput[],
  student: ScreeningStudentInput,
  standardsBySubject: Record<string, LevelStandards | null>,
  trust: StandardsTrustInfo = TRUST_DEFAULT_UNVERIFIED,
): BaselineVerdict[] {
  return rulesList.map((rules) => evaluateAdmissionBaseline(rules, student, standardsBySubject, trust));
}

export function formatBaselineSummary(verdict: BaselineVerdict): string {
  const lines = [
    "=== 規則型落點基線評估 ===",
    `年度／管道：${verdict.academicYear}／${verdict.programType}`,
    `校系：${verdict.schoolCode} ${verdict.departmentCode} ${verdict.departmentName ?? ""}`,
    `已知條件判定：${verdict.baselineVerdict}`,
    `規則完整度：${verdict.screening.ruleCompleteness}`,
    `招生規則來源：${verdict.sourceUrl ?? "缺漏"}`,
    `資料版本：${verdict.dataVersion ?? "缺漏"}`,
    "",
    "科目檢定：",
    ...verdict.screening.thresholdResults.map(
      (condition) => `  [${condition.verdict}] ${condition.subject}: ${condition.reason}（原文：${condition.sourceText}）`,
    ),
    "",
    "倍率與名額（非個人通過判定）：",
    ...verdict.screening.screeningTargets.map((target) => `  ${target.calculation}`),
    "",
    "超額／同分序列：",
    ...verdict.screening.sequenceResults.map(
      (sequence) => `  [${sequence.status}] ${sequence.description}: ${sequence.calculation ?? sequence.reason}（原文：${sequence.sourceText}）`,
    ),
    "",
    `缺漏資料（${verdict.dataLimitations.length}）：`,
    ...verdict.dataLimitations.map((item) => `  - ${item}`),
    `規則限制（${verdict.ruleLimitations.length}）：`,
    ...verdict.ruleLimitations.map((item) => `  - ${item}`),
    "",
    "聲明：clear-pass 僅代表符合可驗證的已知檢定條件。未取得同屆考生分布及正式篩選截點，不判定通過一階篩選；不代表最終錄取，也不提供錄取機率。",
  ];
  return lines.join("\n");
}
