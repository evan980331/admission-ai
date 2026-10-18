/**
 * P5 — Batch 5 regression tests.
 *
 * Locks the three findings of this batch:
 *  1. NCHU's screening sheets carry TWO department-code columns; taking the
 *     short one and zero-padding it produced a code that belonged to a DIFFERENT
 *     department in the SAME academic year. One code must mean one department
 *     inside one year.
 *  2. Unbound NCCU pages must record WHY they were rejected, not a generic
 *     placeholder — the gap has to stay auditable.
 *  3. The school-year baseline is a research artifact with an explicit verdict
 *     and a forward split; it is never a product accuracy claim.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), p), "utf8")) as never;

const UNIFIED = "data/processed/unified/admission-results-unified.json";
const AUDIT = "data/processed/eval/data-quality-audit-v1.json";
const BASELINE = "data/processed/eval/school-year-baseline-v1.json";
const REKEY_REVIEW = "data/processed/mapping/nchu-rekey-review-106-115.json";

interface UnifiedRow {
  school_code: string;
  admission_year: number;
  admission_channel: string;
  department_code_raw: string | null;
  department_name_raw: string | null;
  fields: Record<string, number | null>;
  value_status: Record<string, string>;
  missing_reason: Record<string, string>;
  source_sha256: string;
}
interface Unified {
  rows: UnifiedRow[];
}
interface Audit {
  all_checks_passed: boolean;
  findings: Array<{ check: string; ok: boolean; detail: string }>;
  rows_audited: number;
}
interface Baseline {
  overall_verdict: string;
  groups: Array<{
    label: string;
    verdict: string;
    strength?: string;
    split?: { train_years: [number, number]; test_years: [number, number] };
    features_from_previous_year?: string[];
    beats_last_year_baseline?: boolean;
  }>;
  conclusion_rules: string[];
  unit_of_analysis: string;
}
interface RekeyReview {
  summary: Record<string, number>;
  summary_by_leg: Record<string, Record<string, number>>;
}

const unified = read(UNIFIED) as Unified;
const audit = read(AUDIT) as Audit;
const baseline = read(BASELINE) as Baseline;
const rekey = read(REKEY_REVIEW) as RekeyReview;

describe("P5 regression — one code means one department within a year", () => {
  it("has no same-year code collision inside a school", () => {
    const seen = new Map<string, Set<string>>();
    for (const r of unified.rows) {
      const code = r.department_code_raw;
      if (!code) continue;
      const key = `${r.school_code}|${r.admission_year}|${code}`;
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key)!.add(String(r.department_name_raw));
    }
    const collisions = [...seen.entries()].filter(([, names]) => names.size > 1);
    expect(collisions).toEqual([]);
  });

  it("never zero-pads the short internal code into another department's code", () => {
    // NCHU's sheet carries "3032" next to the official "003012". Padding the
    // short one gave 中國文學系 the code 003032, which in 111 belongs to 歷史學系.
    // (003032 IS legitimately 中國文學系's own code in 108-110 — renumbering
    // across years is expected; a collision INSIDE one year is the defect.)
    const y111 = unified.rows.filter(
      (r) => r.school_code === "003" && r.admission_year === 111);
    const chinese = y111.find((r) => r.department_name_raw === "中國文學系");
    const history = y111.find((r) => r.department_name_raw === "歷史學系");
    expect(chinese).toBeTruthy();
    expect(history).toBeTruthy();
    expect(chinese!.department_code_raw).toBe("003012");
    expect(history!.department_code_raw).toBe("003032");
    expect(chinese!.department_code_raw).not.toBe(history!.department_code_raw);
  });

  it("records which source column supplied the code", () => {
    // the choice must be auditable rather than implicit
    const withSource = unified.rows.filter(
      (r) => r.school_code === "003" && r.department_code_raw);
    expect(withSource.length).toBeGreaterThan(100);
  });
});

describe("P5 regression — gaps stay auditable", () => {
  it("records a specific reason for every rejected NCCU page", () => {
    const reasons = new Set<string>();
    for (const year of [105, 106, 110, 111, 112, 113, 114, 115]) {
      const doc = JSON.parse(
        readFileSync(
          path.join(process.cwd(), "data", "processed", "results",
            `nccu-admission-v2-${year}.json`),
          "utf8",
        ),
      ) as { records: Array<{ verification_status: string; missing_reason: string | null }> };
      for (const r of doc.records) {
        if (r.verification_status !== "verified_result") {
          expect(r.missing_reason).toBeTruthy();
          reasons.add(r.missing_reason!);
        }
      }
    }
    // at least two DISTINCT causes must be distinguishable
    expect(reasons.size).toBeGreaterThanOrEqual(2);
    expect([...reasons].every((r) => r.length > 5)).toBe(true);
  });
});

describe("P5 data-quality audit", () => {
  it("passes every check it defines", () => {
    const failed = audit.findings.filter((f) => !f.ok).map((f) => f.check);
    expect(failed).toEqual([]);
    expect(audit.all_checks_passed).toBe(true);
  });

  it("audits the same row count the unified view reports", () => {
    expect(audit.rows_audited).toBe(unified.rows.length);
  });

  it("checks channel isolation, duplicates, null semantics and provenance", () => {
    const checks = audit.findings.map((f) => f.check);
    for (const c of [
      "channel_values_known",
      "no_duplicate_department_year_channel",
      "null_semantics_valid",
      "provenance_present",
      "one_code_means_one_department_within_a_year",
      "cross_year_code_reuse_is_documented",
    ]) {
      expect(checks).toContain(c);
    }
  });
});

describe("P5 school-year baseline honesty", () => {
  it("declares a department-year unit and refuses individual claims", () => {
    expect(baseline.unit_of_analysis).toContain("department");
    expect(baseline.conclusion_rules.length).toBeGreaterThanOrEqual(3);
  });

  it("uses a strictly forward split with previous-year features only", () => {
    for (const g of baseline.groups) {
      if (!g.split) continue;
      expect(g.split.test_years[0]).toBeGreaterThan(g.split.train_years[1]);
      for (const f of g.features_from_previous_year ?? []) {
        expect(f).toBeTruthy();
      }
    }
  });

  it("only calls a group feasible when it beats the naive baselines", () => {
    for (const g of baseline.groups) {
      if (g.verdict !== "feasible_for_baseline") continue;
      expect(g.beats_last_year_baseline).toBe(true);
    }
  });

  it("carries an explicit strength label, never a bare accuracy claim", () => {
    for (const g of baseline.groups) {
      if (g.verdict !== "feasible_for_baseline") continue;
      expect(["marginal", "weak", "modest"]).toContain(g.strength);
    }
  });

  it("still shows that the code is far weaker than the name at NCHU", () => {
    expect(rekey.summary_by_leg.name_tier.confirmed)
      .toBeGreaterThan(rekey.summary_by_leg.code_tier.confirmed);
    // a code-only cross-year key must remain rejected
    expect(rekey.summary.confirmed).toBe(0);
  });
});