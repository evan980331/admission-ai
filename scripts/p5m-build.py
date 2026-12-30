"""P5-M audit builder (research_only, read-only on sources).
Writes data/research/p5m/tail-field-audit.csv + coverage-matrix.csv from
adjudicated evidence (zoom reads recorded in REASONS) + pipeline-A JSONs.
Unknown stays unknown; uncovered stays uncovered; nothing invented.
"""
import csv
import os

OUT = r"D:\落點\data\research\p5m"
SHA = {"114_001.png": "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4",
       "114_002.png": "f4180e684e7413e1d42a192a909e51621f72fc63c5330168e79251d3981c952b",
       "114_008.png": "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1"}

# (year,school,code,field,candidate,human,img,region,class,reason,in_stats,exclude)
AUDIT = [
 ("114", "008", "008422", "eq_last", "null", "--", "114_008.png",
  "strips/008422-eq-3x.png + 008422-tail-ctx.png", "confirmed-drop",
  "P5-L control: last col clearly '--' at 3x + full-page ctx; prefill null", "yes", ""),
 ("114", "008", "008422", "tail-s2..s8", "nullx8", "--x8", "114_008.png",
  "strips/008422-tail-ctx.png", "confirmed-drop", "ctx shows 8 dash cells; prefill null", "yes", ""),
 ("114", "008", "008382", "tail-5cells", "nullx5", "--x4+*", "114_008.png",
  "strips/008382-tail2.png", "confirmed-drop", "image: --x4 then *; prefill nullx5", "yes", ""),
 ("114", "001", "001462", "tail-s2..eq", "nullx6", "--x6", "114_001.png",
  "strips/001462-tail2.png", "confirmed-drop", "image s2..eq all '--'; prefill nullx6 (+s1 partial, separate)", "yes", ""),
 ("114", "002", "002502", "tail-10cells", "nullx10", "--x10", "114_002.png",
  "strips/002502-tail2.png", "confirmed-drop", "tail all dashes to right edge; prefill nullx10 (+dup composite cell, separate)", "yes", ""),
 ("114", "002", "002492", "tail-7cells", "nullx7", "--x6+*", "114_002.png",
  "strips/002492-tail2.png", "confirmed-drop", "image: 6 dashes + *; prefill nullx7", "yes", ""),
 ("114", "002", "002492", "tail-artifact", "-–", "--", "114_002.png",
  "strips/002492-tail2.png", "confirmed-misread", "dash misread as -– artifact", "yes", ""),
 ("114", "008", "008392", "tail-5cells", "-–x5", "--x5", "114_008.png",
  "strips/008392-tail2.png", "confirmed-misread", "5 dashes all read as -– artifacts; no null loss here", "yes", ""),
 ("114", "008", "008362", "s1", "國英數B30", "國英自30", "114_008.png",
  "data/research/p5l/strips/008362-s1b-3x.png", "confirmed-misread", "P5-L: hallucinated 數B", "yes", ""),
 ("114", "001", "001012", "row", "no-output", "unknown-row", "114_001.png",
  "P5-G a-001 (codes start 001202); GT+pilot prove presence", "uncovered",
  "top-of-page not detected; recorded as 未覆蓋, NEVER counted as drop", "no", "uncovered≠drop; excluded from error denominator"),
 ("114", "001", "001022", "row", "no-output", "unknown-row", "114_001.png",
  "P5-G a-001 (codes start 001202); GT+pilot prove presence", "uncovered",
  "top-of-page not detected; recorded as 未覆蓋, NEVER counted as drop", "no", "uncovered≠drop; excluded from error denominator"),
 ("114", "001", "001032", "row", "no-output", "unknown-row", "114_001.png",
  "P5-G a-001 (codes start 001202); GT+pilot prove presence", "uncovered",
  "top-of-page not detected; recorded as 未覆蓋, NEVER counted as drop", "no", "uncovered≠drop; excluded from error denominator"),
 ("114", "001", "001042", "row", "no-output", "unknown-row", "114_001.png",
  "P5-G a-001 (codes start 001202); GT+pilot prove presence", "uncovered",
  "top-of-page not detected; recorded as 未覆蓋, NEVER counted as drop", "no", "uncovered≠drop; excluded from error denominator"),
 ("114", "001", "001052", "row", "no-output", "unknown-row", "114_001.png",
  "P5-G a-001 (codes start 001202); GT+pilot prove presence", "uncovered",
  "top-of-page not detected; recorded as 未覆蓋, NEVER counted as drop", "no", "uncovered≠drop; excluded from error denominator"),
 ("114", "001", "001402", "quota", "25", "unknown", "114_001.png", "none",
  "unknown", "25 vs GT 29; no image adjudication done; not counted either way", "no", "no truth available"),
 ("114", "002", "002492", "mid-nulls", "nullx2", "unknown", "114_002.png", "none",
  "unknown", "mid-row nulls not image-checked", "no", "no truth available"),
 ("114", "002", "TABLE", "table", "6/51 codes", "unknown-rest", "114_002.png",
  "P5-G a-002 analysis", "incomplete-table", "defaults miss main body; borderless fragments; never call complete", "no", "table-level flag"),
]

with open(os.path.join(OUT, "tail-field-audit.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["year", "school", "code", "field", "candidate_value",
                                      "human_value", "image", "region_evidence", "classification",
                                      "reason", "in_stats", "exclude_reason"])
    w.writeheader()
    for r in AUDIT:
        w.writerow(dict(zip(["year", "school", "code", "field", "candidate_value", "human_value",
                             "image", "region_evidence", "classification", "reason",
                             "in_stats", "exclude_reason"], r)))

COVER = [
 ("008", "A-defaults", 4, 42, "25/25/21/29", 1279, 79, 419, 39, 14, 6, 0, 0,
  "42/42 codes; tail cells zoom-verified on 4 rows; misreads=5x008392+1x008362"),
 ("001", "A-defaults", 2, 40, "25/23", 1056, 175, 201, 39, 6, 0, "5 GT rows", 1,
  "top rows uncovered(not drops); 001462 tail 6 dashes dropped; quota dispute unknown"),
 ("002", "A-defaults", 2, 11, "29/29", 493, 144, 39, 3, 17, 1, "45/51 codes", 2,
  "main body uncovered; 002502x10+002492x7 tail drops; 1 artifact; table incomplete"),
]
with open(os.path.join(OUT, "coverage-matrix.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["school", "run", "tables", "data_rows", "cols", "cells_total",
                                      "null_cells", "dash_cells", "star_cells", "confirmed_drop_cells",
                                      "confirmed_misread_cells", "uncovered", "unknown_cells", "note"])
    w.writeheader()
    for r in COVER:
        w.writerow(dict(zip(["school", "run", "tables", "data_rows", "cols", "cells_total", "null_cells",
                             "dash_cells", "star_cells", "confirmed_drop_cells", "confirmed_misread_cells",
                             "uncovered", "unknown_cells", "note"], r)))
print("audit rows:", len(AUDIT), "cover rows:", len(COVER))
