#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P7 — probe: do the NCCU 110/111 繁星 tables carry a usable identity?

Batch 3 rejected the 110/111 繁星 tables with
`stars_identity_check_failed_ambiguous_header`, on the grounds that three
competing labels sit over each column band and that binding by position would
be a guess.

This probe tests that conclusion instead of repeating it. The 繁星 tables print

    報名人數 (A)   正取人數 (B)   錄取率 (A-B)/A

If the printed rate equals B/A on a large majority of rows, then the three
labels are NOT ambiguous: they describe one arithmetic relationship, and a
table that satisfies it can be bound by verification rather than by position.

The probe only reports. It does not write into any dataset, because a probe
that unlocks 90 rows has to be turned into a parser change with its own
regression test, and that is a separate piece of work.

Output: data/processed/eval/nccu-110-111-stars-identity-probe.json
"""
from __future__ import annotations

import io
import json
import os
import re
from collections import defaultdict
from datetime import datetime, timezone

import pdfplumber  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "nccu")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p7-nccu-stars-identity-probe-v1.0.0"

RATE_A = "(A-B)/A"
LABEL_A = "(A)"
LABEL_B = "(B)"
NUM = re.compile(r"^[\d.]+%$")


def probe_file(year: int) -> dict:
    path = os.path.join(RAW, "06_%d_application_stars_stats.pdf" % year)
    result = {
        "year": year,
        "file": os.path.relpath(path, ROOT).replace("\\", "/"),
        "pages_examined": 0,
        "bands_found": 0,
        "rows_tested": 0,
        "rows_matching_identity": 0,
        "match_rate": None,
        "examples": [],
        "conclusion": None,
    }
    with pdfplumber.open(path) as pdf:
        for pno, page in enumerate(pdf.pages, 1):
            rows = defaultdict(list)
            for w in page.extract_words(x_tolerance=1.2, y_tolerance=2):
                rows[round(w["top"], 0)].append(w)
            tops = sorted(rows)

            # locate the header band that prints the (A-B)/A identity
            rate_x = None
            for top in tops:
                for w in rows[top]:
                    if w["text"].replace(" ", "") == RATE_A:
                        rate_x = (w["x0"] + w["x1"]) / 2
            if rate_x is None:
                continue
            result["pages_examined"] += 1

            # A and B sit immediately left of the rate, A further left than B
            cols = []
            for top in tops:
                for w in rows[top]:
                    if w["text"].replace(" ", "") in (LABEL_A, LABEL_B):
                        cols.append(((w["x0"] + w["x1"]) / 2, w["text"].replace(" ", "")))
            ax = [x for x, t in cols if t == LABEL_A]
            bx = [x for x, t in cols if t == LABEL_B]
            if not ax or not bx:
                continue
            # the band whose A/B/rate are mutually ordered and close together
            cand = [(a, b) for a in ax for b in bx if b - a > 0 and rate_x - b > 0]
            if not cand:
                continue
            a_x, b_x = min(cand, key=lambda p: abs(rate_x - p[1]))
            result["bands_found"] += 1

            for top in tops:
                toks = sorted(rows[top], key=lambda x: x["x0"])
                a_v = b_v = r_v = None
                for w in toks:
                    c = (w["x0"] + w["x1"]) / 2
                    if abs(c - a_x) <= 12 and re.fullmatch(r"[\d,]+", w["text"]):
                        a_v = int(w["text"].replace(",", ""))
                    if abs(c - b_x) <= 12 and re.fullmatch(r"[\d,]+", w["text"]):
                        b_v = int(w["text"].replace(",", ""))
                    if abs(c - rate_x) <= 14 and NUM.match(w["text"]):
                        r_v = float(w["text"].rstrip("%"))
                if a_v is None or b_v is None or r_v is None or a_v == 0:
                    continue
                result["rows_tested"] += 1
                if abs(b_v / a_v * 100 - r_v) <= 0.6:
                    result["rows_matching_identity"] += 1
                    if len(result["examples"]) < 4:
                        result["examples"].append(
                            {"page": pno, "A": a_v, "B": b_v,
                             "printed_rate": r_v,
                             "B_over_A": round(b_v / a_v * 100, 2)})

    if result["rows_tested"]:
        result["match_rate"] = round(
            result["rows_matching_identity"] / result["rows_tested"], 4)
    rate = result["match_rate"]
    if not result["rows_tested"]:
        result["conclusion"] = (
            "not established: no row could be bound to the printed "
            "(A-B)/A rate on this page, so the probe learned nothing")
    elif rate is None or rate == 0:
        result["conclusion"] = (
            "not established: %d candidate rows were located but NONE "
            "satisfied printed rate == B/A. The header labels for these two "
            "years sit at overlapping x positions (報名人數 / 正取人數 / "
            "錄取人數 / 錄取率 appear in several bands at once), so this probe "
            "cannot tell which triple the rate belongs to. Batch 3's "
            "fail-closed decision stands."
            % result["rows_tested"])
    elif rate >= 0.9:
        result["conclusion"] = (
            "established: the identity holds on %d/%d rows (%.1f percent), so "
            "the labels are consistent with one arithmetic relation and the "
            "table could be bound by verification instead of by position"
            % (result["rows_matching_identity"], result["rows_tested"],
               100.0 * rate))
    else:
        result["conclusion"] = (
            "not established: the identity holds on only %d/%d rows "
            "(%.1f percent), too weak to bind columns on"
            % (result["rows_matching_identity"], result["rows_tested"],
               100.0 * rate))
    return result


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    probes = [probe_file(y) for y in (110, 111)]
    ref = probe_file(114)
    payload = {
        "artifact": "nccu-110-111-stars-identity-probe-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "question": ("Batch 3 rejected the 110/111 繁星 tables because three "
                     "competing labels sit over each column band. Does the "
                     "printed rate equal B/A anyway?"),
        "identity_tested": "printed 錄取率 (A-B)/A  ==  正取人數 (B) / 報名人數 (A)",
        "reference_year_114": ref,
        "probes": {str(p["year"]): p for p in probes},
        "dataset_impact": "none -- this probe changed no data",
        "next_step_if_positive": ("re-bind the 110/111 繁星 tables in "
                                  "scripts/p5-parse-nccu-layout.py using this "
                                  "verified identity, and add a regression test "
                                  "before any of the 90 rows is marked usable"),
    }
    with io.open(os.path.join(OUT,
                              "nccu-110-111-stars-identity-probe.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    lines = []
    for p in probes:
        lines.append("%d: pages=%d bands=%d rows=%d match=%s rate=%s"
                     % (p["year"], p["pages_examined"], p["bands_found"],
                        p["rows_tested"], p["rows_matching_identity"],
                        p["match_rate"]))
        lines.append("    %s" % p["conclusion"])
        lines.append("    examples=%s" % json.dumps(p["examples"],
                                                   ensure_ascii=False))
    lines.append("reference 114: rows=%d rate=%s" % (ref["rows_tested"],
                                                     ref["match_rate"]))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/probe111.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()