"""Append pipeline-B failure rows to comparison.csv (preserves existing rows)."""
import csv

P = r"D:\落點\data\research\p5g\comparison.csv"
with open(P, encoding="utf-8", newline="") as f:
    rows = list(csv.DictReader(f))
    fields = list(rows[0].keys())
base = {k: "" for k in fields}
for n in ("002", "008"):
    r = dict(base)
    r.update({"image": n, "pipeline": "B-PP-StructureV3", "success": "no", "eval": "not-run"})
    rows.append(r)
with open(P, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    w.writerows(rows)
print("rows:", len(rows))
