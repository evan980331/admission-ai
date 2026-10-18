#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P6 — dedup ledger for the unified view.

Batch 5 reported the unified view going 1,843 -> 1,795 rows and asserted the
difference was "duplicate rows". An assertion is not an explanation, so this
script recomputes it from the NCHU source records instead of narrating it.

The hypothesis under test: a single department appears under more than one
department_code in the same academic year, because different sheets of the
same workbook print the short code on some sheets and the official six-digit
code on others. The unified builder keys a row on (name, code), so one real
department becomes two rows. Normalising the code merges them.

Every count below is produced here, not carried over from an earlier report.
"""
import io
import json
import os
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = os.path.join(ROOT, "data", "processed", "results")
OUT = os.path.join(ROOT, "data", "processed", "eval")

SHEETS = ("stage1_screening_result", "stage1_and_stage2_result",
          "admission_outcome", "stage1_cut_score")


def load(name):
    p = os.path.join(RESULTS, name)
    if not os.path.exists(p):
        return None
    return json.load(io.open(p, encoding="utf-8"))


def main():
    ledger = {
        "artifact": "unified-view-dedup-ledger-v1",
        "research_only": True,
        "question": ("why did the unified view lose 48 rows between the "
                     "pre-fix and post-fix builds?"),
        "method": ("recomputed from the NCHU per-year source records; no number "
                   "here is quoted from an earlier report"),
        "keying_rule": "unified row key = (admission_year, department_name, department_code)",
        "per_year": {},
        "totals": {},
    }

    grand_src = 0
    grand_union = 0
    grand_dupes = 0
    grand_extra_by_code = 0

    for year in range(106, 116):
        doc = load("nchu-selection-%d.json" % year)
        if not doc:
            continue
        recs = doc.get("records", {})

        per_sheet = {s: len(recs.get(s, [])) for s in SHEETS
                     if recs.get(s)}
        src_total = sum(per_sheet.values())

        # key exactly as the builder does it
        pairs = defaultdict(set)          # name -> {codes}
        keys = Counter()                  # (name, code) -> times seen
        for sheet in SHEETS:
            for r in recs.get(sheet, []):
                name = r.get("department_name")
                code = r.get("department_code")
                pairs[name].add(code)
                keys[(name, code)] += 1

        union = len(keys)

        # departments carrying more than one code in the same year
        multi = {n: sorted(c, key=lambda x: (x is None, str(x)))
                 for n, c in pairs.items() if len(c) > 1}
        extra_rows = sum(len(c) - 1 for c in multi.values())

        # records that were folded into a row already supplied by another sheet
        absorbed = src_total - union

        # same key repeated INSIDE one sheet (a real intra-sheet duplicate)
        intra = {str(k): v for k, v in keys.items() if v > 1}

        ledger["per_year"][str(year)] = {
            "records_per_sheet": per_sheet,
            "source_records_total": src_total,
            "distinct_name_code_keys": union,
            "rows_absorbed_by_other_sheet": absorbed,
            "departments_with_multiple_codes": len(multi),
            "extra_rows_from_code_split": extra_rows,
            "example_code_splits": {n: c for n, c in list(multi.items())[:5]},
            "intra_sheet_duplicate_keys": intra,
        }
        grand_src += src_total
        grand_union += union
        grand_dupes += len(multi)
        grand_extra_by_code += extra_rows

    ledger["totals"] = {
        "source_records_across_all_sheets": grand_src,
        "distinct_name_code_keys": grand_union,
        "rows_absorbed_by_other_sheet": grand_src - grand_union,
        "departments_with_multiple_codes": grand_dupes,
        "extra_rows_from_code_split": grand_extra_by_code,
    }
    ledger["conclusion"] = (
        "A department-year is emitted once per distinct (name, code) pair. "
        "Where one department printed under two different codes in the same "
        "year, it produced two rows for one real department. The code split "
        "accounts for %d such extra rows across %d department-years; the "
        "remaining %d absorbed records are the normal case of four sheets "
        "describing the same department-year."
        % (grand_extra_by_code, grand_dupes, (grand_src - grand_union)
           - grand_extra_by_code)
    )

    os.makedirs(OUT, exist_ok=True)
    with io.open(os.path.join(OUT, "unified-view-dedup-ledger-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(ledger, fh, ensure_ascii=False, indent=1)

    lines = []
    lines.append("year  sheets            src  keys  absorbed  multi-code  extra")
    for y in sorted(ledger["per_year"]):
        r = ledger["per_year"][y]
        lines.append("%s  %-16s %5d %5d %8d %11d %6d" % (
            y, ",".join("%s:%d" % (k[:14], v)
                        for k, v in r["records_per_sheet"].items()),
            r["source_records_total"], r["distinct_name_code_keys"],
            r["rows_absorbed_by_other_sheet"],
            r["departments_with_multiple_codes"],
            r["extra_rows_from_code_split"]))
    lines.append("TOTALS %s" % json.dumps(ledger["totals"], ensure_ascii=False))
    lines.append("")
    lines.append(ledger["conclusion"])
    io.open("C:/Users/User/AppData/Local/Temp/opencode/ledger.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()