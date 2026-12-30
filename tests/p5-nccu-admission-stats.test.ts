/**
 * P5 — NCCU official 招生情況統計表 datasets (105-115, 109 not published).
 *
 * Guards: only DERIVED columns are typed (quota / primary / admit_rate proven by
 * an arithmetic identity), everything else stays raw and unverified; provenance
 * is complete; no personal data; no cross-year leakage; missing years are
 * reported rather than invented.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface Record {
  admission_year: number;
  admission_channel: string;
  school_code: string;
  department_code: string;
  department_name: string | null;
  quota: number | null;
  primary_admitted: number | null;
  admit_rate: number | null;
  raw_tokens: string[];
  field_definitions_verified: boolean;
  verification_status: string;
  missing_reason: string | null;
  source_type: string;
  source_url: string;
}

interface YearDoc {
  admission_year: number;
  school_code: string;
  source_type: string;
  source_file: string;
  source_sha256: string;
  column_mapping: { [section: string]: YearMapping | null } | null;
  records: Record[];
}

interface YearMapping {
  quota_index: number;
  primary_index: number;
  agreement: number;
  rows_tested: number;
}

interface Coverage {
  years: {
    [year: string]: {
      status?: string;
      reason?: string;
      records?: number;
      records_with_primary_count?: number;
      records_with_verified_columns?: number;
      records_partial?: number;
      duplicate_rows_dropped?: number;
      column_mapping?: { [section: string]: YearMapping | null } | null;
    };
  };
}

const DIR = path.join(process.cwd(), "data", "processed", "results");
const PUBLISHED = [105, 106, 107, 108, 110, 111, 112, 113, 114, 115];

function load(year: number): YearDoc {
  return JSON.parse(
    readFileSync(path.join(DIR, `nccu-admission-${year}.json`), "utf8"),
  ) as YearDoc;
}

const coverage = JSON.parse(
  readFileSync(path.join(DIR, "nccu-coverage.json"), "utf8"),
) as Coverage;

describe("P5 NCCU admission-stats datasets", () => {
  it("covers nine published years and marks 109 as not published", () => {
    expect(Object.keys(coverage.years)).toHaveLength(11);
    for (const year of PUBLISHED) {
      expect(coverage.years[String(year)]?.status).toBe("ok");
    }
    expect(coverage.years["109"]?.status).toBe("not_public");
    expect(coverage.years["109"]?.reason).toBeTruthy();
  });

  it("keeps full provenance on every record", () => {
    for (const year of PUBLISHED) {
      const doc = load(year);
      expect(doc.source_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(doc.source_type).toBe("university");
      for (const r of doc.records) {
        expect(r.admission_year).toBe(year);
        expect(r.school_code).toBe("006");
        expect(r.admission_channel).toBe("application");
        expect(r.source_url).toContain("aca.nccu.edu.tw");
        expect(r.department_code).toMatch(/^\d{6}$/);
      }
    }
  });

  it("types only the rows whose columns are proven arithmetically", () => {
    for (const year of PUBLISHED) {
      const doc = load(year);
      const mappings = doc.column_mapping!;
      const agreements = Object.values(mappings)
        .filter((m): m is NonNullable<typeof m> => m !== null)
        .map((m) => m.agreement);
      expect(agreements.length).toBeGreaterThan(0);
      for (const a of agreements) expect(a).toBeGreaterThanOrEqual(0.8);

      for (const r of doc.records) {
        if (r.field_definitions_verified) {
          expect(typeof r.quota).toBe("number");
          expect(typeof r.primary_admitted).toBe("number");
          expect(r.verification_status).toBe("verified_result");
          expect(r.missing_reason).toBeNull();
        } else {
          // a row we could not prove is NEVER force-fitted
          expect(r.quota).toBeNull();
          expect(r.primary_admitted).toBeNull();
          expect(r.verification_status).toBe("partial_result");
          expect(r.missing_reason).toBeTruthy();
        }
        // raw columns are never dropped, proven or not
        expect(r.raw_tokens.length).toBeGreaterThan(1);
      }
    }
  });

  it("keeps the vast majority of rows fully typed", () => {
    const total = PUBLISHED.reduce(
      (sum, y) => sum + (coverage.years[String(y)]?.records ?? 0), 0);
    const verified = PUBLISHED.reduce(
      (sum, y) => sum + (coverage.years[String(y)]?.records_with_verified_columns ?? 0), 0);
    expect(verified / total).toBeGreaterThan(0.9);
  });

  it("satisfies admit_rate == primary / quota on every record", () => {
    for (const year of PUBLISHED) {
      for (const r of load(year).records) {
        if (!r.quota || r.admit_rate === null) continue;
        const derived = r.primary_admitted! / r.quota;
        expect(Math.abs(derived - r.admit_rate)).toBeLessThan(0.005);
      }
    }
  });

  it("keeps primary_admitted within quota", () => {
    for (const year of PUBLISHED) {
      for (const r of load(year).records) {
        if (!r.field_definitions_verified) continue;
        expect(r.primary_admitted!).toBeLessThanOrEqual(r.quota!);
      }
    }
  });

  it("never duplicates a department inside a year", () => {
    for (const year of PUBLISHED) {
      const codes = load(year).records.map((r) => r.department_code);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });

  it("contains no candidate-level or personal data", () => {
    for (const year of PUBLISHED) {
      const text = JSON.stringify(load(year));
      expect(text).not.toMatch(/應試號碼|准考證|身分證|姓名/);
      expect(text).not.toMatch(/TEST-TPU|TEST-CS|p1-test-seed/);
    }
  });

  it("delivers a meaningful volume of real result rows", () => {
    const total = PUBLISHED.reduce(
      (sum, y) => sum + (coverage.years[String(y)]?.records ?? 0),
      0,
    );
    expect(total).toBeGreaterThanOrEqual(300);
    const withPrimary = PUBLISHED.reduce(
      (sum, y) => sum + (coverage.years[String(y)]?.records_with_primary_count ?? 0),
      0,
    );
    expect(withPrimary).toBeGreaterThanOrEqual(total * 0.9);
  });
});