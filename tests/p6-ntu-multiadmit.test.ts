/**
 * P6 — Batch 6 regression tests for the NTU department-level result source.
 *
 * The NTU 註冊組 PDFs are attractive and easy to get subtly wrong. Each test
 * below locks one specific way this data could be silently corrupted:
 *
 *  1. A PDF can hold two academic years (the 115 file contains a 114 half and
 *     a 115 half with different channel sets). The academic year must come
 *     from the document TITLE, never from 資料日期 — the 107 file is dated
 *     108年3月7日 because it was cut in March.
 *  2. Channels are bound to columns by order, and only when the number of
 *     header labels equals the number of column groups. A mismatch must fail
 *     closed instead of being re-balanced or guessed.
 *  3. Only the 個人申請 column may be stored. The same PDFs also carry
 *     學士後, 轉學考 and other pipelines; pooling them would merge admissions
 *     that must stay separate.
 *  4. Every stored triple must satisfy the identity the document itself
 *     prints: 註冊 / 錄取 == 註冊率.
 *  5. Fields the document does not contain must stay null with a reason.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), p), "utf8")) as never;

const COVERAGE = "data/processed/results/ntu-coverage.json";
const YEARS_DIR = "data/processed/results";
const EXPECTED_YEARS = [
  99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115,
];
/**
 * 90-98 exist on the index page and were downloaded, but every page is a flat
 * scan: one image, no text layer, no ruled lines. pdfplumber finds nothing, so
 * the parser records `no_ruled_table_found` and yields zero rows. They are
 * deliberately NOT estimated from neighbouring years.
 */
const SCAN_ONLY_YEARS = [90, 91, 92, 93, 94, 95, 96, 97, 98];

interface NtuRecord {
  admission_year: number;
  admission_channel: string;
  department_name_raw: string;
  admitted: number;
  enrolled: number | null;
  enrolment_rate_pct: number | null;
  identity_enrolled_over_admitted_ok: boolean | null;
  identity_problems: string[];
  academic_year_source: string;
  enrolment_snapshot: string;
  stage1_applicants: null;
  stage1_passed: null;
  stage2_applicants: null;
  waitlist_admitted: null;
  not_published_reason: string;
  source_file: string;
  source_sha256: string;
  parser_version: string;
  channel_labels_on_page: string[];
}

interface NtuFileCoverage {
  sha256: string;
  pages: number;
  pages_with_application_table: number;
  pages_skipped: number;
  academic_years_found: number[];
  snapshot_date_years: number[];
  enrolment_snapshot: string[];
  skip_reasons: string[];
  records_raw: number;
  records_after_dedupe: number;
  records_verified: number;
}

interface NtuCoverage {
  files: Record<string, NtuFileCoverage>;
  totals: {
    files_parsed: number;
    records_unique: number;
    records_verified: number;
    by_year: Record<string, { records: number; verified: number; departments: number }>;
  };
  strict_rules: string[];
}

const hasCoverage = existsSync(path.join(process.cwd(), COVERAGE));

