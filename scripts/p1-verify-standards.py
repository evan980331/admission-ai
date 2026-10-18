#!/usr/bin/env python3
"""P1 — merge, cross-verify and grade the CEEC five-standard datasets.

Inputs : data/processed/ceec/score-standards-112.json
         data/processed/ceec/score-standards-113.json
         (both produced by scripts/p1-parse-ceec-standards.py)

Outputs: data/processed/ceec/standards-by-year/<year>.json   (consolidated)
         data/processed/ceec/standards-coverage.json         (per-year report)

Cross-verification performed here:
  1. CROSS-FILE: years present in both official files (109-112) are compared
     cell by cell. Disagreement is reported, never silently averaged.
  2. CROSS-CLAIM: the values previously recorded in
     data/research/p5r/five-standards-formal-model.md (which came from media
     cross-reading, NOT from an official file) are compared against the newly
     parsed official values.

Rules: null is missing; 0 stays 0; never backfill one year into another.
No DB, no network, no SQL.
"""
from __future__ import annotations

import json
import os
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERIFIER_VERSION = "p1-verify-standards-v1.0.0"

LEVELS = ["top", "high", "average", "low", "bottom"]
SUBJECTS = ["chinese", "english", "math", "math_a", "math_b", "social", "science"]

# Previously documented values (research/p5r/five-standards-formal-model.md §B).
# These came from press/media cross-reading, NOT from an official CEEC file.
PRIOR_CLAIMS = {
    111: {"chinese": [13, 12, 10, 9, 7], "english": [12, 8, 5, 4, 3], "math_a": [10, 8, 6, 4, 3],
          "math_b": [13, 11, 8, 4, 3], "social": [13, 12, 11, 9, 7], "science": [14, 12, 10, 7, 5]},
    112: {"chinese": [13, 12, 11, 9, 8], "english": [13, 11, 8, 5, 4], "math_a": [11, 9, 7, 5, 4],
          "math_b": [12, 10, 7, 4, 3], "social": [12, 11, 9, 8, 6], "science": [13, 11, 9, 6, 5]},
    113: {"chinese": [13, 12, 11, 9, 8], "english": [13, 11, 8, 5, 3], "math_a": [12, 10, 7, 5, 3],
          "math_b": [12, 9, 6, 4, 3], "social": [13, 12, 10, 8, 6], "science": [13, 12, 9, 6, 5]},
    114: {"chinese": [13, 12, 10, 9, 7], "english": [13, 11, 8, 4, 3], "math_a": [11, 9, 6, 4, 3],
          "math_b": [12, 10, 6, 4, 3], "social": [13, 12, 10, 8, 7], "science": [13, 12, 9, 7, 5]},
    115: {"chinese": [13, 12, 10, 9, 7], "english": [13, 11, 8, 5, 3], "math_a": [12, 10, 8, 5, 4],
          "math_b": [11, 9, 5, 3, 2], "social": [13, 12, 10, 8, 7], "science": [13, 12, 9, 7, 5]},
}


# Formal code claims (src/domain/eligibility/verified-standards.ts). These are
# the values the production eligibility path actually uses, so they must agree
# with the official files cell by cell.
FORMAL_CODE_CLAIMS = {
    111: {"chinese": [13, 12, 10, 9, 7], "english": [13, 12, 8, 5, 4],
          "math_a": [10, 8, 6, 4, 3], "math_b": [13, 11, 8, 4, 3],
          "social": [13, 12, 11, 9, 7], "science": [14, 12, 10, 7, 5]},
    114: {"chinese": [13, 12, 10, 9, 7], "english": [13, 11, 8, 4, 3],
          "math_a": [11, 9, 6, 4, 3], "math_b": [12, 10, 6, 4, 3],
          "social": [13, 12, 10, 8, 7], "science": [13, 12, 9, 7, 5]},
    115: {"chinese": [13, 12, 10, 9, 7], "english": [13, 11, 8, 5, 3],
          "math_a": [12, 10, 8, 5, 4], "math_b": [11, 9, 5, 3, 2],
          "social": [13, 12, 10, 8, 7], "science": [13, 12, 9, 7, 5]},
}


def load_inputs():
    data = []
    for year in (112, 113, 114, 115):
        path = os.path.join(ROOT, "data", "processed", "ceec", f"score-standards-{year}.json")
        with open(path, encoding="utf-8") as fh:
            data.append(json.load(fh))
    return data


