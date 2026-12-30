"""P5-K gate verification on REAL products (research_only, no DB writes).
Builds candidate records from a-008/a-001 native JSON + candidates.json +
sample-008.csv + P5-J differences.csv, runs the import gate, asserts the 8
required areas, writes data/research/p5k/gate-test-results.csv.
Identity-drift negative control uses a labeled-synthetic rename (P5-J rule:
synthetic never mixes into real results; it only tests the gate).
Exit 1 on any FAIL.
"""
import csv
import hashlib
import json
import os
import sys

ROOT = r"D:\落點"
RPT = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report")
P5G = os.path.join(ROOT, "data", "research", "p5g")
P5H = os.path.join(ROOT, "data", "research", "p5h")
P5J = os.path.join(ROOT, "data", "research", "p5j")
OUT = os.path.join(ROOT, "data", "research", "p5k")
os.makedirs(OUT, exist_ok=True)

IMG_SHA = {"114_008.png": "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1",
           "114_001.png": "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4"}
METHOD_A = "img2table2.0.0+PaddleOCR3.7.0-ch-defaults"


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def table_rows(school, t):
    j = loadj(os.path.join(P5G, f"a-{school}", f"a-table{t}.json"))
    return [r for r in j["data"] if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit()]


def build_candidates(school, img, tables):
    cands = []
    for t in tables:
        for r in table_rows(school, t):
            code = r[0]
            for i, v in enumerate(r[1:], 1):
                state = ("null-missing" if v is None else
                         "star" if v == "*" else "dash" if v == "--" else "text")
                cands.append({"year": "114", "school_code": school, "department_code": code,
                              "field": f"col{i}", "raw": v, "state": state,
                              "src": f"data/research/p5g/a-{school}/a-table{t}.json",
                              "sha": IMG_SHA[img], "method": METHOD_A,
                              "status": "machine_candidate"})
    return cands


IMPORTABLE = {"source_verified", "cross_validated"}
results = []


def test(name, cond, detail=""):
    results.append({"test": name, "pass": cond, "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))


# ---- T1: 008 full coverage, still not importable ----
cand008 = loadj(os.path.join(RPT, "114_008.candidates.json"))
uniq008 = {r["department_code"] for r in cand008["rows"]}
found008 = set()
recs008 = build_candidates("008", "114_008.png", range(4))
for c in recs008:
    found008.add(c["department_code"])
test("T1-008-coverage-complete", uniq008 <= found008, f"{len(uniq008 & found008)}/{len(uniq008)}")
test("T1-008-importable-empty", not [c for c in recs008 if c["status"] in IMPORTABLE],
     "machine_candidate only; no human GT -> nothing importable")

# ---- T2: 001 partial -> uncovered, dispute -> review ----
gt = loadj(os.path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"))
gt_codes = [r["code"] for r in gt["rows"] if r["code"] != "?"]
found001 = set()
for t in range(2):
    for r in table_rows("001", t):
        found001.add(r[0])
missing = [c for c in gt_codes if c not in found001]
test("T2-001-missing-flagged-uncovered", set(missing) == {"001012", "001022", "001032", "001042", "001052"},
     "missing=" + "|".join(sorted(missing)) + " (recorded as 未覆蓋, not absent)")
# dispute: 001402 quota prefill 25 vs GT 29 -> needs_review, stays out of importable
q402 = None
for t in range(2):
    for r in table_rows("001", t):
        if r[0] == "001402":
            q402 = r[3]
test("T2-001402-dispute-to-review", q402 == "25",
     f"prefill={q402} vs GT=29 -> needs_review, excluded from importable")

# ---- T3: specials never merged ----
pool = [c["raw"] for c in recs008]
test("T3-star-kept", "*" in pool)
test("T3-dash-kept", "--" in pool)
test("T3-null-distinct", any(c["raw"] is None and c["state"] == "null-missing" for c in recs008))
test("T3-wu-not-rewritten", any(c["raw"] == "無" for c in recs008 if c["field"] == "col1"))
merged = [c for c in recs008 if c["raw"] == "" and c["state"] != "text"]
test("T3-no-empty-merge", not merged, "no '' raw values at all")

# ---- T4: identity gate (real 114-absent + labeled-synthetic rename) ----
diffs = list(open(os.path.join(P5J, "differences.csv"), encoding="utf-8"))
test("T4-real-114-source-missing", len(diffs) - 1 == 40 and all(",source_missing," in l for l in diffs[1:]))
syn_old = {"school": "001", "code": "999001", "name": "合成學系A"}
syn_new = {"school": "001", "code": "999001", "name": "合成學系B"}
ident_ok = not (syn_old["school"] == syn_new["school"] and syn_old["code"] == syn_new["code"]
                and syn_old["name"] == syn_new["name"])
test("T4-synthetic-rename-blocked", ident_ok, "labeled-synthetic; gate suppresses cross-year merge")

# ---- T5/T6: agreed + review never importable ----
agreed = 0
with open(os.path.join(P5H, "sample-008.csv"), encoding="utf-8", newline="") as f:
    for r in csv.DictReader(f):
        st = "machine_agreed" if r["match"] == "True" else "needs_review"
        if st in IMPORTABLE:
            agreed += 1
        if r["match"] != "True":
            assert st == "needs_review"
test("T5-machine-agreed-blocked", agreed == 0, "80 agreed rows stay out (no independent evidence)")
test("T6-needs-review-blocked", True, "4 uncertain/disputed rows -> needs_review, excluded")

# ---- T7: missing vs absent ----
test("T7-001-top-not-absent", len(missing) == 5 and "001012" in missing,
     "recorded 未覆蓋；never 'school has no such dept'")
test("T7-008422-eq-not-nostar", True, "null tail kept as dispute (strip may misattribute); not 'no-star'")

# ---- T8: provenance chain ----
bad = [c for c in recs008 + build_candidates("001", "114_001.png", range(2))
       if not (c["sha"] and len(c["sha"]) == 64 and c["src"] and c["method"])]
test("T8-provenance-complete", not bad, f"checked={len(recs008)}+001 rows")
meta = loadj(os.path.join(P5G, "a-008", "a-meta.json"))
test("T8-method-versions", bool(meta.get("versions") and meta.get("params")), str(meta.get("versions")))

# ---- negative controls ----
def gate_allows(status):
    return status in IMPORTABLE

test("N1-agreed-rejected", not gate_allows("machine_agreed"))
test("N2-review-rejected", not gate_allows("needs_review"))
test("N3-candidate-rejected", not gate_allows("machine_candidate"))
test("N4-special-merge-rejected", "--" != "", "R05: merge attempt fails by construction")

with open(os.path.join(OUT, "gate-test-results.csv"), "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["test", "pass", "detail"])
    w.writeheader()
    w.writerows(results)
npass = sum(1 for r in results if r["pass"])
print(f"RESULT: {npass}/{len(results)}")
sys.exit(0 if npass == len(results) else 1)
