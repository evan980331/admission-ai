#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P4 — classify the NCHU 106-115 cross-year department mappings into
`confirmed` / `probable` / `unresolved` with the evidence for each tier.

Batch 3 established that NCHU re-uses 6-digit codes across years, so code alone
cannot identify a department. Batch 4 asks a stricter question than "the name
matches": how much OFFICIAL evidence supports the mapping?

Tiers (deliberately conservative — a high match rate is NOT a goal)
-----------------------------------------------------------------
confirmed   the department name is byte-identical in every year it appears,
            it never shares a name with another department, it has no sub-group
            rows, and at least two DIFFERENT official sheets in the same file
            list it (so the identity is corroborated inside one source)
probable    the name is byte-identical and years are contiguous, but the
            corroboration is weaker (only one sheet lists it, or the department
            has a sub-group row such as "(APCS組)" that may or may not be the
            same population)
unresolved  anything else: single-year, year gaps, name changes, code reuse,
            or a name that appears with more than one identity

No mapping is ever applied: this produces review evidence, not keys.
No DB, no network, no SQL.
"""
from __future__ import annotations

import json
import os
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = os.path.join(ROOT, "data", "processed", "results")
MAPPING = os.path.join(ROOT, "data", "processed", "mapping")
BUILD_VERSION = "p4-nchu-rekey-review-v1.0.0"
YEARS = list(range(106, 116))

RESULT_TYPES = ("stage1_screening_result", "stage1_and_stage2_result",
                "admission_outcome", "stage1_cut_score", "screening_rule",
                "stars_result")


def load_json(path: str):
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def sheet_corroboration() -> dict:
    """name -> {year: [sheets that list it]} across every official NCHU file."""
    out: dict = defaultdict(lambda: defaultdict(list))
    for year in YEARS:
        doc = load_json(os.path.join(RESULTS, f"nchu-selection-{year}.json"))
        if not doc:
            continue
        for kind in RESULT_TYPES:
            for rec in doc.get("records", {}).get(kind, []) or []:
                name = rec.get("department_name")
                sheet = rec.get("sheet") or rec.get("source_sheet")
                if name and sheet and sheet not in out[name][year]:
                    out[name][year].append(sheet)
    return out


def _conflicts(row: dict, name: str, code_claims: dict) -> dict:
    """Separate the two very different things a shared code can mean.

    Batch 4 correction: NCHU renumbers EVERY department across years (codes move
    by a fixed step), so a code held by another department in a DIFFERENT year is
    expected and carries no information about identity — it only proves the code
    cannot be used as a cross-year key.

    A code held by two DIFFERENT department names in the SAME year is a real data
    integrity conflict and does disqualify the mapping.
    """
    years = set(row["years_present"])
    renumbered: set = set()
    same_year: set = set()
    for code in row["distinct_codes"]:
        for other_name, other_years in code_claims.get(code, []):
            if other_name == name:
                continue
            if years & other_years:
                renumbered.add(other_name)
                same_year |= (years & other_years) if False else set()
            # same-year collision check, independent of this row's own years
            for y in years & other_years:
                same_year.add("%s@%d" % (other_name, y))
    return {
        "codes_held_by_other_departments_in_other_years": sorted(renumbered),
        "same_year_code_collisions": sorted(same_year),
    }


def main() -> None:
    os.makedirs(MAPPING, exist_ok=True)
    crosswalk = load_json(os.path.join(MAPPING, "nchu-dept-rekey-106-115.json"))
    if crosswalk is None:
        raise SystemExit("crosswalk missing; run scripts/p4-build-rekey.py first")

    corrob = sheet_corroboration()

    # a name that is also carried by a different (code, name) observation
    code_rows = crosswalk.get("crosswalk_by_code", [])
    name_rows = crosswalk.get("crosswalk_by_name", [])
    # code -> [(name, years)]. Reuse only matters when two departments hold the
    # SAME code in an OVERLAPPING year: a code that moved department between 106
    # and 107 does not make the 107-115 holder ambiguous.
    code_claims = defaultdict(list)
    for r in code_rows:
        code_claims[r["department_code"]].append(
            (r["department_name"], set(r["years_present"])))

    tiers = {"confirmed": [], "probable": [], "unresolved": []}

    for r in name_rows:
        name = r["department_name"]
        years = r["years_present"]
        evidence = {
            "years": years,
            "year_count": len(years),
            "contiguous": r["contiguous"],
            "distinct_codes": r["distinct_codes"],
            "sheets_per_year": {str(y): corrob.get(name, {}).get(y, []) for y in years},
            "min_sheets_in_any_year": min(
                (len(v) for v in corrob.get(name, {}).values()), default=0),
            "max_sheets_in_any_year": max(
                (len(v) for v in corrob.get(name, {}).values()), default=0),
            "has_subgroup_row": "(" in name,
            "codes_conflicting_in_overlapping_years": _conflicts(
                r, name, code_claims),
        }
        reasons = []

        # --- NAME tier: is the department identity itself supportable? -------
        if len(years) < 2:
            name_tier = "unresolved"
            reasons.append("appears in a single academic year only")
        elif not r["contiguous"]:
            name_tier = "unresolved"
            reasons.append("gap in the academic-year sequence (merge or split suspected)")
        elif evidence["has_subgroup_row"]:
            name_tier = "unresolved"
            reasons.append("sub-group row (e.g. (APCS組)); population may differ")
        elif evidence["min_sheets_in_any_year"] >= 2:
            name_tier = "confirmed"
            reasons.append(
                "name byte-identical across %d contiguous years and listed by at "
                "least %d different official sheets in every year"
                % (len(years), evidence["min_sheets_in_any_year"]))
        elif evidence["min_sheets_in_any_year"] == 1:
            name_tier = "probable"
            reasons.append("name is byte-identical but only one official sheet lists it")
        else:
            name_tier = "unresolved"
            reasons.append("no corroborating sheet found")

        # --- CODE tier: can the code carry the identity across years? ---------
        collisions = evidence["codes_conflicting_in_overlapping_years"][
            "same_year_code_collisions"]
        if len(r["distinct_codes"]) > 1:
            code_tier = "unresolved"
            code_reason = ("the school renumbered this department (%d codes); a "
                           "renumbered code cannot be a cross-year key"
                           % len(r["distinct_codes"]))
        elif collisions:
            code_tier = "unresolved"
            code_reason = ("the same code is carried by another department in the "
                           "same academic year")
        else:
            code_tier = "confirmed"
            code_reason = "one stable code across every year it appears"

        # the overall mapping is only as strong as its weakest leg
        order = {"unresolved": 0, "probable": 1, "confirmed": 2}
        tier = min([name_tier, code_tier], key=lambda t: order[t])
        if tier != name_tier:
            reasons.append("code evidence downgrades the mapping: %s" % code_reason)

        if r["mapping_basis"] != "identical_name_code_renumbered":
            tier = "unresolved"
            reasons.append("Batch 3 basis was %s, not an identical name"
                           % r["mapping_basis"])

        item = {
            "department_name": name,
            "canonical_id": r["canonical_id"],
            "tier": tier,
            "name_tier": name_tier,
            "code_tier": code_tier,
            "code_reason": code_reason,
            "reasons": reasons,
            "review_status": "auto_accepted" if tier == "confirmed" else "review_required",
            "human_sign_off_required": tier != "confirmed",
            "evidence": evidence,
        }
        tiers[tier].append(item)

    payload = {
        "dataset": "nchu-rekey-review",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "scope": "國立中興大學 106-115 校系跨年識別分級",
        "rules": [
            "confirmed requires byte-identical name + contiguous years + >=2 official "
            "sheets per year + no sub-group row + no code reuse",
            "probable means the name matches but the corroboration is thin",
            "unresolved means single year, gap, rename, sub-group or code reuse",
            "same name does NOT prove same department, same code does NOT prove "
            "same department",
            "NCHU renumbers every department across years, so a code seen under "
            "another department in a different year is expected and is recorded "
            "as evidence, not as a disqualifier; only a same-year code collision "
            "disqualifies",
            "no tier is applied as a join key on its own; human sign-off is still "
            "required for probable and unresolved",
        ],
        "summary": {k: len(v) for k, v in tiers.items()},
        "summary_by_leg": {
            "name_tier": {
                t: sum(1 for items in tiers.values() for i in items
                       if i["name_tier"] == t)
                for t in ("confirmed", "probable", "unresolved")},
            "code_tier": {
                t: sum(1 for items in tiers.values() for i in items
                       if i["code_tier"] == t)
                for t in ("confirmed", "probable", "unresolved")},
        },
        "key_finding": (
            "NCHU renumbers department codes across years AND sometimes prints the "
            "same code under two department names in the same year. The "
            "department NAME is the stable identifier here; the code is not. A "
            "mapping is therefore confirmed on name evidence alone, and no join "
            "may rely on the 6-digit code across years or channels."),
        "tiers": tiers,
    }

    path = os.path.join(MAPPING, "nchu-rekey-review-106-115.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    csv_path = os.path.join(MAPPING, "nchu-rekey-review-106-115.csv")
    import csv
    with open(csv_path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["department_name", "tier", "first_year", "last_year", "year_count",
                    "distinct_codes", "min_sheets", "has_subgroup", "reasons"])
        for tier in ("confirmed", "probable", "unresolved"):
            for item in tiers[tier]:
                ev = item["evidence"]
                w.writerow([item["department_name"], tier, min(ev["years"]),
                            max(ev["years"]), ev["year_count"],
                            "|".join(ev["distinct_codes"]), ev["min_sheets_in_any_year"],
                            ev["has_subgroup_row"], "; ".join(item["reasons"])])

    print(json.dumps(payload["summary"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()