/**
 * Eligibility rule engine (P1 MVP). Pure, offline, no DB, no network.
 *
 * Scope (deliberately narrow):
 * - Compares a student's GSAT levels against a department's published
 *   檢定 thresholds (五標 mapped through that year's score_statistics,
 *  英聽 grades compared directly). Hard fails are explicit ("fails
 *   thresholds"); NOTHING here claims first-stage pass, second-stage pass,
 *   or final admission probability.
 * - Multiplier screening depends on the applicant pool and is therefore
 *   reported as reference arithmetic + risk note, never a pass/fail claim.
 * - Missing scores stay missing (null); unknown requirement text is
 *   "undecidable", never assumed passed.
 */

/** DB subject names (screening_subject_rules.subject) -> stats/student keys. */
export const DB_SUBJECT_TO_KEY: Record<string, "chinese" | "english" | "math_a" | "math_b" | "social" | "science"> = {
  "國文": "chinese",
  "英文": "english",
  "數學A": "math_a",
  "數學B": "math_b",
  "社會": "social",
  "自然": "science",
};

/** Special DB subjects handled outside level thresholds. */
export const SPECIAL_SUBJECTS = ["英聽", "術科"] as const;

/** 五標 requirement text -> score_statistics column. */
export const REQUIREMENT_TO_STANDARD: Record<string, "top" | "high" | "average" | "low" | "bottom"> = {
  "頂標": "top",
  "前標": "high",
  "均標": "average",
  "底標": "low",
  "後標": "bottom",
};

/**
 * P0-A standards trust. score_statistics currently carries NO provenance
 * columns and its 30 rows match TEST seed values, so production reads are
 * "unverified" until the provenance schema lands AND rows carry verified
 * sources. "missing" = no rows for the year at all.
 */
export type StandardsTrustStatus = "official-verified" | "unverified" | "missing";
/**
 * P0-F evidence levels (additive, optional). The engine gate reads `status`
 * ONLY; `evidence` records HOW FAR verification has progressed so the three
 * levels are never merged into one flag:
 * - values: numbers hand-checked against the official table.
 * - file: source PDF frozen in-repo with SHA-256.
 * - imported: rows live in the formal DB table with source linkage.
 */
export interface TrustEvidence {
  values: boolean;
  file: boolean;
  imported: boolean;
}
export interface StandardsTrustInfo {
  status: StandardsTrustStatus;
  detail: string;
  evidence?: TrustEvidence;
}
/** Mechanics/test default ONLY: unit fixtures assert rule logic, not data trust. Production callers must supply computed trust. */
export const TRUST_TEST_DEFAULT: StandardsTrustInfo = {
  status: "official-verified",
  detail: "test/mechanics default: asserts rule logic only, never data trustworthiness",
  // Mechanics claim: judgment allowed in-test; NEVER read as real-world evidence.
  evidence: { values: true, file: false, imported: false },
};
/** P0-A.2 fail-closed default: omitted trust is NEVER treated as verified. */
export const TRUST_DEFAULT_UNVERIFIED: StandardsTrustInfo = {
  status: "unverified",
  detail: "no trust supplied; treated as unverified",
};
/**
 * P0-G centralized trust gate. Judgment requires BOTH the verified status
 * AND an explicit values claim — a bare `{status:'official-verified'}`
 * without evidence (or with values:false) is NOT trusted. Callers cannot
 * grant trust by status string alone; only trust objects carrying an
 * explicit values claim pass. (In-process forgery of the whole object
 * remains a code-trust boundary, same as any function argument.)
 */
export function isJudgmentTrusted(t: StandardsTrustInfo): boolean {
  return t.status === "official-verified" && t.evidence?.values === true;
}

export interface LevelStandards {
  top: number | null;
  high: number | null;
  average: number | null;
  low: number | null;
  bottom: number | null;
}

/** Listening bands ordered best-first. F meets nothing that requires a band. */
const LISTENING_ORDER = ["A", "B", "C", "F"] as const;
export type ListeningBand = (typeof LISTENING_ORDER)[number];

