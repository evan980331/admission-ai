#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P7 — cross-school data dictionary and comparability matrix.

Batch 6 left three schools in the dataset with three different vocabularies.
This script writes one canonical dictionary that states, for every concept:

  * the definition, including WHAT THE DENOMINATOR IS;
  * the raw field each school prints, and where it lives;
  * the standardisation rule that maps the raw field to the canonical one;
  * which admission channel it applies to;
  * the years actually available, counted from the data rather than assumed;
  * the null semantics that apply when it is absent.

It then classifies every concept against every school pair as
`comparable` / `comparable_with_caveat` / `not_comparable` / `unknown`.

The classification is deliberately conservative. The dangerous move in this
project is not a missing number, it is two numbers that look alike and mean
different things -- e.g. 中興's 報名人數 on the outcome sheet is the SECOND
stage count while 政大's 報名人數 is the whole pipeline. Those are marked
`not_comparable` no matter how convenient they would be.

Output: data/processed/eval/cross-school-dictionary-v1.json
"""
from __future__ import annotations

import io
import json
import os
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UNIFIED = os.path.join(ROOT, "data", "processed", "unified",
                       "admission-results-unified.json")
OUT = os.path.join(ROOT, "data", "processed", "eval")
BUILD_VERSION = "p7-cross-school-dictionary-v1.0.0"

NTU = "001"
NCHU = "003"
NCCU = "006"

SCHOOLS = {
    NTU: "國立臺灣大學",
    NCHU: "國立中興大學",
    NCCU: "國立政治大學",
}

# Each concept keeps its own comparability verdict per school. The verdict is
# about SEMANTICS, not about how many rows happen to be filled in.
CONCEPTS = [
    {
        "canonical": "stage1_applicants",
        "label_zh": "一階申請／報名人數",
        "definition_zh": "該校系該年申請管道中，於第一階段投報的人數。",
        "denominator_zh": "本身就是分母；是後續所有比率的基準母體。",
        "raw_fields": {
            NCHU: "篩選人數工作表的報名人數（一階）",
            NCCU: "招生統計表的報名人數（A，即全管道總投報）",
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh":
            "直接取原值，不做換算。中興的『結果表報名人數』是二階人數，"
            "絕不可填入本欄；本欄只接受篩選人數工作表的數字。",
        "comparability": {
            NCHU: "comparable_with_caveat",
            NCCU: "comparable_with_caveat",
            NTU: "not_comparable",
        },
        "comparability_reason_zh":
            "中興與政大都是一階投報人數，但兩校的『申請』是否含第二類、"
            "轉學或外籍生，官方定義未逐校確認，故為 comparable_with_caveat；"
            "台大該文件沒有此欄，無法比較。",
        "null_semantics": ["not_published_by_school", "not_in_source_scope",
                           "cell_blank_in_source", "unknown"],
    },
    {
        "canonical": "stage1_passed",
        "label_zh": "一階篩選通過人數",
        "definition_zh": "通過第一階段篩選、取得二階資格的人數。",
        "denominator_zh": "比率 stage1_passed / stage1_applicants 的分子。",
        "raw_fields": {
            NCHU: "篩選人數工作表的通過人數（含本地／僑生分列）",
            NCCU: "招生統計表的通過人數",
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh": "直接取原值。中興另有原住／僑生分項，"
                                   "本欄為兩者合計後的原值，未重新加總。",
        "comparability": {
            NCHU: "comparable_with_caveat",
            NCCU: "comparable_with_caveat",
            NTU: "not_comparable",
        },
        "comparability_reason_zh":
            "篩選標準由各校自訂，『通過』的嚴格程度不可直接視為校系難度；"
            "且各校是否另設外加名額未逐校確認。",
        "null_semantics": ["not_published_by_school", "unknown",
                           "cell_blank_in_source"],
    },
    {
        "canonical": "stage2_applicants",
        "label_zh": "二階報名人數",
        "definition_zh": "進入第二階段並實際報名（二階甄試報名）的人數。",
        "denominator_zh": "比率 primary_admitted / stage2_applicants 的分母。",
        "raw_fields": {
            NCHU: "結果表『報名人數』（經 cross_sheet 40/40 驗證為二階）",
            NCCU: "第二階段甄試數",
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh":
            "中興此欄帶 applicants_scope=second_stage_only 標記；"
            "政大此欄為第二階段甄試數。兩者皆為二階，但『報名』與『到考』"
            "未必相同（見 stage2_attended）。",
        "comparability": {
            NCHU: "comparable_with_caveat",
            NCCU: "comparable_with_caveat",
            NTU: "not_comparable",
        },
        "comparability_reason_zh":
            "兩校皆為二階報名，但政大是否扣除未到考者未經官方確認。",
        "null_semantics": ["not_published_by_school", "unknown"],
    },
    {
        "canonical": "stage2_attended",
        "label_zh": "二階實際參與／到考人數",
        "definition_zh": "二階實際到考／參與甄試的人數。",
        "denominator_zh": "與 stage2_applicants 不同：報名 ≠ 到考。",
        "raw_fields": {NCHU: None, NCCU: None, NTU: None},
        "channel": "application",
        "standardisation_rule_zh": "無任何來源提供此欄，一律不填。",
        "comparability": {NCHU: "not_comparable", NCCU: "not_comparable",
                          NTU: "not_comparable"},
        "comparability_reason_zh": "三校皆未公布，欄位目前不存在於任何來源。",
        "null_semantics": ["not_published_by_school", "not_in_source_scope"],
    },
    {
        "canonical": "primary_admitted",
        "label_zh": "正取人數",
        "definition_zh": "公告為正取（第一輪錄取）的人數。",
        "denominator_zh": "與 quota（名額）不同：名額是規則，正取是結果。",
        "raw_fields": {
            NCHU: "結果表的正取人數",
            NCCU: "招生統計表的錄取人數",
            NTU: "註冊組錄取人數（錄取）",
        },
        "channel": "application",
        "standardisation_rule_zh":
            "直接取原值。台大此值已通過文件自身 註冊/錄取=註冊率 恆等式驗證。",
        "comparability": {
            NCHU: "comparable_with_caveat",
            NCCU: "comparable_with_caveat",
            NTU: "comparable_with_caveat",
        },
        "comparability_reason_zh":
            "三校都有正取／錄取人數，但台大的是『日間部大學部多元化招生』"
            "全口徑，與另兩校的學年度口徑是否完全一致未經官方確認。",
        "null_semantics": ["not_in_sheet", "unknown", "not_published_by_school"],
    },
    {
        "canonical": "waitlist_quota",
        "label_zh": "備取人數（備取名額）",
        "definition_zh": "公告的備取名額。",
        "denominator_zh": "是規則（quota 類），不是結果。",
        "raw_fields": {NCHU: None, NCCU: None, NTU: None},
        "channel": "application",
        "standardisation_rule_zh": "來源未提供者不填。",
        "comparability": {NCHU: "unknown", NCCU: "unknown", NTU: "not_comparable"},
        "comparability_reason_zh":
            "三校皆未以可辨識欄位提供備取名額，無法確認口徑。",
        "null_semantics": ["not_published_by_school", "unknown"],
    },
    {
        "canonical": "waitlist_admitted",
        "label_zh": "遞補人數",
        "definition_zh": "實際遞補錄取的人數。",
        "denominator_zh": "與 waitlist_quota 不同；且各校對遞補的定義"
                          "（是否含放棄後遞補）未逐校確認。",
        "raw_fields": {
            NCHU: "結果表的遞補人數",
            NCCU: "招生統計表的備取錄取人數",
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh":
            "直接取原值；不與備取名額相減，不推算遞補率的分母。",
        "comparability": {
            NCHU: "comparable_with_caveat",
            NCCU: "comparable_with_caveat",
            NTU: "not_comparable",
        },
        "comparability_reason_zh":
            "兩校欄位名稱不同（遞補 vs 備取錄取），定義是否等價未經官方確認。",
        "null_semantics": ["not_published_by_school", "unknown",
                           "cell_blank_in_source"],
    },
    {
        "canonical": "gave_up",
        "label_zh": "放棄人數",
        "definition_zh": "取得錄取後放棄（未報到）的人數。",
        "denominator_zh": "不能直接當作 enrolled_primary 的補數，"
                          "因為可能同時有轉系、保留等異動。",
        "raw_fields": {
            NCHU: None,
            NCCU: "登記後放棄人數",
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh": "直接取原值。台大可由 admitted 與 enrolled "
                                   "相減推得差值，但該差值是衍生值，"
                                   "不寫回本欄。",
        "comparability": {NCHU: "not_comparable", NCCU: "not_comparable",
                          NTU: "not_comparable"},
        "comparability_reason_zh": "僅政大提供，跨校比較無意義。",
        "null_semantics": ["not_published_by_school", "not_in_source_scope"],
    },
    {
        "canonical": "enrolled_primary",
        "label_zh": "實際註冊人數",
        "definition_zh": "實際完成註冊（就學）的人數。",
        "denominator_zh": "比率 enrolled_primary / primary_admitted 的分母。",
        "raw_fields": {
            NCHU: None,
            NCCU: "正取錄取後實際註冊人數",
            NTU: "註冊組註冊人數（註冊）",
        },
        "channel": "application",
        "standardisation_rule_zh":
            "直接取原值。台大該欄已通過 註冊/錄取=註冊率 恆等式驗證；"
            "台大 107 為學期中臨時統計，跨年比較時必須排除。",
        "comparability": {
            NCHU: "not_comparable",
            NCCU: "comparable_with_caveat",
            NTU: "comparable_with_caveat",
        },
        "comparability_reason_zh":
            "中興未提供註冊人數；政大與台大皆有，但統計時點與是否含延畢"
            "等定義未逐校確認。",
        "null_semantics": ["not_published_by_school", "not_in_source_scope",
                           "cell_blank_in_source"],
    },
    {
        "canonical": "quota",
        "label_zh": "招生名額",
        "definition_zh": "該校系該年該管道的招生名額（規則，非結果）。",
        "denominator_zh": "是規則欄位，不可與結果欄位混算。",
        "raw_fields": {
            NCHU: "各表名額欄",
            NCCU: "招生統計表名額欄（申請管道）",
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh": "直接取原值。",
        "comparability": {
            NCHU: "comparable_with_caveat",
            NCCU: "comparable_with_caveat",
            NTU: "not_comparable",
        },
        "comparability_reason_zh":
            "台大該文件不含名額欄；另兩校的名額是否含外加名額未確認。",
        "null_semantics": ["not_in_source_scope", "not_published_by_school",
                           "unknown"],
    },
    {
        "canonical": "stage1_cut_score",
        "label_zh": "第一階段最低篩選標準",
        "definition_zh": "校方公告的第一階段篩選標準分數。",
        "denominator_zh": "不適用；這是門檻值不是人數。",
        "raw_fields": {
            NCHU: "超篩界線工作表（中興 106-111；112 起不再公布）",
            NCCU: None,
            NTU: None,
        },
        "channel": "application",
        "standardisation_rule_zh":
            "只取該學年度自己那一欄；工作表中其他年度欄位為重述值，"
            "存入 restated_other_years，不得當作當年值。"
            "此值是篩選標準，絕不是錄取門檻。",
        "comparability": {NCHU: "not_comparable", NCCU: "not_comparable",
                          NTU: "not_comparable"},
        "comparability_reason_zh":
            "各校篩選標準的科目、計分方式與倍率不同，且僅中興有值。",
        "null_semantics": ["not_published_by_school", "unknown",
                           "own_year_cut_value_not_in_sheet"],
    },
    {
        "canonical": "reference_time",
        "label_zh": "統計時點與資料涵蓋範圍",
        "definition_zh": "該數字的統計截止時點，以及涵蓋哪些管道。",
        "denominator_zh": "不適用。",
        "raw_fields": {
            NCHU: "檔案的『資料日期』與工作表名稱",
            NCCU: "各頁標題與欄位表頭",
            NTU: "各頁『資料日期』與文件標題的學年度",
        },
        "channel": "all",
        "standardisation_rule_zh":
            "學年度一律取自文件標題；資料日期只當作統計截止日。"
            "期中快照（月份 ≤ 4）標記 provisional_mid_term，"
            "不可當年度最終結果。",
        "comparability": {NCHU: "comparable_with_caveat",
                          NCCU: "comparable_with_caveat",
                          NTU: "comparable_with_caveat"},
        "comparability_reason_zh":
            "三校都有明載統計時點，但截止月份不同（台大 107 為 3 月），"
            "跨年比較前必須先看這個欄位。",
        "null_semantics": ["unknown"],
    },
]

FIELD_TO_CONCEPT = {
    "quota": "quota",
    "stage1_applicants": "stage1_applicants",
    "stage1_passed": "stage1_passed",
    "stage1_cut_score": "stage1_cut_score",
    "stage2_applicants": "stage2_applicants",
    "primary_admitted": "primary_admitted",
    "waitlist_admitted": "waitlist_admitted",
    "enrolled_primary": "enrolled_primary",
    "gave_up_after_enrolment": "gave_up",
}


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    doc = json.load(io.open(UNIFIED, encoding="utf-8"))
    rows = doc["rows"]

    by_school = defaultdict(list)
    for r in rows:
        by_school[r["school_code"]].append(r)

    def coverage(field):
        out = {}
        for s in SCHOOLS:
            sel = [r for r in by_school.get(s, [])
                   if r["admission_channel"] == "application"]
            vals = [r["fields"].get(field) for r in sel]
            have = [v for v in vals if v is not None]
            reasons = defaultdict(int)
            for r in sel:
                if r["fields"].get(field) is not None:
                    continue
                for f2, reason in r["missing_reason"].items():
                    if f2 == field:
                        reasons[reason] += 1
            out[s] = {
                "rows": len(sel),
                "with_value": len(have),
                "years_with_value": sorted({r["admission_year"] for r in sel
                                            if r["fields"].get(field) is not None}),
                "null_reasons": dict(reasons),
            }
        return out

    concepts = []
    for c in CONCEPTS:
        entry = dict(c)
        entry["school_names"] = {s: SCHOOLS[s] for s in SCHOOLS}
        entry["source_location"] = {
            s: c["raw_fields"].get(s) for s in SCHOOLS
        }
        unified_field = next((f for f, v in FIELD_TO_CONCEPT.items()
                              if v == c["canonical"]), None)
        entry["unified_field"] = unified_field
        entry["measured_coverage"] = (coverage(unified_field)
                                      if unified_field else
                                      {s: {"rows": len(by_school.get(s, [])),
                                           "with_value": 0,
                                           "years_with_value": [],
                                           "null_reasons": {"not_in_source_scope":
                                                            len(by_school.get(s, []))}}
                                       for s in SCHOOLS})
        concepts.append(entry)

    # pairwise matrix for the concepts that carry numbers
    matrix = []
    for c in concepts:
        for a in SCHOOLS:
            for b in SCHOOLS:
                if a >= b:
                    continue
                va = c["comparability"][a]
                vb = c["comparability"][b]
                if va == "not_comparable" or vb == "not_comparable":
                    verdict = "not_comparable"
                elif va == "unknown" or vb == "unknown":
                    verdict = "unknown"
                elif va == "comparable" and vb == "comparable":
                    verdict = "comparable"
                else:
                    verdict = "comparable_with_caveat"
                matrix.append({
                    "concept": c["canonical"],
                    "school_a": a, "school_b": b,
                    "verdict": verdict,
                    "reason": c["comparability_reason_zh"],
                })

    payload = {
        "artifact": "cross-school-data-dictionary-v1",
        "research_only": True,
        "build_version": BUILD_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "schools": {s: SCHOOLS[s] for s in SCHOOLS},
        "hard_rules": [
            "報名人數 never auto-maps to stage-1 applicants: 中興's outcome "
            "sheet 報名人數 is the SECOND stage count, 政大's is the whole "
            "pipeline. They are different populations.",
            "primary_admitted, quota, waitlist and enrolled are four different "
            "things and are stored separately; none is derived from another.",
            "no ratio is compared across schools before its denominator "
            "definition is confirmed for both sides",
            "stage1_cut_score is a screening standard, never an admission "
            "threshold",
            "every standardised field keeps its raw field name and source "
            "location",
        ],
        "concepts": concepts,
        "comparability_matrix": matrix,
        "comparability_summary": {
            v: sum(1 for m in matrix if m["verdict"] == v)
            for v in ("comparable", "comparable_with_caveat",
                      "not_comparable", "unknown")
        },
    }

    with io.open(os.path.join(OUT, "cross-school-dictionary-v1.json"), "w",
                 encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)

    lines = ["concept                          " + "  ".join(
        "%-8s" % SCHOOLS[s] for s in SCHOOLS)]
    for c in concepts:
        cov = c["measured_coverage"]
        cells = ["%-8s" % ("%s/%s" % (cov[s]["with_value"], cov[s]["rows"]))
                 for s in SCHOOLS]
        lines.append("%-32s %s" % (c["canonical"], "  ".join(cells)))
    lines.append("")
    lines.append("pairwise verdicts: %s"
                 % json.dumps(payload["comparability_summary"], ensure_ascii=False))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/dict.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()