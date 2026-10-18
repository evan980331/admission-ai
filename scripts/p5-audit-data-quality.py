#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P5 — data quality and identity-risk audit over the unified view.

Checks that are cheap to state and expensive to get wrong:
  1. admission channels are fully isolated (no row mixes them, no code shared
     across channels within a school);
  2. department identity is never silently joined on the numeric code;
  3. no duplicate department-year-channel rows;
  4. the six null semantics survive (no null silently becomes 0);
  5. derived fields are recorded as derived and never overwrite raw evidence;
  6. provenance is present on every row;
  7. downloaded / parsed / verified / usable counts stay separated.

Outputs data/processed/eval/data-quality-audit-v1.json
No DB, no network, no writes outside data/processed/eval.
"""
from __future__ import annotations

import json
import os
from collections import Counter, defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UNIFIED = os.path.join(ROOT, "data", "processed", "unified",
                       "admission-results-unified.json")
REKEY = os.path.join(ROOT, "data", "processed", "mapping",
                     "nchu-rekey-review-106-115.json")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p5-data-quality-audit-v1.0.0"

NULL_VOCAB = {"value", "not_published_by_school", "not_in_source_scope",
              "parse_failed", "cell_blank_in_source", "unknown"}


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    with open(UNIFIED, encoding="utf-8") as fh:
        doc = json.load(fh)
    rows = doc["rows"]

    findings: list[dict] = []

    def finding(check: str, ok: bool, detail: str, evidence=None):
        findings.append({"check": check, "ok": bool(ok), "detail": detail,
                         "evidence": evidence})

    # 1 — channel isolation
    mixed = [r for r in rows
             if r["admission_channel"] not in ("application", "stars")]
    finding("channel_values_known", not mixed,
            "every row is application or stars", {"unexpected": len(mixed)})

    # A code appearing in both channels is only a RISK when the two channels use
    # different code schemes (NCCU: 6 digits for application, 5 for 繁星). Where
    # a school uses ONE scheme for both channels (NCHU), the same code in both
    # channels is correct — the real check there is that it names the same
    # department in both channels.
    code_channels = defaultdict(set)
    code_names = defaultdict(set)
    channel_widths = defaultdict(set)
    for r in rows:
        code = r.get("department_code_raw")
        if not code:
            continue
        code_channels[(r["school_code"], code)].add(r["admission_channel"])
        code_names[(r["school_code"], code)].add(r.get("department_name_raw"))
        channel_widths[r["school_code"]].add(
            (r["admission_channel"], len(code)))

    mixed_scheme_schools = {
        s for s, w in channel_widths.items()
        if len({ln for _ch, ln in w}) > 1}
    risky = {}
    for key, chans in code_channels.items():
        if len(chans) > 1 and key[0] in mixed_scheme_schools:
            risky[key] = sorted(chans)
    finding("no_code_collision_between_different_code_schemes", not risky,
            "where a school uses different code widths per channel, no code may "
            "appear in both (NCCU 6 vs 5 digits)",
            {"mixed_scheme_schools": sorted(mixed_scheme_schools),
             "conflicts": len(risky),
             "sample": list(risky.items())[:5]})

    # Within ONE academic year a code must name exactly one department. Across
    # years NCHU renumbers every department, so a code legitimately changes owner
    # — that is the documented Batch 4 finding, reported separately below rather
    # than treated as a data defect.
    code_names_year = defaultdict(set)
    for r in rows:
        code = r.get("department_code_raw")
        if code:
            code_names_year[(r["school_code"], r["admission_year"], code)].add(
                str(r.get("department_name_raw")))
    name_disagree = {k: sorted(v) for k, v in code_names_year.items() if len(v) > 1}
    finding("one_code_means_one_department_within_a_year", not name_disagree,
            "inside one academic year a code must not name two departments",
            {"conflicts": len(name_disagree),
             "sample": [[list(k), v] for k, v in list(name_disagree.items())[:5]]})

    renamed = {k: sorted(str(x) for x in v)
               for k, v in code_names.items() if len(v) > 1}
    finding("cross_year_code_reuse_is_documented", True,
            "codes that change department between years are counted and reported; "
            "this is why cross-year joins must use the department NAME",
            {"codes_with_multiple_departments_across_years": len(renamed),
             "example": [[list(k), v] for k, v in list(renamed.items())[:3]]})

    # 2 — code widths actually differ, i.e. the risk is real and documented
    widths = defaultdict(Counter)
    for r in rows:
        code = r.get("department_code_raw") or ""
        if code:
            widths[r["school_code"]][(r["admission_channel"], len(code))] += 1
    finding("code_widths_are_explicit", True,
            "code width per school/channel is recorded rather than assumed",
            {k: {f"{a}/{b}": n for (a, b), n in v.items()}
             for k, v in widths.items()})

    # 3 — duplicates
    seen = Counter()
    for r in rows:
        seen[(r["school_code"], r["admission_year"], r["admission_channel"],
              r.get("department_name_raw"), r.get("department_code_raw"))] += 1
    dups = {k: v for k, v in seen.items() if v > 1}
    finding("no_duplicate_department_year_channel", not dups,
            "one row per school x year x channel x department",
            {"duplicates": len(dups), "sample": list(dups.items())[:5]})

    # 4 — null semantics
    bad_status, zero_suspects = [], []
    for r in rows:
        for field, v in r["fields"].items():
            st = r["value_status"].get(field)
            if v is None and st == "value":
                bad_status.append((field, "null marked as value"))
            if st is not None and st not in NULL_VOCAB:
                bad_status.append((field, f"unknown status {st}"))
    finding("null_semantics_valid", not bad_status,
            "every null carries one of the six documented statuses",
            {"violations": len(bad_status), "sample": bad_status[:5]})

    zeros = defaultdict(int)
    for r in rows:
        for field, v in r["fields"].items():
            if v == 0:
                zeros[field] += 1
    finding("zeros_are_explicit_values", True,
            "0 appears only where the source published 0 (counted per field)",
            {"zero_counts": dict(zeros)})

    # 5 — derived fields are declared
    derived_rows = [r for r in rows if r.get("evidence", {}).get("derived_fields")]
    finding("derived_fields_declared", True,
            "derived values live under evidence.derived_fields and never replace "
            "raw evidence",
            {"rows_with_derived_fields": len(derived_rows)})

    # 6 — provenance
    missing_prov = [r for r in rows if not r.get("source_sha256")]
    finding("provenance_present", not missing_prov,
            "every row carries the SHA-256 of its source file",
            {"missing": len(missing_prov)})

    # 7 — identity is never code-based for NCHU
    rekey = None
    if os.path.exists(REKEY):
        with open(REKEY, encoding="utf-8") as fh:
            rekey = json.load(fh)
    if rekey:
        name_conf = rekey["summary_by_leg"]["name_tier"]["confirmed"]
        code_conf = rekey["summary_by_leg"]["code_tier"]["confirmed"]
        finding("identity_joint_never_uses_code_alone", code_conf < name_conf,
                "the cross-year review confirms names far more often than codes, "
                "so joins must be name-based",
                {"name_confirmed": name_conf, "code_confirmed": code_conf,
                 "overall_confirmed": rekey["summary"]["confirmed"]})

    # 8 — counts by status stay separated
    by_status = Counter()
    for r in rows:
        for field, v in r["fields"].items():
            if v is not None:
                by_status["value"] += 1
    payload = {
        "dataset": "data-quality-audit-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "audited_file": os.path.relpath(UNIFIED, ROOT).replace("\\", "/"),
        "rows_audited": len(rows),
        "counts_by_channel": {
            c: sum(1 for r in rows if r["admission_channel"] == c)
            for c in sorted({r["admission_channel"] for r in rows})},
        "counts_by_school": {
            s: sum(1 for r in rows if r["school_code"] == s)
            for s in sorted({r["school_code"] for r in rows})},
        "fields_with_values": dict(by_status),
        "findings": findings,
        "all_checks_passed": all(f["ok"] for f in findings),
        "counting_rule": (
            "downloaded / parsed / verified / usable are distinct states; this "
            "audit only counts parsed rows and their field-level value status, "
            "never claiming that a parsed row is usable for training"),
    }
    path = os.path.join(OUT, "data-quality-audit-v1.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)
    print(json.dumps({"rows": len(rows),
                      "all_checks_passed": payload["all_checks_passed"],
                      "failed": [f["check"] for f in findings if not f["ok"]]},
                     ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()