export function listeningMeets(student: string | null, required: string | null): boolean | null {
  if (required === null) return null;
  const req = required.trim().toUpperCase();
  if (!(LISTENING_ORDER as readonly string[]).includes(req)) return null;
  if (student === null) return null;
  const stu = student.trim().toUpperCase();
  if (!(LISTENING_ORDER as readonly string[]).includes(stu)) return null;
  return LISTENING_ORDER.indexOf(stu as ListeningBand) <= LISTENING_ORDER.indexOf(req as ListeningBand);
}

export function parseThreshold(text: string | null): number | null {
  if (text === null) return null;
  const t = text.trim().replace(/,/g, "");
  if (t === "" || t === "--") return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : null;
}

export type CheckVerdict = "pass" | "fail" | "undecidable";

export interface SubjectCheck {
  subject: string;
  requirement: string | null;
  standard: string | null;
  threshold: number | null;
  studentLevel: number | null;
  verdict: CheckVerdict;
  reason: string;
}

export function checkSubjectLevel(
  subject: string,
  requirement: string | null,
  standards: LevelStandards | null,
  studentLevel: number | null,
  applicability: "active" | "not_applicable" | "unknown" = "active",
): SubjectCheck {
  if (applicability === "not_applicable") {
    return { subject, requirement, standard: null, threshold: null, studentLevel, verdict: "pass", reason: "source explicitly marks this rule not applicable" };
  }
  if (applicability === "unknown") {
    return { subject, requirement, standard: null, threshold: null, studentLevel, verdict: "undecidable", reason: "rule applicability is unknown; never assumed passed" };
  }
  if (requirement === null) {
    return { subject, requirement, standard: null, threshold: null, studentLevel, verdict: "undecidable", reason: "requirement is missing (null), not an explicit no-threshold rule" };
  }
  const standard = REQUIREMENT_TO_STANDARD[requirement.trim()] ?? null;
  if (standard === null || standards === null) {
    return { subject, requirement, standard, threshold: null, studentLevel, verdict: "undecidable", reason: "requirement text or standards table not interpretable; never assumed passed" };
  }
  const threshold = standards[standard];
  if (threshold === null) {
    return { subject, requirement, standard, threshold, studentLevel, verdict: "undecidable", reason: "threshold missing in score_statistics; never assumed passed" };
  }
  if (studentLevel === null) {
    return { subject, requirement, standard, threshold, studentLevel, verdict: "undecidable", reason: "student score missing (null, not 0)" };
  }
  return studentLevel >= threshold
    ? { subject, requirement, standard, threshold, studentLevel, verdict: "pass", reason: `level ${studentLevel} >= ${requirement}(${threshold})` }
    : { subject, requirement, standard, threshold, studentLevel, verdict: "fail", reason: `level ${studentLevel} < ${requirement}(${threshold})` };
}

export interface WeightedStep {
  subject: string;
  level: number;
  scoreMethod: string;
  factor: number;
  product: number;
}

export interface WeightedTotal {
  steps: WeightedStep[];
  skipped: string[];
  total: number | null;
}

/**
 * Reference weighted score using the published score-method factor.
 * Screening multipliers describe candidate ratios and are never score weights.
 */
export function weightedScreeningTotal(
  rules: { subject: string; scoreMethod: string | null }[],
  levels: Record<string, number | null>,
): WeightedTotal {
  const steps: WeightedStep[] = [];
  const skipped: string[] = [];
  for (const r of rules) {
    const level = levels[r.subject] ?? null;
    const factorText = r.scoreMethod?.trim().match(/^\*(\d+(?:\.\d+)?)$/);
    const factor = factorText ? Number(factorText[1]) : null;
    if (factor === null || !Number.isFinite(factor) || factor <= 0) {
      skipped.push(`${r.subject}: score method missing or unsupported`);
      continue;
    }
    if (level === null) {
      skipped.push(`${r.subject}: score missing`);
      continue;
    }
    const scoreMethod = r.scoreMethod;
    if (scoreMethod === null) {
      skipped.push(`${r.subject}: score method missing or unsupported`);
      continue;
    }
    steps.push({ subject: r.subject, level, scoreMethod, factor, product: Number((level * factor).toFixed(6)) });
  }
  const sum = steps.reduce((n, s) => n + s.product, 0);
  return { steps, skipped, total: steps.length > 0 ? Number(sum.toFixed(6)) : null };
}