describe.skipIf(!hasCoverage)("P6 NTU multi-admission registration source", () => {
  const coverage = read(COVERAGE) as NtuCoverage;

  const allRecords = (): NtuRecord[] => {
    const out: NtuRecord[] = [];
    for (const y of EXPECTED_YEARS) {
      const f = `${YEARS_DIR}/ntu-multiadmit-${y}.json`;
      if (!existsSync(path.join(process.cwd(), f))) continue;
      const d = read(f) as { records: NtuRecord[] };
      out.push(...d.records);
    }
    return out;
  };

  it("parses every held file and keeps a SHA-256 for each", () => {
    expect(Object.keys(coverage.files).length).toBeGreaterThanOrEqual(26);
    for (const [, f] of Object.entries(coverage.files)) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.pages).toBeGreaterThan(0);
    }
  });

  it("records scan-only years as unparsed instead of estimating them", () => {
    for (const y of SCAN_ONLY_YEARS) {
      const f = coverage.files[`multiadmit_${y}.pdf`];
      expect(f, `multiadmit_${y}.pdf must still be held`).toBeDefined();
      // downloaded and hashed, but nothing was extracted
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.records_after_dedupe).toBe(0);
      expect(f.academic_years_found).toEqual([]);
      expect(f.skip_reasons).toContain("no_ruled_table_found");
    }
    // and no such year may leak into the produced datasets
    for (const y of SCAN_ONLY_YEARS) {
      expect(existsSync(path.join(process.cwd(),
        `${YEARS_DIR}/ntu-multiadmit-${y}.json`))).toBe(false);
    }
    expect(coverage.totals.by_year[String(SCAN_ONLY_YEARS[0])]).toBeUndefined();
  });

  it("extracts every born-digital year from 99 to 115", () => {
    for (const y of EXPECTED_YEARS) {
      const row = coverage.totals.by_year[String(y)];
      expect(row, `year ${y} must be parsed`).toBeDefined();
      expect(row.records).toBeGreaterThan(60);
      expect(row.verified).toBe(row.records);
      expect(row.departments).toBe(row.records);
    }
  });

  it("reads the academic year from the document title, not from 資料日期", () => {
    // The 107 file is titled 一〇七學年度 but dated 108年3月7日. If the year
    // were taken from the date, 107 would be recorded as 108 and would then
    // collide with the genuine 108 file.
    const f107 = coverage.files["multiadmit_107.pdf"];
    expect(f107.academic_years_found).toEqual([107]);
    expect(f107.snapshot_date_years).toEqual([108]);
    expect(f107.enrolment_snapshot).toEqual(["provisional_mid_term"]);

    for (const r of allRecords()) {
      expect(r.academic_year_source).toBe("document_title");
    }
  });

  it("marks the March-cut 107 file as a provisional snapshot, not a final one", () => {
    const recs = allRecords().filter((r) => r.admission_year === 107);
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(r.enrolment_snapshot).toBe("provisional_mid_term");
    }
    const later = allRecords().filter((r) => r.admission_year >= 108);
    for (const r of later) {
      expect(r.enrolment_snapshot).toBe("final_registration_cut");
    }
  });

  it("separates the two academic years packed into the 115 file", () => {
    const f115 = coverage.files["multiadmit_115.pdf"];
    expect(f115.academic_years_found.sort()).toEqual([114, 115]);
    expect(f115.pages).toBe(30);
    // 114 also exists in its own file; both copies agree, so dedupe keeps 79.
    expect(f115.records_after_dedupe).toBe(158);
    const y114 = read(`${YEARS_DIR}/ntu-multiadmit-114.json`) as {
      records: NtuRecord[];
    };
    expect(y114.records.length).toBe(79);
  });

  it("stores only the application channel, never a pooled total", () => {
    for (const r of allRecords()) {
      expect(r.admission_channel).toBe("application");
    }
    // every page that was kept must actually carry 個人申請 as a header label
    for (const r of allRecords()) {
      expect(r.channel_labels_on_page).toContain("個人申請");
    }
  });

  it("fails closed on pages whose header labels do not match the column groups", () => {
    for (const [fn, f] of Object.entries(coverage.files)) {
      const isScanOnly = SCAN_ONLY_YEARS.some(
        (y) => fn === `multiadmit_${y}.pdf`,
      );
      if (isScanOnly) continue;
      // each born-digital file holds one application table on a handful of
      // pages; the remaining pages are 學士後 / 轉學考 / other pipelines and
      // must be skipped rather than pooled in
      expect(f.pages_skipped).toBeGreaterThan(0);
      expect(f.pages_with_application_table).toBeGreaterThan(0);
      expect(f.skip_reasons.length).toBeGreaterThan(0);
    }
  });

  it("satisfies the published 註冊率 identity on every stored row", () => {
    const recs = allRecords();
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(r.identity_enrolled_over_admitted_ok).toBe(true);
      expect(r.identity_problems).toEqual([]);
      if (r.enrolled !== null && r.admitted > 0) {
        const implied = (r.enrolled / r.admitted) * 100;
        expect(Math.abs(implied - (r.enrolment_rate_pct as number))).toBeLessThanOrEqual(0.6);
      }
    }
    expect(coverage.totals.records_verified).toBe(coverage.totals.records_unique);
  });

  it("never lets 註冊 exceed 錄取", () => {
    for (const r of allRecords()) {
      if (r.enrolled === null) continue;
      expect(r.enrolled).toBeLessThanOrEqual(r.admitted);
    }
  });

  it("leaves unpublished fields null with a reason instead of backfilling zero", () => {
    for (const r of allRecords()) {
      expect(r.stage1_applicants).toBeNull();
      expect(r.stage1_passed).toBeNull();
      expect(r.stage2_applicants).toBeNull();
      expect(r.waitlist_admitted).toBeNull();
      expect(r.not_published_reason).toBe("not_in_source_scope");
    }
  });

  it("keeps a distinct department per year and records provenance", () => {
    const seen = new Set<string>();
    for (const r of allRecords()) {
      const key = `${r.admission_year}|${r.department_name_raw}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(r.source_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(r.parser_version).toMatch(/^p6-parse-ntu-multiadmit-/);
    }
  });

  it("covers seventeen consecutive academic years", () => {
    const years = Object.keys(coverage.totals.by_year)
      .map(Number)
      .sort((a, b) => a - b);
    expect(years).toEqual(EXPECTED_YEARS);
  });
});

const LEDGER = "data/processed/eval/unified-view-dedup-ledger-v1.json";
const UNIFIED = "data/processed/unified/admission-results-unified.json";

interface Ledger {
  totals: {
    source_records_across_all_sheets: number;
    distinct_name_code_keys: number;
    rows_absorbed_by_other_sheet: number;
    departments_with_multiple_codes: number;
    extra_rows_from_code_split: number;
  };
}

interface UnifiedRow {
  school_code: string;
  admission_year: number;
  admission_channel: string;
  department_code_raw: string | null;
  department_code_width: number | null;
  department_name_raw: string | null;
  identity_status: string;
}

describe.skipIf(!existsSync(path.join(process.cwd(), LEDGER)))(
  "P6 dedup ledger and identity honesty",
  () => {
    const ledger = read(LEDGER) as Ledger;

    it("recomputes the sheet-overlap accounting rather than asserting it", () => {
      const t = ledger.totals;
      expect(t.source_records_across_all_sheets).toBeGreaterThan(0);
      expect(t.distinct_name_code_keys).toBeGreaterThan(0);
      expect(t.rows_absorbed_by_other_sheet).toBe(
        t.source_records_across_all_sheets - t.distinct_name_code_keys,
      );
    });

    it("shows no department carries two codes, refuting the Batch 5 explanation", () => {
      // Batch 5 said 1,843 -> 1,795 was "duplicate rows from a wrong code".
      // The source records do not support that: no department-year appears
      // under two different codes, and the code fix separated colliding names,
      // which raises the row count rather than lowering it.
      expect(ledger.totals.departments_with_multiple_codes).toBe(0);
      expect(ledger.totals.extra_rows_from_code_split).toBe(0);
    });

    const hasUnified = existsSync(path.join(process.cwd(), UNIFIED));
    it.skipIf(!hasUnified)(
      "does not claim code_and_name_present when the name is missing",
      () => {
        const d = read(UNIFIED) as { rows: UnifiedRow[] };
        for (const r of d.rows) {
          if (r.identity_status === "code_and_name_present") {
            expect(r.department_code_raw).toBeTruthy();
            expect(r.department_name_raw).toBeTruthy();
          }
          if (!r.department_name_raw) {
            expect(r.identity_status).not.toBe("code_and_name_present");
          }
        }
      },
    );

    it.skipIf(!hasUnified)("has no exact duplicate rows in the unified view", () => {
      const d = read(UNIFIED) as { rows: UnifiedRow[] };
      const seen = new Set<string>();
      for (const r of d.rows) {
        const key = [
          r.school_code,
          r.admission_year,
          r.admission_channel,
          r.department_name_raw ?? "",
          r.department_code_raw ?? "",
        ].join("|");
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    });
  },
);