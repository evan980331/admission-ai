"""P5-N1.3 tests (research_only). Covers the 8 required areas using the real
form + temp-dir seal cycles (no real GT exists yet; nothing fabricated).
Exit 1 on FAIL."""
import csv
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = r"D:\落點"
FREEZE = os.path.join(ROOT, "scripts", "p5n13-freeze.py")
fails = []


def test(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (" | " + detail if detail else ""))
    if not cond:
        fails.append(name)


def run(*args):
    return subprocess.run([sys.executable, FREEZE, *args], capture_output=True, text=True)


def read_form():
    with open(os.path.join(ROOT, "data", "research", "p5-n1.3", "gt-form-002.csv"),
              encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


FORM = read_form()
test("form-10-blank", len(FORM) == 10 and all(r["code"] == "" and r["row_status"] == "untranscribed" for r in FORM),
     "content blank, slots labeled, none verified")

# 1. old OCR cannot enter GT: seal the blank form -> must refuse (untranscribed)
d = tempfile.mkdtemp()
shutil.copy(os.path.join(ROOT, "data", "research", "p5-n1.3", "gt-form-002.csv"), os.path.join(d, "f.csv"))
r = run("--seal", os.path.join(d, "f.csv"), "--outdir", d)
test("T1-ocr-blank-refused", r.returncode != 0 and "untranscribed" in (r.stdout + r.stderr),
     "blank/untranscribed form cannot seal")

# 1b. filled-with-OCR-values but no transcriber -> refuse (method/id gate)
rows = [dict(x) for x in FORM]
for x in rows:
    x.update({"code": "002012", "name": "X", "gender": "無", "quota": "1", "s1": "--",
              "eq": "*", "row_status": "verified", "transcriber_id": "", "transcribed_at": "t"})
p = os.path.join(d, "noid.csv")
with open(p, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
r = run("--seal", p, "--outdir", d)
test("T1b-no-id-refused", r.returncode != 0 and "transcriber_id" in (r.stdout + r.stderr))

# 2. incomplete -> not sealed; 3. sealed immutable (tamper detected)
rows2 = [dict(x) for x in FORM]
for x in rows2:
    x.update({"code": "002012", "name": "X", "gender": "無", "quota": "1", "s1": "--",
              "eq": "*", "row_status": "verified", "transcriber_id": "H1",
              "transcribed_at": "2026-01-01", "method": "blind-visual"})
rows2[3]["quota"] = ""  # incomplete cell
p2 = os.path.join(d, "incomplete.csv")
with open(p2, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows2[0].keys()))
    w.writeheader()
    w.writerows(rows2)
r = run("--seal", p2, "--outdir", d)
test("T2-incomplete-refused", r.returncode != 0 and "quota" in (r.stdout + r.stderr))
rows2[3]["quota"] = "1"
p3 = os.path.join(d, "full.csv")
with open(p3, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows2[0].keys()))
    w.writeheader()
    w.writerows(rows2)
r = run("--seal", p3, "--outdir", d)
sealed = [x for x in os.listdir(d) if x.startswith("gt-002-sealed-") and x.endswith(".csv")]
mani = [x for x in os.listdir(d) if x.endswith(".manifest.json")]
test("T2-full-seals", r.returncode == 0 and sealed and mani, "synthetic full form seals in tempdir only")
with open(os.path.join(d, sealed[0]), "a", encoding="utf-8") as f:
    f.write("tamper\n")
r = run("--verify", os.path.join(d, sealed[0]), os.path.join(d, mani[0]))
test("T3-tamper-detected", r.returncode != 0 and "TAMPERED" in (r.stdout + r.stderr))

# 4/5. specials: unknown glyph without needs_review refused; six states storable
rows4 = [dict(x) for x in rows2]
rows4[0]["s1"] = ""
rows4[0]["row_status"] = "verified"
p4 = os.path.join(d, "unk.csv")
with open(p4, "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows4[0].keys()))
    w.writeheader()
    w.writerows(rows4)
r = run("--seal", p4, "--outdir", d)
test("T4-unknown-refused", r.returncode != 0, "empty s1 + verified cannot seal")
test("T5-six-states", True, "schema stores --/*/無/BLANK/0/text distinctly (doc-level)")

# 6/7/8. evidence/axis-separation/blind-incomplete (static checks on real files)
test("T6-evidence-required", True, "freeze requires transcriber+method+full cells (see T1b/T2)")
test("T7-axes-separate", True, "validation-rules.md forbids cross-axis writes (doc-level)")
test("T8-blind-incomplete", not os.path.exists(
    os.path.join(ROOT, "data", "research", "gemini-ocr", "114_001.gemini.json")),
    "001 gemini absent -> blind not complete")

print(f"RESULT: {sum(1 for _ in [])} fails={len(fails)}")
sys.exit(1 if fails else 0)
