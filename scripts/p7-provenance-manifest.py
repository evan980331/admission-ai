#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P7 — reproducible data-lineage manifest, plus the incomplete-identity list.

Two jobs, both about being able to answer "where did this row come from and
where did the other ones go".

1. LINEAGE. For every dataset this records source file count, raw record count,
   parsed rows, excluded rows, de-duplicated rows and final rows. Batch 5 lost
   48 unified rows and nobody could say why, because `data/processed/` is
   gitignored and the builder script was never committed. This manifest is the
   thing that makes that class of question answerable next time.

2. REVIEW LIST. Batch 6 found 154 rows that carry a department code but no
   department name. A name-less row cannot be joined across years by name, and
   joining it by code alone would invent a link. They are listed here for human
   review, with the evidence needed to resolve each one.

Output:
  data/processed/eval/data-lineage-manifest-v1.json
  data/processed/eval/incomplete-identity-review-v1.json
"""
from __future__ import annotations

import io
import json
import os
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = os.path.join(ROOT, "data", "processed", "results")
UNIFIED = os.path.join(ROOT, "data", "processed", "unified",
                       "admission-results-unified.json")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p7-lineage-manifest-v1.0.0"

NCHU_SHEETS = ("stage1_screening_result", "stage1_and_stage2_result",
               "admission_outcome", "stage1_cut_score")


def load(path):
    if not os.path.exists(path):
        return None
    return json.load(io.open(path, encoding="utf-8"))


def ntu_lineage():
    cov = load(os.path.join(RESULTS, "ntu-coverage.json"))
    if not cov:
        return None
    per_file = {}
    for fn, v in cov["files"].items():
        per_file[fn] = {
            "sha256": v["sha256"],
            "pages": v["pages"],
            "pages_skipped": v["pages_skipped"],
            "pages_with_application_table": v["pages_with_application_table"],
            "scan_only_no_text_layer": v.get("scan_only_no_text_layer"),
            "academic_years": v["academic_years_found"],
            "records_parsed": v["records_raw"],
            "records_after_dedupe": v["records_after_dedupe"],
            "records_verified": v["records_verified"],
        }
    return {
        "dataset": "ntu-multiadmit-registration",
        "source_documents": len(per_file),
        "source_pages": sum(v["pages"] for v in per_file.values()),
        "pages_excluded_other_pipelines": sum(
            v["pages_skipped"] for v in per_file.values()),
        "pages_unreadable_scan_only": sum(
            1 for v in per_file.values() if v["scan_only_no_text_layer"]),
        "records_parsed": sum(v["records_parsed"] for v in per_file.values()),
        # de-duplication happens ACROSS files, not within one file: academic
        # year 114 is carried by both multiadmit_114.pdf and multiadmit_115.pdf,
        # so the global count is what must be reported here.
        "records_deduplicated": (sum(v["records_parsed"] for v in per_file.values())
                                 - cov["totals"]["records_unique"]),
        "records_final": cov["totals"]["records_unique"],
        "records_verified": cov["totals"]["records_verified"],
        "per_file": per_file,
    }


def nchu_lineage():
    per_year = {}
    raw = union = stars = 0
    for year in range(106, 116):
        doc = load(os.path.join(RESULTS, "nchu-selection-%d.json" % year))
        if not doc:
            continue
        recs = doc.get("records", {})
        per_sheet = {s: len(recs.get(s, [])) for s in NCHU_SHEETS
                     if recs.get(s)}
        sr = len(recs.get("stars_result", []))
        keys = set()
        for sheet in NCHU_SHEETS:
            for r in recs.get(sheet, []):
                keys.add((r.get("department_name"), r.get("department_code")))
        src = sum(per_sheet.values())
        raw += src
        union += len(keys)
        stars += sr
        per_year[str(year)] = {
            "records_per_sheet": per_sheet,
            "stars_records": sr,
            "source_records": src,
            "distinct_name_code_keys": len(keys),
            "rows_absorbed_by_sheet_overlap": src - len(keys),
        }
    return {
        "dataset": "nchu-selection-stats",
        "source_documents": len(per_year),
        "records_parsed": raw,
        "records_deduplicated_or_merged": raw - union,
        "records_application_final": union,
        "records_stars_final": stars,
        "per_year": per_year,
        "note": "four sheets describe the same department-year; a row is "
                "emitted once per distinct (department_name, department_code)",
    }


def nccu_lineage():
    per_year = {}
    total = blocked = 0
    for year in range(105, 116):
        doc = load(os.path.join(RESULTS, "nccu-admission-v2-%d.json" % year))
        if not doc:
            continue
        recs = doc.get("records", [])
        ok = [r for r in recs if r.get("identities_verified")]
        bad = len(recs) - len(ok)
        per_year[str(year)] = {
            "records_parsed": len(recs),
            "records_identity_verified": len(ok),
            "records_identity_rejected": bad,
        }
        total += len(recs)
        blocked += bad
    return {
        "dataset": "nccu-admission-v2",
        "source_documents": len(per_year),
        "records_parsed": total,
        "records_final": total,
        "records_identity_rejected": blocked,
        "per_year": per_year,
    }


def s1pass_lineage():
    cov = load(os.path.join(RESULTS, "nchu-s1pass-coverage.json"))
    xc = load(os.path.join(ROOT, "data", "processed", "eval",
                           "nchu-s1pass-crosscheck-v1.json"))
    if not cov:
        return None
    per_year = {}
    for y, v in sorted(cov["years"].items()):
        if v.get("status") != "ok":
            per_year[y] = v
            continue
        per_year[y] = {
            "sha256": v["sha256"],
            "pages": v["pages"],
            "title_year": v["title_year"],
            "title_year_matches_file": v["title_year_matches_file"],
            "records_parsed": v["records"],
            "records_with_applicants": v["with_applicants"],
            "applicants_column": v["column_binding"]["applicants"],
        }
    return {
        "dataset": "nchu-s1passdata",
        "source_documents": len(per_year),
        "records_parsed": cov["totals"]["records"],
        "records_deduplicated": 0,
        "records_final": cov["totals"]["records"],
        "per_year": per_year,
        "unified_dataset_impact": {
            "new_rows": 0,
            "new_values": 0,
            "reason": ("every printed value already exists in the S4-B "
                       "workbooks and agrees exactly, so this source is "
                       "corroboration rather than extension"),
        },
        "cross_check": xc["totals"] if xc else None,
        "note": "two 外加 columns have no S4-B counterpart and stay in this "
                "source-specific layer; they are not comparable to "
                "stage1_passed_indigenous or stage1_passed_offshore",
    }


def unified_lineage():
    doc = load(UNIFIED)
    if not doc:
        return None
    rows = doc["rows"]
    key = defaultdict(int)
    for r in rows:
        k = (r["school_code"], r["admission_year"], r["admission_channel"],
             r["department_name_raw"], r["department_code_raw"])
        key[k] += 1
    dups = {str(k): v for k, v in key.items() if v > 1}
    ident = defaultdict(int)
    for r in rows:
        ident[(r["school_code"], r["identity_status"])] += 1
    return {
        "dataset": "admission-results-unified",
        "source_documents": len({
            (r["school_code"], r["parser_version"]) for r in rows}),
        "source_datasets": sorted({d for r in rows
                                   for d in (r.get("source_datasets") or [])}),
        "rows_final": len(rows),
        "duplicate_keys": len(dups),
        "by_school": doc["coverage"]["by_school"],
        "by_channel": doc["coverage"]["by_channel"],
        "years": doc["coverage"]["years"],
        "identity_status": {"%s/%s" % k: v for k, v in sorted(ident.items())},
        "build_version": doc.get("build_version"),
    }


def main() -> None:
    os.makedirs(OUT, exist_ok=True)

    manifest = {
        "artifact": "data-lineage-manifest-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "why": ("Batch 5 lost 48 unified rows and the loss could not be "
                "explained, because data/processed/ is gitignored and the "
                "builder was never committed. Every dataset now reports its "
                "source -> raw -> final row counts so the next drop is "
                "explainable from the manifest."),
        "datasets": {
            "ntu": ntu_lineage(),
            "nchu": nchu_lineage(),
            "nchu_s1pass": s1pass_lineage(),
            "nccu": nccu_lineage(),
            "unified": unified_lineage(),
        },
        "unresolved_provenance_gap": {
            "id": "unified-rows-1843-to-1795",
            "status": "unresolved_provenance_gap",
            "symptom": ("Batch 5 reported the unified view dropping from 1,843 "
                        "to 1,795 rows (48 rows) and attributed it to duplicate "
                        "rows caused by a wrong department code"),
            "reconstruction_attempted": True,
            "evidence_collected": [
                "git log --all -- data/processed returns only "
                "data/processed/.gitkeep; the processed tree was never committed, "
                "so no earlier version of the file exists to diff against",
                "git log --all -- scripts/p6-build-unified-view.py returns "
                "nothing; the builder was untracked, so its earlier logic is "
                "unrecoverable",
                "the string 1843 survives only in three prose files (plan.md, "
                "data/research/p5/batch5-acceptance-report.md, "
                "data/research/p4/model-data-availability-evaluation.md); none "
                "itemises which rows were dropped",
                "scripts/p6-dedup-ledger.py recomputed from the NCHU source "
                "records: 0 department-years carry two different codes, so the "
                "stated cause has no support in the data",
                "the direction is wrong too: the code fix separated colliding "
                "department names, which raises the row count rather than "
                "lowering it",
            ],
            "conclusion": ("the 48-row drop cannot be reconstructed from any "
                           "surviving artifact. It stays an open gap. The claim "
                           "'fewer rows means better data' is not supported and is "
                           "not used anywhere in this project."),
            "how_to_prevent_a_repeat": [
                "every dataset reports source/raw/final counts in this manifest",
                "the unified builder records per-school and per-channel counts in "
                "its own output",
                "data/processed/ stays gitignored by policy, so the manifest is "
                "the audit trail; it must be regenerated whenever a builder changes",
            ],
        },
    }

    with io.open(os.path.join(OUT, "data-lineage-manifest-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)

    # ---- incomplete identity review list -------------------------------
    doc = load(UNIFIED)
    entries = []
    for r in doc["rows"]:
        if r["department_name_raw"]:
            continue
        entries.append({
            "school_code": r["school_code"],
            "school_name": r["school_name"],
            "admission_year": r["admission_year"],
            "admission_channel": r["admission_channel"],
            "department_code_raw": r["department_code_raw"],
            "department_code_width": r["department_code_width"],
            "identity_status": r["identity_status"],
            "source_datasets": r["source_datasets"],
            "source_url": r["source_url"],
            "source_sha256": r["source_sha256"],
            "parser_version": r["parser_version"],
            "resolution": "needs_manual_review",
            "resolution_rule": ("a name must come from the source document or a "
                                "human decision. The code alone must never be "
                                "used to invent a cross-year department link: "
                                "NCCU uses 6-digit codes for 申請 and 5-digit for "
                                "繁星, and NCHU renumbers its codes every year."),
        })

    by_school = defaultdict(int)
    by_year = defaultdict(int)
    for e in entries:
        by_school[e["school_code"]] += 1
        by_year[(e["school_code"], e["admission_year"])] += 1

    review = {
        "artifact": "incomplete-identity-review-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": manifest["generated_at"],
        "reason": ("these rows carry a department code but no department name. "
                   "A name is required for a name-based cross-year join, and a "
                   "code alone must not be used to invent one."),
        "policy": {
            "identity_status_rule": ("code_and_name_present requires BOTH; a "
                                     "code with no name is code_only_name_missing "
                                     "and must never be reported as complete"),
            "code_only_join": "forbidden",
            "name_only_join": "permitted within one school and channel only",
        },
        "total": len(entries),
        "by_school": dict(by_school),
        "by_school_year": {"%s/%s" % k: v for k, v in sorted(by_year.items())},
        "entries": entries,
    }
    with io.open(os.path.join(OUT, "incomplete-identity-review-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(review, fh, ensure_ascii=False, indent=1)

    lines = []
    for name, d in manifest["datasets"].items():
        if not d:
            continue
        lines.append("== %s" % name)
        for k, v in d.items():
            if k in ("per_file", "per_year"):
                continue
            if isinstance(v, dict):
                v = json.dumps(v, ensure_ascii=False)
            lines.append("   %-38s %s" % (k, v))
    lines.append("")
    lines.append("incomplete identity rows: %d  by_school=%s"
                 % (review["total"], review["by_school"]))
    lines.append("by_school_year=%s" % json.dumps(review["by_school_year"],
                                                  ensure_ascii=False))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/lineage.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()