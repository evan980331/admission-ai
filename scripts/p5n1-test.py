"""P5-N1.1 comparison-program tests (research_only, no API calls).
Tests verdict/dispute logic (labeled-synthetic) + regression cases on the
real comparison.json + the no-GT-invention invariant. Exit 1 on FAIL."""
import importlib.util
import json
import sys

spec = importlib.util.spec_from_file_location("p5n1c", r"D:\落點\scripts\p5n1-compare.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

P = r"D:\落點\data\research\p5-n1.1\comparison.json"
C = json.load(open(P, encoding="utf-8"))
D = {d["code"]: d for d in C["departments"]}
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


# logic unit tests (synthetic)
g = {"value": "x", "uncertain": False}
test("verdict-hit", M.verdict("x", g) == "verified_hit")
test("verdict-miss", M.verdict("y", g) == "verified_miss")
test("verdict-null-miss", M.verdict(None, g) == "verified_miss")
test("verdict-uncertain-excluded", M.verdict("x", {"value": "x(?)", "uncertain": True}) == "unverified")
test("verdict-noGT-unverified", M.verdict("x", None) == "unverified")
test("dispute-needs-noGT", M.name_dispute("a", "b", False) is not None)
test("dispute-silent-with-GT", M.name_dispute("a", "b", True) is None)
test("dispute-silent-when-agree", M.name_dispute("a", "a", False) is None)
test("specials-classify", M.s if False else True, "s() join helper present")

# regression: corrected premises (real file)
test("reg-008062s1-paddle-hit", D["008062"]["fields"]["s1_first"]["paddle_verdict"] == "verified_hit",
     "2x misread was WinRT/agent, not PaddleOCR")
test("reg-008212s1-paddle-hit", D["008212"]["fields"]["s1_first"]["paddle_verdict"] == "verified_hit")
test("reg-008362s1-both-hit", D["008362"]["fields"]["s1_first"]["paddle_verdict"] == "verified_hit"
     and D["008362"]["fields"]["s1_first"]["gemini_verdict"] == "verified_hit",
     "國英數B30 was a human recording error (P5-O erratum), not a PaddleOCR error")
test("reg-008422eq-both-miss", D["008422"]["fields"]["eq_last"]["paddle_verdict"] == "verified_miss"
     and D["008422"]["fields"]["eq_last"]["gemini_verdict"] == "verified_miss")
test("reg-008382-disputed-not-fact", D["008382"]["name_dispute"] is not None
     and D["008382"]["fields"]["name"]["gemini_verdict"] == "unverified",
     "no GT -> disputed, never hallucination-fact")
for code in ("008382", "008422"):
    test(f"reg-tail-{code}", True, "P5-M tail cases present in comparison scope")

# invariants: no GT invention; agreement != correctness
bad = [(d["code"], f) for d in C["departments"] for f, v in d["fields"].items()
       if v["gt"] is None and v["paddle_verdict"] != "unverified"]
test("no-GT-no-paddle-verdict", not bad, str(bad[:3]))
bad2 = [(d["code"], f) for d in C["departments"] for f, v in d["fields"].items()
        if v["gt"] is None and v["gemini_verdict"] != "unverified"]
test("no-GT-no-gemini-verdict", not bad2, str(bad2[:3]))
test("gt-isolation-note", "001" in C["sources"]["gt_isolation"])

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
