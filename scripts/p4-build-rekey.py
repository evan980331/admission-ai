#!/usr/bin/env python3
"""P5 — build the NCHU 106-115 department identity / rekey crosswalk.

Input : data/processed/results/nchu-selection-<year>.json
Output: data/processed/mapping/nchu-dept-rekey-106-115.json (+ .csv)

Why identity needs BOTH code and name
------------------------------------
Batch 2 evidence: NCHU re-uses the same 6-digit code for DIFFERENT departments in
different academic years (e.g. 003032 is 外國語文學系 in 106 but 中國文學系 from 107
onwards). Matching on code alone silently produces wrong joins, so the crosswalk is
emitted in two views:

  crosswalk_by_code : what each code carries in each year (conflict evidence)
  crosswalk_by_name : the usable view — the university renumbers, the name is stable

Rules (no guessing, ever):
  * identity requires identical 6-digit code AND identical department name
  * a code reused by different department names is a conflict, never merged
  * a stable name under a changed code is flagged for human review (confidence 0.9)
  * year gaps are flagged (possible merge/split), never auto-filled
  * rows without a code stay unmapped and keep their raw name
  * raw code + raw name are preserved on every row

No DB, no network, no SQL.
"""
from __future__ import annotations

import csv
import json
import os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "processed", "results")
OUT = os.path.join(ROOT, "data", "processed", "mapping")
YEARS = list(range(106, 116))
BUILD_VERSION = "p5-nchu-rekey-v1.1.0"

RESULT_TYPES = ("stage1_screening_result", "stage1_and_stage2_result", "admission_outcome",
                "stage1_cut_score", "screening_rule", "stars_result")


