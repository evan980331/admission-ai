// Adapted by longterm lane A from longterm/modules/tests/09-backtest.test.ts (vitest + repo paths; assertions unchanged).
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import {
  auc, brierScore, coverage, expectedCalibrationError, precisionRecallF1,
  splitByYear, leaveOneYearOut, splitByDepartment, findLeakage,
  assessReadiness, probabilityGate, type LabeledCase,
} from "@/server/prediction/backtest-gate";

// Synthetic mechanics fixture ONLY — never a real backtest claim.
function cases(n: number, year: number, dept = "001012"): LabeledCase[] {
  return Array.from({ length: n }, (_, i) => ({
    academicYear: year, deptCode: dept,
    predictedProbability: i % 2 === 0 ? 0.8 : 0.2,
    admitted: i % 2 === 0,
  }));
}

describe("metrics", () => {
  it("perfect separation: AUC 1, Brier 0.04", () => {
    const c = cases(10, 114);
    assert.equal(auc(c), 1);
    assert.ok(Math.abs((brierScore(c) ?? 0) - 0.04) < 1e-9);
  });
  it("null predictions are coverage loss, never imputed", () => {
    const c: LabeledCase[] = [
      { academicYear: 114, deptCode: "001012", predictedProbability: null, admitted: true },
      { academicYear: 114, deptCode: "001012", predictedProbability: 0.5, admitted: false },
    ];
    assert.equal(coverage(c), 0.5);
    assert.equal(brierScore(c), 0.25); // only scored case counts
    assert.equal(auc(c), null); // single class among scored
  });
  it("ECE near 0 for calibrated fixture; F1 computed", () => {
    const c = cases(100, 114);
    assert.ok((expectedCalibrationError(c) ?? 1) < 0.25);
    assert.equal(precisionRecallF1(c).f1, 1);
  });
});

describe("splits and leakage", () => {
  const all = [...cases(10, 112), ...cases(10, 113), ...cases(10, 114)];
  it("temporal split rejects leakage years", () => {
    assert.ok("error" in splitByYear(all, [112]));
    const ok = splitByYear(all, [114]);
    assert.ok(!("error" in ok) && ok.test.length === 10);
  });
  it("leave-one-year-out trains only on earlier years", () => {
    const folds = leaveOneYearOut(all);
    assert.equal(folds.length, 2);
    assert.ok(folds.every((f) => f.train.every((c) => c.academicYear < f.testYear)));
  });
  it("department split keeps departments disjoint", () => {
    const mixed = [...cases(5, 114, "001012"), ...cases(5, 114, "002013")];
    const s = splitByDepartment(mixed, ["002013"]);
    assert.ok(!("error" in s) && s.test.every((c) => c.deptCode === "002013"));
  });
  it("findLeakage flags featureYear >= outcome year", () => {
    assert.equal(findLeakage([{ academicYear: 114, deptCode: "001012", predictedProbability: 0.5, admitted: true, featureYear: 114 }]).length, 1);
    assert.equal(findLeakage([{ academicYear: 114, deptCode: "001012", predictedProbability: 0.5, admitted: true, featureYear: 113 }]).length, 0);
  });
});

describe("readiness gate — no labels, no probability", () => {
  it("empty / tiny datasets are not ready and gate returns null", () => {
    assert.equal(assessReadiness([]).ready, false);
    const gated = probabilityGate(cases(10, 114), () => 0.42);
    assert.equal(gated.probability, null);
    assert.match(gated.reason ?? "", /不產出機率/);
  });
  it("gate passes only at policy scale across years", () => {
    const big = [...cases(200, 112), ...cases(200, 113), ...cases(200, 114)];
    assert.equal(assessReadiness(big).ready, true);
    assert.equal(probabilityGate(big, () => 0.42).probability, 0.42);
  });
});
