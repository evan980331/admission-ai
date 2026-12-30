/**
 * P3/P4 — official university result datasets (NCHU, 106-115).
 *
 * These are the first REAL application-pipeline results in the project:
 *   stage1_screening_result : applicants + stage-1 passers per department
 *   admission_outcome       : primary/waitlist counts and their minimum scores
 *   stage1_cut_score        : the grade line actually applied in stage 1
 *   screening_rule          : announced rules (must stay separate)
 *
 * Guards: result/rule separation, per-year identity, 0 vs null, duplicates,
 * cross-year isolation, provenance completeness, TEST isolation.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type SheetKind =
  | "stage1_screening_result"
  | "stage1_and_stage2_result"
  | "admission_outcome"
  | "stage1_cut_score"
  | "screening_rule"
  | "stars_result";

interface BaseRecord {
  admission_year: number;
  admission_channel: string;
  data_type: SheetKind;
  department_code: string | null;
  department_name: string | null;
  school_code: string;
  source_type: string;
  source_name: string;
  source_url: string;
  sheet: string;
  verification_status: string;
  missing_reason?: string | null;
  [key: string]: unknown;
}

interface YearDoc {
  dataset: string;
  admission_year: number;
  school_code: string;
  source_type: string;
  source_url: string;
  source_sha256: string;
  retrieved_at: string;
  parser_version: string;
  records_by_type: Record<string, number>;
  records: Record<SheetKind, BaseRecord[]>;
}

const DIR = path.join(process.cwd(), "data", "processed", "results");
const YEARS = [106, 107, 108, 109, 110, 111, 112, 113, 114, 115];

function load(year: number): YearDoc {
  return JSON.parse(
    readFileSync(path.join(DIR, `nchu-selection-${year}.json`), "utf8"),
  ) as YearDoc;
}

const RESULT_TYPES: SheetKind[] = [
  "stage1_screening_result",
  "stage1_and_stage2_result",
  "admission_outcome",
  "stars_result",
];

describe("P3/P4 NCHU result datasets", () => {
  it("covers ten consecutive years with full provenance", () => {
    for (const year of YEARS) {
      const doc = load(year);
      expect(doc.admission_year).toBe(year);
      expect(doc.source_type).toBe("university");
      expect(doc.source_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(doc.retrieved_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(doc.parser_version).toBeTruthy();
      expect(doc.source_url).toContain("oaa.nchu.edu.tw");
      for (const record of Object.values(doc.records).flat()) {
        expect(record.admission_year).toBe(year);
        expect(record.source_type).toBe("university");
        expect(record.source_url).toBeTruthy();
      }
    }
  });

  it("separates results from rules in every file", () => {
    for (const year of YEARS) {
      const doc = load(year);
      for (const kind of Object.keys(doc.records) as SheetKind[]) {
        for (const record of doc.records[kind]) {
          expect(record.data_type).toBe(kind);
          if (kind === "screening_rule") {
            // rules must never carry outcome counters
            expect(record.stage1_passed).toBeUndefined();
            expect(record.primary_admitted).toBeUndefined();
            expect(record.waitlist_admitted).toBeUndefined();
            expect(record.verification_status).toBe("rules_only");
          }
          if (kind === "stage1_cut_score") {
            expect(record.primary_admitted).toBeUndefined();
          }
        }
      }
    }
  });

  it("keeps the application and stars channels apart", () => {
    for (const year of YEARS) {
      const doc = load(year);
      for (const record of doc.records.admission_outcome) {
        expect(["application", "stars"]).toContain(record.admission_channel);
      }
      const stars = doc.records.stars_result ?? [];
      for (const record of stars) {
        expect(record.admission_channel).toBe("stars");
      }
    }
  });

  it("publishes stage-1 applicants AND passers with a real denominator", () => {
    let total = 0;
    for (const year of YEARS) {
      const rows = doc1(year);
      for (const r of rows) {
        expect(typeof r.stage1_applicants).toBe("number");
        expect(typeof r.stage1_passed).toBe("number");
        expect(r.stage1_passed as number).toBeLessThanOrEqual(r.stage1_applicants as number);
        expect(r.verification_status).toBe("verified_result");
      }
      total += rows.length;
    }
    expect(total).toBeGreaterThan(400);
  });

  it("publishes primary and waitlist outcomes with their own minimum scores", () => {
    let total = 0;
    for (const year of YEARS) {
      const doc = load(year);
      const app = doc.records.admission_outcome.filter(
        (r) => r.admission_channel === "application",
      );
      for (const r of app) {
        expect(typeof r.primary_admitted).toBe("number");
        expect(r.verification_status).toBe("verified_result");
        // A waitlist minimum score can never be higher than the primary one.
        if (typeof r.primary_min_score === "number" && typeof r.waitlist_min_score === "number") {
          expect(r.waitlist_min_score as number).toBeLessThanOrEqual(
            r.primary_min_score as number,
          );
        }
        // A null score must be declared missing, never silently zero.
        if (r.primary_min_score === null || r.primary_min_score === undefined) {
          expect(r.primary_admitted as number).toBe(0);
        }
      }
      total += app.length;
    }
    expect(total).toBeGreaterThan(400);
  });

  it("keeps 0 distinct from null for every count column", () => {
    for (const year of YEARS) {
      const doc = load(year);
      for (const r of doc.records.stage1_screening_result) {
        if (r.stage1_passed === 0) {
          expect(r.missing_reason ?? null).toBeNull();
        }
        if (r.stage1_passed === null) {
          expect(r.missing_reason).toBeTruthy();
        }
      }
    }
  });

  it("has no duplicate department rows inside a year file", () => {
    for (const year of YEARS) {
      for (const kind of RESULT_TYPES) {
        const rows = load(year).records[kind] ?? [];
        const seen = new Map<string, number>();
        for (const r of rows) {
          const key = `${r.admission_channel}|${r.department_code ?? r.department_name}`;
          seen.set(key, (seen.get(key) ?? 0) + 1);
        }
        const dupes = [...seen.entries()].filter(([, n]) => n > 1);
        expect(dupes, `${year}/${kind} duplicates`).toHaveLength(0);
      }
    }
  });

  it("marks department identity honestly", () => {
    for (const year of YEARS) {
      for (const r of load(year).records.admission_outcome) {
        if (r.department_code === null) {
          expect(r.department_name).toBeTruthy();
        } else {
          expect(r.department_code).toMatch(/^\d{6}$/);
        }
      }
    }
  });

  it("never smuggles TEST seeds or personal data in", () => {
    for (const year of YEARS) {
      const text = JSON.stringify(load(year));
      expect(text).not.toMatch(/TEST-TPU|TEST-CS|p1-test-seed/);
      expect(text).not.toMatch(/身分證|身份證|出生年月日/);
    }
  });
});

function doc1(year: number) {
  return load(year).records.stage1_screening_result;
}