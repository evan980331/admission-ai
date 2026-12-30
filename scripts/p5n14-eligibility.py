"""P5-N1.4 GT eligibility builder (research_only, read-only on sources).
Reads GT + attribution + file mtimes; writes data/research/p5-n1.4/001-gt-eligibility.csv.
No values invented: verdicts follow the documented rules strictly.
Key fact: GT mtime (01:14) is 2 min AFTER pilot OCR (01:12); creator unknown;
blindness unprovable -> all verifiable fields manual_reverification_required.
"""
import csv
import json
import os
from datetime import datetime

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.4")
os.makedirs(OUT, exist_ok=True)

GT_P = os.path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json")
OCR_P = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.ocr.json")
gt = json.load(open(GT_P, encoding="utf-8"))
att = json.load(open(os.path.join(ROOT, "tests", "fixtures", "sieve", "p5c-attribution.json"), encoding="utf-8"))
verifiable = {(r["code"], r["field"]) for r in att["records"] if r["verifiable"]}

gt_mtime = datetime.fromtimestamp(os.path.getmtime(GT_P)).isoformat(timespec="seconds")
ocr_mtime = datetime.fromtimestamp(os.path.getmtime(OCR_P)).isoformat(timespec="seconds")

FIELDS = ["gender", "name", "quota", "s1", "eq"]
rows = []
for r in gt["rows"]:
    for f in FIELDS:
        v = r.get(f, "")
        v = "" if v is None else (v if isinstance(v, str) else json.dumps(v, ensure_ascii=False))
        key = (r["code"], f)
        if r["code"] == "?" or f in r.get("exclude", []):
            rows.append({"code": r["code"], "field": f, "gt_value": v,
                         "direct_source": "tests/fixtures/sieve/groundtruth-114-001.json",
                         "image_basis": "114_001.png (original evidence, re-readable)",
                         "creator_ocr_contact": "unknown",
                         "history": f"GT file mtime {gt_mtime}; OCR output mtime {ocr_mtime}",
                         "verdict": "excluded",
                         "reason": "?-row or exclude-listed or non-denominator; not evaluable as-is"})
        elif key in verifiable:
            rows.append({"code": r["code"], "field": f, "gt_value": v,
                         "direct_source": "tests/fixtures/sieve/groundtruth-114-001.json "
                                          "(method: human transcription from rendered image)",
                         "image_basis": "114_001.png exists and is re-readable for reverification",
                         "creator_ocr_contact": "unknown (no record of who transcribed or what they saw)",
                         "history": f"GT mtime {gt_mtime} is AFTER OCR mtime {ocr_mtime}; "
                                    "order does not prove blindness - assumed exposed",
                         "verdict": "manual_reverification_required",
                         "reason": "independence unproven: unknown creator, no contact log, "
                                   "no freeze record; image allows fresh reverification"})
        else:
            rows.append({"code": r["code"], "field": f, "gt_value": v,
                         "direct_source": "tests/fixtures/sieve/groundtruth-114-001.json",
                         "image_basis": "114_001.png", "creator_ocr_contact": "unknown",
                         "history": f"GT mtime {gt_mtime}",
                         "verdict": "excluded", "reason": "outside 47-field denominator (check/mult arrays etc.)"})

with open(os.path.join(OUT, "001-gt-eligibility.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
from collections import Counter
print("rows:", len(rows), Counter(r["verdict"] for r in rows))
