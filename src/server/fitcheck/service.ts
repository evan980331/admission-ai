import { evaluateBatch, toEngineLevels, type AdmissionRulesInput, type EligibilityVerdict } from "../../domain/eligibility/engine";
import type { LevelStandards, StandardsTrustInfo } from "../../domain/eligibility/thresholds";
import { isJudgmentTrusted } from "../../domain/eligibility/thresholds";
import { suitabilityFor, type SuitabilityInput, type SuitabilityVerdict } from "../../domain/suitability/heuristic";
import { validateGsatScores, validateListening, validateSameYear } from "../../domain/student/validation";
import type { GsatScores, ListeningGrade } from "../../domain/student/types";

/**
 * Fit-check service (P1 MVP). Orchestrates the SEPARATE tracks:
 * eligibility (objective thresholds) + suitability (preference heuristic)
 * + an explicit null-probability block. Joint-department probabilities are
 * never multiplied (per-department events are not independent).
 */

export interface FitCheckScores {
  academicYear: number;
  chinese: number | null;
  english: number | null;
  mathA: number | null;
  mathB: number | null;
  social: number | null;
  science: number | null;
  listening: ListeningGrade;
  gender: string | null;
}

export interface FitCheckRequest {
  academicYear: number;
  programType: string;
  scores: FitCheckScores;
  departmentCodes?: string[];
  interests?: string[];
  regions?: string[];
  excludedRegions?: string[];
}

export interface FitCheckData {
  admissions(academicYear: number, programType: string, departmentCodes?: string[]): Promise<AdmissionRulesInput[]>;
  standards(academicYear: number): Promise<Record<string, LevelStandards | null>>;
  /** P0-A: computed trust for the standards above. Absent provider = unverified (fail-closed). */
  standardsTrust?(academicYear: number): Promise<StandardsTrustInfo>;
}

/** Fail-closed default: no trust evidence, no trusted verdicts. */
export const TRUST_FAIL_CLOSED: StandardsTrustInfo = {
  status: "unverified",
  detail: "no standards-trust provider supplied; treated as unverified",
};

export interface FitCheckResponse {
  academicYear: number;
  programType: string;
  eligibility: EligibilityVerdict[];
  suitability: SuitabilityVerdict[];
  probability: { available: false; reason: string };
  warnings: string[];
}

const KNOWN_PROGRAMS = ["application", "stars", "distribution", "tech_application"];

export async function handleFitCheck(req: FitCheckRequest, data: FitCheckData): Promise<FitCheckResponse> {
  const warnings: string[] = [];
  if (!Number.isInteger(req.academicYear) || req.academicYear < 100 || req.academicYear > 200) {
    throw new Error("academicYear must be integer 100-200");
  }
  if (!KNOWN_PROGRAMS.includes(req.programType)) throw new Error(`programType must be one of ${KNOWN_PROGRAMS.join(",")}`);
  const gsat: GsatScores = {
    academicYear: req.scores.academicYear, chinese: req.scores.chinese, english: req.scores.english,
    mathA: req.scores.mathA, mathB: req.scores.mathB, social: req.scores.social, science: req.scores.science,
  };
  for (const i of [...validateGsatScores(gsat), ...validateListening(req.scores.listening), ...validateSameYear(req.scores.academicYear, req.academicYear, "scores")]) {
    if (i.level === "error") throw new Error(`${i.check}: ${i.detail}`);
    warnings.push(`${i.check}: ${i.detail}`);
  }
  const admissions = await data.admissions(req.academicYear, req.programType, req.departmentCodes);
  const standards = await data.standards(req.academicYear);
  const trust = data.standardsTrust ? await data.standardsTrust(req.academicYear) : TRUST_FAIL_CLOSED;
  if (!isJudgmentTrusted(trust)) {
    warnings.push(`五標未驗證（${trust.status}）：${trust.detail}；以下門檻判定為無法可靠判定，非不符合資格`);
  }
  const eligibility = evaluateBatch(
    admissions,
    {
      scores: toEngineLevels(req.scores),
      listening: req.scores.listening,
      gender: req.scores.gender,
    },
    standards,
    trust,
  );
  const pref: SuitabilityInput = {
    interests: req.interests ?? [],
    regions: req.regions ?? [],
    excludedRegions: req.excludedRegions ?? [],
  };
  const suitability = admissions.map((a) =>
    suitabilityFor(pref, { schoolCode: a.schoolCode, schoolName: null, departmentCode: a.departmentCode, departmentName: a.departmentName }),
  );
  warnings.push("各校系為獨立評估事件，不可將多校系結果相乘為整體機率");
  warnings.push("符合檢定門檻不等於通過一篩，更不等於最終錄取");
  return {
    academicYear: req.academicYear,
    programType: req.programType,
    eligibility,
    suitability,
    probability: { available: false, reason: "歷史標註結果不足，回測未達證據門檻；不提供錄取機率、不宣稱準確率" },
    warnings,
  };
}
