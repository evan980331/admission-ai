#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P6 — build the CROSS-SCHOOL unified view of application-pipeline results.

This layer does NOT parse anything. It only joins datasets that were each
validated on their own, and it refuses to merge fields that merely look alike.

The trap this file exists to prevent
-----------------------------------
Two schools publish a number called "報名人數" that mean DIFFERENT stages:

  NCHU  第一階段報名人數      = 204 (111 中國文學系)  -> stage-1 applicants
  NCHU  第二階段報名人數      =  63 (111 中國文學系)  -> stage-2 applicants
        (Batch 1 stored the 錄取標準 sheet's 報名人數 as `applicants`, which
         silently collided with the stage-1 number; fixed in Batch 3.)
  NCCU  報名人數 (A)          = 197 (115 006012)      -> stage-1 applicants
  NCCU  第二階段甄試數         =  68 (115 006012)      -> stage-2 applicants

So `applicants` is NOT a joinable field across schools or even across sheets.
Every field below therefore carries its own value, its own evidence, and its own
missing reason, and a missing value is never turned into 0.

Null vocabulary (never mixed):
  null + value_status=value                 a real published number (may be 0)
  null + value_status=not_published_by_school  the school does not publish it
  null + value_status=not_in_source_scope     outside this file's topic
  null + value_status=parse_failed            present in the file, unparseable
  null + value_status=unknown                 source silent, cause not established

No DB, no network, no SQL.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RESULTS = os.path.join(ROOT, "data", "processed", "results")
MAPPING = os.path.join(ROOT, "data", "processed", "mapping")
OUT = os.path.join(ROOT, "data", "processed", "unified")
BUILD_VERSION = "p6-unified-view-v1.0.0"

NCHU_YEARS = list(range(106, 116))
NCCU_YEARS = [105, 106, 107, 108, 110, 111, 112, 113, 114, 115]

# canonical field -> (status vocabulary note)
FIELDS = [
    ("quota", "招生名額／簡章招生名額"),
    ("stage1_applicants", "第一階段報名人數（總報名）"),
    ("stage1_passed", "通過第一階段篩選人數"),
    ("stage1_passed_indigenous", "通過原住民外加名額篩選人數"),
    ("stage1_passed_offshore", "通過離島外加名額篩選人數"),
    ("stage1_cut_score", "第一階段實際最低總級分（超篩界線）"),
    ("stage2_applicants", "第二階段報名人數"),
    ("stage2_passed", "第二階段通過資格審查人數"),
    ("primary_admitted", "正取人數"),
    ("primary_min_score", "正取最低錄取標準"),
    ("waitlist_admitted", "備取人數"),
    ("waitlist_min_score", "備取最低錄取標準"),
    ("enrolled_primary", "實際報到數（正取）"),
    ("gave_up_after_enrolment", "報到後放棄數"),
    ("enrolment_rate", "報到率"),
    ("admit_rate", "錄取率"),
    ("stars_quota", "繁星招生名額"),
    ("stars_applicants", "繁星報名人數"),
    ("stars_admitted", "繁星錄取名額"),
    ("stars_gave_up", "繁星放棄人數"),
    ("stars_extra_quota", "繁星外加名額"),
    ("stars_extra_admitted", "繁星外加錄取名額"),
    ("stars_extra_gave_up", "繁星外加放棄人數"),
]

NOT_PUBLISHED = "not_published_by_school"


def value_status(school: str, field: str, present: bool) -> str:
    """Why a field is null. A school that never publishes it is NOT the same as
    a school whose cell was blank."""
    if present:
        return "value"
    if school == "003":
        if field in ("enrolled_primary", "gave_up_after_enrolment", "enrolment_rate"):
            return NOT_PUBLISHED
        if field in ("stars_quota", "stars_applicants", "stars_admitted",
                     "stars_gave_up", "stars_extra_quota", "stars_extra_admitted",
                     "stars_extra_gave_up"):
            # a 繁星 field is simply out of scope on an application row; it must
            # use one of the six documented statuses, not a seventh
            return "not_in_source_scope"
        return "unknown"
    if field in ("stage1_cut_score", "primary_min_score", "waitlist_min_score",
                 "stage1_passed_indigenous", "stage1_passed_offshore",
                 "stage2_passed"):
        return NOT_PUBLISHED
    if field in ("planned_quota",):
        return "mapped_to_quota"
    return "unknown"


