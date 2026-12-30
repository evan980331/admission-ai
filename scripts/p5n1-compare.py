"""P5-N1.1 comparison builder (research_only, read-only, no API calls).
Compares pipeline-A (img2table+PaddleOCR) vs Gemini on 008.
Truth ONLY from P5-H sample-008.csv (agent transcription, 12 depts) and
P5-L review-008.csv (4 adjudicated cells). 001 GT is a different school and
is NEVER used as 008 truth (isolation asserted in output).
Premise corrections applied (see evaluation.md):
 - 008062/008212 '2x misreads' were WinRT-strip/agent under-reads, NOT PaddleOCR errors.
 - 008362 'prefill 國英數B30' was a stale-console human recording error (P5-O erratum);
   PaddleOCR output was 國英自30 all along.
Writes data/research/p5-n1.1/comparison.json
"""
import csv
import json
import os
from datetime import datetime, timezone

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.1")
os.makedirs(OUT, exist_ok=True)


def loadj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


P5G = os.path.join(ROOT, "data", "research", "p5g")
gem = loadj(os.path.join(ROOT, "data", "research", "gemini-ocr", "114_008.gemini.json"))
grows = {r["code"]: r for r in gem["result"]["rows"]}

# paddle rows across a-008 tables + header-located s1/eq columns
paddle = {}
for t in range(4):
    j = loadj(os.path.join(P5G, "a-008", f"a-table{t}.json"))
    hdr = [r for r in j["data"] if not (isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit())]
    s1 = next((i for h in hdr for i, v in enumerate(h)
               if isinstance(v, str) and v.replace("\n", "").startswith("篩選順序一")), None)
    if s1 is None:  # e.g. table3: single header row; first 通過倍率 col as s1 proxy
        s1 = next((i for h in hdr for i, v in enumerate(h)
                   if isinstance(v, str) and v.startswith("通過倍率")), None)
    eq = len(j["columns"]) - 1
    for r in j["data"]:
        if isinstance(r[0], str) and len(r[0]) == 6 and r[0].isdigit():
            paddle[r[0]] = {"row": r, "s1": s1, "eq": eq, "table": t}


def s(v):
    return "" if v is None else str(v).replace("\n", "")


# GT: P5-H sample (uncertain flagged) overruled by P5-L review where present
gt = {}
with open(os.path.join(ROOT, "data", "research", "p5h", "sample-008.csv"), encoding="utf-8", newline="") as f:
    for r in csv.DictReader(f):
        gt[(r["sample"], r["field"])] = {"value": r["taskA_transcription"], "uncertain": "(?)" in r["taskA_transcription"],
                                         "src": "P5-H-sample"}
with open(os.path.join(ROOT, "data", "research", "p5l", "review-008.csv"), encoding="utf-8", newline="") as f:
    for r in csv.DictReader(f):
        gt[(r["code"], r["field"])] = {"value": r["reviewer_value"], "uncertain": False, "src": "P5-L-review"}

FIELD_MAP = {"code": 0, "gender": 1, "name": 2, "quota": 3}  # paddle col idx; s1/eq via header
GFIELD = {"code": "code", "gender": "gender", "name": "name", "quota": "quota",
          "s1_first": "screening_first", "eq_last": None, "dash_seen": None}


def verdict(engine_val, g):
    """engine_val already normalized-or-None. g None -> unverified."""
    if g is None or g["uncertain"]:
        return "unverified"
    if engine_val is None:
        return "verified_miss"
    return "verified_hit" if engine_val == g["value"].replace("(?)", "") else "verified_miss"


def name_dispute(p_name, g_name, has_gt):
    """Return dispute note when engines disagree without GT; else None."""
    if not has_gt and p_name is not None and g_name is not None and p_name != g_name:
        return f"paddle={p_name[:24]} vs gemini={g_name[:24]} (no GT -> disputed)"
    return None


