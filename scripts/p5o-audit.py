"""P5-O OCR audit engine (research_only; read-only on sources, no DB writes).

Rules:
 R01 tail連続null + prior value -> tail_null_review_required (review only, never fill)
 R02 '-–' -> suspicious_dash_glyph (never rewrite)
 R03 null/''/--/*/無/0 stay distinct states
 R04 uncovered/insufficient-evidence -> coverage_unverified (never judged as drop)
 R05 known P5-M cases (37 drops + 7 misreads) must be flagged/traced via registry
 R06 output = candidates + reasons only; no auto-fill, no source_verified upgrades
 R07 human reviews preserved alongside raw + sha + reason
 R08 unknown stays unknown

Runner audits real pipeline-A tables (a-001/002/008) + uncovered rows
(001 GT top-5, 002 candidates-missing) -> data/research/p5o/audit-results.csv
"""
import csv
import json
import os

ROOT = r"D:\落點"
RPT = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report")
P5G = os.path.join(ROOT, "data", "research", "p5g")
P5M = os.path.join(ROOT, "data", "research", "p5m")
P5L = os.path.join(ROOT, "data", "research", "p5l")
OUT = os.path.join(ROOT, "data", "research", "p5o")
os.makedirs(OUT, exist_ok=True)

IMG = {"001": ("data/raw/official/114/apply-sieve/report/114_001.png",
               "35dcc4d818f0cfb32e677806aaf6a30175ea92903348612f46e0edc20e99b5f4"),
       "002": ("data/raw/official/114/apply-sieve/report/114_002.png",
               "f4180e684e7413e1d42a192a909e51621f72fc63c5330168e79251d3981c952b"),
       "008": ("data/raw/official/114/apply-sieve/report/114_008.png",
               "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1")}
GLYPH_WATCH = {"-–": "suspicious_dash_glyph"}


def classify(v):
    if v is None:
        return "null-missing"
    if v == "":
        return "empty-string"
    if v == "--":
        return "dash"
    if v == "*":
        return "star"
    if v == "無":
        return "wu"
    if v == "0":
        return "zero"
    return "text"


def audit_row(year, school, code, values, img, sha, humans, covered):
    """values: list of raw cell values (None allowed). humans: {(code,field):(val,reason,region)}.
    Returns list of finding dicts. Never mutates inputs; never fills values."""
    out = []
    # trailing-null run (R01)
    n = 0
    for v in reversed(values):
        if v is None:
            n += 1
        else:
            break
    has_prior = any(v is not None for v in values[:len(values) - n]) if n else False
    for i, v in enumerate(values):
        field = f"col{i}"
        flags = []
        state = classify(v)
        if v in GLYPH_WATCH:
            flags.append(GLYPH_WATCH[v])  # R02, value untouched
        if n and i >= len(values) - n and has_prior and v is None:
            flags.append("tail_null_review_required")  # R01
        if not covered:
            flags.append("coverage_unverified")  # R04
        h = humans.get((code, field))
        out.append({"year": year, "school": school, "code": code, "field": field,
                    "raw": v, "state": state, "rules": "|".join(flags) if flags else "none",
                    "image": img, "sha": sha,
                    "region": h[2] if h else "", "human_value": h[0] if h else "",
                    "human_reason": h[1] if h else "",
                    "coverage": "covered" if covered else "uncovered-or-unknown"})
    return out


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def main():
    # human registry from P5-L (code,field-text) -- method+region recorded in review file
    # col mapping derived from A-table headers (documented): 008 t1 s1=col18;
    # 008 t3 eq=col28
    HUMCOL = {("008062", "s1_first"): 18, ("008212", "s1_first"): 18,
              ("008362", "s1_first"): 18, ("008422", "eq_last"): 28}
    humans = {}
    with open(os.path.join(P5L, "review-008.csv"), encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            humans[(r["code"], HUMCOL[(r["code"], r["field"])])] = (
                r["reviewer_value"], r["method_note"], r["region"])
    # P5-M region evidence for known cells
    regions = {}
    with open(os.path.join(P5M, "tail-field-audit.csv"), encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            regions.setdefault(r["code"], r["region_evidence"])

    findings = []
    # real A tables
    for school, nt in (("001", 2), ("002", 2), ("008", 4)):
        img, sha = IMG[school]
        for t in range(nt):
            j = loadj(os.path.join(P5G, f"a-{school}", f"a-table{t}.json"))
            for r in j["data"]:
                if not (isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit()):
                    continue
                code = r[0]
                hmap = {}
                for (hc, col), (hv, hr, rg) in humans.items():
                    if hc == code:
                        hmap[(hc, f"col{col}")] = (hv, hr, rg)
                # attach region evidence from P5-M where known
                rows = audit_row("114", school, code, r, img, sha, hmap, covered=True)
                if code in regions and regions[code]:
                    for x in rows:
                        if not x["region"] and ("tail" in x["rules"] or "suspicious" in x["rules"]):
                            x["region"] = regions[code]
                findings.extend(rows)
    # uncovered rows: 001 GT top-5 (codes known from GT, no output)
    gt = loadj(os.path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"))
    found001 = set()
    for t in range(2):
        for r in loadj(os.path.join(P5G, "a-001", f"a-table{t}.json"))["data"]:
            if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
                found001.add(r[0])
    for g in gt["rows"]:
        if g["code"] != "?" and g["code"] not in found001:
            findings.append({"year": "114", "school": "001", "code": g["code"], "field": "row",
                             "raw": None, "state": "null-missing", "rules": "coverage_unverified",
                             "image": IMG["001"][0], "sha": IMG["001"][1], "region": "",
                             "human_value": "", "human_reason": "",
                             "coverage": "uncovered-or-unknown"})
    # uncovered rows: 002 candidates missing from A-defaults
    cand = loadj(os.path.join(RPT, "114_002.candidates.json"))
    found002 = set()
    for t in range(2):
        for r in loadj(os.path.join(P5G, "a-002", f"a-table{t}.json"))["data"]:
            if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
                found002.add(r[0])
    for c in cand["rows"]:
        if c["department_code"] not in found002:
            findings.append({"year": "114", "school": "002", "code": c["department_code"], "field": "row",
                             "raw": None, "state": "null-missing", "rules": "coverage_unverified",
                             "image": IMG["002"][0], "sha": IMG["002"][1], "region": "",
                             "human_value": "", "human_reason": "",
                             "coverage": "uncovered-or-unknown"})
    with open(os.path.join(OUT, "audit-results.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["year", "school", "code", "field", "raw", "state", "rules",
                                          "image", "sha", "region", "human_value", "human_reason", "coverage"])
        w.writeheader()
        for x in findings:
            w.writerow({**x, "raw": "" if x["raw"] is None else str(x["raw"])})
    print("findings:", len(findings))


if __name__ == "__main__":
    main()
