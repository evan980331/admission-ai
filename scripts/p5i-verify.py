"""P5-I acceptance: com.tw column must be all unavailable (no fabricated values)."""
import csv

P = r"D:\落點\data\research\p5i\validation-0010xx.csv"
with open(P, encoding="utf-8", newline="") as f:
    rows = list(csv.DictReader(f))
bad = [r for r in rows if r["comtw_value"] != "unavailable"]
print(f"rows={len(rows)} non-unavailable={len(bad)}")
assert len(rows) == 16 and not bad, bad
print("P5-I ACCEPT PASS")
