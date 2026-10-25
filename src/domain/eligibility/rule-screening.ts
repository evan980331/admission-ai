import { DB_SUBJECT_TO_KEY, REQUIREMENT_TO_STANDARD, checkSubjectLevel, isJudgmentTrusted, listeningMeets, type LevelStandards, type StandardsTrustInfo, type SubjectCheck } from "./thresholds";
import { parseSequenceItem } from "../../data/importers/official/application115/detail/sequence-parse";

export type RuleApplicability = "active" | "not_applicable" | "unknown";

export interface ScreeningSubjectRule {
  position: number;
  subject: string;
  requirement: string | null;
  multiplier: number | null;
  scoreMethod: string | null;
  status: RuleApplicability;
  sourceText: string;
}

export interface ScreeningSequenceRule {
  kind: "over_quota" | "tie_break";
  position: number;
  description: string;
  sourceText: string;
}

export interface ScreeningRulesInput {
  academicYear: number;
  programType: string;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  quota: number | null;
  identityMapping: "verified" | "uncertain";
  source: {
    sourceType: string | null;
    sourceName: string | null;
    sourceUrl: string | null;
    retrievedAt: string | null;
    parserVersion: string | null;
    dataVersion: string | null;
  };
  subjects: ScreeningSubjectRule[];
  sequences: ScreeningSequenceRule[];
  hasTechScreening: boolean;
  hasApcsRequirement: boolean;
  secondStage: Array<{ name: string; requirement: string | null; weight: string | null }>;
  genderRequirement: string | null;
  genderRequirementStatus: RuleApplicability;
}

export interface ScreeningStudentInput {
  academicYear: number;
  programType: string;
  scores: Record<string, number | null>;
  listening: string | null;
  gender: string | null;
  stageScores?: Record<string, number | null>;
}

export type ScreeningVerdict = "clear-pass" | "clear-fail" | "undecidable" | "rule-incomplete" | "invalid-input";

export interface ThresholdResult {
  position: number;
  subject: string;
  requirement: string | null;
  multiplier: number | null;
  scoreMethod: string | null;
  score: number | string | null;
  verdict: SubjectCheck["verdict"] | "rule-incomplete";
  reason: string;
  sourceText: string;
}

export interface ScreeningTarget {
  position: number;
  subject: string;
  multiplier: number | null;
  quota: number | null;
  candidateTarget: number | null;
  calculation: string;
}

export interface SequenceResult {
  kind: ScreeningSequenceRule["kind"];
  position: number;
  description: string;
  mode: "sum" | "single" | "stage-ref" | "unknown";
  subjects: string[] | null;
  calculation: string | null;
  value: number | null;
  status: "computed" | "undecidable" | "rule-incomplete";
  reason: string;
  sourceText: string;
}

export interface ScreeningResult {
  academicYear: number;
  programType: string;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  overallVerdict: ScreeningVerdict;
  ruleCompleteness: "complete" | "incomplete";
  thresholdResults: ThresholdResult[];
  screeningTargets: ScreeningTarget[];
  sequenceResults: SequenceResult[];
  selectionOutcome: "not-determined-without-applicant-pool";
  missingData: string[];
  ruleIssues: string[];
  reasons: string[];
  source: ScreeningRulesInput["source"];
}

const VALID_SCORE_KEYS = new Set([...Object.values(DB_SUBJECT_TO_KEY), "chinese", "english", "math_a", "math_b", "social", "science"]);
const LISTENING_GRADES = new Set(["A", "B", "C", "F"]);
const OPEN_GENDER_TEXT = ["男女兼收", "不拘", "無", "不限"];
const KNOWN_PROGRAM_TYPES = new Set(["application", "stars", "distribution", "tech_application"]);

