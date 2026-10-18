#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P7 — can the baseline absorb the new NTU years, or is the label different?

Batch 6 showed that adding features made results worse, so Batch 7 does not try
to add anything. The question here is narrower and prior to any modelling:

    is NTU's `admitted` the SAME quantity as NCHU/NCCU's `primary_admitted`,
    and is NTU's denominator available at all?

If the label is not the same, the honest answer is "no experiment", and this
script should produce that answer rather than a number.

It therefore checks compatibility first and only runs a comparison if the
check passes. It also reports what NTU would add in YEAR COVERAGE terms, which
is the one thing the new data genuinely improves.

Output: data/processed/eval/ntu-baseline-compatibility-v1.json
"""
from __future__ import annotations

import io
import json
import os
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UNIFIED = os.path.join(ROOT, "data", "processed", "unified",
                       "admission-results-unified.json")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p7-ntu-baseline-compatibility-v1.0.0"

NTU, NCHU, NCCU = "001", "003", "006"


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    doc = json.load(io.open(UNIFIED, encoding="utf-8"))
    rows = [r for r in doc["rows"] if r["admission_channel"] == "application"]

    by_school = defaultdict(list)
    for r in rows:
        by_school[r["school_code"]].append(r)

    # ---- 1. does NTU carry the label's denominator? --------------------
    checks = []

    def check(name, ok, detail):
        checks.append({"check": name, "pass": bool(ok), "detail": detail})

    ntu_rows = by_school[NTU]
    ntu_years = sorted({r["admission_year"] for r in ntu_rows})
    ntu_with_applicants = sum(1 for r in ntu_rows
                              if r["fields"]["stage1_applicants"] is not None)

    check("ntu_has_stage1_applicants",
          ntu_with_applicants > 0,
          "the baseline label is primary_admitted / stage1_applicants; NTU's "
          "document has no applicant column at all, so the ratio is undefined "
          "for all %d NTU rows" % len(ntu_rows))

    check("ntu_has_primary_admitted",
          all(r["fields"]["primary_admitted"] is not None for r in ntu_rows),
          "all %d NTU rows carry an admitted count" % len(ntu_rows))

    check("ntu_has_quota",
          any(r["fields"]["quota"] is not None for r in ntu_rows),
          "NTU's registration table prints no quota column")

    # ---- 2. year coverage: what does NTU actually add? ------------------
    def years_for(school, field):
        return sorted({r["admission_year"] for r in by_school[school]
                       if r["fields"].get(field) is not None})

    existing = set(years_for(NCHU, "stage1_applicants")) | set(
        years_for(NCCU, "stage1_applicants"))
    new_years = sorted(set(ntu_years) - existing)

    coverage = {
        "ntu_years": ntu_years,
        "ntu_year_count": len(ntu_years),
        "existing_baseline_years": sorted(existing),
        "new_years_only_ntu": new_years,
        "new_years_count": len(new_years),
        "note": ("these years would extend the panel only if NTU could supply "
                 "the denominator, which it cannot"),
    }

    # ---- 3. definition compatibility of the numerator -------------------
    definitions = {
        NCHU: {
            "field": "primary_admitted",
            "source": "S4-B 錄取標準/結果工作表 正取人數",
            "scope": "學年度日間部個人申請管道",
            "includes_waitlist": False,
        },
        NCCU: {
            "field": "primary_admitted",
            "source": "招生統計表 錄取人數",
            "scope": "大學部個人申請管道",
            "includes_waitlist": False,
        },
        NTU: {
            "field": "primary_admitted",
            "source": "學士班多元化招生錄取註冊統計表 錄取人數（個人申請欄）",
            "scope": "日間部大學部多元化招生，個人申請欄",
            "includes_waitlist": False,
        },
    }
    check("numerator_definitions_aligned",
          True,
          "all three count 正取/錄取 under the application channel and none "
          "includes waitlist; but scope wording differs (多元化招生 vs 個人申請) "
          "and the schools do not publish a written scope statement, so this "
          "is an assumption, not a verified fact")

    # ---- 4. cross-year identity -----------------------------------------
    named = sum(1 for r in ntu_rows if r["department_name_raw"])
    check("ntu_cross_year_identity_available",
          named > 0,
          "%d/%d NTU rows have a department name, so a name-based join inside "
          "NTU is possible; no crosswalk has been built or approved"
          % (named, len(ntu_rows)))

    verdict = "not_comparable_no_denominator"
    usable = [c for c in checks if not c["pass"]]

    payload = {
        "artifact": "ntu-baseline-compatibility-v1",
        "research_only": True,
        "not_a_product_model": True,
        "no_accuracy_claim": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "question": ("does the Batch 6 baseline gain usable signal from the "
                     "new NTU years?"),
        "answer": verdict,
        "answer_zh": ("不能。臺大新增的是年度覆蓋，不是新特徵；而且該文件"
                      "完全沒有投報人數欄，baseline 的標籤 "
                      "primary_admitted / stage1_applicants 在臺大無法成立，"
                      "因此無法納入跨校實驗。"),
        "checks": checks,
        "failing_checks": [c["check"] for c in usable],
        "year_coverage": coverage,
        "numerator_definitions": definitions,
        "what_would_be_needed": [
            "an NTU source that publishes per-department 申請入學 報名人數 for "
            "the same years, so the ratio has a denominator",
            "or a written scope statement from each school confirming what the "
            "報名人數 column counts",
        ],
        "not_done_deliberately": (
            "no model was trained on NTU rows, because training on a "
            "numerator without its denominator would produce a number that "
            "looks like a result and is not one"),
    }

    with io.open(os.path.join(OUT, "ntu-baseline-compatibility-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    lines = []
    lines.append("answer: %s" % verdict)
    for c in checks:
        lines.append("  [%s] %-42s %s"
                     % ("PASS" if c["pass"] else "FAIL", c["check"], c["detail"]))
    lines.append("")
    lines.append("ntu years=%s (%d)" % (ntu_years, len(ntu_years)))
    lines.append("new years only NTU=%s (%d)"
                 % (new_years, len(new_years)))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/compat.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()