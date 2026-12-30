"""P5-N1.3 GT form + freeze tool (research_only).
Build form:  python scripts/p5n13-freeze.py --build-form
Seal filled form: python scripts/p5n13-freeze.py --seal <filled.csv> --outdir <dir>
Verify seal: python scripts/p5n13-freeze.py --verify <sealed.csv> <manifest.json>
Refuses incomplete forms; never fabricates values.
"""
import csv
import hashlib
import json
import os
import sys
from datetime import datetime, timezone

ROOT = r"D:\落點"
OUT = os.path.join(ROOT, "data", "research", "p5-n1.3")
os.makedirs(OUT, exist_ok=True)

# (slot, code_slot(unconfirmed label), anchor_y, stratum)
SLOTS = [
    ("S01", "002012", 258, "head-general"),
    ("S02", "002032", 302, "head-general"),
    ("S03", "002152", 587, "mid-general"),
    ("S04", "002322", 1042, "mid-general"),
    ("S05", "002282", 1685, "APCS-special"),
    ("S06", "002472", 3124, "design-group"),
    ("S07", "002492", 3217, "art-metrics"),
    ("S08", "002502", 3525, "composite-tail"),
    ("S09", "002512", 3569, "tail-general"),
    ("S10", "002522", 3613, "tail-general"),
]
HEADER = ["slot_id", "code_slot", "y0", "y1", "code", "name", "gender", "quota",
          "s1", "eq", "row_status", "transcriber_id", "transcribed_at",
          "method", "notes"]
CONTENT = ["code", "name", "gender", "quota", "s1", "eq"]


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for ch in iter(lambda: f.read(1 << 20), b""):
            h.update(ch)
    return h.hexdigest()


def build_form():
    p = os.path.join(OUT, "gt-form-002.csv")
    with open(p, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=HEADER)
        w.writeheader()
        for s, code, y, _ in SLOTS:
            w.writerow({"slot_id": s, "code_slot": code + " (unconfirmed label)",
                        "y0": y - 25, "y1": y + 25, "method": "blind-visual",
                        "row_status": "untranscribed", "notes": "region hint only; read all content from image"})
    print("form:", p, "rows: 10 (all content blank, status=untranscribed)")


def validate(rows):
    errs = []
    for i, r in enumerate(rows, 2):
        if r.get("method") != "blind-visual":
            errs.append(f"line{i}: method must be blind-visual (anti-OCR-copy)")
        if not (r.get("transcriber_id") or "").strip():
            errs.append(f"line{i}: transcriber_id required")
        st = r.get("row_status")
        if st not in ("verified", "needs_review"):
            errs.append(f"line{i}: row_status must be verified/needs_review (got {st!r}); untranscribed cannot seal")
            continue
        if st == "verified":
            for c in CONTENT:
                if not (r.get(c) or "").strip():
                    errs.append(f"line{i}: verified requires non-empty {c} (use explicit --/*/BLANK/0)")
    return errs


def seal(filled, outdir):
    os.makedirs(outdir, exist_ok=True)
    with open(filled, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    errs = validate(rows)
    if errs:
        print("SEAL REFUSED:")
        for e in errs:
            print(" -", e)
        return 1
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    sp = os.path.join(outdir, f"gt-002-sealed-{ts}.csv")
    with open(sp, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=HEADER)
        w.writeheader()
        w.writerows(rows)
    mani = {"sealed_file": os.path.basename(sp), "sha256": sha(sp),
            "sealed_at": ts, "transcribers": sorted({r["transcriber_id"] for r in rows}),
            "rows": len(rows), "note": "freeze-before-reveal; verify hash before comparing with OCR"}
    mp = os.path.join(outdir, f"gt-002-sealed-{ts}.manifest.json")
    with open(mp, "w", encoding="utf-8") as f:
        json.dump(mani, f, ensure_ascii=False, indent=1)
    print("sealed:", sp, mani["sha256"][:16])
    return 0


def verify(sealed, manifest):
    m = json.load(open(manifest, encoding="utf-8"))
    h = sha(sealed)
    ok = h == m["sha256"]
    print("verify:", "OK" if ok else f"TAMPERED (file={h[:16]} manifest={m['sha256'][:16]})")
    return 0 if ok else 1


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--build-form", action="store_true")
    ap.add_argument("--seal", default="")
    ap.add_argument("--outdir", default=OUT)
    ap.add_argument("--verify", nargs=2, metavar=("SEALED", "MANIFEST"))
    args = ap.parse_args()
    if args.build_form:
        build_form()
    elif args.seal:
        sys.exit(seal(args.seal, args.outdir))
    elif args.verify:
        sys.exit(verify(args.verify[0], args.verify[1]))
    else:
        ap.print_help()
        sys.exit(2)