def load(path: str):
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def build_nchu() -> list[dict]:
    rows = []
    for year in NCHU_YEARS:
        doc = load(os.path.join(RESULTS, f"nchu-selection-{year}.json"))
        if not doc:
            continue
        recs = doc.get("records", {})

        def key(r):
            return (r.get("department_name"), r.get("department_code"))

        s1 = {key(r): r for r in recs.get("stage1_screening_result", [])}
        s2 = {key(r): r for r in recs.get("stage1_and_stage2_result", [])}
        ao = {key(r): r for r in recs.get("admission_outcome", [])}
        cut = {key(r): r for r in recs.get("stage1_cut_score", [])}

        # is this year's stage-2 applicant count confirmed by two sheets?
        cross_confirmed = bool(s2)
        for k in s2:
            if k in ao and s2[k].get("stage2_applicants") != ao[k].get("stage2_applicants"):
                cross_confirmed = False
                break

        for k in sorted(set(list(s1) + list(s2) + list(ao) + list(cut)),
                        key=lambda x: (str(x[0]), str(x[1]))):
            r1, r2, ra, rc = s1.get(k), s2.get(k), ao.get(k), cut.get(k)
            base = r1 or r2 or ra or rc
            if base is None:
                continue
            channel = base.get("admission_channel", "application")
            row = {
                "canonical_id": None,
                "school_code": "003",
                "school_name": "國立中興大學",
                "admission_year": year,
                "admission_channel": channel,
                "applicant_identity": None,
                "department_code_raw": base.get("department_code"),
                "department_code_width": (len(base["department_code"])
                                          if base.get("department_code") else None),
                "department_name_raw": base.get("department_name"),
                # B6: same correction as the NCCU branch — a code alone does
                # not make the row's identity complete.
                "identity_status": (
                    "code_and_name_present"
                    if (base.get("department_code") and base.get("department_name"))
                    else "code_only_name_missing"
                    if base.get("department_code")
                    else "name_only_no_code"
                    if base.get("department_name")
                    else "no_code_no_name"
                ),
                "source_datasets": sorted({r.get("sheet") for r in (r1, r2, ra, rc)
                                           if r and r.get("sheet")}),
                "source_sha256": doc.get("source_sha256"),
                "source_url": doc.get("source_url"),
                "parser_version": doc.get("parser_version"),
            }
            stage2_ev = ("cross_sheet_confirmed" if cross_confirmed
                         else "header_name_only_not_cross_checked")
            sources = {
                "quota": r1 or r2 or ra,
                "stage1_applicants": r1 or r2,
                "stage1_passed": r1 or r2,
                "stage1_passed_indigenous": r1 or r2,
                "stage1_passed_offshore": r1 or r2,
                # Batch 4: the cut-score sheet is a multi-year comparison; the
                # parser already separated THIS year's value from the restated
                # earlier years, so the typed value is now safe to use.
                "stage1_cut_score": rc,
                "stage2_applicants": r2 or ra,
                "primary_admitted": ra or r2,
                "primary_min_score": ra,
                "waitlist_admitted": ra or r2,
                "waitlist_min_score": ra,
            }
            vals, st, miss = {}, {}, {}
            for field, _zh in FIELDS:
                if field.startswith("stars_") or field in (
                        "enrolled_primary", "gave_up_after_enrolment",
                        "enrolment_rate", "admit_rate", "stage2_passed"):
                    vals[field] = None
                    st[field] = value_status("003", field, False)
                    if st[field] == NOT_PUBLISHED:
                        miss[field] = NOT_PUBLISHED
                    continue
                src = sources.get(field)
                v = src.get(field) if src else None
                vals[field] = v
                if v is not None:
                    st[field] = "value"
                    continue
                st[field] = value_status("003", field, False)
                if st[field] == NOT_PUBLISHED:
                    miss[field] = NOT_PUBLISHED
                else:
                    miss[field] = (src.get("missing_reason") if src else None) \
                        or ("not_in_sheet" if src else "unknown")
            row["fields"] = vals
            row["value_status"] = st
            row["missing_reason"] = miss
            row["evidence"] = {
                "stage1_cut_score_scope": (rc or {}).get("stage1_cut_score_scope"),
                "stage1_cut_score_layout": (rc or {}).get("layout"),
                "stage1_cut_score_restated_years": sorted(
                    (rc or {}).get("restated_other_years", {}) or {}),
                "stage1_cut_score_source_columns": (rc or {}).get("source_column_labels"),
                "stage2_applicants_scope": stage2_ev,
                "stage2_applicants_header": (ra or {}).get("stage2_applicants_header"),
                "note": ("報名人數 on the 錄取標準 sheet is the SECOND stage count; "
                         "the FIRST stage count lives on the 篩選人數 sheet"),
                "note_en": ("applicants on the outcome sheet is stage-2 only; "
                            "stage-1 applicants come from a different sheet"),
            }
            row["data_warnings"] = []
            rows.append(row)

        # 繁星 is a separate channel with its own table; it never joins the
        # application rows above
        for r in recs.get("stars_result", []):
            stars_map = {
                "stars_quota": "quota",
                "stars_applicants": "applicants",
                "stars_admitted": "primary_admitted",
                "stars_gave_up": "gave_up",
            }
            vals, st, miss = {}, {}, {}
            for field, _zh in FIELDS:
                src_field = stars_map.get(field)
                v = r.get(src_field) if src_field else None
                vals[field] = v
                st[field] = "value" if v is not None else "not_in_source_scope"
                if v is None and src_field:
                    miss[field] = "cell_blank_in_source"
            rows.append({
                "canonical_id": None,
                "school_code": "003",
                "school_name": "國立中興大學",
                "admission_year": year,
                "admission_channel": "stars",
                "applicant_identity": None,
                "department_code_raw": r.get("department_code"),
                "department_code_width": (len(r["department_code"])
                                          if r.get("department_code") else None),
                "department_name_raw": r.get("department_name"),
                # B6: same correction — this was a hardcoded constant.
                "identity_status": (
                    "code_and_name_present"
                    if (r.get("department_code") and r.get("department_name"))
                    else "code_only_name_missing"
                    if r.get("department_code")
                    else "name_only_no_code"
                    if r.get("department_name")
                    else "no_code_no_name"
                ),
                "source_datasets": [r.get("sheet")],
                "source_sha256": doc.get("source_sha256"),
                "source_url": doc.get("source_url"),
                "parser_version": doc.get("parser_version"),
                "fields": vals,
                "value_status": st,
                "missing_reason": miss,
                "evidence": {"note": "繁星 channel; separate table, never merged "
                                     "with application rows"},
                "data_warnings": [],
                "vacancies": r.get("vacancies"),
                "enrolled": r.get("enrolled"),
            })
    return rows


