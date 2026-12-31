import {
  checkSubjectLevel,
  DB_SUBJECT_TO_KEY,
  isJudgmentTrusted,
  listeningMeets,
  TRUST_DEFAULT_UNVERIFIED,
  weightedScreeningTotal,
  type LevelStandards,
  type StandardsTrustInfo,
  type SubjectCheck,
  type WeightedTotal,
} from "./thresholds";

/**
 * Per-department eligibility evaluation (pure). Decides ONLY published
 * 檢定 thresholds. Never claims screening pass, interview pass, admission,
 * or any probability. Preference data (interests/regions) MUST NOT enter
 * here — see src/domain/suitability for the strictly separate track.
 */

export type EligibilityStatus = "meets-thresholds" | "fails-thresholds" | "insufficient-data";
export type Computability = "computable" | "partial" | "insufficient";

export interface SubjectRuleInput {
  subject: string;
  requirement: string | null;
  multiplier: number | null;
  scoreMethod?: string | null;
  status?: "active" | "not_applicable" | "unknown";
}

export interface SecondStageInfo {
  name: string;
  requirement: string | null;
  weight: string | null;
}

export interface AdmissionRulesInput {
  academicYear: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  /** department_year_identity | departments_master_fallback (see @/lib/department-name). */
  departmentNameSource?: string | null;
  sourceUrl: string | null;
  dataVersion: string | null;
  subjects: SubjectRuleInput[];
  secondStage: SecondStageInfo[];
  genderRequirement: string | null;
  hasTechScreening: boolean;
  /**
   * Department publishes APCS screening rows. The engine does NOT interpret
   * their content (nested-table alignment is parser territory); presence
   * alone makes the case undecidable until APCS evaluation exists.
   */
  hasApcsRequirement?: boolean;
}

export interface StudentLevelsInput {
  scores: Record<string, number | null>;
  listening: string | null;
  gender: string | null;
}

export interface EligibilityVerdict {
  academicYear: number;
  schoolCode: string;
  departmentCode: string;
  departmentName: string | null;
  departmentNameSource: string | null;
  status: EligibilityStatus;
  computability: Computability;
  checks: SubjectCheck[];
  weightedReference: WeightedTotal;
  secondStage: SecondStageInfo[];
  risks: string[];
  missingData: string[];
  provenance: { sourceUrl: string | null; dataVersion: string | null; standardsTrust?: StandardsTrustInfo };
}

const GENDER_OPEN = ["男女兼收", "不拘", "無", "不限"];

/** Student-domain camelCase scores -> engine snake_case map (single canonical mapper; ad-hoc mapping is banned). */
export function toEngineLevels(scores: {
  chinese: number | null; english: number | null; mathA: number | null;
  mathB: number | null; social: number | null; science: number | null;
}): Record<string, number | null> {
  return {
    chinese: scores.chinese, english: scores.english, math_a: scores.mathA,
    math_b: scores.mathB, social: scores.social, science: scores.science,
  };
}

