"""P5-N1.5 builders (research_only).
- gt-form-001.csv: 11 blank slots (code_slot labels unconfirmed; y-regions from
  P5-C band geometry, NOT OCR text). Same schema as gt-form-002.csv so the
  P5-N1.3 freeze tool works unchanged.
- No API, no DB, no overwrites of prior products.
"""
import csv
import json
import os

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.5")
os.makedirs(OUT, exist_ok=True)
HEADER = ["slot_id", "code_slot", "y0", "y1", "code", "name", "gender", "quota",
          "s1", "eq", "row_status", "transcriber_id", "transcribed_at",
          "method", "notes"]

att = json.load(open(os.path.join(ROOT, "tests", "fixtures", "sieve",
                                  "p5c-attribution.json"), encoding="utf-8"))
band = {}
for r in att["records"]:
    if r["verifiable"] and r["code"] not in band and r["bandY"]:
        band[r["code"]] = r["bandY"]
codes = sorted(band)
with open(os.path.join(OUT, "gt-form-001.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=HEADER)
    w.writeheader()
    for i, c in enumerate(codes, 1):
        y0, y1 = band[c]
        w.writerow({"slot_id": f"T{i:02d}", "code_slot": c + " (unconfirmed label)",
                    "y0": y0 - 15, "y1": y1 + 15, "method": "blind-visual",
                    "row_status": "untranscribed",
                    "notes": "region from band geometry; re-verify existing GT candidate, do not copy it"})
print("slots:", len(codes))
