"""P5-L builder (research_only, no DB writes).
Writes data/research/p5l/review-008.csv (4 adjudicated cells) and
cross-year-mapping.csv (114 prefill vs 115 HTML, identity-gated).
Adjudications come from zoomed image reads recorded below; 115 values are
comparison clues only, never 114 truth.
"""
import csv
import os

OUT = r"D:\落點\data\research\p5l"
IMG = "data/raw/official/114/apply-sieve/report/114_008.png"
SHA = "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1"

# code, field, prefill, reviewer_value, verdict, method/region, note
REVIEW = [
 ("008062", "s1_first", "國英數A自34", "國英數A自34", "source_verified",
  "agent 3x zoom data/research/p5l/strips/008062-s1b-3x.png (x1000-1700,y338-398)",
  "2x under-read corrected; prefill confirmed"),
 ("008212", "s1_first", "(英文+數學A)18", "(英文+數學A)18", "source_verified",
  "agent 3x zoom data/research/p5l/strips/008212-s1b-3x.png (x1000-1700,y781-841)",
  "2x under-read corrected; prefill confirmed"),
 ("008362", "s1_first", "國英數B30", "國英自30", "source_verified",
  "agent 3x zoom data/research/p5l/strips/008362-s1b-3x.png (x1000-1700,y1122-1182)",
  "prefill REJECTED: hallucinated 數B; image reads 國英自30"),
 ("008422", "eq_last", "∅(null)", "--", "source_verified",
  "agent 3x zoom data/research/p5l/strips/008422-eq-3x.png + full-context data/research/p5l/strips/008422-tail-ctx.png",
  "prefill REJECTED: trailing-dash drop; last col clearly '--'"),
]

with open(os.path.join(OUT, "review-008.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["year", "school", "code", "field", "prefill_raw",
                                      "reviewer_value", "status", "prior_status",
                                      "image", "sha256", "region", "method_note"])
    w.writeheader()
    for code, field, pf, rv, st, region, note in REVIEW:
        w.writerow({"year": "114", "school": "008", "code": code, "field": field,
                    "prefill_raw": pf, "reviewer_value": rv, "status": st,
                    "prior_status": "needs_review", "image": IMG, "sha256": SHA,
                    "region": region, "method_note": note})

# code, 114 field values (prefill; s1/eq reviewed), 115 HTML values, relation
MAP = [
 ("008062", "name", "心理學系", "心理學系", "comparable-same", "identity OK"),
 ("008062", "quota", "74", "74", "comparable-same", "identity OK; 115 validates 115 only"),
 ("008062", "gender", "無", "無", "comparable-same", ""),
 ("008062", "s1", "國英數A自34(reviewed)", "—(cutoff not in detail HTML)", "not_comparable", "s1是篩選結果分數，分則無此欄"),
 ("008062", "eq", "*", "—(result mark absent)", "not_comparable", ""),
 ("008212", "name", "雙學士學位學程(114全名見transcription)", "中原大學美國威大密爾瓦基分校電機與資訊工程雙學士學位學程", "comparable-same", "identity OK"),
 ("008212", "quota", "15", "20", "comparable-changed", "115≠114；115值只證115，不覆蓋114"),
 ("008212", "gender", "無", "無", "comparable-same", ""),
 ("008212", "s1", "(英文+數學A)18(reviewed)", "—", "not_comparable", ""),
 ("008212", "eq", "*", "—", "not_comparable", ""),
 ("008362", "name", "商業設計學系產品設計組乙類", "商業設計學系產品設計組乙類", "comparable-same", "identity OK"),
 ("008362", "quota", "5", "5", "comparable-same", ""),
 ("008362", "gender", "無", "無", "comparable-same", ""),
 ("008362", "s1", "國英自30(reviewed)", "—", "not_comparable", ""),
 ("008362", "eq", "*", "—", "not_comparable", ""),
 ("008422", "name", "商業設計學系產品設計組甲類", "半導體產業學士學位學程", "identity_unresolved", "同碼不同系！禁跨年歸戶；全部欄位不同比"),
 ("008422", "quota", "14", "30", "identity_unresolved", "同上；30不證14、不覆蓋114"),
 ("008422", "gender", "無", "無", "identity_unresolved", "同上（縱使值同）"),
 ("008422", "s1", "彩繪技法72(unreviewed)", "—", "identity_unresolved", "同上"),
 ("008422", "eq", "--(reviewed)", "—", "identity_unresolved", "同上"),
]
with open(os.path.join(OUT, "cross-year-mapping.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["code114", "field", "val114", "val115", "relation", "note"])
    w.writeheader()
    for code, field, v114, v115, rel, note in MAP:
        w.writerow({"code114": code, "field": field, "val114": v114, "val115": v115,
                    "relation": rel, "note": note})
print("rows:", len(REVIEW), len(MAP))
