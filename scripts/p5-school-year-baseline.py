#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P5 — feasibility + baseline experiment for SCHOOL-YEAR admission prediction.

Scope and honesty rules (this is a RESEARCH artifact, not a product model):
  * analysis unit is (school, department name, admission channel) per year —
    NEVER a person, and never claimed to be an individual admission probability;
  * only the APPLICATION channel is used; 繁星 is a different population and is
    reported separately rather than pooled;
  * departments are joined ACROSS YEARS BY NAME, because NCHU renumbers its
    codes every year and NCCU uses different code widths per channel;
  * features come strictly from year Y-1, so nothing known only after year Y's
    results is used;
  * the split is strictly forward in time (train on earlier years, test on
    later years) and every department's rows for a test year come only from the
    train period's history;
  * if the sample is too small, or the model cannot beat a naive baseline, the
    verdict is `blocked` / `not_better_than_baseline` — never "accurate".

Outputs data/processed/eval/school-year-baseline-v1.json
No DB, no network, no model file is promoted anywhere.
"""
from __future__ import annotations

import json
import math
import os
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UNIFIED = os.path.join(ROOT, "data", "processed", "unified",
                       "admission-results-unified.json")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p5-school-year-baseline-v1.0.0"

MIN_TRAIN_YEARS = 4
MIN_ROWS_PER_SPLIT = 30


def load_rows() -> list[dict]:
    with open(UNIFIED, encoding="utf-8") as fh:
        doc = json.load(fh)
    out = []
    for r in doc["rows"]:
        if r["admission_channel"] != "application":
            continue
        f = r["fields"]
        applicants = f.get("stage1_applicants")
        primary = f.get("primary_admitted")
        if not applicants or primary is None:
            continue
        out.append({
            "school": r["school_code"],
            "department": r["department_name_raw"],
            "channel": r["admission_channel"],
            "year": r["admission_year"],
            "quota": f.get("quota"),
            "stage1_applicants": applicants,
            "stage1_passed": f.get("stage1_passed"),
            "primary_admitted": primary,
            "waitlist_admitted": f.get("waitlist_admitted"),
            "admit_ratio": primary / applicants,
        })
    return out


def fit_ols(xs: list[list[float]], ys: list[float], ridge: float = 1e-6):
    """Plain normal-equation least squares with a tiny ridge for stability."""
    if not xs:
        return None
    n_feat = len(xs[0])
    n = len(xs)
    # normalise columns to keep the system conditioned
    means = [sum(x[i] for x in xs) / n for i in range(n_feat)]
    stds = []
    for i in range(n_feat):
        var = sum((x[i] - means[i]) ** 2 for x in xs) / n
        stds.append(math.sqrt(var) if var > 1e-12 else 1.0)
    xa = [[1.0] + [(x[i] - means[i]) / stds[i] for i in range(n_feat)] for x in xs]
    d = n_feat + 1
    a = [[sum(xa[k][i] * xa[k][j] for k in range(n)) for j in range(d)] for i in range(d)]
    for i in range(d):
        a[i][i] += ridge
    b = [sum(xa[k][i] * ys[k] for k in range(n)) for i in range(d)]
    # gaussian elimination
    for col in range(d):
        piv = max(range(col, d), key=lambda r: abs(a[r][col]))
        if abs(a[piv][col]) < 1e-12:
            return None
        a[col], a[piv] = a[piv], a[col]
        b[col], b[piv] = b[piv], b[col]
        for r in range(col + 1, d):
            f = a[r][col] / a[col][col]
            for c in range(col, d):
                a[r][c] -= f * a[col][c]
            b[r] -= f * b[col]
    beta = [0.0] * d
    for r in range(d - 1, -1, -1):
        s = b[r] - sum(a[r][c] * beta[c] for c in range(r + 1, d))
        beta[r] = s / a[r][r]
    # y = beta0 + sum(beta[i+1] * (x_i - mean_i)/std_i)
    #   = raw_intercept + sum(coef_i * x_i)
    coef = [beta[i + 1] / stds[i] for i in range(n_feat)]
    raw_intercept = beta[0] - sum(beta[i + 1] * means[i] / stds[i]
                                  for i in range(n_feat))
    return {"coef": coef, "intercept": raw_intercept}


def predict(model, x: list[float]) -> float:
    return model["intercept"] + sum(c * v for c, v in zip(model["coef"], x))


def metrics(pairs: list[tuple[float, float]]) -> dict:
    if not pairs:
        return {"n": 0}
    errs = [p - t for p, t in pairs]
    n = len(errs)
    mae = sum(abs(e) for e in errs) / n
    rmse = math.sqrt(sum(e * e for e in errs) / n)
    target_mean = sum(t for _p, t in pairs) / n
    denom = sum((t - target_mean) ** 2 for _p, t in pairs)
    r2 = 1 - sum(e * e for e in errs) / denom if denom > 1e-12 else None
    return {"n": n, "mae": mae, "rmse": rmse, "r2": r2}


def run_group(rows: list[dict], label: str) -> dict:
    years = sorted({r["year"] for r in rows})
    if len(years) < MIN_TRAIN_YEARS + 1:
        return {"label": label, "verdict": "blocked",
                "reason": "fewer than %d academic years available" % (MIN_TRAIN_YEARS + 1),
                "years": years}

    # history: department -> year -> row
    hist: dict[str, dict[int, dict]] = defaultdict(dict)
    for r in rows:
        hist[r["department"]][r["year"]] = r

    split_year = years[MIN_TRAIN_YEARS]
    train_pairs: list[tuple[list[float], float]] = []
    test_pairs: list[tuple[list[float], float]] = []
    naive: list[tuple[float, float]] = []
    train_target_mean = None
    skipped_no_history = 0

    for dept, by_year in hist.items():
        for year in range(years[0] + 1, years[-1] + 1):
            prev = by_year.get(year - 1)
            cur = by_year.get(year)
            if prev is None or cur is None:
                continue
            feats = [float(prev["stage1_applicants"]),
                     float(prev["stage1_passed"] or 0),
                     float(prev["quota"] or 0),
                     prev["admit_ratio"]]
            if year < split_year:
                train_pairs.append((feats, cur["admit_ratio"]))
            else:
                test_pairs.append((feats, cur["admit_ratio"]))
                naive.append((prev["admit_ratio"], cur["admit_ratio"]))

    if len(train_pairs) < MIN_ROWS_PER_SPLIT or len(test_pairs) < MIN_ROWS_PER_SPLIT:
        return {"label": label, "verdict": "blocked",
                "reason": "not enough department-year rows for a forward split "
                          "(train=%d, test=%d, minimum %d each)"
                          % (len(train_pairs), len(test_pairs), MIN_ROWS_PER_SPLIT),
                "years": years,
                "train_rows": len(train_pairs), "test_rows": len(test_pairs)}

    model = fit_ols([f for f, _t in train_pairs], [t for _f, t in train_pairs])
    if model is None:
        return {"label": label, "verdict": "blocked",
                "reason": "linear fit did not converge", "years": years}

    train_target_mean = sum(t for _f, t in train_pairs) / len(train_pairs)
    train_pred = [(predict(model, f), t) for f, t in train_pairs]
    test_pred = [(predict(model, f), t) for f, t in test_pairs]

    m_train = metrics(train_pred)
    m_test = metrics(test_pred)
    m_naive = metrics(naive)
    m_mean = metrics([(train_target_mean, t) for _f, t in test_pairs])

    beats_mean = m_test["rmse"] < m_mean["rmse"]
    beats_naive = m_test["rmse"] < m_naive["rmse"]
    r2 = m_test["r2"]
    if not (beats_mean and beats_naive):
        strength = "not_better_than_baseline"
    elif r2 is None or r2 < 0.10:
        strength = "marginal"          # beats baselines by a hair, explains almost nothing
    elif r2 < 0.35:
        strength = "weak"
    else:
        strength = "modest"

    return {
        "label": label,
        "verdict": "feasible_for_baseline" if (beats_mean and beats_naive) else "blocked",
        "years": years,
        "split": {"train_years": [years[0], split_year - 1],
                  "test_years": [split_year, years[-1]]},
        "features_from_previous_year": [
            "stage1_applicants", "stage1_passed", "quota", "admit_ratio"],
        "target": "admit_ratio = primary_admitted / stage1_applicants (year Y)",
        "train_rows": len(train_pairs),
        "test_rows": len(test_pairs),
        "metrics_model": m_test,
        "metrics_train": m_train,
        "metrics_baseline_last_year": m_naive,
        "metrics_baseline_train_mean": m_mean,
        "beats_train_mean_baseline": beats_mean,
        "beats_last_year_baseline": beats_naive,
        "strength": strength,
        "interpretation": (
            "explanatory power on held-out later years is %s; this is a "
            "department-year aggregate baseline, NOT an individual admission "
            "probability, and it is not wired into any product surface"
            % ("low" if strength in ("marginal", "weak") else "modest")),
        "note": ("forward split only: every feature comes from year Y-1, so no "
                 "information published after year Y's results is used"),
    }


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    rows = load_rows()
    by_school: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        by_school[r["school"]].append(r)

    groups = []
    for school in sorted(by_school):
        groups.append(run_group(by_school[school], f"school={school}"))
    pooled = run_group(rows, "pooled_both_schools")

    verdict = "blocked"
    if any(g["verdict"] == "feasible_for_baseline" for g in groups):
        verdict = "feasible_for_baseline"

    payload = {
        "dataset": "school-year-admission-baseline-v1",
        "research_only": True,
        "not_a_product_model": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "unit_of_analysis": "school x department x academic_year x admission_channel",
        "explicitly_not": [
            "not an individual admission probability",
            "not a claim about any applicant",
            "繁星 records are excluded from this experiment (different population)",
        ],
        "data_sources": ["data/processed/unified/admission-results-unified.json"],
        "departments_joined_across_years_by": "department name (codes are renumbered)",
        "overall_verdict": verdict,
        "groups": groups,
        "pooled": pooled,
        "conclusion_rules": [
            "verdict is blocked unless the model beats BOTH the train-mean and the "
            "last-year baseline on the held-out later years",
            "no accuracy percentage is published as a product claim",
            "sample below the minimum rows yields blocked, never a score",
        ],
    }
    path = os.path.join(OUT, "school-year-baseline-v1.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)
    print(json.dumps({"overall": verdict,
                      "groups": [{g["label"]: g["verdict"]} for g in groups]},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()