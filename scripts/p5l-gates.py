"""P5-L gate tests (research_only, no DB writes).
Verifies the 4 adjudications + 114/115 isolation. Exit 1 on FAIL.
Writes data/research/p5l/gate-test-results.csv.
"""
import csv
import sys

P5L = r"D:\落點\data\research\p5l"
results = []


def test(name, cond, detail=""):
    results.append({"test": name, "pass": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))


with open(P5L + r"\review-008.csv", encoding="utf-8", newline="") as f:
    rev = list(csv.DictReader(f))
with open(P5L + r"\cross-year-mapping.csv", encoding="utf-8", newline="") as f:
    mp = list(csv.DictReader(f))

ALLOWED = {"source_verified", "cross_validated", "needs_review", "rejected"}
test("T1-four-rows-valid-status", len(rev) == 4 and all(r["status"] in ALLOWED for r in rev),
     f"n={len(rev)}")
test("T1-prior-was-review", all(r["prior_status"] == "needs_review" for r in rev),
     "transitions needs_review->source_verified allowed by P5-K schema")

# T2: 115 values never become 114 reviewer values
HTML_ONLY = {"20", "30", "半導體產業學士學位學程"}
leak = [r for r in rev if r["reviewer_value"] in HTML_ONLY]
test("T2-no-115-overwrite", not leak, f"leaks={len(leak)}")
test("T2-115-not-truth", all("115" not in (r["reviewer_value"] + r["method_note"]) or "115" in r["method_note"] for r in rev))

# T3: import-candidate set == exactly these 4
cand = [r for r in rev if r["status"] in ("source_verified", "cross_validated")]
test("T3-candidate-set-exactly-4", len(cand) == 4 and len(rev) == 4,
     "first non-empty set; formal import still needs authorization (not done)")

# T4: record completeness (raw/norm/sha/review)
test("T4-records-complete", all(
    r["prefill_raw"] and r["reviewer_value"] and len(r["sha256"]) == 64
    and r["image"] and r["region"] and r["method_note"] for r in rev))

# T5: mapping isolation rules
m422 = [r for r in mp if r["code114"] == "008422"]
test("T5-008422-all-unresolved", m422 and all(r["relation"] == "identity_unresolved" for r in m422),
     f"n={len(m422)}")
s1eq = [r for r in mp if r["field"] in ("s1", "eq") and r["code114"] != "008422"]
test("T5-s1eq-not-comparable", s1eq and all(r["relation"] == "not_comparable" for r in s1eq),
     f"n={len(s1eq)}")
chg = [r for r in mp if r["relation"] == "comparable-changed"]
test("T5-changed-not-overwritten", len(chg) == 1 and chg[0]["code114"] == "008212"
     and ("只證115" in chg[0]["note"] or "不覆蓋" in chg[0]["note"]),
     "008212quota 15vs20 noted; 008422quota falls under unresolved")

with open(P5L + r"\gate-test-results.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["test", "pass", "detail"])
    w.writeheader()
    w.writerows(results)
n = sum(1 for r in results if r["pass"])
print(f"RESULT: {n}/{len(results)}")
sys.exit(0 if n == len(results) else 1)