NCCU_SOURCE_MAP = {
    False: {  # application channel
        "quota": "planned_quota",
        "stage1_applicants": "applicants",
        "stage1_passed": "stage1_passed",
        "stage2_applicants": "stage2_applicants",
        "primary_admitted": "primary_admitted",
        "waitlist_admitted": "waitlist_admitted",
        "enrolled_primary": "enrolled_primary",
        "gave_up_after_enrolment": "gave_up_after_enrolment",
        "enrolment_rate": "enrolment_rate",
        "admit_rate": "admit_rate",
    },
    True: {   # 繁星 channel — a different table with different columns
        "stars_quota": "planned_quota",
        "stars_applicants": "applicants",
        "stars_admitted": "primary_admitted",
        "stars_gave_up": "stars_gave_up",
        "stars_extra_quota": "stars_extra_quota",
        "stars_extra_admitted": "stars_extra_admitted",
        "stars_extra_gave_up": "stars_extra_gave_up",
        "admit_rate": "admit_rate",
    },
}


def build_nccu() -> list[dict]:
    rows = []
    for year in NCCU_YEARS:
        doc = load(os.path.join(RESULTS, f"nccu-admission-v2-{year}.json"))
        if not doc:
            continue
        for r in doc["records"]:
            stars = r["admission_channel"] == "stars"
            row = {
                "canonical_id": None,
                "school_code": "006",
                "school_name": "國立政治大學",
                "admission_year": year,
                "admission_channel": r["admission_channel"],
                "applicant_identity": r.get("applicant_identity"),
                "department_code_raw": r.get("department_code"),
                "department_code_width": r.get("department_code_width"),
                "department_name_raw": r.get("department_name_raw"),
                # B6: this used to be a constant, so rows that carry a code but
                # no extracted name were still labelled code_and_name_present.
                # A missing name blocks any name-based cross-year join, so the
                # row has to say so instead of overstating its own identity.
                "identity_status": (
                    "code_and_name_present"
                    if (r.get("department_code") and r.get("department_name_raw"))
                    else "code_only_name_missing"
                    if r.get("department_code")
                    else "name_only_no_code"
                    if r.get("department_name_raw")
                    else "no_code_no_name"
                ),
                "source_datasets": [f"aca.nccu.edu.tw/exam/{year}/stat"],
                "source_sha256": doc.get("source_sha256"),
                "source_url": r.get("source_url"),
                "parser_version": doc.get("parser_version"),
            }
            vals, st, miss = {}, {}, {}
            src_map = NCCU_SOURCE_MAP[stars]
            for field, _zh in FIELDS:
                src_field = src_map.get(field)
                v = r.get(src_field) if src_field else None
                vals[field] = v
                if v is not None:
                    st[field] = "value"
                    continue
                if stars and field in ("quota", "stage1_applicants", "stage1_passed",
                                       "stage2_applicants", "primary_admitted",
                                       "waitlist_admitted"):
                    st[field] = "not_in_source_scope"
                    miss[field] = "different_channel_different_table"
                    continue
                st[field] = value_status("006", field, False)
                if st[field] == NOT_PUBLISHED:
                    miss[field] = NOT_PUBLISHED
                elif not r.get("identities_verified"):
                    miss[field] = r.get("missing_reason") or "unmapped_columns"
                else:
                    miss[field] = "cell_blank_in_source"
            row["fields"] = vals
            row["value_status"] = st
            row["missing_reason"] = miss
            row["evidence"] = {
                "column_binding": "official header markers + two published identities",
                "note": ("報名人數 (A) is the pipeline total = stage-1 applicants; "
                         "第二階段甄試數 = stage-2 applicants"),
                "identities_verified": r.get("identities_verified"),
                "identity_problems": r.get("identity_problems"),
                "derived_fields": r.get("derived_fields"),
            }
            row["data_warnings"] = r.get("data_warnings") or []
            rows.append(row)
    return rows


