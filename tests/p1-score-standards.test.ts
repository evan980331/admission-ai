/**
 * P1 — CEEC five-standard dataset guards.
 *
 * Covers the failure modes the task requires: missing values, "--" placeholders,
 * a real 0, malformed rows, duplicate cells, cross-year leakage and unexpected
 * columns. Synthetic fixtures are marked research_only and use no real candidate
 * data.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LEVELS,
  SUBJECTS,
  coverageOf,
  fiveRow,
  validateYearDoc,
  type StandardsRecord,
  type StandardsYearDoc,
} from "../src/data/ceec/score-standards";

const YEAR_VALUES: Record<(typeof LEVELS)[number], number> = {
  top: 13,
  high: 12,
  average: 11,
  low: 9,
  bottom: 8,
};

function record(
  subject: (typeof SUBJECTS)[number],
  level: (typeof LEVELS)[number],
  grade: number | null,
  overrides: Partial<StandardsRecord> = {},
): StandardsRecord {
  return {
    admission_year: 112,
    exam_type: "gsat",
    subject,
    level,
    grade,
    percentile: grade === null ? null : 20,
    missing_reason: grade === null ? "not_published_or_not_applicable" : null,
    raw_text: grade === null ? "--" : String(grade),
    cross_file_status: "single_source",
    sources: ["ceec-112-score-standards#sha256:test"],
    ...overrides,
  };
}

function fullDoc(year = 112): StandardsYearDoc {
  const records: StandardsRecord[] = [];
  for (const subject of SUBJECTS) {
    for (const level of LEVELS) {
      // "math" is not part of the 112 syllabus -> stays null (missing, not 0).
      const grade = subject === "math" ? null : YEAR_VALUES[level];
      records.push(record(subject, level, grade));
    }
  }
  return {
    dataset: "ceec-score-standards-by-year",
    admission_year: year,
    exam_type: "gsat",
    records,
    cross_file: { agree: 0, conflict: 0, conflicts: [] },
    cross_claim: null,
  };
}

describe("P1 score-standards validator", () => {
  it("accepts a well-formed year document", () => {
    expect(validateYearDoc(fullDoc())).toEqual([]);
  });

  it("keeps missing values as null and never converts them to 0", () => {
    const doc = fullDoc();
    const math = doc.records.filter((r) => r.subject === "math");
    expect(math).toHaveLength(5);
    expect(math.every((r) => r.grade === null)).toBe(true);
    expect(math.some((r) => r.grade === 0)).toBe(false);
    const row = fiveRow(doc, "math");
    expect(row.top).toBeNull();
    expect(row.bottom).toBeNull();
  });

  it("distinguishes a real 0 from a missing '--'", () => {
    const doc = fullDoc();
    const zeroRec = doc.records.find((r) => r.subject === "chinese" && r.level === "bottom")!;
    zeroRec.grade = 0;
    zeroRec.raw_text = "0";
    zeroRec.missing_reason = null;
    const dashRec = doc.records.find((r) => r.subject === "english" && r.level === "bottom")!;
    dashRec.grade = null;
    dashRec.raw_text = "-----";
    dashRec.missing_reason = "not_published_or_not_applicable";

    expect(validateYearDoc(doc)).toEqual([]);
    expect(fiveRow(doc, "chinese").bottom).toBe(0);
    expect(fiveRow(doc, "english").bottom).toBeNull();
  });

  it("flags a 0 that still carries a missing_reason", () => {
    const doc = fullDoc();
    const rec = doc.records.find((r) => r.subject === "chinese" && r.level === "top")!;
    rec.grade = 0;
    rec.missing_reason = "not_published_or_not_applicable";
    const issues = validateYearDoc(doc);
    expect(issues.some((i) => i.code === "zero_without_reason")).toBe(true);
  });

  it("flags a null whose raw text is 0 (parser regression)", () => {
    const doc = fullDoc();
    const rec = doc.records.find((r) => r.subject === "social" && r.level === "high")!;
    rec.grade = null;
    rec.raw_text = "0";
    const issues = validateYearDoc(doc);
    expect(issues.some((i) => i.code === "null_with_zero_text")).toBe(true);
  });

  it("flags duplicate cells", () => {
    const doc = fullDoc();
    doc.records.push(record("chinese", "top", 12));
    const issues = validateYearDoc(doc);
    expect(issues.filter((i) => i.code === "duplicate_cell")).toHaveLength(1);
  });

  it("flags unexpected subject / level columns", () => {
    const doc = fullDoc();
    doc.records.push({
      ...record("math", "top", 10),
      subject: "geography" as never,
    });
    doc.records.push({ ...record("math", "top", 10), level: "median" as never });
    const codes = validateYearDoc(doc).map((i) => i.code);
    expect(codes).toContain("unexpected_subject");
    expect(codes).toContain("unexpected_level");
  });

  it("flags cross-year leakage inside one document", () => {
    const doc = fullDoc();
    const rec = doc.records[0];
    rec.admission_year = 113;
    const issues = validateYearDoc(doc);
    expect(issues.some((i) => i.code === "cross_file_conflict")).toBe(true);
  });

  it("flags out-of-range and non-integer grades", () => {
    const doc = fullDoc();
    const a = doc.records.find((r) => r.subject === "english" && r.level === "top")!;
    a.grade = 16;
    const b = doc.records.find((r) => r.subject === "social" && r.level === "top")!;
    b.grade = 10.5;
    const codes = validateYearDoc(doc).map((i) => i.code);
    expect(codes).toContain("grade_out_of_range");
    expect(codes).toContain("non_integer_grade");
  });

  it("flags records without any source reference", () => {
    const doc = fullDoc();
    const rec = doc.records.find((r) => r.subject === "science" && r.level === "top")!;
    rec.sources = [];
    expect(validateYearDoc(doc).some((i) => i.code === "unverified_source")).toBe(true);
  });

  it("flags non-monotonic five-standard ladders", () => {
    const doc = fullDoc();
    const rec = doc.records.find((r) => r.subject === "science" && r.level === "bottom")!;
    rec.grade = 14;
    expect(validateYearDoc(doc).some((i) => i.code === "monotonic_violation")).toBe(true);
  });

  it("reports coverage without claiming completeness", () => {
    const cov = coverageOf(fullDoc());
    expect(cov.cells_total).toBe(SUBJECTS.length * LEVELS.length);
    expect(cov.cells_with_value).toBe(30);
    expect(cov.cells_missing).toBe(5);
    expect(cov.fill_rate).toBeCloseTo(30 / 35, 5);
  });
});

describe("P1 real staging datasets (frozen official files)", () => {
  const dir = path.join(process.cwd(), "data", "processed", "ceec", "standards-by-year");
  const years = [108, 109, 110, 111, 112, 113];

  for (const year of years) {
    it(`standards-${year}.json passes every guard`, () => {
      const doc = JSON.parse(
        readFileSync(path.join(dir, `standards-${year}.json`), "utf8"),
      ) as StandardsYearDoc;
      expect(doc.admission_year).toBe(year);
      expect(validateYearDoc(doc)).toEqual([]);
      expect(doc.cross_file.conflict).toBe(0);
    });
  }

  it("113 is fully populated for the six GSAT subjects", () => {
    const doc = JSON.parse(
      readFileSync(path.join(dir, "standards-113.json"), "utf8"),
    ) as StandardsYearDoc;
    const cov = coverageOf(doc);
    expect(cov.cells_with_value).toBe(30);
    expect(cov.cells_missing).toBe(5); // the "math" column does not exist post-2021
    expect(cov.cross_claim_status).toBe("match");
  });

  it("111 english disagrees with the previously documented media-derived claim", () => {
    const doc = JSON.parse(
      readFileSync(path.join(dir, "standards-111.json"), "utf8"),
    ) as StandardsYearDoc;
    expect(doc.cross_claim?.status).toBe("mismatch");
    const english = doc.cross_claim?.mismatches.filter((m) => m.subject === "english") ?? [];
    expect(english).toHaveLength(5);
    // Official file says top=13; the older note claimed 12.
    expect(fiveRow(doc, "english").top).toBe(13);
  });
});