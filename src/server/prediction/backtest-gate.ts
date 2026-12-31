// Integrated by longterm lane A from longterm/modules/09-probability-prep/backtest.ts.
// Logic unchanged except import paths aligned to repo layout (@/* -> src/*).
/**
 * Stage 9 — probability-module prerequisites: backtest framework + gate.
 *
 * Extends the repo harness (src/server/prediction/backtest.ts: Brier, log
 * loss, calibration bins, year split, MIN 30) with AUC, ECE, F1, coverage,
 * leave-one-year-out folds, group (department) split, leakage checks and a
 * readiness gate. Core rule unchanged: WITHOUT labeled outcomes that pass
 * the gate, no probability number is produced — `probabilityGate` returns
 * null + reason, and null predictions are reported as coverage loss, never
 * imputed. Synthetic fixtures in tests prove mechanics only.
 */

export interface LabeledCase {
  academicYear: number;
  deptCode: string;
  /** Model output under evaluation; null = model abstained (counted, not imputed). */
  predictedProbability: number | null;
  admitted: boolean;
  /** Year the features were known; must be < outcome year (leakage check). */
  featureYear?: number;
}

function scored(cases: LabeledCase[]): Array<LabeledCase & { predictedProbability: number }> {
  return cases.filter((c): c is LabeledCase & { predictedProbability: number } =>
    typeof c.predictedProbability === "number"
    && c.predictedProbability >= 0 && c.predictedProbability <= 1);
}

/** Fraction of cases the model actually scored; abstention is visible, not hidden. */
export function coverage(cases: LabeledCase[]): number | null {
  return cases.length === 0 ? null : scored(cases).length / cases.length;
}

export function brierScore(cases: LabeledCase[]): number | null {
  const s = scored(cases);
  return s.length === 0 ? null
    : s.reduce((n, c) => n + (c.predictedProbability - (c.admitted ? 1 : 0)) ** 2, 0) / s.length;
}

export function logLoss(cases: LabeledCase[], epsilon = 1e-9): number | null {
  const s = scored(cases);
  if (s.length === 0) return null;
  const clip = (p: number) => Math.min(1 - epsilon, Math.max(epsilon, p));
  return -s.reduce((n, c) => n + (c.admitted ? Math.log(clip(c.predictedProbability)) : Math.log(1 - clip(c.predictedProbability))), 0) / s.length;
}

/** Rank AUC with tie correction; null when either class is absent. */
export function auc(cases: LabeledCase[]): number | null {
  const s = scored(cases);
  const pos = s.filter((c) => c.admitted);
  const neg = s.filter((c) => !c.admitted);
  if (pos.length === 0 || neg.length === 0) return null;
  let wins = 0;
  for (const p of pos) for (const n of neg) {
    wins += p.predictedProbability > n.predictedProbability ? 1
      : p.predictedProbability === n.predictedProbability ? 0.5 : 0;
  }
  return wins / (pos.length * neg.length);
}

/** Expected calibration error over equal-width bins. */
export function expectedCalibrationError(cases: LabeledCase[], binCount = 10): number | null {
  const s = scored(cases);
  if (s.length === 0) return null;
  let ece = 0;
  for (let i = 0; i < binCount; i++) {
    const lo = i / binCount, hi = (i + 1) / binCount;
    const bin = s.filter((c) => c.predictedProbability >= lo && (c.predictedProbability < hi || hi === 1));
    if (bin.length === 0) continue;
    const meanPred = bin.reduce((n, c) => n + c.predictedProbability, 0) / bin.length;
    const rate = bin.filter((c) => c.admitted).length / bin.length;
    ece += (bin.length / s.length) * Math.abs(meanPred - rate);
  }
  return ece;
}

export function precisionRecallF1(cases: LabeledCase[], threshold = 0.5):
  { precision: number | null; recall: number | null; f1: number | null; n: number } {
  const s = scored(cases);
  const flagged = s.filter((c) => c.predictedProbability >= threshold);
  const positives = s.filter((c) => c.admitted);
  if (flagged.length === 0 || positives.length === 0) return { precision: null, recall: null, f1: null, n: s.length };
  const hits = flagged.filter((c) => c.admitted).length;
  const precision = hits / flagged.length;
  const recall = hits / positives.length;
  const f1 = precision + recall === 0 ? null : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, n: s.length };
}