function scoreFactor(method: string | null): number | null {
  if (method === null) return null;
  const match = method.trim().match(/^\*(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const factor = Number(match[1]);
  return Number.isFinite(factor) && factor > 0 ? factor : null;
}

function rounded(value: number): number {
  return Number(value.toFixed(6));
}

function checkInput(student: ScreeningStudentInput, rules: ScreeningRulesInput): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(student.academicYear) || student.academicYear < 100 || student.academicYear > 200) {
    errors.push("考生學測年度格式錯誤");
  } else if (student.academicYear !== rules.academicYear) {
    errors.push(`考生年度 ${student.academicYear} 與招生年度 ${rules.academicYear} 不符`);
  }
  if (!KNOWN_PROGRAM_TYPES.has(student.programType) || !KNOWN_PROGRAM_TYPES.has(rules.programType)) {
    errors.push("招生管道未知");
  }
  if (student.programType !== rules.programType) {
    errors.push(`考生招生管道 ${student.programType} 與校系管道 ${rules.programType} 不符`);
  }
  for (const [key, value] of Object.entries(student.scores)) {
    if (!VALID_SCORE_KEYS.has(key)) {
      errors.push(`不支援的考生成績科目：${key}`);
    } else if (value !== null && (!Number.isInteger(value) || value < 0 || value > 15)) {
      errors.push(`${key} 成績須為 0–15 整數或 null`);
    }
  }
  if (student.listening !== null && !LISTENING_GRADES.has(student.listening.trim().toUpperCase())) {
    errors.push("英聽成績須為 A、B、C、F 或 null");
  }
  for (const [stage, value] of Object.entries(student.stageScores ?? {})) {
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      errors.push(`${stage} 甄試成績須為非負有限數或 null`);
    }
  }
  return errors;
}

function checkStructure(rules: ScreeningRulesInput): string[] {
  const issues: string[] = [];
  if (!Number.isInteger(rules.academicYear) || rules.academicYear < 100 || rules.academicYear > 200) {
    issues.push("招生年度格式錯誤");
  }
  if (!rules.schoolCode.trim() || !rules.departmentCode.trim()) issues.push("校系識別碼缺漏");
  if (!rules.source.sourceType || !rules.source.sourceName || !rules.source.sourceUrl) {
    issues.push("招生規則來源層級、名稱或來源 URL 缺漏");
  } else if (!["official", "university"].includes(rules.source.sourceType)) {
    issues.push(`來源層級 ${rules.source.sourceType} 不可用於規則評估`);
  }
  if (rules.identityMapping !== "verified") issues.push("校系映射未確認，不能將代碼視為已驗證");
  if (!Number.isInteger(rules.quota) || (rules.quota ?? -1) < 0) issues.push("招生名額缺漏或格式錯誤");
  if (rules.subjects.length === 0) issues.push("一階篩選科目規則缺漏");
  if (rules.genderRequirementStatus === "unknown") issues.push("性別資格規則的適用狀態未驗證");
  if (rules.genderRequirementStatus === "active" && rules.genderRequirement === null) {
    issues.push("性別資格規則文字缺漏");
  }

  const subjectPositions = rules.subjects.map((rule) => rule.position).sort((a, b) => a - b);
  if (subjectPositions.some((position, index) => position !== index + 1)) {
    issues.push("篩選科目位置重複或不連續");
  }
  const subjectNames = rules.subjects.map((rule) => rule.subject);
  if (new Set(subjectNames).size !== subjectNames.length) issues.push("篩選科目重複，無法安全合併");
  for (const rule of rules.subjects) {
    if (!rule.sourceText.trim()) issues.push(`${rule.subject || "未命名科目"}：原始規則文字缺漏`);
    if (rule.status === "unknown") issues.push(`${rule.subject || "未命名科目"}：適用狀態未知`);
    if (rule.status === "active" && rule.requirement === null) issues.push(`${rule.subject}：檢定條件缺漏`);
    if (
      rule.status === "active" &&
      rule.requirement !== null &&
      rule.subject !== "英聽" &&
      REQUIREMENT_TO_STANDARD[rule.requirement.trim()] === undefined
    ) {
      issues.push(`${rule.subject}：檢定條件「${rule.requirement}」無法解讀`);
    }
    if (rule.status === "active" && (rule.multiplier === null || !Number.isFinite(rule.multiplier) || rule.multiplier <= 0)) {
      issues.push(`${rule.subject}：倍率缺漏或無效`);
    }
    if (rule.status === "active" && scoreFactor(rule.scoreMethod) === null) {
      issues.push(`${rule.subject}：採計方式缺漏或無法解析`);
    }
    if (rule.status === "active" && !DB_SUBJECT_TO_KEY[rule.subject] && rule.subject !== "英聽" && rule.subject !== "術科") {
      issues.push(`${rule.subject}：科目映射不支援`);
    }
  }

  if (rules.sequences.length === 0) {
    issues.push("超額篩選／同分參酌序列缺漏");
  }
  for (const kind of ["over_quota", "tie_break"] as const) {
    const group = rules.sequences.filter((sequence) => sequence.kind === kind).sort((a, b) => a.position - b.position);
    if (group.length === 0) {
      issues.push(`${kind} 序列缺漏`);
      continue;
    }
    if (group.some((sequence, index) => sequence.position !== index + 1)) {
      issues.push(`${kind} 序列位置重複或不連續`);
    }
    for (const sequence of group) {
      if (!sequence.sourceText.trim()) issues.push(`${kind} 第 ${sequence.position} 項原始文字缺漏`);
      const parsed = parseSequenceItem(sequence.description);
      if (!parsed || parsed.position !== sequence.position) {
        issues.push(`${kind} 第 ${sequence.position} 項無法由已知格式重建`);
      }
    }
  }

  if (rules.hasTechScreening) issues.push("含術科篩選，但本引擎未收集術科成績");
  if (rules.hasApcsRequirement) issues.push("含 APCS 規則，但本引擎未收集 APCS 成績");
  return [...new Set(issues)];
}

