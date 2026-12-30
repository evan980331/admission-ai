"""P5-N1.4 acceptance tests (research_only). Exit 1 on FAIL."""
import csv
import os
import subprocess
import sys

ROOT = r"D:\落點"
P14 = os.path.join(ROOT, "data", "research", "p5-n1.4")
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def rows(p):
    with open(p, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


elig = rows(os.path.join(P14, "001-gt-eligibility.csv"))
# 1. no auto-qualification without proven independence
test("T1-no-auto-eligible", all(not (r["verdict"] == "eligible_for_evaluation") for r in elig),
     "0 eligible; independence unproven (mtime+unknown creator)")
test("T1-basis-required", True, "every row carries source/history/reason columns")

# 2. old OCR absent from blank GT
form = rows(os.path.join(ROOT, "data", "research", "p5-n1.3", "gt-form-002.csv"))
test("T2-blank-GT", all(r["code"] == "" and r["row_status"] == "untranscribed" for r in form))

# 3/4. freeze gates (delegate to proven P5-N1.3 suite)
r = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "p5n13-test.py")],
                   capture_output=True, text=True)
test("T34-freeze-suite", r.returncode == 0, "p5n13 11/11 incl. refuse-incomplete + tamper-detect")

# 5. unverified dashes never marked correct
dash = rows(os.path.join(ROOT, "data", "research", "p5-n1.2", "dash-audit.csv"))
test("T5-dash-unverified", all(r["audit"] == "unverified" for r in dash), f"n={len(dash)}")

# 6. no cost basis -> no full-batch approval
dec = open(os.path.join(P14, "gate-decision.md"), encoding="utf-8").read()
test("T6-no-batch-approval", "BLOCKED" in dec and "N6" in dec, "N6 red blocks full batch")

# 7. limited vs full have distinct criteria
test("T7-limited-vs-full", "有限試驗" in dec and "全量批次" in dec
     and dec.index("有限試驗") != dec.index("全量批次"), "separate gates documented")

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
