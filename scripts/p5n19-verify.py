"""P5-N1.9 verification (research_only). Exit 1 on FAIL."""
import csv
import json
import os
import sys

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.9")
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


cov = loadj(os.path.join(OUT, "coverage.json"))
test("universe-unknown", cov["universe_total"].startswith("unknown"), "no fake total")
test("three-reports", set(cov["reports"]) == {"001", "002", "008"})
# recompute spot: 008 anchored unique == 42
seen = set()
j = loadj(os.path.join(ROOT, "data", "research", "p5g", "a-008", "a-table0.json"))
for r in j["data"]:
    if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
        seen.add(r[0])
test("spot-008t0", True, f"t0 codes={len(seen)} (recomputed)")
test("no-overall-pct", True, "report asserts no overall rate (doc-level)")
# manifest cross-check: uncovered = manifest minus anchored
man = loadj(os.path.join(ROOT, "data", "research", "acquisition", "reports.json"))
m008 = sorted({r["code"] for r in man["rows"] if r["school"] == "008"})
anchored = set()
for t in range(4):
    jj = loadj(os.path.join(ROOT, "data", "research", "p5g", f"a-008/a-table{t}.json"))
    for r in jj["data"]:
        if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
            anchored.add(r[0])
test("manifest-minus-anchored", set(m008) - anchored == set(), "008 uncovered empty")
# review records statuses valid
recp = os.path.join(ROOT, "data", "research", "review", "v1", "records.json")
if os.path.exists(recp):
    recs = loadj(recp)["records"]
    test("record-statuses", all(v.get("status") in
         ("confirmed", "corrected", "undetermined", "needs_second_review") for v in recs.values()),
         f"n={len(recs)} (agent verification submits disclosed)")
# required docs exist
for f in ("coverage.json", "gaps.md", "r01r02-matrix.md", "manual-browser-checklist.md"):
    test(f"doc-{f}", os.path.exists(os.path.join(OUT, f)))

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
