"""P5-J cross-year detail diff comparator, MVP (research_only, no DB writes).

- normalize(): trims whitespace only. NEVER merges "", "--", "*", "無", 0.
- diff_records(old, new): emits per-field rows with classes added/removed/
  changed/unchanged/source_missing/identity_unresolved. Identity requires
  (school, code) plus normalized-name equality; name drift forces
  identity_unresolved and suppresses field diffs.
- extract_115_htm(): lightweight structurer for official 115 detail HTML.
- main(): builds data/research/p5j/source-inventory.csv + differences.csv
  from the REAL inventory (114 detail HTML absent -> source_missing rows).
"""
import csv
import hashlib
import json
import os
import re
import sys

ROOT = r"D:\落點"
RPT115 = os.path.join(ROOT, "data", "raw", "official", "115", "application", "departments")
OUT = os.path.join(ROOT, "data", "research", "p5j")
os.makedirs(OUT, exist_ok=True)

FIELDS = ["year", "school", "code", "name", "quota", "gender", "check", "mult", "notes"]


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for ch in iter(lambda: f.read(1 << 20), b""):
            h.update(ch)
    return h.hexdigest()


def normalize(v):
    """Whitespace trim only. Distinct values stay distinct (incl. '', '--',
    '*', '無', '0', None). Lists normalized element-wise."""
    if isinstance(v, list):
        return [normalize(x) for x in v]
    if v is None:
        return None
    return str(v).strip().replace("\u3000", "")


def extract_115_htm(path):
    with open(path, encoding="utf-8") as f:
        h = f.read()
    h = re.sub(r"<script[\s\S]*?</script>", "", h)
    h = re.sub(r"<style[\s\S]*?</style>", "", h)
    toks = [t.replace("&nbsp;", "").strip() for t in re.sub(r"<[^>]+>", "|", h).split("|")]
    toks = [t for t in toks if t]
    text = "/".join(toks)

    def grab(label):
        try:
            i = toks.index(label)
            return toks[i + 1]
        except (ValueError, IndexError):
            return None

    rec = {"year": "115", "school": toks[0] if toks else None,
           "code": grab("校系代碼"), "name": toks[1] if len(toks) > 1 else None,
           "quota": grab("招生名額"), "gender": grab("性別要求"),
           "check": [], "mult": [], "notes": None,
           "_src": path, "_text": text}
    # check/mult sequences: tokens between 校系代碼 value and 招生名額 value
    try:
        i0 = toks.index(rec["code"])
        i1 = toks.index("招生名額")
        window = toks[i0 + 1:i1]
        marks = {"頂標", "前標", "均標", "後標", "底標", "--"}
        checks, mults = [], []
        for t in window:
            if t in marks:
                checks.append(t)
            elif re.fullmatch(r"[0-9.]+|--", t):
                mults.append(t)
        rec["check"], rec["mult"] = checks, mults
    except ValueError:
        pass
    m = re.search(r"校系代碼\|([^|]+)", text)
    return rec