function evaluateSubjectRule(
  rule: ScreeningSubjectRule,
  student: ScreeningStudentInput,
  standards: Record<string, LevelStandards | null>,
  trust: StandardsTrustInfo,
): ThresholdResult {
  if (rule.status === "not_applicable") {
    return {
      position: rule.position, subject: rule.subject, requirement: rule.requirement,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: null,
      verdict: "pass", reason: "來源明確標記 not_applicable；未將 null 或 -- 推定為不適用",
      sourceText: rule.sourceText,
    };
  }
  if (rule.status === "unknown") {
    return {
      position: rule.position, subject: rule.subject, requirement: rule.requirement,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: null,
      verdict: "undecidable", reason: "來源適用狀態為 unknown",
      sourceText: rule.sourceText,
    };
  }
  if (rule.requirement === null) {
    return {
      position: rule.position, subject: rule.subject, requirement: null,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: null,
      verdict: "undecidable", reason: "required 規則的 requirement 為 null；視為缺漏，非自動通過",
      sourceText: rule.sourceText,
    };
  }
  if (rule.subject === "英聽") {
    const meets = listeningMeets(student.listening, rule.requirement);
    return {
      position: rule.position, subject: rule.subject, requirement: rule.requirement,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: student.listening,
      verdict: meets === null ? "undecidable" : meets ? "pass" : "fail",
      reason: meets === null ? "英聽成績或條件缺漏／未知" : meets ? `英聽 ${student.listening} 符合 ${rule.requirement}` : `英聽 ${student.listening} 未達 ${rule.requirement}`,
      sourceText: rule.sourceText,
    };
  }
  if (rule.subject === "術科") {
    return {
      position: rule.position, subject: rule.subject, requirement: rule.requirement,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: null,
      verdict: "undecidable", reason: "術科成績未提供，無法評估",
      sourceText: rule.sourceText,
    };
  }
  const key = DB_SUBJECT_TO_KEY[rule.subject];
  if (!key) {
    return {
      position: rule.position, subject: rule.subject, requirement: rule.requirement,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: null,
      verdict: "undecidable", reason: "科目映射未知",
      sourceText: rule.sourceText,
    };
  }
  const studentScore = student.scores[key] ?? null;
  if (!isJudgmentTrusted(trust) && !["頂標", "前標", "均標", "底標", "後標"].includes(rule.requirement)) {
    return {
      position: rule.position, subject: rule.subject, requirement: rule.requirement,
      multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: studentScore,
      verdict: "undecidable", reason: `五標未驗證（${trust.status}），門檻不可判定`,
      sourceText: rule.sourceText,
    };
  }
  const check = checkSubjectLevel(rule.subject, rule.requirement, standards[key] ?? null, studentScore);
  return {
    position: rule.position, subject: rule.subject, requirement: rule.requirement,
    multiplier: rule.multiplier, scoreMethod: rule.scoreMethod, score: studentScore,
    verdict: isJudgmentTrusted(trust) ? check.verdict : "undecidable",
    reason: isJudgmentTrusted(trust) ? check.reason : `五標未驗證（${trust.status}），門檻不可判定`,
    sourceText: rule.sourceText,
  };
}

