"""P5-J synthetic unit tests (research_only, clearly labeled).
All old/new records here are FABRICATED (codes 999xxx); nothing comes from
real 114/115 sources. Validates diff classification, special-value separation,
and provenance. Exit 1 on failure.
"""
import importlib.util
import json

spec = importlib.util.spec_from_file_location("p5jdiff", r"D:\落點\scripts\p5j-diff.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

fails = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def rec(**kw):
    base = {"year": "114", "school": "測試大學", "code": "999001", "name": "測試學系",
            "quota": "10", "gender": "無", "check": ["均標"], "mult": ["3"], "notes": None}
    base.update(kw)
    return base


O, N = "old.htm", "new.htm"
# 1. unchanged
rows = M.diff_records(rec(), {**rec(), "year": "115"}, O, N)
check("unchanged", all(r["class"] == "unchanged" for r in rows), f"{len(rows)} rows")

# 2. changed (quota 10 -> 12; check drift like the 001032 pattern, synthetic)
rows = M.diff_records(rec(), {**rec(), "year": "115", "quota": "12",
                              "check": ["前標", "均標"]}, O, N)
by = {r["field"]: r["class"] for r in rows}
check("changed-quota", by["quota"] == "changed")
check("changed-check", by["check"] == "changed")
check("unchanged-name", by["name"] == "unchanged")

# 3. added / removed
rows = M.diff_records({**rec(), "notes": None}, {**rec(), "year": "115", "notes": "新增備註"}, O, N)
by = {r["field"]: r["class"] for r in rows}
check("added-notes", by["notes"] == "added")
rows = M.diff_records(rec(), {**rec(), "year": "115", "gender": None}, O, N)
by = {r["field"]: r["class"] for r in rows}
check("removed-gender", by["gender"] == "removed")

# 4. source_missing (both directions)
rows = M.diff_records(None, rec(), "114:absent", N)
check("missing-old", rows and all(r["class"] == "source_missing" for r in rows))
check("missing-old-provenance", all(r["old_src"] == "114:absent" and r["new_src"] == N for r in rows))
rows = M.diff_records(rec(), None, O, "115:absent")
check("missing-new", rows and all(r["class"] == "source_missing" for r in rows))

# 5. identity_unresolved (rename / regroup / code reuse)
rows = M.diff_records(rec(), {**rec(), "year": "115", "name": "改名後學系"}, O, N)
check("identity-rename", len(rows) == 1 and rows[0]["class"] == "identity_unresolved", json.dumps(rows, ensure_ascii=False)[:120])
rows = M.diff_records(rec(), {**rec(), "year": "115", "code": "999002"}, O, N)
check("identity-code", len(rows) == 1 and rows[0]["class"] == "identity_unresolved")

# 6. special values never merged
for a, b in [("--", "*"), ("", "--"), ("無", ""), ("0", "--"), (None, "--"), ("*", "0")]:
    rows = M.diff_records({**rec(), "quota": a}, {**rec(), "year": "115", "quota": b}, O, N)
    q = next(r for r in rows if r["field"] == "quota")
    expect = "unchanged" if a == b else ("added" if a is None else ("removed" if b is None else "changed"))
    if q["class"] != expect:
        check(f"special-{a!r}-{b!r}", False, f"got {q['class']} want {expect}")
check("special-matrix", True, "6 pairs incl. None/--/''/無/0/*")
# null vs '0' vs '' stay three states
rows = M.diff_records({**rec(), "quota": None}, {**rec(), "year": "115", "quota": "0"}, O, N)
check("null-vs-zero", next(r for r in rows if r["field"] == "quota")["class"] == "added")

# 7. every row carries provenance
rows = M.diff_records(rec(), {**rec(), "year": "115", "quota": "99"}, O, N)
check("provenance", all(r["old_src"] == O and r["new_src"] == N for r in rows))

print("RESULT:", "FAIL" if fails else "ALL PASS", fails if fails else "")
raise SystemExit(1 if fails else 0)