def build_ntu() -> list[dict]:
    """NTU 註冊組 rows.

    NTU's document is a REGISTRATION result table, not a selection table. It
    supplies 錄取人數 and 實際註冊人數 and nothing else. Every other field stays
    null with an explicit reason, because a null that says "this school did not
    print it" is information, while a null that says "unknown" is not.
    """
    rows = []
    res_dir = os.path.join(ROOT, "data", "processed", "results")
    if not os.path.isdir(res_dir):
        return rows
    for fn in sorted(os.listdir(res_dir)):
        if not (fn.startswith("ntu-multiadmit-") and fn.endswith(".json")):
            continue
        doc = load(os.path.join(res_dir, fn))
        if not doc:
            continue
        for r in doc["records"]:
            name = r.get("department_name_raw")
            code = None
            vals, st, miss = {}, {}, {}
            for field, _zh in FIELDS:
                v = None
                if field == "primary_admitted":
                    v = r.get("admitted")
                elif field == "enrolled_primary":
                    v = r.get("enrolled")
                elif field == "enrolment_rate":
                    v = r.get("enrolment_rate_pct")
                vals[field] = v
                if v is not None:
                    st[field] = "value"
                    continue
                # NTU's tables contain no selection-stage figures at all
                st[field] = "not_in_source_scope"
                miss[field] = "not_in_source_scope"
            rows.append({
                "canonical_id": None,
                "school_code": "001",
                "school_name": "國立臺灣大學",
                "admission_year": r["admission_year"],
                "admission_channel": "application",
                "applicant_identity": None,
                "department_code_raw": code,
                "department_code_width": None,
                "department_name_raw": name,
                "identity_status": ("name_only_no_code" if name
                                    else "no_code_no_name"),
                "source_datasets": ["ntu-academic-affairs-multiadmit-registration"],
                "source_sha256": r.get("source_sha256"),
                "source_url": r.get("source_url"),
                "parser_version": r.get("parser_version"),
                "fields": vals,
                "value_status": st,
                "missing_reason": miss,
                "evidence": {
                    "column_binding": "channel label order, guarded by a "
                                      "label-count == column-group-count check",
                    "note": ("NTU publishes an admission/registration result table; "
                             "it carries no stage-1, stage-2 or waitlist columns"),
                    "identities_verified": r.get(
                        "identity_enrolled_over_admitted_ok"),
                    "enrolment_snapshot": r.get("enrolment_snapshot"),
                },
                "data_warnings": (r.get("identity_problems") or []),
                "vacancies": None,
                "enrolled": r.get("enrolled"),
            })
    return rows


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    rows = build_nchu() + build_nccu() + build_ntu()

    # attach the NCHU rekey status (identity), never a guess
    rekey = load(os.path.join(MAPPING, "nchu-dept-rekey-106-115.json"))
    nchu_name_status = {}
    if rekey:
        for r in rekey.get("crosswalk_by_name", []):
            nchu_name_status[r["department_name"]] = {
                "canonical_id": r["canonical_id"],
                "mapping_basis": r["mapping_basis"],
                "review_status": r["review_status"],
                "confidence": r["confidence"],
                "distinct_codes": r["distinct_codes"],
            }
    for r in rows:
        if r["school_code"] == "003":
            hit = nchu_name_status.get(r["department_name_raw"])
            r["cross_year_identity"] = hit or {
                "review_status": "not_in_crosswalk",
                "mapping_basis": None,
                "note": "no crosswalk entry; do not invent a mapping",
            }
        elif r["school_code"] == "006":
            r["cross_year_identity"] = {
                "review_status": "crosswalk_not_built",
                "note": ("NCCU application tables use 6-digit codes and the 繁星 "
                         "tables use 5-digit codes; no cross-year crosswalk built"),
            }
        else:
            r["cross_year_identity"] = {
                "review_status": "crosswalk_not_built",
                "note": ("NTU registration tables carry no department code, only a "
                         "name; a name-based cross-year join is possible but must "
                         "not be automated across a renaming department"),
            }

    completeness = {}
    for field, _zh in FIELDS:
        by_school = {}
        for school in ("001", "003", "006"):
            sel = [r for r in rows if r["school_code"] == school]
            by_school[school] = {
                "rows": len(sel),
                "with_value": sum(1 for r in sel if r["fields"][field] is not None),
                "null_reasons": _reasons(sel, field),
            }
        completeness[field] = by_school

    payload = {
        "dataset": "application-results-unified",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "scope": "國立中興大學 106-115 + 國立政治大學 105-115（個人申請／繁星）",
        "rules": [
            "channels are never merged (application vs stars are separate rows)",
            "stage-1 and stage-2 applicant counts are separate fields",
            "a null carries a reason; a real 0 stays 0",
            "two schools' differently named columns are mapped by evidence, not by name",
            "cross-year identity is attached only when the crosswalk already decided it",
        ],
        "field_dictionary": [{"field": f, "meaning_zh": z} for f, z in FIELDS],
        "null_vocabulary": {
            "value": "a real published number (0 is possible)",
            NOT_PUBLISHED: "the school does not publish this at all",
            "not_in_source_scope": "outside this document's topic",
            "parse_failed": "present in the file but unparseable",
            "unknown": "source silent, cause not established",
            "cell_blank_in_source": "the cell exists and is empty",
        },
        "coverage": {
            "rows_total": len(rows),
            "by_school": {s: sum(1 for r in rows if r["school_code"] == s)
                          for s in ("001", "003", "006")},
            "by_channel": {c: sum(1 for r in rows if r["admission_channel"] == c)
                           for c in sorted({r["admission_channel"] for r in rows})},
            "years": sorted({r["admission_year"] for r in rows}),
            "departments_per_school": {
                # NTU rows carry no department code, so a code-only key would
                # collapse all of its departments into one per year.
                s: len({(r["admission_year"], r["admission_channel"],
                         r["department_code_raw"] or r["department_name_raw"])
                        for r in rows
                        if r["school_code"] == s})
                for s in ("001", "003", "006")
            },
        },
        "field_completeness": completeness,
        "rows": rows,
    }

    path = os.path.join(OUT, "admission-results-unified.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)
    print(json.dumps(payload["coverage"], ensure_ascii=False, indent=1))


def _reasons(sel: list[dict], field: str) -> dict:
    out: dict = {}
    for r in sel:
        if r["fields"][field] is not None:
            continue
        reason = (r["missing_reason"].get(field)
                  or r["value_status"].get(field) or "unknown")
        out[reason] = out.get(reason, 0) + 1
    return out


if __name__ == "__main__":
    main()