function evaluateSequence(
  sequence: ScreeningSequenceRule,
  student: ScreeningStudentInput,
  rules: ScreeningRulesInput,
): SequenceResult {
  const parsed = parseSequenceItem(sequence.description);
  if (!parsed || parsed.position !== sequence.position) {
    return {
      kind: sequence.kind, position: sequence.position, description: sequence.description,
      mode: "unknown", subjects: null, calculation: null, value: null, status: "rule-incomplete",
      reason: "序列文字無法由已驗證 parser 重建；保留原文且不推論",
      sourceText: sequence.sourceText,
    };
  }
  if (parsed.mode === "stage-ref") {
    const value = student.stageScores?.[parsed.stage!] ?? null;
    return {
      kind: sequence.kind, position: sequence.position, description: sequence.description,
      mode: parsed.mode, subjects: null, calculation: value === null ? null : `${parsed.stage} = ${value}`,
      value, status: value === null ? "undecidable" : "computed",
      reason: value === null ? `${parsed.stage} 成績缺漏；未以其他資料代替` : "僅計算已提供的指定項目成績，不能推定錄取",
      sourceText: sequence.sourceText,
    };
  }
  if (parsed.subjects === null || parsed.subjects.length === 0) {
    return {
      kind: sequence.kind, position: sequence.position, description: sequence.description,
      mode: parsed.mode, subjects: parsed.subjects, calculation: null, value: null,
      status: "rule-incomplete", reason: "序列沒有可計算的學測科目",
      sourceText: sequence.sourceText,
    };
  }
  const terms: string[] = [];
  const values: number[] = [];
  for (const subject of parsed.subjects) {
    const key = DB_SUBJECT_TO_KEY[subject];
    const studentScore = key ? student.scores[key] ?? null : null;
    if (!key) {
      return {
        kind: sequence.kind, position: sequence.position, description: sequence.description,
        mode: parsed.mode, subjects: parsed.subjects, calculation: null, value: null,
        status: "rule-incomplete", reason: `序列科目「${subject}」無法映射`,
        sourceText: sequence.sourceText,
      };
    }
    if (studentScore === null) {
      return {
        kind: sequence.kind, position: sequence.position, description: sequence.description,
        mode: parsed.mode, subjects: parsed.subjects, calculation: null, value: null,
        status: "undecidable", reason: `${subject} 成績缺漏；未補 0`,
        sourceText: sequence.sourceText,
      };
    }
    const rule = rules.subjects.find((candidate) => candidate.subject === subject);
    const factor = rule?.status === "not_applicable" ? 1 : scoreFactor(rule?.scoreMethod ?? null);
    if (factor === null) {
      return {
        kind: sequence.kind, position: sequence.position, description: sequence.description,
        mode: parsed.mode, subjects: parsed.subjects, calculation: null, value: null,
        status: "rule-incomplete", reason: `${subject} 採計方式缺漏或無法解析`,
        sourceText: sequence.sourceText,
      };
    }
    const converted = rounded(studentScore * factor);
    values.push(converted);
    terms.push(`${subject} ${studentScore} × ${factor} = ${converted}`);
  }
  const value = parsed.mode === "sum" ? rounded(values.reduce((sum, n) => sum + n, 0)) : values[0]!;
  return {
    kind: sequence.kind, position: sequence.position, description: sequence.description,
    mode: parsed.mode, subjects: parsed.subjects, calculation: terms.join(" + "),
    value, status: "computed",
    reason: "依序列與採計方式計算排序參考值；仍無同屆截點，不能判定正式篩選結果",
    sourceText: sequence.sourceText,
  };
}

