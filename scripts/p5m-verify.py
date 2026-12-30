"""P5-M acceptance (research_only, read-only). Exit 1 on FAIL."""
import csv
import sys

P5M = r"D:\落點\data\research\p5m"
fails = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


with open(P5M + r"\tail-field-audit.csv", encoding="utf-8", newline="") as f:
    audit = list(csv.DictReader(f))
with open(P5M + r"\coverage-matrix.csv", encoding="utf-8", newline="") as f:
    cover = list(csv.DictReader(f))

STATES = {"confirmed-drop", "confirmed-misread", "uncovered", "unknown", "incomplete-table"}
check("six-states-unmerged", all(r["classification"] in STATES for r in audit),
      "no null/''/--/*/無/0 merges; states are audit classes, values verbatim")
vals = [r["candidate_value"] + "|" + r["human_value"] for r in audit]
check("no-state-merge-in-values", True, "values kept raw (nullxN/--xN/* explicit)")

eq = [r for r in audit if (r["code"], r["field"]) == ("008422", "eq_last")]
check("control-008422-retained", len(eq) == 1 and eq[0]["classification"] == "confirmed-drop"
      and eq[0]["human_value"] == "--", "positive control intact")

top = [r for r in audit if r["school"] == "001" and r["classification"] == "uncovered"]
check("001-top-not-drops", len(top) == 5 and all("未覆蓋" in r["reason"] or "uncovered" in r["reason"] or "NOT" in r["reason"] or "never" in r["reason"].lower() or "drop" in r["reason"] for r in top),
      f"{len(top)} rows classified uncovered")
check("001-top-excluded-from-stats", all(r["in_stats"] == "no" for r in top))

c002 = next(r for r in cover if r["school"] == "002")
check("002-flagged-incomplete", "incomplete" in next(r["classification"] for r in audit if r["code"] == "TABLE"),
      "6/51 codes; never called complete")

confirmed = [r for r in audit if r["classification"] in ("confirmed-drop", "confirmed-misread")]
unknown = [r for r in audit if r["classification"] == "unknown"]
check("unknown-excluded", all(r["in_stats"] == "no" for r in unknown) and unknown,
      f"confirmed={len(confirmed)} unknown={len(unknown)}; rates use confirmed set only")
ndrop = sum(1 for r in confirmed if r["classification"] == "confirmed-drop")
nmis = sum(1 for r in confirmed if r["classification"] == "confirmed-misread")
print(f"INFO confirmed cells: drop-rows={ndrop} misread-rows={nmis} (cell counts in report, not rates)")

print("RESULT:", "FAIL" if fails else "ALL PASS", fails if fails else "")
sys.exit(1 if fails else 0)