def load_year(year: int) -> dict:
    path = os.path.join(SRC, f"nchu-selection-{year}.json")
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def collect(year: int) -> tuple[dict, dict]:
    doc = load_year(year)
    by_code: dict[str, dict] = {}
    names: dict[str, list] = {}
    for kind in RESULT_TYPES:
        for rec in doc.get("records", {}).get(kind, []) or []:
            code = rec.get("department_code")
            name = rec.get("department_name")
            if code:
                entry = by_code.setdefault(code, {"code": code, "names": [], "types": []})
                if name and name not in entry["names"]:
                    entry["names"].append(name)
                if kind not in entry["types"]:
                    entry["types"].append(kind)
            if name:
                names.setdefault(name, [])
                if code and code not in names[name]:
                    names[name].append(code)
    return by_code, names


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    per_year = {}
    for year in YEARS:
        per_year[year] = dict(zip(("codes", "names"), collect(year)))

    observations: dict[tuple[str, str], dict] = {}
    for year in YEARS:
        for code, entry in per_year[year]["codes"].items():
            for name in entry["names"]:
                obs = observations.setdefault((code, name), {
                    "department_code": code, "department_name": name, "years": []})
                obs["years"].append(year)

    code_rows = []
    for (code, name), obs in sorted(observations.items()):
        years_present = sorted(obs["years"])
        first_year, last_year = years_present[0], years_present[-1]
        contiguous = years_present == list(range(first_year, last_year + 1))
        other_names = sorted({n for (c, n) in observations if c == code and n != name})
        alt_codes = sorted({c for (c, n) in observations if n == name and c != code})

        if other_names:
            basis, review, confidence = (
                "code_reused_for_different_department", "review_required", 0.0)
            reason = (f"the same 6-digit code carries {len(other_names)} different department "
                      f"name(s) across years; identity NOT merged automatically")
        elif alt_codes:
            basis, review, confidence = (
                "name_stable_code_changed", "review_required", 0.5)
            reason = f"same department name also appears under code(s) {alt_codes}"
        elif not contiguous:
            basis, review, confidence = (
                "code_and_name_match_with_year_gap", "review_required", 0.5)
            reason = "identical code+name but with a gap in the year sequence (merge/split suspected)"
        else:
            basis, review, confidence = (
                "identical_code_and_name", "auto_accepted", 1.0)
            reason = "identical 6-digit code AND identical department name in every year of the range"

        code_rows.append({
            "canonical_id": f"NCHU:{code}:{name}",
            "school_code": "003",
            "school_name": "國立中興大學",
            "department_code": code,
            "department_name": name,
            "years_present": years_present,
            "year_count": len(years_present),
            "first_year": first_year,
            "last_year": last_year,
            "contiguous": contiguous,
            "other_names_under_same_code": other_names,
            "alt_codes_for_same_name": alt_codes,
            "mapping_basis": basis,
            "review_status": review,
            "review_reason": reason,
            "confidence": confidence,
        })

    # ---------------- name-centric crosswalk --------------------------------
    codes_by_name: dict[str, dict] = {}
    for (code, name), obs in observations.items():
        entry = codes_by_name.setdefault(name, {})
        for year in obs["years"]:
            bucket = entry.setdefault(str(year), [])
            if code not in bucket:
                bucket.append(code)

    name_rows = []
    for name in sorted(codes_by_name):
        per_year_codes = codes_by_name[name]
        years_present = sorted(int(y) for y in per_year_codes)
        distinct_codes = sorted({c for cs in per_year_codes.values() for c in cs})
        first_year, last_year = years_present[0], years_present[-1]
        contiguous = years_present == list(range(first_year, last_year + 1))
        if len(distinct_codes) == 1:
            basis, review, confidence = (
                "identical_name_and_code", "auto_accepted", 1.0)
            reason = "identical name and identical code across the year range"
        elif contiguous:
            basis, review, confidence = (
                "identical_name_code_renumbered", "review_required", 0.9)
            reason = ("department name is byte-identical across years but the university "
                      f"renumbered it across {len(distinct_codes)} code(s); candidate mapping, "
                      "requires human sign-off")
        else:
            basis, review, confidence = (
                "identical_name_with_year_gap", "review_required", 0.5)
            reason = "identical name but a gap in the year sequence (possible merge/split)"
        name_rows.append({
            "canonical_id": f"NCHU-NAME:{name}",
            "school_code": "003",
            "school_name": "國立中興大學",
            "department_name": name,
            "codes_by_year": per_year_codes,
            "distinct_codes": distinct_codes,
            "years_present": years_present,
            "year_count": len(years_present),
            "first_year": first_year,
            "last_year": last_year,
            "contiguous": contiguous,
            "mapping_basis": basis,
            "review_status": review,
            "review_reason": reason,
            "confidence": confidence,
        })

    # ---------------- name-only rows (no code in the sheet) ------------------
    unmapped = []
    for year in YEARS:
        doc = load_year(year)
        for kind in RESULT_TYPES:
            for rec in doc.get("records", {}).get(kind, []) or []:
                if not rec.get("department_code") and rec.get("department_name"):
                    unmapped.append({
                        "admission_year": year,
                        "data_type": kind,
                        "department_name": rec["department_name"],
                        "code_candidates_same_year":
                            per_year[year]["names"].get(rec["department_name"], []),
                        "reason": "no department code in the source sheet",
                        "action": ("code can be taken from the same-year name table; "
                                   "NOT merged across years without review"),
                    })

    payload = {
        "dataset": "nchu-dept-rekey",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "scope": "國立中興大學 106-115 校系代碼／名稱跨年對照",
        "key_finding": (
            "NCHU re-uses 6-digit codes for different departments across years "
            "(003032 = 外國語文學系 in 106, 中國文學系 from 107 on). Code-only "
            "cross-year joins are unsafe; the name-centric view is the usable one, "
            "and every renumbering still needs human sign-off."),
        "rules": [
            "identity requires identical 6-digit code AND identical department name",
            "a code reused by different department names is a conflict, never merged",
            "a stable name under a changed code is flagged for human review",
            "year gaps are flagged, never auto-filled",
            "no merge or split is applied automatically; raw code and raw name are preserved",
        ],
        "summary": {
            "code_name_observations": len(code_rows),
            "code_centric_auto_accepted": sum(1 for r in code_rows if r["review_status"] == "auto_accepted"),
            "code_centric_code_reuse_conflicts": sum(
                1 for r in code_rows if r["mapping_basis"] == "code_reused_for_different_department"),
            "name_crosswalk_rows": len(name_rows),
            "name_crosswalk_auto_accepted": sum(1 for r in name_rows if r["review_status"] == "auto_accepted"),
            "name_crosswalk_review_required": sum(1 for r in name_rows if r["review_status"] == "review_required"),
            "name_stable_code_renumbered": sum(
                1 for r in name_rows if r["mapping_basis"] == "identical_name_code_renumbered"),
            "name_year_gaps": sum(1 for r in name_rows if not r["contiguous"]),
            "unmapped_name_rows": len(unmapped),
        },
        "crosswalk_by_code": code_rows,
        "crosswalk_by_name": name_rows,
        "unmapped_name_rows": unmapped,
    }

    json_path = os.path.join(OUT, "nchu-dept-rekey-106-115.json")
    with open(json_path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    csv_path = os.path.join(OUT, "nchu-dept-rekey-106-115.csv")
    with open(csv_path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["canonical_id", "department_name", "first_year", "last_year",
                    "year_count", "contiguous", "distinct_codes", "mapping_basis",
                    "review_status", "review_reason", "confidence"])
        for r in name_rows:
            w.writerow([r["canonical_id"], r["department_name"], r["first_year"],
                        r["last_year"], r["year_count"], r["contiguous"],
                        "|".join(r["distinct_codes"]), r["mapping_basis"],
                        r["review_status"], r["review_reason"], r["confidence"]])

    print(json.dumps(payload["summary"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()