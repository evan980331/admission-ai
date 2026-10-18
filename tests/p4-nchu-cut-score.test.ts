/**
 * P4 — NCHU 第一階段篩選最低級分 (stage-1 cut score).
 *
 * Batch 4 found this sheet is a MULTI-YEAR comparison, not a single-year
 * result. These tests lock the separation:
 *   - only the column labelled with the file's own year is that year's actual;
 *   - other-year columns are restatements and never become another year's value;
 *   - restatements published later must agree with the earlier file's own value
 *     (an independent cross-check that does not rely on the parser's own maths);
 *   - rows without an own-year value stay null with a reason;
 *   - 112-115 do not publish this sheet at all.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface CutRow {
  admission_year: number;
  admission_channel: string;
  data_type: string;
  department_name: string;
  department_code: string | null;
  layout: string;
  stage1_cut_score: number | null;
  stage1_cut_score_scope: string;
  stage1_cut_score_by_quota_type: Record<string, number> | null;
  restated_other_years: Record<string, number> | null;
  subjects_stage1: string | null;
  source_sheet: string;
  source_row_index: number;
  source_columns_used: number[];
  source_column_labels: Record<string, string> | null;
  raw_values: string[];
  verification_status: string;
  missing_reason: string | null;
}

interface YearDoc {
  admission_year: number;
  source_sha256: string;
  records: Record<string, CutRow[]>;
}

const YEARS = [106, 107, 108, 109, 110, 111, 112, 113, 114, 115];
const PUBLISHED = [106, 107, 108, 109, 110, 111];
const NOT_PUBLISHED = [112, 113, 114, 115];

const load = (year: number): YearDoc =>
  JSON.parse(
    readFileSync(
      path.join(process.cwd(), "data", "processed", "results", `nchu-selection-${year}.json`),
      "utf8",
    ),
  ) as YearDoc;

const cutOf = (year: number): CutRow[] => load(year).records.stage1_cut_score ?? [];

describe("P4 NCHU stage-1 cut score — publication window", () => {
  it("publishes the sheet for 106-111 only", () => {
    for (const year of PUBLISHED) {
      expect(cutOf(year).length).toBeGreaterThan(20);
    }
  });

  it("does not invent rows for 112-115, where the school stopped publishing it", () => {
    for (const year of NOT_PUBLISHED) {
      expect(cutOf(year).length).toBe(0);
    }
  });
});

describe("P4 NCHU stage-1 cut score — own year vs restatement", () => {
  it("marks every value as the own-academic-year actual", () => {
    for (const year of PUBLISHED) {
      for (const r of cutOf(year)) {
        if (r.stage1_cut_score === null) {
          expect(r.stage1_cut_score_scope).toBe("own_year_value_absent");
          expect(r.verification_status).toBe("parse_failed");
          expect(r.missing_reason).toBeTruthy();
          continue;
        }
        expect(r.stage1_cut_score_scope).toBe("own_academic_year_actual");
        expect(r.verification_status).toBe("verified_result");
        expect(r.missing_reason).toBeNull();
      }
    }
  });

  it("never records a restated column as this year's score", () => {
    for (const year of PUBLISHED) {
      for (const r of cutOf(year)) {
        for (const [restatedYear, value] of Object.entries(r.restated_other_years ?? {})) {
          // the restated year must never equal the file's own year
          expect(String(restatedYear)).not.toBe(String(year));
          if (r.stage1_cut_score !== null && value === r.stage1_cut_score) {
            // a coincidence is allowed, but the columns are recorded separately
            expect(r.source_columns_used).not.toContain(-1);
          }
        }
      }
    }
  });

  it("records which source column each value came from", () => {
    for (const year of PUBLISHED) {
      for (const r of cutOf(year)) {
        if (r.stage1_cut_score === null) continue;
        expect(r.source_columns_used.length).toBeGreaterThan(0);
        expect(r.source_column_labels).toBeTruthy();
        for (const c of r.source_columns_used) {
          expect(r.source_column_labels![String(c)]).toBeTruthy();
          expect(r.raw_values[c]).toBe(String(r.stage1_cut_score));
        }
      }
    }
  });
});

describe("P4 NCHU stage-1 cut score — cross-file agreement (independent check)", () => {
  it("later files restate earlier years exactly as those files reported them", () => {
    // 109 restates 108, 110 restates 109, 111 restates 110, 107 restates 106.
    // This compares TWO DIFFERENT source files and does not use the parser's
    // own arithmetic, so it is a genuine external consistency check.
    const pairs: Array<[number, number]> = [
      [107, 106], [109, 108], [110, 109], [111, 110],
    ];
    let compared = 0;
    for (const [fileYear, restatedYear] of pairs) {
      const own = new Map(
        cutOf(restatedYear)
          .filter((r) => r.stage1_cut_score !== null)
          .map((r) => [r.department_name, r.stage1_cut_score as number]),
      );
      for (const r of cutOf(fileYear)) {
        const restated = r.restated_other_years?.[String(restatedYear)];
        if (restated === undefined) continue;
        const mine = own.get(r.department_name);
        if (mine === undefined) continue;
        compared += 1;
        expect({ dept: r.department_name, value: restated, mine }).toEqual({
          dept: r.department_name, value: mine, mine,
        });
      }
    }
    expect(compared).toBeGreaterThan(50);
  });
});

describe("P4 NCHU stage-1 cut score — rows, gaps and duplicates", () => {
  it("keeps one row per department name per year (no duplicated departments)", () => {
    for (const year of PUBLISHED) {
      const names = cutOf(year).map((r) => r.department_name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("keeps sub-group rows (e.g. APCS) instead of dropping them silently", () => {
    const all = PUBLISHED.flatMap((y) => cutOf(y));
    const withParen = all.filter((r) => r.department_name.includes("("));
    expect(withParen.length).toBeGreaterThan(0);
    for (const r of withParen) {
      expect(r.raw_values.length).toBeGreaterThan(0);
    }
  });

  it("never backfills a missing cut score with 0", () => {
    for (const year of PUBLISHED) {
      for (const r of cutOf(year)) {
        if (r.stage1_cut_score !== null) {
          expect(typeof r.stage1_cut_score).toBe("number");
          continue;
        }
        expect(r.stage1_cut_score).toBeNull();
        expect(r.stage1_cut_score_by_quota_type ?? {}).not.toHaveProperty("general", 0);
        expect(r.missing_reason).toBeTruthy();
      }
    }
  });

  it("reports rows whose own-year column exists but is blank", () => {
    const blanks = PUBLISHED.flatMap((y) =>
      cutOf(y)
        .filter((r) => r.stage1_cut_score === null)
        .map((r) => ({ year: y, r })));
    expect(blanks.length).toBeGreaterThan(0);
    for (const { year, r } of blanks) {
      expect(r.verification_status).toBe("parse_failed");
      expect(r.stage1_cut_score_scope).toBe("own_year_value_absent");
      expect(r.raw_values.join("|")).toBeTruthy();
      // the sheet is still listed in provenance
      expect(r.source_sheet.length).toBeGreaterThan(0);
      expect(year).toBeGreaterThanOrEqual(106);
    }
  });

  it("covers a wide year span and more than 40 departments", () => {
    const total = PUBLISHED.reduce((s, y) => s + cutOf(y).length, 0);
    expect(PUBLISHED).toHaveLength(6);
    expect(total).toBeGreaterThan(240);
  });
});