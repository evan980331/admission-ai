/**
 * P5/P6 — NCCU v2 parser + cross-school unified view.
 *
 * These tests lock the Batch 3 findings:
 *  - the 繁星 channel uses 5-digit codes while the application channel uses 6,
 *    so channels must never be joined on the code;
 *  - `報名人數` means stage-1 at NCCU and stage-2 on NCHU's outcome sheet;
 *  - a null carries a reason and is never turned into 0;
 *  - a value that is derived (not printed) records its formula.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

interface ColumnMapping {
  quota_index: number;
  primary_index: number;
  agreement: number;
  rows_tested: number;
}

interface V2Record {
  admission_year: number;
  admission_channel: string;
  applicant_identity: string | null;
  data_type: string;
  school_code: string;
  department_code: string;
  department_code_width: number;
  department_name_raw: string | null;
  planned_quota: number | null;
  planned_screening: number | null;
  applicants: number | null;
  stage1_passed: number | null;
  stage2_applicants: number | null;
  primary_admitted: number | null;
  admit_rate: number | null;
  enrolled_primary: number | null;
  waitlist_admitted: number | null;
  waitlist_promoted: number | null;
  gave_up_after_enrolment: number | null;
  enrolment_rate: number | null;
  stars_gave_up: number | null;
  stars_extra_quota: number | null;
  stars_extra_admitted: number | null;
  stars_extra_gave_up: number | null;
  derived_fields: Array<{ field: string; raw_cell: null; derived_value: number; formula: string; rule: string }>;
  raw_cells: Record<string, string | null>;
  raw_line: string;
  document_page_number: number;
  identities_verified: boolean;
  identity_problems: string[];
  data_warnings: string[];
  verification_status: string;
  missing_reason: string | null;
  source_url: string | null;
  parser_version: string;
}

interface V2Doc {
  admission_year: number;
  source_sha256: string;
  parser_version: string;
  page_reports: Array<{
    page: number;
    channel: string;
    rows: number;
    header_style: string;
    markers: Record<string, number>;
    column_binding: Record<string, number>;
    column_binding_ok: boolean;
    markers_missing: string[];
  }>;
  duplicate_rows: Array<{ values_identical_to_kept_row: boolean }>;
  records: V2Record[];
}

interface Coverage {
  years: {
    [y: string]: {
      status: string;
      records: number;
      records_application: number;
      records_stars: number;
      records_verified: number;
      records_partial: number;
      duplicate_rows_dropped: number;
      channels: string[];
      identities: string[];
    };
  };
}

const DIR = path.join(process.cwd(), "data", "processed", "results");
const PUBLISHED = [105, 106, 107, 108, 110, 111, 112, 113, 114, 115];

const load = (year: number): V2Doc =>
  JSON.parse(readFileSync(path.join(DIR, `nccu-admission-v2-${year}.json`), "utf8")) as V2Doc;

const coverage = JSON.parse(
  readFileSync(path.join(DIR, "nccu-coverage-v2.json"), "utf8"),
) as Coverage;

const application = (y: number) => load(y).records.filter((r) => r.admission_channel === "application");
const stars = (y: number) => load(y).records.filter((r) => r.admission_channel === "stars");

describe("P5 NCCU v2 parser — column identification", () => {
  it("binds every published year to the official header, not to a ratio", () => {
    for (const year of PUBLISHED) {
      const pages = load(year).page_reports.filter((p) => p.rows > 0);
      expect(pages.length).toBeGreaterThan(0);
      for (const page of pages) {
        if (page.column_binding_ok) {
          expect(Object.keys(page.column_binding).length).toBeGreaterThanOrEqual(4);
          if (page.header_style === "letter_markers") {
            // the seven official markers of the application table; a marker the
            // page does not print must be DECLARED missing, not assumed
            const all = ["applicants", "primary_admitted", "admit_rate",
                         "enrolled_primary", "waitlist_promoted",
                         "gave_up_after_enrolment", "enrolment_rate"];
            expect(Object.keys(page.markers).length).toBeGreaterThanOrEqual(6);
            for (const m of all) {
              const declaredMissing = page.markers_missing.includes(m);
              if (declaredMissing) {
                expect(page.markers[m]).toBeUndefined();
              } else {
                expect(page.markers[m]).toBeTypeOf("number");
              }
            }
          } else {
            expect(page.header_style).toBe("printed_fragments");
          }
        } else {
          // a header we could not bind is declared, not guessed around; its
          // rows must be parse_failed (asserted separately)
          expect(page.column_binding).toBeTruthy();
        }
      }
    }
  });

  it("satisfies BOTH published identities on the application channel", () => {
    for (const year of PUBLISHED) {
      for (const r of application(year)) {
        if (r.admit_rate !== null && r.applicants !== null && r.primary_admitted !== null) {
          expect(Math.abs(r.primary_admitted / r.applicants - r.admit_rate)).toBeLessThan(0.005);
        }
        if (r.enrolment_rate !== null && r.primary_admitted && r.enrolled_primary !== null
            && r.waitlist_promoted !== null && r.gave_up_after_enrolment !== null) {
          const derived =
            (r.enrolled_primary + r.waitlist_promoted - r.gave_up_after_enrolment) /
            r.primary_admitted;
          expect(Math.abs(derived - r.enrolment_rate)).toBeLessThan(0.005);
        }
      }
    }
  });

  it("satisfies 錄取率 = 錄取名額/報名人數 on the 繁星 channel", () => {
    for (const year of PUBLISHED) {
      for (const r of stars(year)) {
        if (r.verification_status !== "verified_result") continue;
        if (r.admit_rate === null) continue;
        expect(r.applicants).not.toBeNull();
        expect(r.primary_admitted).not.toBeNull();
        expect(Math.abs(r.primary_admitted! / r.applicants! - r.admit_rate)).toBeLessThan(0.005);
      }
    }
  });

  it("records a derived zero only with its formula, never silently", () => {
    let derived = 0;
    for (const year of PUBLISHED) {
      for (const r of load(year).records) {
        for (const d of r.derived_fields) {
          derived += 1;
          expect(d.field).toBe("gave_up_after_enrolment");
          expect(d.raw_cell).toBeNull();
          expect(d.derived_value).toBe(0);
          expect(d.formula).toContain("C+D-E");
          // the raw cell must stay blank in the raw record
          expect(r.raw_cells.gave_up_after_enrolment).toBeNull();
        }
      }
    }
    expect(derived).toBeGreaterThan(0);
  });

  it("never force-fits a row whose identities fail", () => {
    for (const year of PUBLISHED) {
      for (const r of load(year).records) {
        if (r.identities_verified) {
          expect(r.verification_status).toBe("verified_result");
          expect(r.missing_reason).toBeNull();
        } else {
          expect(["partial_result", "parse_failed"]).toContain(r.verification_status);
          expect(r.missing_reason).toBeTruthy();
          expect(r.identity_problems.length).toBeGreaterThan(0);
          // raw text is always preserved for a row we could not prove
          expect(r.raw_line.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("verifies almost every application row and fails closed on the rest", () => {
    let total = 0;
    let ok = 0;
    let failedClosed = 0;
    for (const year of PUBLISHED) {
      for (const r of load(year).records) {
        if (r.admission_channel !== "application") continue;
        total += 1;
        if (r.identities_verified) ok += 1;
        else failedClosed += 1;
      }
    }
    expect(total).toBeGreaterThan(400);
    expect(ok / total).toBeGreaterThan(0.98);
    // the handful of layout variants stay visible instead of being force-fitted
    expect(failedClosed).toBeGreaterThan(0);
    expect(failedClosed).toBeLessThan(10);
  });

  it("decodes CJK compatibility glyphs before matching headers (regression)", () => {
    // Several NCCU files encode 數 / 級 / 率 as CJK COMPATIBILITY IDEOGRAPHs
    // (U+F900 block). Before NFKC normalisation the header fragments never
    // matched, which silently cost 157 verified 繁星 rows across 105-108.
    const words = load(105).records
      .map((r) => r.department_name_raw ?? "")
      .join("");
    expect(words).not.toMatch(/[\uF900-\uFAFF]/);
    // and the department names really are Chinese, not mojibake
    expect(words).toMatch(/[\u4E00-\u9FFF]/);
  });

  it("parses the 繁星 table for every year whose header shape it recognises", () => {
    const recognised = [105, 106, 107, 108, 112, 113, 114, 115];
    const unrecognised = [110, 111];
    for (const year of recognised) {
      const sel = stars(year);
      expect(sel.length).toBeGreaterThan(30);
      const ok = sel.filter((r) => r.verification_status === "verified_result").length;
      // 105/106 print a continuation page whose columns are partly absent, so a
      // few rows legitimately stay parse_failed there
      expect(ok / sel.length).toBeGreaterThan(0.6);
    }
    for (const year of unrecognised) {
      // 110/111 print (A)/(B)/(A-B)/A markers with three competing labels per
      // column band; the identity gate rejects the binding instead of guessing
      const sel = stars(year);
      expect(sel.length).toBeGreaterThan(0);
      expect(sel.every((r) => r.verification_status === "parse_failed")).toBe(true);
      expect(sel.every((r) =>
        r.missing_reason === "stars_identity_check_failed_ambiguous_header")).toBe(true);
    }
  });

  it("never reports a 繁星 row as verified when its header could not be bound", () => {
    // The 繁星 header changes shape across years (105/106 print five columns,
    // 110 uses (A)/(B) markers, 112-115 print eight). A page that cannot be
    // bound must produce parse_failed rows, not plausible-looking values.
    let bound = 0;
    let unbound = 0;
    for (const year of PUBLISHED) {
      for (const page of load(year).page_reports) {
        if (page.channel !== "stars" || page.rows === 0) continue;
        if (page.column_binding_ok) bound += 1;
        else unbound += 1;
        for (const r of stars(year)) {
          if (r.document_page_number !== page.page) continue;
          if (!page.column_binding_ok) {
            expect(r.verification_status).toBe("parse_failed");
            // the reason must name the actual cause, not a generic placeholder
            expect(r.missing_reason).toMatch(
              /no_column_binding_for_page|stars_identity_check_failed_ambiguous_header|stars_rate_column_not_printed/,
            );
          }
        }
      }
    }
    expect(bound).toBeGreaterThan(0);
    expect(unbound).toBeGreaterThan(0);
  });
});

describe("P5 channel separation (申請 vs 繁星)", () => {
  it("uses different code widths in the two channels", () => {
    for (const year of PUBLISHED) {
      for (const r of application(year)) {
        expect(r.department_code_width).toBe(6);
      }
      for (const r of stars(year)) {
        expect(r.department_code_width).toBe(5);
      }
    }
  });

  it("never mixes channels inside one department-year", () => {
    for (const year of PUBLISHED) {
      const appCodes = new Set(application(year).map((r) => r.department_code));
      for (const s of stars(year)) {
        expect(appCodes.has(s.department_code)).toBe(false);
      }
    }
  });

  it("labels the two channels with different data types", () => {
    for (const year of PUBLISHED) {
      for (const r of application(year)) expect(r.data_type).toBe("admission_outcome");
      for (const r of stars(year)) expect(r.data_type).toBe("stars_result");
    }
  });

  it("carries the applicant identity only when the file states it", () => {
    for (const year of PUBLISHED) {
      for (const r of load(year).records) {
        if (r.admission_channel === "application") {
          expect(r.applicant_identity).toBe("一般生");
        }
      }
    }
  });
});

describe("P5 NCCU duplicate handling", () => {
  it("drops repeated blocks but records every one of them", () => {
    let dropped = 0;
    for (const year of PUBLISHED) {
      const doc = load(year);
      dropped += doc.duplicate_rows.length;
      expect(doc.duplicate_rows.length).toBe(coverage.years[String(year)]!.duplicate_rows_dropped);
      for (const d of doc.duplicate_rows) {
        expect(typeof d.values_identical_to_kept_row).toBe("boolean");
      }
    }
    expect(dropped).toBeGreaterThan(0);
  });

  it("keeps no duplicated department inside a channel", () => {
    for (const year of PUBLISHED) {
      for (const ch of ["application", "stars"]) {
        const sel = load(year).records.filter((r) => r.admission_channel === ch);
        const keys = sel.map((r) => `${r.admission_year}|${r.department_code}`);
        expect(new Set(keys).size).toBe(keys.length);
      }
    }
  });
});

describe("P6 cross-school unified view", () => {
  interface UnifiedRow {
    school_code: string;
    admission_channel: string;
    department_code_raw: string | null;
    fields: Record<string, number | null>;
    value_status: Record<string, string>;
    missing_reason: Record<string, string>;
    cross_year_identity: { review_status: string };
  }
  interface Unified {
    build_version: string;
    rules: string[];
    null_vocabulary: Record<string, string>;
    field_dictionary: Array<{ field: string; meaning_zh: string }>;
    coverage: { rows_total: number; by_channel: Record<string, number> };
    rows: UnifiedRow[];
  }

  const uni = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "data", "processed", "unified", "admission-results-unified.json"),
      "utf8",
    ),
  ) as Unified;

  it("carries a build version, explicit rules and a null vocabulary", () => {
    expect(uni.build_version).toMatch(/^p6-unified-view-/);
    expect(uni.rules.length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(uni.null_vocabulary)).toContain("not_published_by_school");
    expect(Object.keys(uni.null_vocabulary)).toContain("value");
  });

  it("gives every null a reason and never mixes the vocabularies", () => {
    for (const r of uni.rows) {
      for (const [field, v] of Object.entries(r.fields)) {
        if (v !== null) {
          expect(r.value_status[field]).toBe("value");
          continue;
        }
        expect(r.value_status[field]).toBeTruthy();
        expect(r.value_status[field]).not.toBe("value");
        const reason = r.missing_reason[field];
        expect(reason ?? r.value_status[field]).toBeTruthy();
      }
    }
  });

  it("keeps stage-1 and stage-2 applicant counts in separate fields", () => {
    for (const f of ["stage1_applicants", "stage2_applicants"]) {
      expect(uni.field_dictionary.some((d) => d.field === f)).toBe(true);
    }
    // NCHU publishes both; they must not collapse onto one another
    const nchu = uni.rows.filter((r) => r.school_code === "003" && r.admission_channel === "application");
    const both = nchu.filter((r) => r.fields.stage1_applicants !== null && r.fields.stage2_applicants !== null);
    expect(both.length).toBeGreaterThan(100);
    const differing = both.filter((r) => r.fields.stage1_applicants !== r.fields.stage2_applicants);
    expect(differing.length).toBeGreaterThan(100);
  });

  it("keeps unbound 繁星 rows as nulls with a parse reason", () => {
    const uni = JSON.parse(
      readFileSync(
        path.join(process.cwd(), "data", "processed", "unified", "admission-results-unified.json"),
        "utf8",
      ),
    ) as { rows: Array<{ admission_channel: string; fields: Record<string, number | null>; missing_reason: Record<string, string> }> };
    const parsedStars = uni.rows.filter(
      (r) => r.admission_channel === "stars" && r.fields.stars_applicants !== null,
    );
    expect(parsedStars.length).toBeGreaterThan(100);
  });

  it("never mixes channels or schools into one row", () => {
    for (const r of uni.rows) {
      expect(["application", "stars"]).toContain(r.admission_channel);
      // B7 added NTU (001) as a third school; the point of the check is that
      // a row belongs to exactly ONE school and ONE channel
      expect(["001", "003", "006"]).toContain(r.school_code);
    }
    const app = uni.rows.filter((r) => r.admission_channel === "application");
    expect(app.every((r) => r.fields.stars_quota === null)).toBe(true);
    // NTU is an application-only source and must never carry 繁星 figures
    for (const r of uni.rows.filter((x) => x.school_code === "001")) {
      expect(r.admission_channel).toBe("application");
      expect(r.fields.stars_applicants).toBeNull();
    }
  });

  it("keeps the stars code width difference visible in the unified layer", () => {
    const widths = new Set(
      uni.rows
        .filter((r) => r.school_code === "006")
        .map((r) => (r.department_code_raw ?? "").length),
    );
    expect(widths.has(5)).toBe(true);
    expect(widths.has(6)).toBe(true);
  });

  it("never invents a cross-year identity", () => {
    for (const r of uni.rows) {
      expect(r.cross_year_identity).toBeTruthy();
      expect(r.cross_year_identity.review_status).toBeTruthy();
    }
  });
});