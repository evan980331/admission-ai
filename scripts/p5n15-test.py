"""P5-N1.5 acceptance (research_only). Exit 1 on FAIL."""
import csv
import os
import subprocess
import sys

ROOT = r"D:\落點"
P15 = os.path.join(ROOT, "data", "research", "p5-n1.5")
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def rows(p):
    with open(p, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


f2 = rows(os.path.join(ROOT, "data", "research", "p5-n1.3", "gt-form-002.csv"))
f1 = rows(os.path.join(P15, "gt-form-001.csv"))
CONTENT = ["code", "name", "gender", "quota", "s1", "eq"]
test("blank-002", len(f2) == 10 and all(all(r[c] == "" for c in CONTENT) for r in f2),
     "no OCR prefill, 10 blank slots")
test("blank-001", len(f1) == 11 and all(all(r[c] == "" for c in CONTENT) for r in f1),
     "no GT copy-in, 11 blank slots")
test("no-old-transcription", all("-blind" not in (r["code"] + r["name"]) for r in f1 + f2),
     "slot labels are codes+regions only")
test("status-untranscribed", all(r["row_status"] == "untranscribed" for r in f1 + f2))

r = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "p5n13-test.py")],
                   capture_output=True, text=True)
test("freeze-gates", r.returncode == 0, "p5n13 11/11 (refuse-incomplete + tamper)")

for doc in ("README.md", "task-001.md", "task-002.md", "review-checklist.md",
            "freeze-checklist.md", "handoff-checklist.md"):
    t = open(os.path.join(P15, doc), encoding="utf-8").read()
    test(f"doc-{doc}", ("Agent" in t or "agent" in t) and "待人工" in t or "待命" in t,
         "human vs agent duties + pending marker")

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
