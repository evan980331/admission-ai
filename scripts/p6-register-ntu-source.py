#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P6 — register the NTU department-level result source in the source registry.

The NTU 註冊組 publishes 學士班多元化招生錄取註冊統計表. For the bachelor's
application pipeline it gives, per department and per year, the number
admitted (錄取人數) and the number that actually enrolled (註冊人數).

This is a genuine department-level ACTUAL RESULT source, but its scope is
narrow and is recorded as such: it contains no stage-1 screening, no
stage-2 participation and no waitlist figures. Those stay null with
`not_in_source_scope`; they are never inferred from the totals.
"""
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REG = os.path.join(ROOT, "data", "research", "p4", "source-registry.json")
COV = os.path.join(ROOT, "data", "processed", "results", "ntu-coverage.json")

cov = json.load(io.open(COV, encoding="utf-8"))
reg = json.load(io.open(REG, encoding="utf-8"))

entry = {
    "school": "國立臺灣大學",
    "school_code": "001",
    "unit": "教務處 註冊組",
    "index_url": "https://www.aca.ntu.edu.tw/w/aca/UAADStatistics_21071516094481112",
    "documents": "《學士班多元化招生錄取註冊統計表》PDF，"
                 "同目錄頁另列 90-115 各學年度；106 未取得",
    "years_available": ("99-115 已取得並解析（17 個學年度）；"
                     "90-98 已下載但為純掃描檔，無文字圖層，"
                     "OCR 引擎於本環境不可用，未解析"),
    "granularity": "department_year",
    "channels": ["application"],
    "fields_present": ["admitted", "enrolled", "enrolment_rate_pct"],
    "fields_absent": ["stage1_applicants", "stage1_passed", "stage2_applicants",
                      "waitlist_admitted"],
    "is_actual_result": True,
    "parser": "scripts/p6-parse-ntu-multiadmit.py",
    "parse_status": "acquired_verified",
    "verification": "每列以文件自身印出的 註冊率 驗證 註冊/錄取 相符；"
                    "686/686 通過，0 筆結構衝突（enrolled>admitted = 0）",
    "files": {
        fn: {
            "sha256": v["sha256"],
            "pages": v["pages"],
            "pages_with_application_table": v["pages_with_application_table"],
            "academic_years": v["academic_years_found"],
            "snapshot_date_years": v["snapshot_date_years"],
            "enrolment_snapshot": v["enrolment_snapshot"],
            "records": v["records_after_dedupe"],
        } for fn, v in sorted(cov["files"].items())
    },
    "records_unique": cov["totals"]["records_unique"],
    "records_verified": cov["totals"]["records_verified"],
    "by_year": cov["totals"]["by_year"],
    "scan_only_years_not_parsed": cov.get("scan_only_years", []),
    "ocr_availability": cov.get("ocr_availability"),
    "model_use": ("研究用；單純是校系年度結果彙總，不是個人錄取機率。"
                  "本來源沒有投報人數欄，因此無法進入 baseline 的"
                  "admit_ratio 實驗（見 ntu-baseline-compatibility-v1.json）"),
    "notes": [
        "文件標題才是學年度的權威依據（例：一一四學年度）；"
        "資料日期只是統計截止日，不可當學年度",
        "107 學年度那份 PDF 的統計截止日是 108 年 3 月 7 日，"
        "屬學期中臨時統計，enrolment 會偏低，已標記 provisional_mid_term",
        "115 學年度的檔案內含 114 與 115 兩份文件（各 15 頁），"
        "114 由 114 與 115 兩檔重覆取得，數值一致，已去重",
        "同一份 PDF 的第 6-15 頁是學士後、轉學考與其他管道的表，"
        "招生管道不同，已整份排除，不併入申請管道",
        "文件未提供一階篩選或二階參與人數，相關欄位一律留空並註明原因",
    ],
}

reg["entries"] = [e for e in reg["entries"] if e.get("parser") != entry["parser"]]
reg["entries"].append(entry)
reg.setdefault("state_vocabulary", {})

reg["batch_updated"] = {
    "batch": "B6-P0",
    "at": cov["generated_at"],
    "new_sources": [
        {
            "school": "國立臺灣大學",
            "state": "usable",
            "downloaded_files": len(cov["files"]),
            "records": cov["totals"]["records_unique"],
            "verified": cov["totals"]["records_verified"],
        }
    ],
    "note": "本批唯一新增且完整通過獨立驗證的官方校系級實際結果來源",
}

with io.open(REG, "w", encoding="utf-8") as fh:
    json.dump(reg, fh, ensure_ascii=False, indent=1)

print("entries=%d" % len(reg["entries"]))
print("ntu records=%d verified=%d" % (entry["records_unique"],
                                      entry["records_verified"]))