depts = []
for code in sorted(set(list(paddle) + list(grows))):
    p = paddle.get(code)
    g = grows.get(code)
    # code-field correctness needs GT sample (12 depts have it)
    prow = p["row"] if p else None
    fields = {}
    for pf in ("code", "gender", "name", "quota", "s1_first"):
        pval = None
        if prow is not None:
            idx = FIELD_MAP[pf] if pf in FIELD_MAP else p["s1"]
            pval = s(prow[idx]) if prow[idx] is not None else None
        gval = None
        if g is not None and pf in GFIELD and GFIELD[pf]:
            gv = g[GFIELD[pf]]
            gval = s(gv) if gv is not None else None
        gtinfo = gt.get((code, pf))
        fields[pf] = {"paddle": pval, "gemini": gval,
                      "gt": gtinfo["value"] if gtinfo else None,
                      "gt_src": gtinfo["src"] if gtinfo else None,
                      "paddle_verdict": verdict(pval, gtinfo),
                      "gemini_verdict": verdict(gval, gtinfo)}
    # eq: paddle = eq-col value; gemini has no eq column -> proxy check
    if prow is not None:
        peq = s(prow[p["eq"]]) if prow[p["eq"]] is not None else None
    else:
        peq = None
    geq = None
    if g is not None:
        tail = [s(g.get("screening_last"))] + [s(v) for v in (g.get("other_fields") or {}).values()]
        geq = "CONTAINS-EQ?"  # resolved below against GT
    gteq = gt.get((code, "eq_last"))
    if gteq is None or gteq["uncertain"]:
        gem_eq_verdict = "unverified"
    else:
        want = gteq["value"]
        grow_texts = [s(g.get("screening_first")), s(g.get("screening_last"))] if g else []
        gem_eq_verdict = "verified_hit" if (g and want in grow_texts) else "verified_miss"
    fields["eq_last"] = {"paddle": peq, "gemini": (g.get("screening_last") if g else None),
                         "gemini_note": "screening_last is last-nonempty-screening, NOT the eq column; tail dashes/stars dropped",
                         "gt": gteq["value"] if gteq else None,
                         "gt_src": gteq["src"] if gteq else None,
                         "paddle_verdict": verdict(peq, gteq), "gemini_verdict": gem_eq_verdict}
    # dash_seen: GT '--' everywhere in sample; check presence in row
    gd = gt.get((code, "dash_seen"))
    p_has = prow is not None and "--" in [s(v) for v in prow if v is not None]
    g_has = g is not None and "--" in [s(g.get("screening_first")), s(g.get("screening_last"))]
    fields["dash_seen"] = {"paddle": "--present" if p_has else ("no-row" if prow is None else "--absent"),
                           "gemini": "--present" if g_has else ("no-row" if g is None else "--absent"),
                           "gt": gd["value"] if gd else None,
                           "gt_src": gd["src"] if gd else None,
                           "paddle_verdict": "verified_hit" if (gd and not gd["uncertain"] and p_has) else ("unverified" if not gd else "verified_miss"),
                           "gemini_verdict": "verified_hit" if (gd and not gd["uncertain"] and g_has) else ("unverified" if not gd else "verified_miss")}
    # name dispute flag: engines disagree with no GT
    disp = name_dispute(
        s(prow[2]) if prow is not None else None,
        s(g["name"]) if g is not None and g.get("name") is not None else None,
        (code, "name") in gt)
    depts.append({"code": code, "paddle_present": p is not None, "gemini_present": g is not None,
                  "table": p["table"] if p else None, "fields": fields, "name_dispute": disp})

out = {"research_only": True, "created_at": datetime.now(timezone.utc).isoformat(),
       "rule": "truth ONLY from P5-H sample (uncertain excluded) + P5-L 4 reviewed cells; "
               "001 GT never used for 008; agreement is never correctness; "
               "gemini eq has no column semantics (proxy rule documented per field)",
       "sources": {"image": "data/raw/official/114/apply-sieve/report/114_008.png",
                   "image_sha256": "a181de043229e86b5bfbc83fb443f9dabf6c9ec642141d290d6f05cad3e9a4d1",
                   "paddle": "data/research/p5g/a-008/a-table{0..3}.json (img2table2.0.0+PaddleOCR3.7.0-ch-defaults)",
                   "gemini": "data/research/gemini-ocr/114_008.gemini.json (gemini-3.1-flash-lite, 2026-10-11)",
                   "gt": ["data/research/p5h/sample-008.csv", "data/research/p5l/review-008.csv"],
                   "gt_isolation": "tests/fixtures/sieve/groundtruth-114-001.json is school 001; NOT used"},
       "departments": depts}
with open(os.path.join(OUT, "comparison.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print("depts:", len(depts))
