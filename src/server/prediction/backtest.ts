/**
 * Backtest harness (P1 MVP): mechanics + sufficiency gate, NO real outcomes.
 *
 * The database holds ~zero labeled admission outcomes (1 sparse
 * historical_results row, no per-student results), so no credible
 * probability model can be trained or validated today. This module provides:
 * (1) the metric implementations a future validated model must report,
 * (2) a year-split runner that REFUSES to run below evidence minimums,
 * (3) a baseline comparator interface. Synthetic fixtures in tests prove
 * mechanics ONLY and are never presented as real backtests.
 */

export interface LabeledOutcome {
  academicYear: number;
  departmentCode: string;
  predictedProbability: number | null;
  admitted: boolean;
}

export interface YearSplit {
  trainYears: number[];
  testYears: number[];
}

/** Train/test split by year (no peeking: every test year > every train year). */
export function splitByYear(cases: LabeledOutcome[], testYears: number[]): { train: LabeledOutcome[]; test: LabeledOutcome[] } | { error: string } {
  if (testYears.length === 0) return { error: "no test years specified" };
  const train = cases.filter((c) => !testYears.includes(c.academicYear));
  const test = cases.filter((c) => testYears.includes(c.academicYear));
  if (train.length === 0) return { error: "empty training set after split" };
  if (test.length === 0) return { error: "empty test set after split" };
  if (Math.min(...testYears) <= Math.max(...train.map((c) => c.academicYear))) {
    return { error: "temporal leakage: test years must all exceed train years" };
  }
  return { train, test };
}

export function brierScore(cases: LabeledOutcome[]): number | null {
  const scored = cases.filter((c) => typeof c.predictedProbability === "number");
  if (scored.length === 0) return null;
  return scored.reduce((n, c) => n + (c.predictedProbability! - (c.admitted ? 1 : 0)) ** 2, 0) / scored.length;
}

export function logLoss(cases: LabeledOutcome[], epsilon = 1e-9): number | null {
  const scored = cases.filter((c) => typeof c.predictedProbability === "number");
  if (scored.length === 0) return null;
  const clip = (p: number) => Math.min(1 - epsilon, Math.max(epsilon, p));
  return -scored.reduce((n, c) => n + (c.admitted ? Math.log(clip(c.predictedProbability!)) : Math.log(1 - clip(c.predictedProbability!))), 0) / scored.length;
}

export interface CalibrationBin {
  range: [number, number];
  n: number;
  meanPredicted: number | null;
  empiricalRate: number | null;
}

export function calibrationBins(cases: LabeledOutcome[], binCount = 5): CalibrationBin[] {
  const bins: CalibrationBin[] = [];
  for (let i = 0; i < binCount; i++) {
    const lo = i / binCount;
    const hi = (i + 1) / binCount;
    const inBin = cases.filter((c) => typeof c.predictedProbability === "number" && c.predictedProbability! >= lo && (c.predictedProbability! < hi || (hi === 1 && c.predictedProbability! <= 1)));
    bins.push({
      range: [lo, hi],
      n: inBin.length,
      meanPredicted: inBin.length > 0 ? inBin.reduce((n, c) => n + c.predictedProbability!, 0) / inBin.length : null,
      empiricalRate: inBin.length > 0 ? inBin.filter((c) => c.admitted).length / inBin.length : null,
    });
  }
  return bins;
}

export function precisionRecallAt(cases: LabeledOutcome[], threshold: number): { precision: number | null; recall: number | null; n: number } {
  const scored = cases.filter((c) => typeof c.predictedProbability === "number");
  const flagged = scored.filter((c) => c.predictedProbability! >= threshold);
  const positives = scored.filter((c) => c.admitted);
  if (flagged.length === 0 || positives.length === 0) return { precision: null, recall: null, n: scored.length };
  const hits = flagged.filter((c) => c.admitted).length;
  return { precision: hits / flagged.length, recall: hits / positives.length, n: scored.length };
}

/** Constant-rate baseline (overall admit rate) for model comparison. */
export function constantRateBaseline(cases: LabeledOutcome[]): number | null {
  if (cases.length === 0) return null;
  return cases.filter((c) => c.admitted).length / cases.length;
}

export interface BacktestReport {
  ran: boolean;
  reason: string;
  testYears: number[];
  nTrain: number;
  nTest: number;
  modelBrier: number | null;
  baselineBrier: number | null;
  modelLogLoss: number | null;
  calibration: CalibrationBin[];
}

/** Minimum labeled test outcomes before ANY backtest claim may run. */
export const MIN_BACKTEST_TEST_CASES = 30;

export function runBacktest(cases: LabeledOutcome[], testYears: number[]): BacktestReport {
  const empty: BacktestReport = { ran: false, reason: "", testYears, nTrain: 0, nTest: 0, modelBrier: null, baselineBrier: null, modelLogLoss: null, calibration: [] };
  const split = splitByYear(cases, testYears);
  if ("error" in split) return { ...empty, reason: split.error };
  if (split.test.length < MIN_BACKTEST_TEST_CASES) {
    return {
      ...empty, nTrain: split.train.length, nTest: split.test.length,
      reason: `insufficient labeled outcomes (${split.test.length} < ${MIN_BACKTEST_TEST_CASES}); no backtest claim permitted`,
    };
  }
  const rate = constantRateBaseline(split.train);
  const asConstant = split.test.map((c) => ({ ...c, predictedProbability: rate }));
  return {
    ran: true, reason: "", testYears, nTrain: split.train.length, nTest: split.test.length,
    modelBrier: brierScore(split.test), baselineBrier: brierScore(asConstant),
    modelLogLoss: logLoss(split.test), calibration: calibrationBins(split.test),
  };
}