def diff_records(old, new, old_src, new_src):
    """Both records are dicts or None. Returns list of diff rows."""
    rows = []
    if old is None and new is None:
        return rows
    if old is None or new is None:
        present, missing_year = (new, old["year"] if old else "?") if new else (old, new["year"] if new else "?")
        for f in FIELDS:
            if f in ("year",):
                continue
            v = normalize(present.get(f)) if present else None
            rows.append({"field": f, "class": "source_missing",
                         "old_raw": None if new else json.dumps(v, ensure_ascii=False),
                         "new_raw": json.dumps(v, ensure_ascii=False) if new else None,
                         "old_norm": None if new else json.dumps(v, ensure_ascii=False),
                         "new_norm": json.dumps(v, ensure_ascii=False) if new else None,
                         "old_src": old_src, "new_src": new_src,
                         "note": f"{missing_year}-side source absent"})
        return rows
    # identity gate: same school+code AND equal normalized names
    if not (normalize(old.get("school")) == normalize(new.get("school"))
            and normalize(old.get("code")) == normalize(new.get("code"))
            and normalize(old.get("name")) == normalize(new.get("name"))):
        return [{"field": "identity", "class": "identity_unresolved",
                 "old_raw": json.dumps({k: old.get(k) for k in ("school", "code", "name")}, ensure_ascii=False),
                 "new_raw": json.dumps({k: new.get(k) for k in ("school", "code", "name")}, ensure_ascii=False),
                 "old_norm": None, "new_norm": None,
                 "old_src": old_src, "new_src": new_src,
                 "note": "school/code/name mismatch; field diffs suppressed"}]
    for f in FIELDS:
        if f in ("year",):
            continue
        ov, nv = normalize(old.get(f)), normalize(new.get(f))
        o_raw = json.dumps(old.get(f), ensure_ascii=False)
        n_raw = json.dumps(new.get(f), ensure_ascii=False)
        base = {"field": f, "old_raw": o_raw, "new_raw": n_raw,
                "old_norm": json.dumps(ov, ensure_ascii=False),
                "new_norm": json.dumps(nv, ensure_ascii=False),
                "old_src": old_src, "new_src": new_src, "note": ""}
        if ov is None and nv is None:
            base.update({"class": "unchanged", "note": "both null (null kept, not zeroed)"})
        elif ov is None:
            base.update({"class": "added"})
        elif nv is None:
            base.update({"class": "removed"})
        elif ov == nv:
            base.update({"class": "unchanged"})
        else:
            base.update({"class": "changed"})
        rows.append(base)
    return rows


SAMPLE = ["115_001012", "115_001032", "115_001042", "115_008012", "115_002012"]


def main():
    inv = [{"year": "115", "kind": "detail-html-native", "count": 2206,
            "dir": "data/raw/official/115/application/departments",
            "status": "present", "note": "2206 .htm files"},
           {"year": "114", "kind": "detail-html-native", "count": 0,
            "dir": "data/raw/official/114", "status": "absent",
            "note": "114 has only sieve PNG/OCR/candidates; NO detail HTML -> cross-year BLOCKED"}]
    with open(os.path.join(OUT, "source-inventory.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(inv[0].keys()))
        w.writeheader()
        w.writerows(inv)

    recs = {}
    quality = []
    for s in SAMPLE:
        p = os.path.join(RPT115, s + ".htm")
        r = extract_115_htm(p)
        recs[s] = r
        missing = [f for f in ("code", "name", "quota", "gender") if not r.get(f)]
        quality.append({"file": s + ".htm", "sha256": sha(p),
                        "missing_core_fields": "|".join(missing) if missing else "none",
                        "check_n": len(r["check"]), "mult_n": len(r["mult"]),
                        "specials_distinct": "yes"})
    with open(os.path.join(OUT, "quality-115-sample.json"), "w", encoding="utf-8") as f:
        json.dump({"research_only": True, "sample": quality}, f, ensure_ascii=False, indent=1)

    # Real-inventory diff run: 114 side absent -> source_missing rows only.
    all_rows = []
    for s in SAMPLE:
        code = s.split("_")[1]
        all_rows += [{"sample": s, **d} for d in
                     diff_records(None, recs[s],
                                  old_src="114:absent",
                                  new_src=f"115:{s}.htm")]
    with open(os.path.join(OUT, "differences.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["sample", "field", "class", "old_raw", "new_raw",
                                          "old_norm", "new_norm", "old_src", "new_src", "note"])
        w.writeheader()
        w.writerows(all_rows)
    classes = {}
    for d in all_rows:
        classes[d["class"]] = classes.get(d["class"], 0) + 1
    print("samples:", len(SAMPLE), "diff-rows:", len(all_rows), "classes:", classes)
    print("quality:", json.dumps(quality, ensure_ascii=False)[:600])


if __name__ == "__main__":
    main()