/** Temporal split: every test year must exceed every train year. */
export function splitByYear(cases: LabeledCase[], testYears: number[]):
  { train: LabeledCase[]; test: LabeledCase[] } | { error: string } {
  if (testYears.length === 0) return { error: "no test years specified" };
  const train = cases.filter((c) => !testYears.includes(c.academicYear));
  const test = cases.filter((c) => testYears.includes(c.academicYear));
  if (train.length === 0 || test.length === 0) return { error: "empty train or test set after split" };
  if (Math.min(...testYears) <= Math.max(...train.map((c) => c.academicYear))) {
    return { error: "temporal leakage: test years must all exceed train years" };
  }
  return { train, test };
}

/** Leave-one-year-out folds (each fold tests on one year, trains on earlier years only). */
export function leaveOneYearOut(cases: LabeledCase[]):
  Array<{ testYear: number; train: LabeledCase[]; test: LabeledCase[] }> {
  const years = [...new Set(cases.map((c) => c.academicYear))].sort((a, b) => a - b);
  return years.slice(1).map((testYear) => ({
    testYear,
    train: cases.filter((c) => c.academicYear < testYear),
    test: cases.filter((c) => c.academicYear === testYear),
  })).filter((f) => f.train.length > 0 && f.test.length > 0);
}

/** Department-group split: a department never appears on both sides. */
export function splitByDepartment(cases: LabeledCase[], testDeptCodes: string[]):
  { train: LabeledCase[]; test: LabeledCase[] } | { error: string } {
  const testSet = new Set(testDeptCodes);
  const train = cases.filter((c) => !testSet.has(c.deptCode));
  const test = cases.filter((c) => testSet.has(c.deptCode));
  if (train.length === 0 || test.length === 0) return { error: "empty train or test set after department split" };
  return { train, test };
}

/** Leakage: features must be known before the outcome year. */
export function findLeakage(cases: LabeledCase[]): LabeledCase[] {
  return cases.filter((c) => c.featureYear !== undefined && c.featureYear >= c.academicYear);
}

export interface ReadinessPolicy {
  minLabeledCases: number;
  minTestCases: number;
  minYears: number;
  minPositiveRate: number;
  maxPositiveRate: number;
}

/** Policy defaults — changing them is a product decision, not a code tweak. */
export const DEFAULT_READINESS: ReadinessPolicy = {
  minLabeledCases: 500,
  minTestCases: 100,
  minYears: 3,
  minPositiveRate: 0.02,
  maxPositiveRate: 0.98,
};

export interface ReadinessReport {
  ready: boolean;
  reasons: string[];
  labeledCases: number;
  years: number[];
  positiveRate: number | null;
}

/**
 * The gate. Until labeled outcomes exist at this scale, the probability
 * module stays at placeholder-null (repo predictPlaceholder behaviour).
 * Current DB state (P0 checkpoint): sieve standards are NOT outcomes and
 * historical_results is sparse — this gate correctly reports not-ready.
 */
export function assessReadiness(cases: LabeledCase[], policy: ReadinessPolicy = DEFAULT_READINESS): ReadinessReport {
  const reasons: string[] = [];
  const years = [...new Set(cases.map((c) => c.academicYear))].sort((a, b) => a - b);
  const positiveRate = cases.length === 0 ? null : cases.filter((c) => c.admitted).length / cases.length;
  if (cases.length < policy.minLabeledCases) reasons.push(`標註結果 ${cases.length} 筆 < 門檻 ${policy.minLabeledCases}`);
  if (years.length < policy.minYears) reasons.push(`涵蓋年度 ${years.length} < 門檻 ${policy.minYears}（需跨年回測）`);
  if (positiveRate === null) reasons.push("無任何標註結果");
  else if (positiveRate < policy.minPositiveRate || positiveRate > policy.maxPositiveRate) {
    reasons.push(`錄取率 ${positiveRate.toFixed(3)} 極端，指標不穩定`);
  }
  const leaked = findLeakage(cases);
  if (leaked.length > 0) reasons.push(`${leaked.length} 筆特徵年度 >= 結果年度（資料洩漏）`);
  return { ready: reasons.length === 0, reasons, labeledCases: cases.length, years, positiveRate };
}

/** Only path to a probability number: gate passes AND a model function is supplied. */
export function probabilityGate<T>(
  cases: LabeledCase[],
  produce: () => T,
  policy: ReadinessPolicy = DEFAULT_READINESS,
): { probability: T; reason: null } | { probability: null; reason: string } {
  const report = assessReadiness(cases, policy);
  if (!report.ready) {
    return { probability: null, reason: `回測證據不足，不產出機率：${report.reasons.join("；")}` };
  }
  return { probability: produce(), reason: null };
}
