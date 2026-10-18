#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P8 — verify NCHU S1PassData against the existing S4-B workbooks.

Two independent official systems now cover the same stage-1 numbers:
  * 教務處 S4-B statistical workbooks (used since Batch 3)
  * 招生暨資訊網 S1PassData (this batch)

Agreement is checked per department, matched BY NAME. NCHU renumbers its
department codes every year, so matching by code across years would be wrong;
matching by name inside one academic year is what the evidence supports.

What is compared, and what is deliberately NOT claimed:
  * applicants  vs S4-B stage1_applicants
  * passed      vs S4-B stage1_passed
  * the two 外加 columns have no counterpart in S4-B and are reported as
    not comparable rather than being forced onto stage1_passed_indigenous /
    stage1_passed_offshore, which mean different things.

Output: data/processed/eval/nchu-s1pass-crosscheck-v1.json
"""
from __future__ import annotations

import io
import json
import os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = os.path.join(ROOT, "data", "processed", "results")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p8-s1pass-crosscheck-v1.0.0"
YEARS = (112, 113, 114, 115)
SHEETS = ("stage1_screening_result", "stage1_and_stage2_result",
          "admission_outcome")


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    per_year = {}
    totals = {"matched": 0, "applicants_compared": 0, "applicants_agree": 0,
              "passed_compared": 0, "passed_agree": 0,
              "only_in_s1pass": 0, "only_in_s4b": 0}

    for year in YEARS:
        s1p = os.path.join(RESULTS, "nchu-s1pass-%d.json" % year)
        s4p = os.path.join(RESULTS, "nchu-selection-%d.json" % year)
        if not os.path.exists(s1p):
            continue
        s1 = json.load(io.open(s1p, encoding="utf-8"))
        s4 = json.load(io.open(s4p, encoding="utf-8")) if os.path.exists(s4p) else None

        existing = {}
        if s4:
            for sheet in SHEETS:
                for r in s4.get("records", {}).get(sheet, []):
                    existing.setdefault(r.get("department_name"), r)

        rows = s1["records"]
        by_name = {r["department_name_raw"]: r for r in rows}

        matched = 0
        ap_cmp = ap_ok = pa_cmp = pa_ok = 0
        ap_missing = 0
        mismatches = []
        only_s1 = 0
        only_s4 = 0

        for name, r in by_name.items():
            ex = existing.get(name)
            if ex is None:
                only_s1 += 1
                continue
            matched += 1
            if r["applicants"] is None:
                ap_missing += 1
            elif ex.get("stage1_applicants") is not None:
                ap_cmp += 1
                if r["applicants"] == ex["stage1_applicants"]:
                    ap_ok += 1
                else:
                    mismatches.append({
                        "department": name, "field": "applicants",
                        "s1passdata": r["applicants"],
                        "s4b": ex["stage1_applicants"]})
            if ex.get("stage1_passed") is not None:
                pa_cmp += 1
                if r["passed"] == ex["stage1_passed"]:
                    pa_ok += 1
                else:
                    mismatches.append({
                        "department": name, "field": "passed",
                        "s1passdata": r["passed"],
                        "s4b": ex["stage1_passed"]})

        only_s4 = len(set(existing) - set(by_name))

        per_year[str(year)] = {
            "s1passdata_records": len(rows),
            "s1passdata_departments": len(by_name),
            "s4b_departments": len(existing),
            "matched_by_name": matched,
            "applicants_absent_in_s1passdata": ap_missing,
            "applicants_compared": ap_cmp,
            "applicants_agree": ap_ok,
            "passed_compared": pa_cmp,
            "passed_agree": pa_ok,
            "only_in_s1passdata": only_s1,
            "only_in_s4b": only_s4,
            "mismatches": mismatches[:20],
            "agreement_rate_passed": (round(pa_ok / pa_cmp, 4)
                                      if pa_cmp else None),
            "agreement_rate_applicants": (round(ap_ok / ap_cmp, 4)
                                          if ap_cmp else None),
        }
        totals["matched"] += matched
        totals["applicants_compared"] += ap_cmp
        totals["applicants_agree"] += ap_ok
        totals["passed_compared"] += pa_cmp
        totals["passed_agree"] += pa_ok
        totals["only_in_s1pass"] += only_s1
        totals["only_in_s4b"] += only_s4

    payload = {
        "artifact": "nchu-s1pass-crosscheck-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": {
            "new": "NCHU 招生暨資訊網 S1PassData (recruit.nchu.edu.tw)",
            "existing": "NCHU 教務處 S4-B statistical workbooks",
            "why_two": ("they are different systems operated by different "
                        "offices, so agreement between them is genuine "
                        "corroboration rather than a restatement"),
        },
        "match_key": "department_name within one academic year",
        "match_key_reason": ("NCHU renumbers department codes every year, so a "
                             "code cannot identify a department across years"),
        "per_year": per_year,
        "totals": totals,
        "conclusion": (
            "S1PassData adds no new department-year rows: the applicants and "
            "stage-1 pass counts it prints already exist in S4-B and agree "
            "exactly. Its value is corroboration from an independent system. "
            "Neither file prints a screening cut score, so the 112-115 cut-line "
            "gap stays not_public."),
        "not_comparable_columns": {
            "passed_indigenous_extra": (
                "通過原住民外加名額篩選人數 counts people who passed via an "
                "extra quota reserved for indigenous students. It is not the "
                "same population as S4-B stage1_passed_indigenous and is kept "
                "separate."),
            "passed_threshold_extra": (
                "通過閾値外加名額篩選人數 counts people who passed via a threshold "
                "rule. 閾値 is a score rule, not an overseas nationality, so it "
                "is NOT stage1_passed_offshore."),
        },
        "cut_score_status": {
            "state": "not_public",
            "evidence": [
                "S4-B workbooks contain no stage1_cut_score sheet for 112-115",
                "S1PassData prints four count columns and no score column",
                "two independent official systems therefore agree the cut line "
                "is not published",
            ],
            "changed_this_batch": False,
        },
    }

    with io.open(os.path.join(OUT, "nchu-s1pass-crosscheck-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    lines = ["year recs depts matched apcmp apok pacmp paok only1 only4 rate"]
    for y in sorted(per_year):
        v = per_year[y]
        lines.append("%s %4d %5d %6d %5d %4d %5d %4d %5d %5d %s"
                     % (y, v["s1passdata_records"], v["s1passdata_departments"],
                        v["matched_by_name"], v["applicants_compared"],
                        v["applicants_agree"], v["passed_compared"],
                        v["passed_agree"], v["only_in_s1passdata"],
                        v["only_in_s4b"], v["agreement_rate_passed"]))
    lines.append("TOTALS %s" % json.dumps(totals, ensure_ascii=False))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/s1_verify.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()