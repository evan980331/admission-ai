import { describe, expect, it } from "vitest";
import {
  brierScore,
  calibrationBins,
  constantRateBaseline,
  logLoss,
  precisionRecallAt,
  runBacktest,
  splitByYear,
  type LabeledOutcome,
} from "../src/server/prediction/backtest";

/**
 * Backtest harness mechanics. ALL fixtures below are synthetic
 * (SYN- departments, invented outcomes) and prove MECHANICS ONLY.
 * They must never be presented as real backtests: the database holds
 * ~zero labeled outcomes (see P0 audit), so runBacktest refuses.
 */

const syn = (year: number, dept: string, p: number | null, admitted: boolean): LabeledOutcome => ({
  academicYear: year,
  departmentCode: `SYN-${dept}`,
  predictedProbability: p,
  admitted,
});

const CASES: LabeledOutcome[] = [
  syn(111, "A", 0.8, true), syn(111, "B", 0.2, false), syn(111, "C", 0.6, true),
  syn(112, "A", 0.7, true), syn(112, "B", 0.3, false), syn(112, "C", 0.9, true),
];

describe("year split (no temporal leakage)", () => {
  it("splits train/test by year boundary", () => {
    const r = splitByYear(CASES, [112]);
    expect("error" in r).toBe(false);
    if (!("error" in r)) {
      expect(r.train).toHaveLength(3);
      expect(r.test).toHaveLength(3);
    }
  });
  it("refuses test years overlapping or preceding train years", () => {
    expect(splitByYear(CASES, [111])).toEqual({ error: expect.stringMatching(/leakage/) });
    expect(splitByYear(CASES, [])).toEqual({ error: expect.any(String) });
    expect(splitByYear([], [112])).toEqual({ error: expect.any(String) });
  });
});

describe("metrics (synthetic mechanics)", () => {
  it("brier and log-loss match hand computation", () => {
    const cs = [syn(112, "A", 1, true), syn(112, "B", 0, false)];
    expect(brierScore(cs)).toBeCloseTo(0, 9);
    expect(logLoss(cs)).toBeLessThan(0.01);
    expect(brierScore([])).toBeNull();
    expect(logLoss([{ ...cs[0]!, predictedProbability: null }])).toBeNull();
  });
  it("calibration bins and precision/recall behave", () => {
    const bins = calibrationBins(CASES, 2);
    expect(bins).toHaveLength(2);
    expect(bins[0]!.n + bins[1]!.n).toBe(6);
    const pr = precisionRecallAt(CASES, 0.5);
    expect(pr.precision).toBeCloseTo(1, 9);
    expect(pr.recall).toBeCloseTo(1, 9);
    expect(precisionRecallAt(CASES, 0.99).precision).toBeNull();
  });
  it("constant-rate baseline equals the train admit rate", () => {
    expect(constantRateBaseline(CASES)).toBeCloseTo(4 / 6, 9);
    expect(constantRateBaseline([])).toBeNull();
  });
});

describe("sufficiency gate (no fabricated backtests)", () => {
  it("refuses below the evidence minimum with an explicit reason", () => {
    const r = runBacktest(CASES, [112]);
    expect(r.ran).toBe(false);
    expect(r.reason).toMatch(/insufficient labeled outcomes \(3 < 30\)/);
    expect(r.modelBrier).toBeNull();
  });
  it("runs only with sufficient labeled outcomes", () => {
    const many: LabeledOutcome[] = [];
    for (let i = 0; i < 10; i++) many.push(syn(111, `T${i}`, 0.7, i % 2 === 0));
    for (let i = 0; i < 35; i++) many.push(syn(112, `E${i}`, 0.6, i % 3 === 0));
    const r = runBacktest(many, [112]);
    expect(r.ran).toBe(true);
    expect(r.nTest).toBe(35);
    expect(typeof r.modelBrier).toBe("number");
    expect(typeof r.baselineBrier).toBe("number");
  });
});
