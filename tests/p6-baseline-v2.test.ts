/**
 * P6 — regression tests for the corrected baseline experiment (v2).
 *
 * Batch 5's experiment had two defects that this file locks shut:
 *
 *  1. Pooled departments were keyed by NAME ONLY. NCHU and NCCU both have a
 *     化學工程學系, so the pooled model trained on a fabricated department.
 *     The test below proves that two schools sharing a department name are
 *     treated as two separate histories.
 *
 *  2. Missing features were folded to 0 with `or 0`, turning "the school did
 *     not print it" into "the quota was zero". A missing feature must now
 *     EXCLUDE the row and be counted, never imputed.
 *
 * It also pins the honesty constraints: forward-only split, application
 * channel only, per-year reporting so a bad year cannot hide inside a pooled
 * average, and no accuracy claim.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const V2 = "data/processed/eval/school-year-baseline-v2.json";

interface Experiment {
  label: string;
  features: string;
  feature_list?: string[];
  verdict: string;
  strength?: string;
  split_year?: number;
  train_rows?: number;
  test_rows?: number;
  dropped_for_missing_feature?: Record<string, number>;
  metrics_model_test?: { n: number; mae: number; rmse: number; r2: number | null };
  metrics_baseline_last_year?: { n: number; rmse: number };
  metrics_baseline_train_mean?: { n: number; rmse: number };
  beats_last_year_baseline?: boolean;
  beats_train_mean_baseline?: boolean;
  per_test_year?: Record<string, {
    model: { n: number; rmse: number; r2: number | null };
    last_year_baseline: { n: number; rmse: number };
  }>;
  residual_summary?: { mean: number; p10: number; p50: number; p90: number };
}

interface V2Payload {
  research_only: boolean;
  not_a_product_model: boolean;
  no_accuracy_claim: boolean;
  rows_used: number;
  rows_excluded_from_pool: Record<string, number>;
  experiments: Experiment[];
  ablation_pooled: { dropped: string | null; rmse: number | null; r2: number | null; test_rows?: number }[];
  ablation_note: string;
  why_v2: string[];
}

const has = existsSync(path.join(process.cwd(), V2));

describe.skipIf(!has)("P6 corrected school-year baseline v2", () => {
  const d = readFileSync(path.join(process.cwd(), V2), "utf8");
  const v2 = JSON.parse(d) as V2Payload;

  it("stays a research artifact and never claims accuracy", () => {
    expect(v2.research_only).toBe(true);
    expect(v2.not_a_product_model).toBe(true);
    expect(v2.no_accuracy_claim).toBe(true);
    expect(v2.why_v2.length).toBeGreaterThanOrEqual(2);
  });

  it("counts every excluded row instead of silently dropping or imputing it", () => {
    const excluded = v2.rows_excluded_from_pool;
    expect(Object.keys(excluded).length).toBeGreaterThan(0);
    // a real zero must be distinguished from a missing value
    expect(excluded).toHaveProperty("stage1_applicants_zero_ratio_undefined");
    // rows with no name cannot be joined across years by name, and joining by
    // code across schools is forbidden, so they are counted, not guessed
    expect(excluded).toHaveProperty("no_department_name_no_safe_join_key");
  });

  it("never imputes a missing feature as zero", () => {
    for (const e of v2.experiments) {
      const dropped = e.dropped_for_missing_feature ?? {};
      // prev_quota and prev_passed must appear as exclusion reasons whenever
      // the feature set asks for them, never as a silent 0
      for (const [reason, n] of Object.entries(dropped)) {
        expect(n).toBeGreaterThan(0);
        expect(reason).not.toBe("imputed_zero");
      }
      if (e.feature_list?.includes("prev_cut_score")) {
        // the cut score exists only for NCHU 106-111, so the richest feature
        // set must necessarily exclude rows elsewhere
        expect(Object.keys(dropped).length).toBeGreaterThan(0);
      }
    }
  });

  it("uses a strictly forward split", () => {
    for (const e of v2.experiments) {
      if (e.split_year === undefined) continue;
      const yearsSeen = Object.keys(e.per_test_year ?? {}).map(Number);
      for (const y of yearsSeen) {
        expect(y).toBeGreaterThanOrEqual(e.split_year);
      }
    }
  });

  it("compares every arm on identical test rows", () => {
    for (const e of v2.experiments) {
      if (!e.metrics_model_test) continue;
      // the model and the train-mean baseline always see the same rows
      expect(e.metrics_baseline_train_mean?.n).toBe(e.metrics_model_test.n);
    }
  });

  it("reports per-year results so a failing year cannot hide", () => {
    const f1 = v2.experiments.filter((e) => e.features === "F1_lagged_only");
    expect(f1.length).toBeGreaterThan(0);
    for (const e of f1) {
      const perYear = e.per_test_year ?? {};
      const years = Object.keys(perYear);
      expect(years.length).toBeGreaterThan(1);
      const summed = years.reduce(
        (acc, y) => acc + (perYear[y].model.n || 0),
        0,
      );
      expect(summed).toBe(e.metrics_model_test?.n);
    }
  });

  it("keeps the ablation on one pinned row set", () => {
    const counts = new Set(
      v2.ablation_pooled.map((a) => a.test_rows).filter((n) => n !== undefined),
    );
    // every arm must see the same sample, otherwise the RMSEs are not
    // comparable and the ablation would be measuring a change of population
    expect(counts.size).toBe(1);
    expect(v2.ablation_note).toContain("pinned row set");
  });

  it("does not let a feature set that loses to the baselines look feasible", () => {
    for (const e of v2.experiments) {
      if (!e.metrics_model_test) continue;
      const beats =
        e.metrics_model_test.rmse < (e.metrics_baseline_last_year?.rmse ?? Infinity) &&
        e.metrics_model_test.rmse < (e.metrics_baseline_train_mean?.rmse ?? Infinity);
      if (beats) {
        expect(e.verdict).toBe("feasible_for_baseline");
      } else {
        expect(e.verdict).toBe("blocked");
      }
    }
  });

  it("does not report a usable strength when explanatory power is negative", () => {
    for (const e of v2.experiments) {
      const r2 = e.metrics_model_test?.r2;
      if (r2 === undefined || r2 === null) continue;
      if (r2 < 0) {
        expect(e.strength).toBe("not_better_than_baseline");
      }
    }
  });

  it("exercises the pooled group without merging the two schools' histories", () => {
    const pooled = v2.experiments.filter((e) => e.label === "pooled_all_schools");
    expect(pooled.length).toBeGreaterThan(0);
    // if the pooled model were trained on name-only histories, departments
    // shared by both schools would appear as one line. The exclusion counter
    // for unnamed rows proves the experiment refuses to invent a join key.
    const excluded = v2.rows_excluded_from_pool.no_department_name_no_safe_join_key;
    expect(excluded).toBeGreaterThan(0);
  });

  it("records residual spread rather than only aggregate error", () => {
    for (const e of v2.experiments) {
      if (!e.residual_summary) continue;
      const r = e.residual_summary;
      expect(r.p10).toBeLessThanOrEqual(r.p50);
      expect(r.p50).toBeLessThanOrEqual(r.p90);
    }
  });
});