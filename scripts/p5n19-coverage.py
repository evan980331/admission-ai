"""P5-N1.9 coverage census (research_only, read-only on sources).
Recomputes report/school/field coverage from actual files.
Writes data/research/p5-n1.9/coverage.json
Denominators documented per metric; unknown universe explicitly unknown.
Review records counted include agent verification submits (disclosed).
"""
import csv
import json
import os

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.9")
os.makedirs(OUT, exist_ok=True)


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def codes_in_tables(school):
    out = {}
    d = os.path.join(ROOT, "data", "research", "p5g", f"a-{school}")
    for t in range(20):
        p = os.path.join(d, f"a-table{t}.json")
        if not os.path.exists(p):
            break
        for r in loadj(p)["data"]:
            if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
                out.setdefault(r[0], []).append((t, r))
    return out


manifest = loadj(os.path.join(ROOT, "data", "research", "acquisition", "reports.json"))
mrows = manifest["rows"]

# review records (agent verification submits included; disclosed)
recpath = os.path.join(ROOT, "data", "research", "review", "v1", "records.json")
records = loadj(recpath)["records"] if os.path.exists(recpath) else {}

# GT 001 codes (verifiable)
gt = loadj(os.path.join(ROOT, "tests", "fixtures", "sieve", "groundtruth-114-001.json"))
gt_codes = [r["code"] for r in gt["rows"] if r["code"] != "?"]

# P5-E regions (row-strip level only; cell-level coords = 0 everywhere)
regions = {}
for n in ("002", "008"):
    try:
        c = loadj(os.path.join(ROOT, "data", "research", "p5e", f"review-{n}.candidates.json"))
        for x in c["candidates"]:
            regions[x["department_code_candidate"]] = True
    except FileNotFoundError:
        pass

rep = {"research_only": True, "universe_total": "unknown (no collegeList; policy-blocked)",
       "reports": {}, "fields": {"cells_total": 0, "non_null": 0, "cell_coords_credible": 0,
                                 "row_strip_regions": len(regions), "by_status": {}}}
for n in ("001", "002", "008"):
    Schools = codes_in_tables(n)
    man_codes = sorted({r["code"] for r in mrows if r["school"] == n})
    rated = {"report": n, "manifest_codes": len(man_codes),
             "a_anchored_unique": len(Schools),
             "a_rows": sum(len(v) for v in Schools.values()),
             "reviewable_depts": len(Schools),
             "uncovered_manifest_codes": sorted(set(man_codes) - set(Schools))}
    if n == "001":
        rated["gt_codes"] = len(gt_codes)
        rated["gt_anchored"] = sum(1 for c in gt_codes if c in Schools)
    rep["reports"][n] = rated
    for code, lst in Schools.items():
        for t, r in lst:
            for v in r[1:]:
                rep["fields"]["cells_total"] += 1
                if v is not None:
                    rep["fields"]["non_null"] += 1
for k, v in records.items():
    st = v.get("status", "?")
    rep["fields"]["by_status"][st] = rep["fields"]["by_status"].get(st, 0) + 1
rep["fields"]["review_note"] = ("statuses include agent curl-verification submits "
                                "(008012:2 confirmed->corrected; 114-002:002502#1:0 confirmed); not human review")

with open(os.path.join(OUT, "coverage.json"), "w", encoding="utf-8") as f:
    json.dump(rep, f, ensure_ascii=False, indent=1)
print(json.dumps({k: v for k, v in rep["reports"].items()}, ensure_ascii=False)[:800])
print("fields:", json.dumps(rep["fields"], ensure_ascii=False)[:400])