export function evaluateEligibility(
  rules: AdmissionRulesInput,
  student: StudentLevelsInput,
  standardsBySubject: Record<string, LevelStandards | null>,
  // P0-A.2: omitted trust is unverified (fail-closed). Callers wanting the
  // trusted path must pass it explicitly; types alone never imply trust.
  trust: StandardsTrustInfo = TRUST_DEFAULT_UNVERIFIED,
): EligibilityVerdict {
  const checks: SubjectCheck[] = [];
  const risks: string[] = [];
  const missingData: string[] = [];
  let undecidable = 0;
  // P0-A: unverified/missing 五標 can never yield a trusted pass/fail.
  // Null requirements are missing unless explicitly marked not_applicable.
  const trusted = isJudgmentTrusted(trust);
  if (!trusted) {
    risks.push(`五標未驗證（${trust.status}）：${trust.detail}；門檻判定為無法可靠判定`);
  }

  for (const rule of rules.subjects) {
    if (rule.status === "not_applicable") {
      checks.push(checkSubjectLevel(rule.subject, rule.requirement, null, null, "not_applicable"));
      continue;
    }
    if (rule.status === "unknown") {
      undecidable++;
      checks.push(checkSubjectLevel(rule.subject, rule.requirement, null, null, "unknown"));
      continue;
    }
    if (rule.subject === "英聽") {
      const verdict = listeningMeets(student.listening, rule.requirement);
      if (verdict === null) {
        undecidable++;
        if (student.listening === null || rule.requirement === null) missingData.push("英聽成績或條件缺漏");
        checks.push({ subject: rule.subject, requirement: rule.requirement, standard: "grade", threshold: null, studentLevel: null, verdict: "undecidable", reason: "listening grade or requirement uninterpretable; never assumed passed" });
      } else {
        checks.push({
          subject: rule.subject, requirement: rule.requirement, standard: "grade", threshold: null, studentLevel: null,
          verdict: verdict ? "pass" : "fail",
          reason: verdict ? `listening ${student.listening} meets ${rule.requirement}` : `listening ${student.listening} below ${rule.requirement}`,
        });
      }
      continue;
    }
    if (rule.subject === "術科") {
      undecidable++;
      missingData.push("術科 scores not collected by this engine");
      checks.push({ subject: rule.subject, requirement: rule.requirement, standard: null, threshold: null, studentLevel: null, verdict: "undecidable", reason: "tech screening needs art/sport scores; not evaluated here" });
      continue;
    }
    const key = DB_SUBJECT_TO_KEY[rule.subject] ?? null;
    if (key === null) {
      undecidable++;
      checks.push({ subject: rule.subject, requirement: rule.requirement, standard: null, threshold: null, studentLevel: null, verdict: "undecidable", reason: "unknown subject label; never assumed passed" });
      continue;
    }
    const check = trusted
      ? checkSubjectLevel(rule.subject, rule.requirement, standardsBySubject[key] ?? null, student.scores[key] ?? null)
      : {
          subject: rule.subject, requirement: rule.requirement,
          standard: null, threshold: null, studentLevel: student.scores[key] ?? null,
          verdict: "undecidable" as const,
          reason: `五標未驗證（${trust.status}），門檻無法可靠判定；非學生不符資格`,
        };
    if (check.verdict === "undecidable") {
      undecidable++;
      if ((student.scores[key] ?? null) === null && rule.requirement !== null) missingData.push(`${key} score missing`);
    }
    checks.push(check);
  }

  if (rules.subjects.length === 0) {
    undecidable++;
    missingData.push(rules.hasTechScreening ? "pure-tech screening: no GSAT rules to check" : "no subject rules published");
  }
  if (rules.hasTechScreening && rules.subjects.length > 0) {
    risks.push("術科篩選與學測並存：GSAT 門檻如上判定，術科部分未納入（需術科成績，現無此輸入）");
  }
  if (rules.hasApcsRequirement === true) {
    undecidable++;
    missingData.push("APCS screening rows exist but are not evaluated by this engine (content uninterpretable here)");
  }
  if (rules.genderRequirement !== null && !GENDER_OPEN.some((o) => rules.genderRequirement!.includes(o))) {
    risks.push(`性別要求「${rules.genderRequirement}」需自行核對（未提供可比對欄位，不代判）`);
  }
  if (rules.subjects.some((r) => typeof r.multiplier === "number" && r.multiplier > 0)) {
    risks.push("倍率代表篩選名額比例，不是分數權重；是否通過仍取決於同屆競爭者與官方截點");
  }
  if (rules.secondStage.length > 0) {
    risks.push(`二階含 ${rules.secondStage.length} 個指定項目（佔比見附）；二階通過與否不在本引擎判定範圍`);
  }

  const weightedReference = weightedScreeningTotal(
    rules.subjects.map((r) => ({ subject: r.subject, scoreMethod: r.scoreMethod ?? null })),
    Object.fromEntries(Object.entries(DB_SUBJECT_TO_KEY).map(([db, key]) => [db, student.scores[key] ?? null])),
  );

  const failed = checks.some((c) => c.verdict === "fail");
  const decidable = checks.filter((c) => c.verdict !== "undecidable").length;
  const status: EligibilityStatus = failed ? "fails-thresholds" : undecidable > 0 || checks.length === 0 ? "insufficient-data" : "meets-thresholds";
  // Computability describes whether the computation itself completed —
  // independently of pass/fail. A fully decidable failing case is still
  // "computable" (the answer is known); missing inputs degrade the tier.
  const computability: Computability =
    checks.length === 0 ? "insufficient" : undecidable === 0 ? "computable" : decidable > 0 ? "partial" : "insufficient";

  return {
    academicYear: rules.academicYear, schoolCode: rules.schoolCode, departmentCode: rules.departmentCode,
    departmentName: rules.departmentName, departmentNameSource: rules.departmentNameSource ?? null,
    status, computability, checks, weightedReference,
    secondStage: rules.secondStage, risks, missingData: [...new Set(missingData)],
    provenance: { sourceUrl: rules.sourceUrl, dataVersion: rules.dataVersion, standardsTrust: trust },
  };
}

export function evaluateBatch(
  admissions: AdmissionRulesInput[],
  student: StudentLevelsInput,
  standardsBySubject: Record<string, LevelStandards | null>,
  trust: StandardsTrustInfo = TRUST_DEFAULT_UNVERIFIED,
): EligibilityVerdict[] {
  return admissions.map((rules) => evaluateEligibility(rules, student, standardsBySubject, trust));
}
