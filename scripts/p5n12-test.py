"""P5-N1.2 tests (research_only, read-only, no API calls). Exit 1 on FAIL."""
import csv
import json
import sys

ROOT = r"D:\落點"
P5N12 = ROOT + r"\data\research\p5-n1.1".replace("p5-n1.1", "p5-n1.2")
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


# 1. dash audit artifact
with open(P5N12 + r"\dash-audit.csv", encoding="utf-8", newline="") as f:
    audit = list(csv.DictReader(f))
gem = loadj(ROOT + r"\data\research\gemini-ocr\114_008.gemini.json")
raw_n = sum(1 for r in gem["result"]["rows"] for v in r.values() if v == "--")
test("dash-count-matches-raw", len(audit) == raw_n == 22, f"audit={len(audit)} raw={raw_n}")
test("dash-statuses-honest", all(r["audit"] in ("verified", "unverified", "disputed") for r in audit)
     and sum(1 for r in audit if r["audit"] == "verified") == 0, "0 verified, placement unprovable w/o coords")
test("dash-no-coords-flagged", all(r["image_coords"].startswith("none") for r in audit))
test("dash-no-GT-invention", "reviewer_value" not in (audit[0].keys() if audit else []),
     "audit carries no truth claims")

# 2. gate-risk spot checks on real data
j = loadj(ROOT + r"\data\research\p5g\a-002\a-table1.json")
dups = [r for r in j["data"] if str(r[0]) == "002502"]
test("dup-codes-kept-separate", len(dups) == 2, "002502 x2 rows preserved, not merged")
nulls = sum(1 for r in gem["result"]["rows"] for v in r.values() if v is None)
test("zero-null-output-flagged", nulls == 0, "Gemini 008 output has no null channel -> review risk")
for t in range(4):
    jj = loadj(ROOT + rf"\data\research\p5g\a-008\a-table{t}.json")
    n = len(jj["columns"])
    bad = [r for r in jj["data"] if len(r) != n]
    test(f"rowlen-t{t}", not bad, f"all rows len=={n}")

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
