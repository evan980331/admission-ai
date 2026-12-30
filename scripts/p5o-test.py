"""P5-O rule tests (research_only). Reads audit-results.csv (real run) + unit
checks on engine functions. Labeled-synthetic only for negative controls.
Exit 1 on FAIL. Writes data/research/p5o/rule-test-results.csv.
"""
import csv
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("p5oaudit", r"D:\落點\scripts\p5o-audit.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

P5O = r"D:\落點\data\research\p5o"
results = []


def test(name, cond, detail=""):
    results.append({"test": name, "pass": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))


with open(P5O + r"\audit-results.csv", encoding="utf-8", newline="") as f:
    F = list(csv.DictReader(f))


def cell(school, code, field):
    return next(x for x in F if x["school"] == school and x["code"] == code and x["field"] == field)


# R01+ real drops flagged; R01- negatives
for code, idxs, t in (("008422", range(20, 29), "008"), ("008382", range(20, 25), "008"),
                      ("001462", range(17, 23), "001"), ("002502", range(19, 29), "002"),
                      ("002492", range(22, 29), "002")):
    ok = all("tail_null_review_required" in cell(t, code, f"col{i}")["rules"] for i in idxs)
    test(f"R01+-{code}", ok, f"{len(list(idxs))} tail cells flagged")
r = M.audit_row("114", "008", "SYN000", [None, None, None], "img", "sha", {}, True)
test("R01--all-null", all("tail_null" not in x["rules"] for x in r), "labeled-synthetic: no prior value")
r = M.audit_row("114", "008", "SYN001", ["008012", "無", "*"], "img", "sha", {}, True)
test("R01--ends-valued", "tail_null" not in r[-1]["rules"], "labeled-synthetic")

# R02+ / R02-
for code, idxs in (("008392", range(20, 25)), ("002492", (21,))):
    rows = [cell("008" if code == "008392" else "002", code, f"col{i}") for i in idxs]
    test(f"R02+-{code}", all("suspicious_dash_glyph" in x["rules"] and x["raw"] == "-–" for x in rows),
         f"{len(rows)} cells flagged, value kept '-–'")
r = M.audit_row("114", "008", "SYN002", ["--"], "img", "sha", {}, True)
test("R02---dash-clean", r[0]["rules"] == "none" and r[0]["raw"] == "--", "labeled-synthetic")

# R03 six states
states = {M.classify(v) for v in (None, "", "--", "*", "無", "0", "x")}
test("R03-six-distinct", states == {"null-missing", "empty-string", "dash", "star", "wu", "zero", "text"})

# R04+ uncovered rows; R04- covered rows
unc = [x for x in F if x["field"] == "row"]
test("R04+-uncovered", unc and all(x["rules"] == "coverage_unverified" for x in unc), f"n={len(unc)}")
test("R04+-not-drop", all("tail_null" not in x["rules"] for x in unc))
cov = cell("008", "008012", "col0")
test("R04--covered-clean", "coverage_unverified" not in cov["rules"])

# R05 registry: 37 drops + 7 misreads traced
drop_n = sum(1 for code, idxs, t in
             (("008422", range(20, 29), "008"), ("008382", range(20, 25), "008"),
              ("001462", range(17, 23), "001"), ("002502", range(19, 29), "002"),
              ("002492", range(22, 29), "002"))
             for i in idxs if "tail_null_review_required" in cell(t, code, f"col{i}")["rules"])
test("R05-37-drops", drop_n == 37, f"flagged={drop_n}")
mis = sum(1 for code, idxs, t in (("008392", range(20, 25), "008"), ("002492", (21,), "002"))
          for i in idxs if "suspicious_dash_glyph" in cell(t, code, f"col{i}")["rules"])
mis362 = cell("008", "008362", "col18")
test("R05-7-misreads", mis == 6 and mis362["human_value"] == "國英自30",
     f"glyph={mis} + 008362 traced via registry")

# R06 no auto-fill / no upgrades
test("R06-no-fill", all(x["human_value"] == "" or x["code"] in ("008062", "008212", "008362", "008422") for x in F))
test("R06-no-status-field", all("source_verified" not in x["rules"] for x in F))

# R07 human preserved with raw+sha+reason (008362: raw==human here; the
# P5-L "prefill 國英數B30" record was a stale-console error, see erratum)
test("R07-008362", mis362["raw"] == "國英自30" and mis362["human_value"] == "國英自30"
     and len(mis362["sha"]) == 64 and mis362["human_reason"] != "" and mis362["region"] != "")

# R08 unknown preserved
mid = [x for x in F if x["school"] == "002" and x["code"] == "002492" and x["raw"] == "" and x["rules"] == "none"]
test("R08-unknown-kept", len(mid) >= 2 and all(x["human_value"] == "" and x["region"] == "" for x in mid),
     "mid-row nulls unfilled, no invented region")
q402 = cell("001", "001402", "col3")
test("R08-no-correctness-claim", q402["rules"] == "none" and q402["human_value"] == "",
     "001402 quota untouched by engine")

with open(P5O + r"\rule-test-results.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["test", "pass", "detail"])
    w.writeheader()
    w.writerows(results)
n = sum(1 for r in results if r["pass"])
print(f"RESULT: {n}/{len(results)}")
sys.exit(0 if n == len(results) else 1)
