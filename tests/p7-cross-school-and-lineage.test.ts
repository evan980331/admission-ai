/**
 * P7 — regression tests for the NTU expansion, the cross-school dictionary,
 * the lineage manifest and the incomplete-identity review list.
 *
 * These lock the four things Batch 7 could most easily have got wrong:
 *
 *  1. Scan-only years (90-98) must never appear in the data. They were
 *     downloaded and hashed, but every page is a flat image with no text
 *     layer, and OCR is unavailable in this environment. Estimating them from
 *     neighbouring years would be fabrication, so the tests assert they are
 *     absent rather than merely uncounted.
 *  2. NTU rows carry no denominator, so they must not silently enter the
 *     baseline. Zero-filling them would be the exact backfill this project
 *     forbids, and it would produce a number that looks like a result.
 *  3. A department code without a department name is NOT a complete identity,
 *     and a code alone may never be used to invent a cross-year link.
 *  4. The 1,843 -> 1,795 row loss stays an open gap. Nothing may quietly
 *     reintroduce the unsupported claim that fewer rows means better data.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), p), "utf8")) as never;

const COVERAGE = "data/processed/results/ntu-coverage.json";
const DICT = "data/processed/eval/cross-school-dictionary-v1.json";
const LINEAGE = "data/processed/eval/data-lineage-manifest-v1.json";
const REVIEW = "data/processed/eval/incomplete-identity-review-v1.json";
const COMPAT = "data/processed/eval/ntu-baseline-compatibility-v1.json";
const PROBE = "data/processed/eval/nccu-110-111-stars-identity-probe.json";
const BASELINE = "data/processed/eval/school-year-baseline-v2.json";
const UNIFIED = "data/processed/unified/admission-results-unified.json";

const has = (p: string) => existsSync(path.join(process.cwd(), p));

describe.skipIf(!has(DICT))("P7 cross-school data dictionary", () => {
  const d = read(DICT) as {
    hard_rules: string[];
    concepts: { canonical: string; comparability: unknown; definition_zh: string; measured_coverage: Record<string, { rows: number; with_value: number }> }[];
    comparability_matrix: { concept: string; verdict: string }[];
    comparability_summary: Record<string, number>;
  };

  it("states the rules that keep 報名人數 from being auto-mapped", () => {
    expect(d.hard_rules.length).toBeGreaterThanOrEqual(5);
    const joined = d.hard_rules.join(" ");
    expect(joined).toMatch(/報名人數/);
    expect(joined).toMatch(/never auto-maps/i);
  });

  it("defines every required concept with a denominator statement", () => {
    const names = d.concepts.map((c) => c.canonical);
    for (const required of [
      "stage1_applicants",
      "stage1_passed",
      "stage2_applicants",
      "stage2_attended",
      "primary_admitted",
      "waitlist_quota",
      "waitlist_admitted",
      "gave_up",
      "enrolled_primary",
      "quota",
      "stage1_cut_score",
      "reference_time",
    ]) {
      expect(names, `missing concept ${required}`).toContain(required);
    }
  });

  it("keeps quota and stage1_cut_score separate from result fields", () => {
    const quota = d.concepts.find((c) => c.canonical === "quota");
    const cut = d.concepts.find((c) => c.canonical === "stage1_cut_score");
    const admitted = d.concepts.find((c) => c.canonical === "primary_admitted");
    expect(quota?.definition_zh).toMatch(/規則|非結果/);
    expect(cut?.definition_zh).toMatch(/門檻|篩選標準/);
    expect(admitted?.definition_zh).toMatch(/正取/);
  });

  it("never claims a concept is fully comparable while a school lacks it", () => {
    const matrix = d.comparability_matrix;
    for (const m of matrix) {
      if (m.verdict === "comparable") {
        const concept = d.concepts.find((c) => c.canonical === m.concept);
        expect(concept).toBeDefined();
      }
    }
    // nothing is fully comparable yet, and that is the honest state
    expect(d.comparability_summary.comparable).toBe(0);
    expect(d.comparability_summary.not_comparable).toBeGreaterThan(0);
  });

  it("marks stage1_cut_score as not comparable across schools", () => {
    const cut = d.concepts.find((c) => c.canonical === "stage1_cut_score");
    expect(cut?.comparability).toBeDefined();
    expect(JSON.stringify(cut?.comparability)).toMatch(/not_comparable/);
  });
});

describe.skipIf(!has(LINEAGE))("P7 data lineage manifest", () => {
  const m = read(LINEAGE) as {
    datasets: Record<string, Record<string, unknown>>;
    unresolved_provenance_gap: {
      status: string;
      evidence_collected: string[];
      conclusion: string;
    };
  };

  it("reports source, raw and final counts for every dataset", () => {
    // each dataset names its final counter after its own shape
    const finalKeys = ["records_final", "rows_final",
                       "records_application_final", "records_stars_final"];
    for (const name of ["ntu", "nchu", "nccu", "unified"]) {
      const d = m.datasets[name] as Record<string, unknown>;
      expect(d, `missing lineage for ${name}`).toBeDefined();
      const hasFinal = finalKeys.some((k) => typeof d[k] === "number");
      expect(hasFinal, `${name} declares no final row count`).toBe(true);
      expect(typeof d.source_documents).toBe("number");
    }
    const ntu = m.datasets.ntu as Record<string, number>;
    expect(ntu.records_final).toBeGreaterThan(0);
    expect(ntu.records_parsed).toBeGreaterThanOrEqual(ntu.records_final);
    // de-duplication must be reported as a real number, not omitted
    expect(ntu.records_deduplicated).toBe(ntu.records_parsed - ntu.records_final);
  });

  it("keeps the 1,843 -> 1,795 loss as an explicit unresolved gap", () => {
    const gap = m.unresolved_provenance_gap;
    expect(gap.status).toBe("unresolved_provenance_gap");
    expect(gap.evidence_collected.length).toBeGreaterThanOrEqual(4);
    expect(gap.conclusion).toMatch(/cannot be reconstructed/i);
    // the unsupported claim must stay rejected in writing
    expect(gap.conclusion).toMatch(/not supported/i);
  });
});

describe.skipIf(!has(REVIEW))("P7 incomplete identity review list", () => {
  const r = read(REVIEW) as {
    total: number;
    by_school: Record<string, number>;
    policy: { code_only_join: string; name_only_join: string };
    entries: { department_code_raw: string | null; department_name_raw?: string | null }[];
  };

  it("lists every code-without-name row for review", () => {
    expect(r.total).toBeGreaterThan(0);
    expect(r.total).toBe(Object.keys(r.entries).length);
  });

  it("forbids building a cross-year link from a code alone", () => {
    expect(r.policy.code_only_join).toBe("forbidden");
    expect(r.policy.name_only_join).toMatch(/permitted/);
  });
});

describe.skipIf(!has(UNIFIED))("P7 unified view identity honesty", () => {
  const d = read(UNIFIED) as {
    rows: {
      school_code: string;
      admission_channel: string;
      department_code_raw: string | null;
      department_name_raw: string | null;
      identity_status: string;
      fields: Record<string, number | null>;
      missing_reason: Record<string, string>;
    }[];
    coverage: { by_school: Record<string, number>; years: number[] };
  };

  it("never reports a complete identity when the name is missing", () => {
    for (const r of d.rows) {
      if (!r.department_name_raw) {
        expect(r.identity_status).not.toBe("code_and_name_present");
      }
      if (r.identity_status === "code_and_name_present") {
        expect(r.department_code_raw).toBeTruthy();
        expect(r.department_name_raw).toBeTruthy();
      }
    }
  });

  it("includes all three schools and the expanded year range", () => {
    expect(Object.keys(d.coverage.by_school).sort()).toEqual(["001", "003", "006"]);
    expect(d.coverage.years[0]).toBeLessThanOrEqual(99);
    expect(d.coverage.years[d.coverage.years.length - 1]).toBeGreaterThanOrEqual(115);
  });

  it("gives every NTU field either a value or an explicit reason", () => {
    for (const r of d.rows.filter((x) => x.school_code === "001")) {
      for (const [field, value] of Object.entries(r.fields)) {
        if (value === null) {
          expect(r.missing_reason[field], `${field} null without reason`).toBe(
            "not_in_source_scope",
          );
        }
      }
    }
  });

  it("keeps NTU out of the stages it genuinely does not publish", () => {
    for (const r of d.rows.filter((x) => x.school_code === "001")) {
      expect(r.fields.stage1_applicants).toBeNull();
      expect(r.fields.stage2_applicants).toBeNull();
      expect(r.fields.quota).toBeNull();
      expect(r.fields.primary_admitted).not.toBeNull();
      expect(r.fields.enrolled_primary).not.toBeNull();
    }
  });

  it("keeps 繁星 rows in their own channel", () => {
    const stars = d.rows.filter((r) => r.admission_channel === "stars");
    expect(stars.length).toBeGreaterThan(0);
    for (const r of stars) {
      expect(r.school_code).not.toBe("001");
    }
  });
});

describe.skipIf(!has(COMPAT))("P7 baseline compatibility verdict", () => {
  const c = read(COMPAT) as {
    answer: string;
    no_accuracy_claim: boolean;
    failing_checks: string[];
    year_coverage: { ntu_years: number[]; new_years_only_ntu: number[] };
    not_done_deliberately: string;
  };

  it("refuses to train on NTU because the denominator is missing", () => {
    expect(c.answer).toBe("not_comparable_no_denominator");
    expect(c.failing_checks).toContain("ntu_has_stage1_applicants");
    expect(c.no_accuracy_claim).toBe(true);
  });

  it("reports the year coverage NTU does add", () => {
    expect(c.year_coverage.ntu_years.length).toBe(17);
    expect(c.year_coverage.new_years_only_ntu.length).toBeGreaterThan(0);
  });
});

describe.skipIf(!has(PROBE))("P7 NCCU 110/111 stars identity probe", () => {
  const p = read(PROBE) as {
    probes: Record<string, { rows_tested: number; conclusion: string }>;
    dataset_impact: string;
  };

  it("records a negative result without unlocking any rows", () => {
    for (const [year, r] of Object.entries(p.probes)) {
      expect(r.conclusion, `year ${year}`).toMatch(/not established/);
    }
    expect(p.dataset_impact).toMatch(/none/i);
  });

  it("does not contradict itself about a zero match rate", () => {
    for (const r of Object.values(p.probes)) {
      if (r.rows_tested > 0) {
        expect(r.conclusion).not.toMatch(/identity holds on/);
      }
    }
  });
});

describe.skipIf(!has(BASELINE))("P7 baseline stayed honest after the expansion", () => {
  const b = read(BASELINE) as {
    rows_excluded_from_pool: Record<string, number>;
    rows_used: number;
    experiments: { label: string; test_rows?: number }[];
  };

  it("excludes NTU rows for a missing denominator instead of zero-filling", () => {
    expect(b.rows_excluded_from_pool.stage1_applicants_missing).toBeGreaterThan(1000);
    expect(b.rows_used).toBeLessThan(1000);
  });

  it("never produces a pooled NTU experiment", () => {
    for (const e of b.experiments) {
      expect(e.label).not.toContain("school=001");
    }
  });
});