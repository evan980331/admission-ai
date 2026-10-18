#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P6 — corrected school-year baseline experiment (v2).

v1 of this experiment (scripts/p5-school-year-baseline.py) had two defects that
make its numbers untrustworthy. Both are fixed here, and the fixes are the point
of this batch rather than a cosmetic rewrite:

1. POOLED departments were keyed by NAME ONLY. NCHU and NCCU both have, for
   example, a 化學工程學系. In the pooled group those two different departments
   shared one history line, so the pooled model was partly trained on a
   fabricated department. Every history is now keyed by (school, department).

2. Missing features were folded to 0 with `prev["quota"] or 0`. That silently
   turns "the school did not print it" into "the quota was zero", which is the
   exact substitution this project forbids. A department-year with a missing
   feature is now EXCLUDED and counted, never imputed.

What v1 did get right and is kept:
   * strictly forward split — features come only from year Y-1;
   * the application channel only, 繁星 never pooled;
   * explicit comparison against both naive baselines;
   * a verdict vocabulary that cannot be read as an accuracy claim.

What this version adds:
   * per-year and per-school breakdown, so one bad year cannot hide in a pooled
     average;
   * identical test rows across every model and baseline, so the comparison is
     fair;
   * feature ablation and residual analysis;
   * an explicit statement of which years each feature actually covers.

Output: data/processed/eval/school-year-baseline-v2.json
Research artifact. No DB, no product wiring, no accuracy claim.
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
BUILD_VERSION = "p6-school-year-baseline-v2.0.0"

MIN_TRAIN_YEARS = 4
MIN_ROWS_PER_SPLIT = 30

# feature variants, evaluated as nested sets so ablation is exact
FEATURE_SETS = {
    "F1_lagged_only": ["prev_applicants", "prev_quota", "prev_ratio"],
    "F2_plus_screening": ["prev_applicants", "prev_quota", "prev_ratio",
                          "prev_passed", "prev_screen_pass_rate"],
    "F3_plus_cut_score": ["prev_applicants", "prev_quota", "prev_ratio",
                          "prev_passed", "prev_screen_pass_rate",
                          "prev_cut_score"],
}


def load_rows() -> tuple[list[dict], dict]:
    with open(UNIFIED, encoding="utf-8") as fh:
        doc = json.load(fh)
    rows = []
    excluded = defaultdict(int)
    for r in doc["rows"]:
        if r["admission_channel"] != "application":
            continue
        f = r["fields"]
        applicants = f.get("stage1_applicants")
        primary = f.get("primary_admitted")
        dept = r["department_name_raw"]
        if not dept:
            # no name means no name-based cross-year join; joining by code
            # across schools is forbidden, and within NCCU the codes are
            # channel-specific, so these rows simply cannot enter a
            # cross-year experiment.
            excluded["no_department_name_no_safe_join_key"] += 1
            continue
        if applicants is None:
            excluded["stage1_applicants_missing"] += 1
            continue
        if applicants == 0:
            # a real zero, not a blank: admit_ratio is undefined, so it cannot
            # serve as a target. Counted separately so it is never confused
            # with a missing value.
            excluded["stage1_applicants_zero_ratio_undefined"] += 1
            continue
        if primary is None:
            excluded["primary_admitted_missing"] += 1
            continue
        rows.append({
            "school": r["school_code"],
            "department": dept,
            "year": r["admission_year"],
            "stage1_applicants": float(applicants),
            "stage1_passed": (float(f["stage1_passed"])
                              if f.get("stage1_passed") is not None else None),
            "quota": (float(f["quota"]) if f.get("quota") is not None else None),
            "cut_score": (float(f["stage1_cut_score"])
                          if f.get("stage1_cut_score") is not None else None),
            "primary_admitted": float(primary),
            "admit_ratio": float(primary) / float(applicants),
        })
    return rows, dict(excluded)


