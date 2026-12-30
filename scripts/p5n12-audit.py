"""P5-N1.2 Gemini dash audit (research_only, read-only, no API calls).
For each of the 22 screening_last='--' cells: paddle presence, GT backing,
image locatability (no coords -> flagged). No placement guessing; no GT writes.
Writes data/research/p5-n1.2/dash-audit.csv
"""
import csv
import json
import os

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.2")
os.makedirs(OUT, exist_ok=True)


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


gem = loadj(os.path.join(ROOT, "data", "research", "gemini-ocr", "114_008.gemini.json"))
grows = {r["code"]: r for r in gem["result"]["rows"]}
paddle = {}
for t in range(4):
    j = loadj(os.path.join(ROOT, "data", "research", "p5g", "a-008", f"a-table{t}.json"))
    for r in j["data"]:
        if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
            paddle[r[0]] = ["" if v is None else str(v).replace("\n", "") for v in r]

gt = {}
with open(os.path.join(ROOT, "data", "research", "p5h", "sample-008.csv"), encoding="utf-8", newline="") as f:
    for r in csv.DictReader(f):
        gt[(r["sample"], r["field"])] = r["taskA_transcription"]

IMG = "data/raw/official/114/apply-sieve/report/114_008.png"
SHA = "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1"

rows = []
dash_cells = [(c, k) for c, g in grows.items() for k, v in g.items() if v == "--"]
assert len(dash_cells) == 22, f"count drift: {len(dash_cells)} != 22"
for code, field in sorted(dash_cells):
    prow = paddle.get(code)
    p_has = prow is not None and "--" in prow
    gtrans = gt.get((code, "dash_seen"))
    if gtrans is not None and "(?)" not in gtrans:
        status, basis = "unverified", "GT confirms row contains -- (presence only); placement without coords unprovable"
    elif gtrans is not None:
        status, basis = "unverified", "GT transcription itself uncertain"
    elif p_has:
        status, basis = "unverified", "paddle row contains -- (machine_agreed at best, NOT correctness)"
    else:
        status, basis = "unverified", "no GT; paddle row lacks --; image placement without coords impossible"
    follow = ("row-level presence only; exclude from correctness rates; needs coords or human cell read"
              if status == "unverified" else "")
    rows.append({"code": code, "field": field, "gemini": "--",
                 "paddle_row_has_dash": p_has, "paddle_row": "|".join(prow[-6:]) if prow else "no-row",
                 "image": IMG, "image_sha": SHA, "image_coords": "none (Gemini outputs no boxes)",
                 "gt_dash_seen": gtrans if gtrans is not None else "no-GT",
                 "audit": status, "basis": basis, "followup": follow})

with open(os.path.join(OUT, "dash-audit.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
print("dash rows:", len(rows), "| verified:", sum(1 for r in rows if r["audit"] == "verified"),
      "| disputed:", sum(1 for r in rows if r["audit"] == "disputed"))
