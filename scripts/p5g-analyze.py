"""P5-G-A analysis (read-only; no OCR reruns).
Reads pipeline-A native outputs + candidates + GT fiction-free, writes
data/research/p5g/analysis.json + comparison.csv. Uses project python.
"""
import csv
import hashlib
import json
import os

from openpyxl import load_workbook

ROOT = r"D:\落點"
RPT = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report")
P5G = os.path.join(ROOT, "data", "research", "p5g")


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for ch in iter(lambda: f.read(1 << 20), b""):
            h.update(ch)
    return h.hexdigest()


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


IMGS = {"001": "114_001.png", "002": "114_002.png", "008": "114_008.png"}
inputs = {n: {"path": f"data/raw/official/114/apply-sieve/report/{f}", "sha256": sha(os.path.join(RPT, f))}
          for n, f in IMGS.items()}

ARUNS = {"001": ["a-001"], "002": ["a-002", "a-002-borderless"], "008": ["a-008"]}
out = {"research_only": True, "inputs": inputs, "runs": {}, "comparison_rows": []}

for n, run_dirs in ARUNS.items():
    cand = loadj(os.path.join(RPT, f"114_{n}.candidates.json")) if n != "001" else None
    cand_codes = [r["department_code"] for r in cand["rows"]] if cand else []
    for rd in run_dirs:
        d = os.path.join(P5G, rd)
        meta = loadj(os.path.join(d, "a-meta.json"))
        tables = []
        found_codes = []
        star = dash = wu = yi = nulls = 0
        for t in range(meta["num_tables"]):
            j = loadj(os.path.join(d, f"a-table{t}.json"))
            rows, cols = len(j["index"]), len(j["columns"])
            col0 = [str(r[0]) for r in j["data"]]
            codes = sorted({v for v in col0 if len(v) == 6 and v.isdigit()})
            found_codes += codes
            flat = [v for r in j["data"] for v in r]
            star += sum(1 for v in flat if v == "*")
            dash += sum(1 for v in flat if v == "--")
            wu += sum(1 for v in flat if v == "無")
            yi += sum(1 for v in flat if v == "益")
            nulls += sum(1 for v in flat if v is None)
            # same-code multi-row splits
            from collections import Counter
            dup = {k: v for k, v in Counter(col0).items() if v > 1 and len(k) == 6 and k.isdigit()}
            tables.append({"table": t, "rows": rows, "cols": cols, "codes": codes, "dup_codes": dup})
        # xlsx open check
        xw = load_workbook(os.path.join(d, "a-native.xlsx"), data_only=True)
        sheets = []
        for ws in xw.worksheets:
            sheets.append({"title": ws.title, "max_row": ws.max_row, "max_col": ws.max_column,
                           "merged": len(list(ws.merged_cells.ranges))})
        xw.close()
        uniq_found = sorted(set(found_codes))
        uniq_cand = sorted(set(cand_codes)) if cand else []
        missing = [c for c in uniq_cand if c not in set(uniq_found)] if cand else []
        rec = {"run": rd, "image": n, "meta": {"extract_s": meta["extract_s"], "ocr_init_s": meta["ocr_init_s"],
               "versions": meta["versions"], "params": meta["params"]},
               "tables": tables,
               "code_coverage": {"found_unique": len(uniq_found),
                                 "candidate_unique": len(uniq_cand) if cand else None,
                                 "missing": missing},
               "specials": {"star": star, "dash": dash, "wu": wu, "yi": yi, "null_cells": nulls},
               "xlsx": {"path": f"data/research/p5g/{rd}/a-native.xlsx", "sheets": sheets}}
        out["runs"][rd] = rec
        cov = f"{len(uniq_found)}/{len(uniq_cand)}" if cand else f"{len(uniq_found)} codes"
        out["comparison_rows"].append({
            "image": n, "pipeline": "A-defaults" if "borderless" not in rd else "A-borderless",
            "success": "yes", "num_tables": meta["num_tables"],
            "table_shapes": ";".join(f"{t['rows']}x{t['cols']}" for t in tables),
            "code_coverage": cov, "missing_codes": "|".join(missing),
            "star": star, "dash": dash, "wu": wu, "yi": yi, "null_cells": nulls,
            "extract_s": meta["extract_s"], "eval": "structure+usability" if cand else "47-field-separate"})

with open(os.path.join(P5G, "analysis.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
with open(os.path.join(P5G, "comparison.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(out["comparison_rows"][0].keys()))
    w.writeheader()
    w.writerows(out["comparison_rows"])
print(json.dumps({k: {"tables": len(v["tables"]), "cov": v["code_coverage"],
                      "sp": v["specials"]} for k, v in out["runs"].items()}, ensure_ascii=False))