def fit_ols(xs, ys, ridge: float = 1e-6):
    """Least squares on standardised columns; returns raw-space coefficients."""
    if not xs:
        return None
    n_feat = len(xs[0])
    n = len(xs)
    means = [sum(x[i] for x in xs) / n for i in range(n_feat)]
    stds = []
    for i in range(n_feat):
        var = sum((x[i] - means[i]) ** 2 for x in xs) / n
        stds.append(math.sqrt(var) if var > 1e-12 else 1.0)
    xa = [[1.0] + [(x[i] - means[i]) / stds[i] for i in range(n_feat)]
          for x in xs]
    d = n_feat + 1
    a = [[sum(xa[k][i] * xa[k][j] for k in range(n)) for j in range(d)]
         for i in range(d)]
    for i in range(d):
        a[i][i] += ridge
    b = [sum(xa[k][i] * ys[k] for k in range(n)) for i in range(d)]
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
    coef = [beta[i + 1] / stds[i] for i in range(n_feat)]
    intercept = beta[0] - sum(beta[i + 1] * means[i] / stds[i]
                              for i in range(n_feat))
    return {"coef": coef, "intercept": intercept}


def predict(model, x):
    return model["intercept"] + sum(c * v for c, v in zip(model["coef"], x))


def metrics(pairs):
    if not pairs:
        return {"n": 0}
    errs = [p - t for p, t in pairs]
    n = len(errs)
    mae = sum(abs(e) for e in errs) / n
    rmse = math.sqrt(sum(e * e for e in errs) / n)
    mean_t = sum(t for _p, t in pairs) / n
    denom = sum((t - mean_t) ** 2 for _p, t in pairs)
    r2 = 1 - sum(e * e for e in errs) / denom if denom > 1e-12 else None
    return {"n": n, "mae": round(mae, 6), "rmse": round(rmse, 6),
            "r2": (round(r2, 6) if r2 is not None else None)}


def build_pairs(rows, features, require_all=None):
    """department -> year -> row, keyed by (school, department).

    `require_all` pins the row set: a department-year only enters if the
    previous year supplies every listed feature. Without it, dropping a scarce
    feature silently widens the sample, and RMSEs computed on different row
    sets are not comparable — which would make an ablation look like an
    improvement when it is only a change of population.
    """
    hist = defaultdict(dict)
    for r in rows:
        hist[(r["school"], r["department"])][r["year"]] = r

    years = sorted({r["year"] for r in rows})
    if len(years) < MIN_TRAIN_YEARS + 1:
        return None, {"reason": "fewer than %d years" % (MIN_TRAIN_YEARS + 1),
                      "years": years}

    split_year = years[MIN_TRAIN_YEARS]
    train, test = [], []
    dropped_missing_feature = defaultdict(int)

    def vectorize(prev, feats):
        x = []
        for feat in feats:
            if feat == "prev_applicants":
                x.append(prev["stage1_applicants"])
            elif feat == "prev_quota":
                if prev["quota"] is None:
                    return None, "prev_quota"
                x.append(prev["quota"])
            elif feat == "prev_passed":
                if prev["stage1_passed"] is None:
                    return None, "prev_passed"
                x.append(prev["stage1_passed"])
            elif feat == "prev_screen_pass_rate":
                if prev["stage1_passed"] is None:
                    return None, "prev_screen_pass_rate"
                x.append(prev["stage1_passed"] / prev["stage1_applicants"])
            elif feat == "prev_ratio":
                x.append(prev["admit_ratio"])
            elif feat == "prev_cut_score":
                if prev["cut_score"] is None:
                    return None, "prev_cut_score"
                x.append(prev["cut_score"])
        return x, None

    for key, by_year in hist.items():
        for year in range(years[0] + 1, years[-1] + 1):
            prev = by_year.get(year - 1)
            cur = by_year.get(year)
            if prev is None or cur is None:
                continue
            x, miss = vectorize(prev, features)
            if x is None:
                dropped_missing_feature[miss] += 1
                continue
            if require_all:
                _rx, rmiss = vectorize(prev, require_all)
                if rmiss is not None:
                    dropped_missing_feature["require_all:" + rmiss] += 1
                    continue
            (train if year < split_year else test).append(
                (key, year, x, cur["admit_ratio"]))

    info = {
        "years": years,
        "split_year": split_year,
        "train_rows": len(train),
        "test_rows": len(test),
        "dropped_for_missing_feature": dict(dropped_missing_feature),
    }
    return (train, test), info


