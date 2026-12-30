#!/usr/bin/env python3
"""Probe repo (origin/main via git show, read-only) for same-year 111-114
dept_code/dept_name inventory candidates. Prints structure + per-year
unique code counts + name-field non-empty counts for each candidate."""
import collections, csv, io, json, re, subprocess, sys
from pathlib import Path
REPO = Path.home() / "workspace" / "admission-ai"

def show(path):
    return subprocess.check_output(["git", "-C", str(REPO), "show", f"origin/main:{path}"], text=True)

def summarize(label, rows):
    """rows: list of dicts. Report year x (rows, unique 6-digit codes, named)."""
    print(f"\n== {label}: {len(rows)} rows")
    if rows:
        print("   keys:", sorted(rows[0].keys())[:25])
    by = collections.defaultdict(list)
    for r in rows:
        y = r.get("year") or r.get("academic_year") or r.get("academicYear") or r.get("admission_year") or "?"
        by[str(y)].append(r)
    code_keys = ["dept_code", "department_code", "code", "deptCode", "departmentCode", "identity_key", "identityKey"]
    name_keys = ["dept_name", "department_name", "name", "deptName", "departmentName"]
    for y in sorted(by):
        rs = by[y]
        codes, named = set(), 0
        for r in rs:
            for k in code_keys:
                v = r.get(k)
                if isinstance(v, str) and re.fullmatch(r"\d{6}", v.strip()):
                    codes.add(v.strip()); break
            if any(isinstance(r.get(k), str) and r[k].strip() for k in name_keys):
                named += 1
        print(f"   {y}: rows={len(rs)} unique6digit={len(codes)} named_rows={named}")

def rows_of(obj):
    if isinstance(obj, list):
        return [r for r in obj if isinstance(r, dict)]
    if isinstance(obj, dict):
        print("   top keys:", list(obj.keys())[:20])
        for k, v in obj.items():
            if isinstance(v, list) and v and isinstance(v[0], dict):
                print(f"   list[{k}] len={len(v)}")
                return v
            if isinstance(v, dict):
                print(f"   dict[{k}] keys={list(v.keys())[:10]}")
    return []

CANDIDATES = [
    "data/research/p85-dataset/historical_department_identity-2026-11-02T13-08-53-027Z.json",
    "data/research/p85-extracted-v4/historical_extracted-2026-11-02T13-07-24-696Z.json",
    "data/research/p80/cross-year-mapping-p80.json",
    "data/research/p10-official/nchu-111.json",
    "data/research/p10-official/nchu-114.json",
    "data/research/p12-vision/inventory.json",
    "data/research/p5r/history/111/arbitration.json",
    "data/research/p5r/history/111/gaps-vs-115.json",
    "data/research/p5r/quality-111-115.json",
    "data/research/p5r/source-inventory-v2.json",
]
for path in CANDIDATES:
    try:
        obj = json.loads(show(path))
    except Exception as e:
        print(f"\n== {path}: ERROR {e}"); continue
    print(f"\n### {path}")
    summarize(path.split("/")[-1], rows_of(obj))
    if isinstance(obj, dict):
        for k in ("source", "provenance", "generated_at", "generatedAt", "research_only", "tier", "note", "notes", "method"):
            if k in obj:
                print(f"   {k}: {str(obj[k])[:300]}")

# p610 candidate jsonl
path = "data/research/p610/candidate-dataset-2026-10-26T14-43-40-213Z.jsonl"
rows = [json.loads(l) for l in show(path).splitlines() if l.strip()]
print(f"\n### {path}")
summarize("p610 candidate jsonl", rows)

# p610 standardized: one sample per year (first hash dir in tree)
tree = subprocess.check_output(["git", "-C", str(REPO), "ls-tree", "-r", "--name-only", "origin/main",
                                "data/research/p610"], text=True).splitlines()
for y in (111, 112, 113, 114):
    std = [p for p in tree if f"/normalized-{y}/" in p and p.endswith("standardized.json")]
    tess = [p for p in tree if f"/tesseract-{y}/ocr/" in p]
    print(f"\n### p610 {y}: standardized files={len(std)} tesseract ocr files={len(tess)}")
    if std:
        obj = json.loads(show(std[0]))
        print("   sample", std[0])
        summarize("standardized sample", rows_of(obj))
        if isinstance(obj, dict):
            for k in ("source", "provenance", "school_code", "year", "academic_year"):
                if k in obj: print(f"   {k}: {str(obj[k])[:200]}")

for path in ("data/research/acquisition/inventory.md",
             "data/research/p5r/admission-results-inventory.md",
             "data/research/p0l/application-history-inventory.md"):
    print(f"\n### {path}\n", show(path)[:2000])
