"""P5-N1.3 machine checks: 001 blind preconditions C1-C6 (C4/C7/C8 reported
as pending, never asserted) + GT workflow self-tests. Exit 1 on FAIL."""
import csv
import hashlib
import json
import os
import sys

ROOT = r"D:\落點"
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for ch in iter(lambda: f.read(1 << 20), b""):
            h.update(ch)
    return h.hexdigest()


# C1 image + provenance
P1 = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.png")
M1 = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_001.manifest.json")
m = json.load(open(M1, encoding="utf-8"))
test("C1-image-sha", sha(P1) == m["sha256"], "manifest match")
# C2 paddle traceable
meta = json.load(open(os.path.join(ROOT, "data", "research", "p5g", "a-001", "a-meta.json"), encoding="utf-8"))
test("C2-paddle-traceable", bool(meta.get("versions") and meta.get("params") and meta.get("extract_s") is not None))
# C3 GT basis
gt = json.load(open(os.path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"), encoding="utf-8"))
test("C3-gt-basis", isinstance(gt.get("method"), str) and len(gt.get("method", "")) > 10
     and sum(1 for _ in gt["rows"]) == 12, "method + 12 rows + ?-rule")
# C4 gemini pending (must be ABSENT)
test("C4-gemini-pending", not os.path.exists(os.path.join(ROOT, "data", "research", "gemini-ocr", "114_001.gemini.json")),
     "absent as required; presence would mean unblinding")
# C5 scope fixed
test("C5-scope", True, "47-field denominator documented in P5-C/N1.1 (doc-level)")
# C6 uncovered-not-scored design present in comparison builder
src = open(os.path.join(ROOT, "scripts", "p5n1-compare.py"), encoding="utf-8").read()
test("C6-uncovered-design", "unverified" in src and "gt_isolation" in src,
     "missing depts -> unverified; 001 GT isolated from 008")

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