def evaluate(label, rows, features, features_name, require_all=None):
    built, info = build_pairs(rows, features, require_all)
    if built is None:
        return {"label": label, "features": features_name, "verdict": "blocked",
                **info}
    train, test = built
    if info["train_rows"] < MIN_ROWS_PER_SPLIT or info["test_rows"] < MIN_ROWS_PER_SPLIT:
        return {"label": label, "features": features_name, "verdict": "blocked",
                "reason": "insufficient rows for a forward split (min %d each)"
                          % MIN_ROWS_PER_SPLIT, **info}

    model = fit_ols([x for _k, _y, x, _t in train],
                    [t for _k, _y, _x, t in train])
    if model is None:
        return {"label": label, "features": features_name, "verdict": "blocked",
                "reason": "linear fit did not converge", **info}

    train_mean = sum(t for _k, _y, _x, t in train) / len(train)

    # identical test rows for every arm -> the comparison is fair
    rows_out = []
    for (key, year, x, target) in test:
        hist_prev = None
        for k2, y2, x2, _t2 in train:
            if k2 == key and y2 == year - 1:
                hist_prev = k2
        rows_out.append((key, year, x, target))

    pred = {k: [(predict(model, x), t) for _k2, _y, x, t in rows_out]
            for k in ()}
    model_pairs = [(predict(model, x), t) for _k, _y, x, t in rows_out]
    mean_pairs = [(train_mean, t) for _k, _y, _x, t in rows_out]

    # last-year baseline needs the previous year's realised ratio
    hist = defaultdict(dict)
    for r in rows:
        hist[(r["school"], r["department"])][r["year"]] = r
    naive_pairs = []
    for key, year, _x, target in rows_out:
        prev = hist[key].get(year - 1)
        if prev is not None:
            naive_pairs.append((prev["admit_ratio"], target))

    m_model = metrics(model_pairs)
    m_mean = metrics(mean_pairs)
    m_naive = metrics(naive_pairs)

    beats_mean = m_model["rmse"] < m_mean["rmse"]
    beats_naive = m_model["rmse"] < m_naive["rmse"]
    r2 = m_model["r2"]
    if not (beats_mean and beats_naive):
        strength = "not_better_than_baseline"
    elif r2 is None or r2 < 0.10:
        strength = "marginal"
    elif r2 < 0.35:
        strength = "weak"
    else:
        strength = "modest"

    by_year, by_school = defaultdict(list), defaultdict(list)
    for (key, year, _x, target), (p, _t) in zip(rows_out, model_pairs):
        by_year[year].append((p, target))
        by_school[key[0]].append((p, target))
    naive_by_year = defaultdict(list)
    np_index = {(k, y): t for k, y, _x, t in rows_out}
    for key, year, _x, target in rows_out:
        prev = hist[key].get(year - 1)
        if prev is not None:
            naive_by_year[year].append((prev["admit_ratio"], target))

    residuals = [p - t for p, t in model_pairs]
    residuals.sort()
    q = lambda f: residuals[min(len(residuals) - 1, int(f * len(residuals)))]

    return {
        "label": label,
        "features": features_name,
        "feature_list": features,
        "verdict": "feasible_for_baseline" if (beats_mean and beats_naive)
                   else "blocked",
        "strength": strength,
        "years": info["years"],
        "split_year": info["split_year"],
        "train_rows": info["train_rows"],
        "test_rows": info["test_rows"],
        "dropped_for_missing_feature": info["dropped_for_missing_feature"],
        "target": "admit_ratio = primary_admitted / stage1_applicants (year Y)",
        "metrics_model_test": m_model,
        "metrics_baseline_train_mean": m_mean,
        "metrics_baseline_last_year": m_naive,
        "beats_train_mean_baseline": beats_mean,
        "beats_last_year_baseline": beats_naive,
        "improvement_vs_last_year_pct": (
            round((m_naive["rmse"] - m_model["rmse"]) / m_naive["rmse"] * 100, 2)
            if m_naive["n"] else None),
        "improvement_vs_train_mean_pct": (
            round((m_mean["rmse"] - m_model["rmse"]) / m_mean["rmse"] * 100, 2)
            if m_mean["n"] else None),
        "per_test_year": {str(y): {"model": metrics(v),
                                   "last_year_baseline": metrics(naive_by_year.get(y, []))}
                          for y, v in sorted(by_year.items())},
        "per_test_school": {s: metrics(v) for s, v in sorted(by_school.items())},
        "residual_summary": {
            "mean": round(sum(residuals) / len(residuals), 6),
            "p10": round(q(0.10), 6), "p50": round(q(0.50), 6),
            "p90": round(q(0.90), 6),
        },
        "interpretation": (
            "held-out explanatory power is %s; this is a department-year "
            "aggregate, NOT an individual admission probability, and it is "
            "not connected to any product surface"
            % ("low" if strength in ("marginal", "weak") else "modest")),
        "leakage_note": ("features are taken only from year Y-1; the split is "
                         "forward in time, so nothing published after year Y's "
                         "results can enter the features"),
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    rows, excluded = load_rows()
    by_school = defaultdict(list)
    for r in rows:
        by_school[r["school"]].append(r)

    experiments = []
    for school in sorted(by_school):
        for fname, feats in FEATURE_SETS.items():
            experiments.append(evaluate("school=%s" % school, by_school[school],
                                        feats, fname))
    for fname, feats in FEATURE_SETS.items():
        experiments.append(evaluate("pooled_all_schools", rows, feats, fname))

    # Ablation on ONE pinned row set. Every arm is required to have the full
    # F3 feature set available in the previous year, so all arms see identical
    # rows and their RMSEs are directly comparable.
    ablation = []
    rich = FEATURE_SETS["F3_plus_cut_score"]
    for drop in [None] + rich:
        feats = [f for f in rich if f != drop]
        if not feats:
            continue
        res = evaluate("pooled_all_schools", rows, feats,
                       "ablate_" + str(drop), require_all=rich)
        ablation.append({"dropped": drop,
                         "rmse": res.get("metrics_model_test", {}).get("rmse"),
                         "r2": res.get("metrics_model_test", {}).get("r2"),
                         "test_rows": res.get("test_rows")})
    ablation_note = (
        "all ablation arms share one pinned row set (require_all = F3), so "
        "these RMSEs are comparable to each other; they are NOT comparable to "
        "the F1/F2 experiments above, which use a wider sample")

    payload = {
        "dataset": "school-year-admission-baseline-v2",
        "research_only": True,
        "not_a_product_model": True,
        "no_accuracy_claim": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "why_v2": [
            "v1 keyed pooled departments by name only, so NCHU and NCCU "
            "departments sharing a name shared a history line",
            "v1 turned a missing feature into 0 via `or 0`, which is the "
            "backfill this project forbids",
        ],
        "unit": "department-year (school, department name, application channel)",
        "rows_excluded_from_pool": excluded,
        "rows_used": len(rows),
        "feature_availability_note": (
            "stage1_cut_score exists only for NCHU 106-111 and is not published "
            "for later years, so the F3 feature set is evaluated on a smaller "
            "sample; its test_rows field must be read before comparing RMSE "
            "against F1/F2"),
        "experiments": experiments,
        "ablation_pooled": ablation,
        "ablation_note": ablation_note,
        "verdict_summary": [
            {"label": e["label"], "features": e["features"],
             "verdict": e["verdict"], "strength": e.get("strength"),
             "test_rows": e.get("test_rows"),
             "rmse": e.get("metrics_model_test", {}).get("rmse"),
             "r2": e.get("metrics_model_test", {}).get("r2")}
            for e in experiments
        ],
    }

    with open(os.path.join(OUT, "school-year-baseline-v2.json"), "w",
              encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    lines = []
    for e in experiments:
        mm = e.get("metrics_model_test", {})
        lines.append("%-22s %-20s %-22s n=%-4s rmse=%-9s r2=%-8s vs_last=%-8s vs_mean=%s"
                     % (e["label"], e["features"], e["verdict"],
                        e.get("test_rows"), mm.get("rmse"), mm.get("r2"),
                        e.get("improvement_vs_last_year_pct"),
                        e.get("improvement_vs_train_mean_pct")))
    lines.append("")
    lines.append("excluded rows: %s" % json.dumps(excluded, ensure_ascii=False))
    lines.append("rows used: %d" % len(rows))
    lines.append("")
    lines.append("ablation (pooled):")
    for a in ablation:
        lines.append("  drop=%-22s rmse=%-10s r2=%-9s n=%s"
                     % (a["dropped"], a["rmse"], a["r2"], a["test_rows"]))
    with io.open("C:/Users/User/AppData/Local/Temp/opencode/base2.txt", "w",
                 encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print("ok")


import io  # noqa: E402  (used only for the console summary file)

if __name__ == "__main__":
    main()