def main() -> None:
    inputs = load_inputs()

    # cell -> {source_file_year: record}
    cells: dict[tuple, dict] = defaultdict(dict)
    for doc in inputs:
        for rec in doc["records"]:
            key = (rec["admission_year"], rec["subject"], rec["level"])
            cells[key][rec["source_file_year"]] = rec

    years = sorted({k[0] for k in cells})
    out_dir = os.path.join(ROOT, "data", "processed", "ceec", "standards-by-year")
    os.makedirs(out_dir, exist_ok=True)

    coverage = {
        "dataset": "ceec-score-standards-by-year",
        "research_only": True,
        "verifier_version": VERIFIER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "inputs": [
            {
                "file": f"data/processed/ceec/score-standards-{y}.json",
                "sha256": d["source"]["sha256"],
                "source_url": d["source"]["source_url"],
                "retrieved_at": d["source"]["retrieved_at"],
                "records": d["stats"]["record_count"],
            }
            for y, d in zip((112, 113, 114, 115), inputs)
        ],
        "years": {},
    }

    for year in years:
        rows = []
        agree = conflict = 0
        conflicts = []
        for subject in SUBJECTS:
            values = {}
            for level in LEVELS:
                recs = cells.get((year, subject, level), {})
                if not recs:
                    values[level] = None
                    rows.append({
                        "admission_year": year, "exam_type": "gsat", "subject": subject,
                        "level": level, "grade": None, "percentile": None,
                        "missing_reason": "not_in_any_parsed_official_file",
                        "sources": [], "cross_file_status": "absent",
                    })
                    continue
                grades = {src: r["grade_raw"] for src, r in recs.items()}
                distinct = {g for g in grades.values() if g is not None}
                if len(distinct) > 1:
                    cross = "conflict"
                    conflict += 1
                    conflicts.append({"subject": subject, "level": level, "values": grades})
                elif len(recs) > 1:
                    cross = "agree"
                    agree += 1
                else:
                    cross = "single_source"
                ref = sorted(recs)[0]
                chosen = recs[ref]
                values[level] = chosen["grade_raw"]
                doc_by_year = {112: inputs[0], 113: inputs[1], 114: inputs[2], 115: inputs[3]}
                sources = [
                    f"{doc_by_year[src]['source']['source_name']}#sha256:{doc_by_year[src]['source']['sha256'][:12]}"
                    for src in sorted(recs)
                ]
                rows.append({
                    "admission_year": year, "exam_type": "gsat", "subject": subject,
                    "level": level,
                    "grade": chosen["grade_raw"],
                    "percentile": chosen["percentile_raw"],
                    "missing_reason": chosen["missing_reason"],
                    "raw_text": chosen["raw_text"],
                    "sheet": chosen["sheet"],
                    "row_index": chosen["row_index"],
                    "cross_file_status": cross,
                    "sources": sources,
                })

        filled = sum(1 for r in rows if r["grade"] is not None)
        prior = PRIOR_CLAIMS.get(year)
        prior_check = None
        if prior:
            mismatches = []
            for subject, five in prior.items():
                for level, claimed in zip(LEVELS, five):
                    got = next((r["grade"] for r in rows
                                if r["subject"] == subject and r["level"] == level), None)
                    if got is not None and got != claimed:
                        mismatches.append({"subject": subject, "level": level,
                                           "prior_claim": claimed, "official": got})
            prior_check = {
                "claim_source": "data/research/p5r/five-standards-formal-model.md (media cross-reading)",
                "mismatch_count": len(mismatches),
                "mismatches": mismatches,
                "status": "match" if not mismatches else "mismatch",
            }

        code_claims = FORMAL_CODE_CLAIMS.get(year)
        code_check = None
        if code_claims:
            mism = []
            for subject, five in code_claims.items():
                for level, claimed in zip(LEVELS, five):
                    got = next((r["grade"] for r in rows
                                if r["subject"] == subject and r["level"] == level), None)
                    if got is not None and got != claimed:
                        mism.append({"subject": subject, "level": level,
                                     "code_value": claimed, "official": got})
            code_check = {
                "claim_source": "src/domain/eligibility/verified-standards.ts (production path)",
                "mismatch_count": len(mism),
                "mismatches": mism,
                "status": "match" if not mism else "mismatch",
            }

        payload = {
            "dataset": "ceec-score-standards-by-year",
            "research_only": True,
            "admission_year": year,
            "exam_type": "gsat",
            "scale": "gsat-15",
            "definitions": "頂88／前75／均50／後25／底12百分位，不含缺考生",
            "verifier_version": VERIFIER_VERSION,
            "generated_at": coverage["generated_at"],
            "records": rows,
            "cross_file": {"agree": agree, "conflict": conflict, "conflicts": conflicts},
            "cross_claim": prior_check,
            "cross_code": code_check,
        }
        path = os.path.join(out_dir, f"standards-{year}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=1)

        coverage["years"][str(year)] = {
            "cells_total": len(rows),
            "cells_with_value": filled,
            "cells_missing": len(rows) - filled,
            "missing_subjects": sorted({r["subject"] for r in rows if r["grade"] is None}),
            "cross_file_agree": agree,
            "cross_file_conflict": conflict,
            "cross_claim": prior_check["status"] if prior_check else "no_prior_claim",
            "cross_claim_mismatches": prior_check["mismatch_count"] if prior_check else None,
            "cross_code": code_check["status"] if code_check else "no_code_claim",
            "cross_code_mismatches": code_check["mismatch_count"] if code_check else None,
            "evidence_level": "file" if filled > 0 else "absent",
            "output": os.path.relpath(path, ROOT).replace("\\", "/"),
        }

    with open(os.path.join(ROOT, "data", "processed", "ceec", "standards-coverage.json"),
              "w", encoding="utf-8") as fh:
        json.dump(coverage, fh, ensure_ascii=False, indent=1)

    print(json.dumps(coverage["years"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()