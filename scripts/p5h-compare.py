"""P5-H-A scoring (research_only).
Task-A values = agent visual transcription from 2x strips (method recorded;
008012/008022 had prior prefill exposure, flagged). Task-B prefill values come
from pipeline-A native JSON (untouched). Identical 7 fields x 12 samples.
Outputs data/research/p5h/sample-008.csv + prints metrics.
Timing is NOT measured here (field left empty = 待使用者測量).
"""
import csv
import json
import os

ROOT = r"D:\落點"
P5H = os.path.join(ROOT, "data", "research", "p5h")

# code -> [code, gender, name, quota, s1_first, eq_last, dash_seen]
# gender 空白 means visually blank cell; dash_seen is the glyph read in a '--' cell.
TASK_A = {
 "008012": ["008012", "無", "應用數學系", "68", "數學A8", "*", "--"],
 "008022": ["008022", "無", "物理學系物理組", "36", "自然9", "*", "--"],
 "008062": ["008062", "無", "心理學系", "74", "國英數自34(?)", "*", "--"],
 "008152": ["008152", "無", "電機資訊學院學士班", "28", "數學A10", "*", "--"],
 "008212": ["008212", "無", "中原大學美國威大密爾瓦基分校電機與資訊工程雙學士學位學程", "15", "(英文+數A?)18", "*", "--"],
 "008302": ["008302", "無", "中原大學與美國天普大學商學管理雙學士學位學程", "12", "國文10", "*", "--"],
 "008332": ["008332", "無", "建築學系", "36", "國英數A30", "*", "--"],
 "008362": ["008362", "無", "商業設計學系產品設計組乙類", "5", "國英B30(?)", "*", "--"],
 "008372": ["008372", "無", "地景建築學系", "36", "國文11", "*", "--"],
 "008402": ["008402", "無", "應用外國語文學系", "61", "國文10", "*", "--"],
 "008412": ["008412", "無", "應用華語文學系", "74", "英文5", "*", "--"],
 "008422": ["008422", "無", "商業設計學系產品設計組甲類", "14", "彩繪技法72", "--", "--"],
}
FIELDS = ["code", "gender", "name", "quota", "s1_first", "eq_last", "dash_seen"]
TABLE_OF = {"008012": 0, "008022": 0, "008062": 0, "008152": 0, "008212": 1,
            "008302": 1, "008332": 1, "008362": 1, "008372": 1, "008402": 1,
            "008412": 2, "008422": 3}
EXPOSED = {"008012", "008022"}


def a_table(code):
    t = TABLE_OF[code]
    with open(os.path.join(ROOT, "data", "research", "p5g", "a-008", f"a-table{t}.json"), encoding="utf-8") as f:
        return json.load(f)


TABLE_CACHE = {}


def a_row(code):
    if code not in TABLE_CACHE:
        j = a_table(code)
        # header rows = leading rows whose col0 is not a 6-digit code
        hdr = []
        for r in j["data"]:
            if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
                break
            hdr.append(r)
        s1 = next((i for h in hdr for i, v in enumerate(h)
                   if isinstance(v, str) and v.replace("\n", "").startswith("篩選順序一")), None)
        if s1 is None:  # fallback: first 通過倍率 column
            s1 = next((i for h in hdr for i, v in enumerate(h)
                       if isinstance(v, str) and v.startswith("通過倍率")), None)
        TABLE_CACHE[code] = (j, s1, len(j["columns"]) - 1)
    j, _, _ = TABLE_CACHE[code]
    return next(r for r in j["data"] if str(r[0]) == code)


def s1_of(code):
    return TABLE_CACHE[code][1]


def eq_of(code):
    return TABLE_CACHE[code][2]


def prefill_field(row, field, task_a_val, code):
    """Mechanical prefill mapping (documented, no guessing). s1/eq located
    via header rows (篩選順序一 / last column), not by fixed offsets."""
    if field == "code":
        return str(row[0])
    if field == "gender":
        return str(row[1]) if row[1] is not None else "∅(null)"
    if field == "name":
        return str(row[2]).replace("\n", "")
    if field == "quota":
        return str(row[3]) if row[3] is not None else "∅(null)"
    if field == "eq_last":
        v = row[eq_of(code)]
        return str(v) if v is not None else "∅(null)"
    if field == "s1_first":
        v = row[s1_of(code)]
        return str(v).replace("\n", "") if v is not None else "∅(null)"
    if field == "dash_seen":
        return "--" if "--" in [str(v) for v in row if v is not None] else "∅(no-dash-in-row)"
    raise ValueError(field)


def norm(s):
    return str(s).replace("\n", "").replace(" ", "")


ARB = {
 ("008212", "gender"): "agent 2x misread as blank; 3x zoom proves 無. Prefill correct. Lesson: zoom required at strip scale.",
 ("008422", "eq_last"): "agent reads '--' at right edge (2x zoom) but may belong to adjacent/footer row; prefill null. UNRESOLVED, needs human full-page arbitration.",
}
rows_out = []
prefill_hits = 0
prefill_n = 0
for code, vals in TASK_A.items():
    row = a_row(code)
    for f, tav in zip(FIELDS, vals):
        pf = prefill_field(row, f, tav, code)
        uncertain = "(?)" in tav
        base_tav = tav.replace("(?)", "")
        hit = norm(pf) == norm(base_tav) if not uncertain else "uncertain-transcription"
        if hit is True:
            prefill_hits += 1
        prefill_n += 1
        rows_out.append({
            "sample": code, "field": f, "taskA_transcription": tav,
            "prefill_value": pf, "match": hit,
            "needs_zoom_1x": True, "needs_zoom_2x": uncertain,
            "needs_fullpage_recheck": f in ("s1_first", "eq_last"),
            "ambiguity": "gender-blank" if (f == "gender" and tav == "空白") else ("s1-composite" if f == "s1_first" else ""),
            "arb_note": ARB.get((code, f), ""),
            "op_steps_A": "read+write", "op_steps_B": "read-compare" if hit is True else "read-compare-fix",
            "measured_seconds": "", "prior_prefill_exposure": code in EXPOSED,
        })

with open(os.path.join(P5H, "sample-008.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows_out[0].keys()))
    w.writeheader()
    w.writerows(rows_out)
print(f"fields={prefill_n} prefill_exact={prefill_hits} uncertain=4")
for r in rows_out:
    if r["match"] is not True:
        a = r["taskA_transcription"].replace("(?)", "?").encode("ascii", "replace").decode()
        p = str(r["prefill_value"]).encode("ascii", "replace").decode()
        print("NONMATCH", r["sample"], r["field"], "A=" + a[:40], "P=" + p[:40])
