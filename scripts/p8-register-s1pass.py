#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P8 — register NCHU S1PassData in the source registry and lineage manifest.

The registration is deliberately explicit about what this source did NOT do:

  * it added no new department-year rows to the unified dataset, because every
    value it prints already exists in the 教務處 S4-B workbooks and agrees
    exactly (201/201 on the stage-1 pass count, 151/151 on applicants);
  * it did NOT supply a screening cut score. Two independent official systems
    now agree that the 112-115 超篩界線 is not published, so that gap stays
    `not_public` and is not reclassified.
"""
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REG = os.path.join(ROOT, "data", "research", "p4", "source-registry.json")
COV = os.path.join(ROOT, "data", "processed", "results",
                   "nchu-s1pass-coverage.json")
XC = os.path.join(ROOT, "data", "processed", "eval",
                  "nchu-s1pass-crosscheck-v1.json")

cov = json.load(io.open(COV, encoding="utf-8"))
xc = json.load(io.open(XC, encoding="utf-8"))
reg = json.load(io.open(REG, encoding="utf-8"))

entry = {
    "school": "國立中興大學",
    "school_code": "003",
    "unit": "招生暨資訊組（教務處下屬單位，與 S4-B 統計工作簿為不同系統）",
    "index_url": cov["source_index"].format(year=115),
    "documents": "《大學申請入學第一階段通過篩選人數統計表》PDF",
    "source_urls": cov["source_urls"],
    "years_available": "112-115（本批取得並解析）",
    "granularity": "department_year",
    "channels": ["application"],
    "fields_present": ["applicants", "passed", "passed_indigenous_extra",
                       "passed_threshold_extra"],
    "fields_absent": ["stage1_cut_score", "quota", "stage1_multiplier",
                      "primary_admitted", "waitlist_admitted"],
    "is_actual_result": True,
    "parser": "scripts/p8-parse-nchu-s1pass.py",
    "parse_status": "acquired_verified",
    "records_parsed": cov["totals"]["records"],
    "cross_check": {
        "against": "教務處 S4-B 統計工作簿",
        "match_key": "department_name（同年）",
        "passed_agree": "%d/%d" % (xc["totals"]["passed_agree"],
                                  xc["totals"]["passed_compared"]),
        "applicants_agree": "%d/%d" % (xc["totals"]["applicants_agree"],
                                       xc["totals"]["applicants_compared"]),
        "only_in_this_source": xc["totals"]["only_in_s1pass"],
    },
    "unified_dataset_impact": (
        "none — no new rows and no new values. This source CORROBORATES the "
        "existing S4-B stage-1 numbers from an independent system instead of "
        "extending them. The two 外加 columns are new but are kept in the "
        "source-specific layer rather than forced into the unified schema, "
        "because S4-B stage1_passed_indigenous / stage1_passed_offshore mean "
        "different things."),
    "cut_score_status": xc["cut_score_status"]["state"],
    "model_use": "研究用；篩選通過人數不是錄取人數，更不是個人錄取機率",
    "notes": [
        "學年度取自文件標題（四份皆與檔名一致），不是檔名或資料日期",
        "113 年該文件沒有「報名人數」欄，該欄一律留 null 並標為來源未提供，"
        "不得補 0",
        "標題中的門檻欄位在來源文件裡寫的是 U+96E2 関／U+5CF6 値，"
        "而非慣用的 U+95BE 閾／U+503C 值；兩種寫法都接受並記錄此差異",
        "部分校系的數字與系名分列在兩個文字行，解析時以垂直鄰近合併",
        "此來源不含任何分數欄，故不能補齊超篩界線",
    ],
    "files": {
        y: {"sha256": v["sha256"], "pages": v["pages"],
            "title_year": v["title_year"],
            "title_year_matches_file": v["title_year_matches_file"],
            "records": v["records"], "departments": v["departments"],
            "with_applicants": v["with_applicants"],
            "column_binding": v["column_binding"]}
        for y, v in sorted(cov["years"].items()) if v.get("status") == "ok"
    },
}

reg["entries"] = [e for e in reg["entries"] if e.get("parser") != entry["parser"]]
reg["entries"].append(entry)
reg["batch_updated"] = {
    "batch": "B8-P1",
    "new_sources": [{
        "school": "國立中興大學",
        "state": "usable_verification_only",
        "records": cov["totals"]["records"],
        "new_rows_in_unified": 0,
        "note": ("independently corroborates existing S4-B stage-1 numbers; "
                 "adds no new department-year rows"),
    }],
}
with io.open(REG, "w", encoding="utf-8") as fh:
    json.dump(reg, fh, ensure_ascii=False, indent=1)

print("entries=%d records=%d" % (len(reg["entries"]), cov["totals"]["records"]))