export function evaluateScreening(
  rules: ScreeningRulesInput,
  student: ScreeningStudentInput,
  standards: Record<string, LevelStandards | null>,
  trust: StandardsTrustInfo,
): ScreeningResult {
  const inputErrors = checkInput(student, rules);
  const ruleIssues = checkStructure(rules);
  const missingData: string[] = [];
  const reasons: string[] = [];
  const thresholdResults = rules.subjects
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((rule) => evaluateSubjectRule(rule, student, standards, trust));

  for (const result of thresholdResults) {
    if (result.verdict === "undecidable") {
      const mappedKey = DB_SUBJECT_TO_KEY[result.subject];
      if ((mappedKey && (student.scores[mappedKey] ?? null) === null) || (result.subject === "英聽" && student.listening === null)) {
        missingData.push(`${result.subject} 成績缺漏`);
      } else {
        reasons.push(`${result.subject}：${result.reason}`);
      }
    }
  }

  const screeningTargets = rules.subjects
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((rule) => {
      const candidateTarget =
        rule.status === "active" &&
        rules.quota !== null &&
        rule.multiplier !== null &&
        Number.isFinite(rule.multiplier) &&
        rule.multiplier > 0
          ? rules.quota * rule.multiplier
          : null;
      return {
        position: rule.position,
        subject: rule.subject,
        multiplier: rule.multiplier,
        quota: rules.quota,
        candidateTarget,
        calculation: candidateTarget === null
          ? "名額或倍率缺漏；不推估"
          : `名額 ${rules.quota} × 倍率 ${rule.multiplier} = ${candidateTarget}（候選名額參考，不是個人通過判定）`,
      };
    });

  const sequenceResults = rules.sequences
    .slice()
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.position - b.position)
    .map((sequence) => evaluateSequence(sequence, student, rules));
  for (const result of sequenceResults) {
    if (result.status === "undecidable") missingData.push(`${result.kind} 第 ${result.position} 項：${result.reason}`);
    if (result.status === "rule-incomplete") ruleIssues.push(`${result.kind} 第 ${result.position} 項：${result.reason}`);
  }

  if (!rules.source.retrievedAt) reasons.push("來源取得時間未記錄");
  if (!rules.source.parserVersion) reasons.push("來源 parser_version 未記錄");
  if (!rules.source.dataVersion) reasons.push("來源 data_version 未記錄");
  if (rules.source.sourceUrl) reasons.push(`規則來源：${rules.source.sourceUrl}`);
  if (rules.source.sourceName) reasons.push(`來源名稱：${rules.source.sourceName}`);
  if (rules.secondStage?.length) reasons.push(`二階有 ${rules.secondStage.length} 筆項目；本評估不代表二階結果`);
  if (
    rules.genderRequirementStatus === "active" &&
    rules.genderRequirement &&
    !OPEN_GENDER_TEXT.some((text) => rules.genderRequirement!.includes(text))
  ) {
    reasons.push("此校系有性別限制文字；本服務不代替資格文件核對");
    ruleIssues.push("性別限制未納入自動判定");
  }

  const hasKnownFailure = thresholdResults.some((result) => result.verdict === "fail");
  const hasUnknownThreshold = thresholdResults.some((result) => result.verdict === "undecidable");
  const hasUnknownSequence = sequenceResults.some((result) => result.status === "undecidable");
  let overallVerdict: ScreeningVerdict;
  if (inputErrors.length > 0) {
    overallVerdict = "invalid-input";
    reasons.push(...inputErrors);
  } else if (hasKnownFailure) {
    overallVerdict = "clear-fail";
  } else if (ruleIssues.length > 0) {
    overallVerdict = "rule-incomplete";
  } else if (hasUnknownThreshold || hasUnknownSequence) {
    overallVerdict = "undecidable";
  } else {
    overallVerdict = "clear-pass";
  }

  return {
    academicYear: rules.academicYear,
    programType: rules.programType,
    schoolCode: rules.schoolCode,
    departmentCode: rules.departmentCode,
    departmentName: rules.departmentName,
    overallVerdict,
    ruleCompleteness: ruleIssues.length === 0 ? "complete" : "incomplete",
    thresholdResults,
    screeningTargets,
    sequenceResults,
    selectionOutcome: "not-determined-without-applicant-pool",
    missingData: [...new Set(missingData)],
    ruleIssues: [...new Set(ruleIssues)],
    reasons: [...new Set(reasons)],
    source: rules.source,
  };
}
