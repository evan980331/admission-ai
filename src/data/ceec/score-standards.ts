/**
 * P1 — CEEC five-standard staging dataset guards (offline, no DB, no network).
 *
 * The staging datasets live in data/processed/ceec/standards-by-year/*.json and
 * are produced by scripts/p1-parse-ceec-standards.py + scripts/p1-verify-standards.py
 * from official CEEC .xls files frozen under data/raw/official/ceec/<year>/.
 *
 * This module is the fail-closed validator used by both the batch report and the
 * tests. It never mutates values and never fills gaps.
 */

export const LEVELS = ["top", "high", "average", "low", "bottom"] as const;
export type Level = (typeof LEVELS)[number];

export const SUBJECTS = [
  "chinese",
  "english",
  "math",
  "math_a",
  "math_b",
  "social",
  "science",
] as const;
export type Subject = (typeof SUBJECTS)[number];

export type VerificationStatus =
  | "verified_result"
  | "partial_result"
  | "rules_only"
  | "not_public"
  | "source_unresolved"
  | "parse_failed";

export interface StandardsRecord {
  admission_year: number;
  exam_type: string;
  subject: Subject;
  level: Level;
  /** null means "missing", never 0. */
  grade: number | null;
  percentile: number | null;
  missing_reason: string | null;
  raw_text?: string;
  cross_file_status?: string;
  sources?: string[];
  [extra: string]: unknown;
}

export interface StandardsYearDoc {
  dataset: string;
  admission_year: number;
  exam_type: string;
  records: StandardsRecord[];
  cross_file: { agree: number; conflict: number; conflicts: unknown[] };
  cross_claim: {
    status: "match" | "mismatch" | "no_prior_claim";
    mismatch_count: number;
    mismatches: Array<{ subject: string; level: string; prior_claim: number; official: number }>;
  } | null;
}

export interface ValidationIssue {
  code:
    | "duplicate_cell"
    | "missing_year"
    | "unexpected_subject"
    | "unexpected_level"
    | "grade_out_of_range"
    | "zero_without_reason"
    | "null_with_zero_text"
    | "non_integer_grade"
    | "unverified_source"
    | "cross_file_conflict"
    | "monotonic_violation";
  detail: string;
  cell?: string;
}

const GRADE_MIN = 0;
const GRADE_MAX = 15;

export function cellKey(subject: Subject, level: Level): string {
  return `${subject}|${level}`;
}

/**
 * A grade of 0 is legal in the GSAT scale but MUST be distinguishable from
 * "missing". The parser maps every placeholder ("--", "", "---") to null, so a 0
 * carrying a missing_reason is a corruption signal.
 */
function validateZeroHandling(record: StandardsRecord): ValidationIssue | null {
  if (record.grade === 0 && record.missing_reason) {
    return {
      code: "zero_without_reason",
      detail: `grade 0 must not carry missing_reason (${record.missing_reason})`,
      cell: cellKey(record.subject, record.level),
    };
  }
  if (record.grade === null && record.raw_text === "0") {
    return {
      code: "null_with_zero_text",
      detail: "raw cell is 0 but parsed grade is null",
      cell: cellKey(record.subject, record.level),
    };
  }
  return null;
}

export function validateYearDoc(doc: StandardsYearDoc): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (typeof doc.admission_year !== "number" || doc.admission_year < 100) {
    issues.push({ code: "missing_year", detail: `bad admission_year: ${String(doc.admission_year)}` });
  }
  if (!Array.isArray(doc.records)) {
    issues.push({ code: "missing_year", detail: "records is not an array" });
    return issues;
  }

  const seen = new Set<string>();
  for (const record of doc.records) {
    const key = cellKey(record.subject, record.level);
    if (seen.has(key)) {
      issues.push({ code: "duplicate_cell", detail: `duplicate ${key}`, cell: key });
    }
    seen.add(key);

    if (!(SUBJECTS as readonly string[]).includes(record.subject)) {
      issues.push({ code: "unexpected_subject", detail: `subject=${record.subject}`, cell: key });
    }
    if (!(LEVELS as readonly string[]).includes(record.level)) {
      issues.push({ code: "unexpected_level", detail: `level=${record.level}`, cell: key });
    }
    if (record.admission_year !== doc.admission_year) {
      issues.push({
        code: "cross_file_conflict",
        detail: `record year ${record.admission_year} != doc year ${doc.admission_year}`,
        cell: key,
      });
    }
    if (record.grade !== null) {
      if (!Number.isInteger(record.grade)) {
        issues.push({ code: "non_integer_grade", detail: `grade=${record.grade}`, cell: key });
      }
      if (record.grade < GRADE_MIN || record.grade > GRADE_MAX) {
        issues.push({ code: "grade_out_of_range", detail: `grade=${record.grade}`, cell: key });
      }
    }
    if (!record.sources || record.sources.length === 0) {
      issues.push({ code: "unverified_source", detail: "record has no source reference", cell: key });
    }
    const zeroIssue = validateZeroHandling(record);
    if (zeroIssue) issues.push(zeroIssue);
  }

  // Monotonicity: top >= high >= average >= low >= bottom within one subject.
  for (const subject of SUBJECTS) {
    const values = LEVELS.map((level) => {
      const rec = doc.records.find((r) => r.subject === subject && r.level === level);
      return rec && rec.grade !== null ? rec.grade : null;
    });
    for (let i = 0; i + 1 < values.length; i += 1) {
      const a = values[i];
      const b = values[i + 1];
      if (a !== null && b !== null && b > a) {
        issues.push({
          code: "monotonic_violation",
          detail: `${subject}: ${LEVELS[i]}=${a} < ${LEVELS[i + 1]}=${b}`,
          cell: cellKey(subject, LEVELS[i + 1]),
        });
      }
    }
  }

  if (doc.cross_file && doc.cross_file.conflict > 0) {
    issues.push({
      code: "cross_file_conflict",
      detail: `${doc.cross_file.conflict} conflicting cells between official files`,
    });
  }

  return issues;
}

/** Coverage summary used by the batch report (never claims completeness). */
export function coverageOf(doc: StandardsYearDoc) {
  const total = SUBJECTS.length * LEVELS.length;
  const filled = doc.records.filter((r) => r.grade !== null).length;
  return {
    admission_year: doc.admission_year,
    cells_total: total,
    cells_with_value: filled,
    cells_missing: total - filled,
    fill_rate: total === 0 ? 0 : filled / total,
    missing_cells: doc.records
      .filter((r) => r.grade === null)
      .map((r) => ({ subject: r.subject, level: r.level, missing_reason: r.missing_reason })),
    cross_file_agree: doc.cross_file?.agree ?? 0,
    cross_file_conflict: doc.cross_file?.conflict ?? 0,
    cross_claim_status: doc.cross_claim?.status ?? "no_prior_claim",
  };
}

/**
 * Five-standards table per subject, with null preserved (used by eligibility
 * checks later). Subjects that are not part of a year's syllabus return nulls
 * instead of being silently dropped.
 */
export function fiveRow(doc: StandardsYearDoc, subject: Subject) {
  const row: Record<Level, number | null> = {
    top: null,
    high: null,
    average: null,
    low: null,
    bottom: null,
  };
  for (const rec of doc.records) {
    if (rec.subject === subject) row[rec.level] = rec.grade;
  }
  return row;
}