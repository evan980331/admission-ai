// Integrated by longterm lane A from longterm/modules/shared/subjects.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Shared subject vocabulary for the long-term module layer.
 * Keys mirror the repo eligibility engine (src/domain/eligibility/thresholds.ts
 * DB_SUBJECT_TO_KEY) so modules compose with it without a second mapping.
 * Red lines: null means missing/unknown and is NEVER coerced to 0 anywhere
 * in this layer; placement / probability / suitability / recommendation are
 * separate concepts and no module here converts one into another.
 */

export type SubjectKey = "chinese" | "english" | "math_a" | "math_b" | "social" | "science";

export const SUBJECT_KEYS: readonly SubjectKey[] = [
  "chinese", "english", "math_a", "math_b", "social", "science",
];

/** Official Chinese subject label -> key. Longest labels first for prefix parsing. */
export const SUBJECT_LABEL_TO_KEY: ReadonlyArray<readonly [string, SubjectKey]> = [
  ["數學A", "math_a"],
  ["數學B", "math_b"],
  ["國文", "chinese"],
  ["英文", "english"],
  ["社會", "social"],
  ["自然", "science"],
];

export const KEY_TO_LABEL: Record<SubjectKey, string> = {
  chinese: "國文", english: "英文", math_a: "數學A",
  math_b: "數學B", social: "社會", science: "自然",
};

/** GSAT levels per subject; null = not taken / not provided (never 0). */
export type GsatScores = Record<SubjectKey, number | null>;

export function emptyScores(): GsatScores {
  return { chinese: null, english: null, math_a: null, math_b: null, social: null, science: null };
}

export interface ValidationIssue {
  field: string;
  level: "error" | "warning";
  message: string;
}

/** GSAT level domain: integer 0-15, or null. Anything else is an error, not clamped. */
export function validateScores(scores: Partial<GsatScores>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const key of SUBJECT_KEYS) {
    const v = scores[key];
    if (v === null || v === undefined) continue; // missing stays missing
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 15) {
      issues.push({ field: key, level: "error", message: `${KEY_TO_LABEL[key]}級分須為 0-15 整數或 null，收到 ${String(v)}` });
    }
  }
  return issues;
}

export const SCHOOL_CODE_RE = /^[0-9]{3}$/;
export const DEPT_CODE_RE = /^[0-9]{6}$/;

export function validateCodes(schoolCode: string | null, deptCode: string | null): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (schoolCode === null || !SCHOOL_CODE_RE.test(schoolCode)) {
    issues.push({ field: "schoolCode", level: "error", message: `校碼須為 3 碼數字，收到 ${String(schoolCode)}` });
  }
  if (deptCode === null || !DEPT_CODE_RE.test(deptCode)) {
    issues.push({ field: "deptCode", level: "error", message: `系碼須為 6 碼數字，收到 ${String(deptCode)}（null 不猜測補值）` });
  }
  return issues;
}
