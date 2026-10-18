#!/usr/bin/env python3
"""P1 — parse CEEC 各科成績標準一覽表 (.xls) into a traceable staging dataset.

Read-only over data/raw/official/ceec/<year>/score_standards_<year>.xls.
Writes data/processed/ceec/score-standards-<year>.json.

Design rules (project-wide, non-negotiable):
  * Never fabricate a value. '--', blank and non-numeric become null with an
    explicit missing_reason.
  * Keep 0 distinguishable from null.
  * Every record carries full provenance (source_url, sha256, retrieved_at,
    parser_version, raw_text of the original cell).
  * No DB access, no network access, no SQL.

Usage:
  python scripts/p1-parse-ceec-standards.py
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone

import xlrd  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARSER_VERSION = "p1-ceec-standards-v1.0.0"

# CEEC prints the five levels as 頂標/前標/均標/後標/底標.
LEVEL_KEYS = {
    "頂標": "top",
    "前標": "high",
    "均標": "average",
    "後標": "low",
    "底標": "bottom",
}

# CEEC sheet headers use 數學 (111-113) or 數學甲/數學乙 in some years.
SUBJECT_KEYS = {
    "國文": "chinese",
    "英文": "english",
    "數學": "math",
    "數學甲": "math_a",
    "數學A": "math_a",
    "數學乙": "math_b",
    "數學B": "math_b",
    "社會": "social",
    "自然": "science",
    "國|社會": "social_chinese",
    "社會|國": "social_chinese",
    "國|自然": "science_chinese",
    "自然|國": "science_chinese",
}


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def clean(value) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def parse_cell(raw):
    """Return (value, missing_reason). Never returns ('0', None) for '--'."""
    text = clean(raw)
    if text in ("", "--", "---", "----", "-----", "－", "-"):
        return None, "not_published_or_not_applicable"
    try:
        return float(text), None
    except ValueError:
        return None, "unparsable"


def read_meta(year: int, path: str) -> dict:
    meta_path = path + ".meta.json"
    if not os.path.exists(meta_path):
        raise SystemExit(f"missing provenance sidecar: {meta_path}")
    with open(meta_path, encoding="utf-8") as fh:
        meta = json.load(fh)
    if meta.get("source_type") != "official":
        raise SystemExit(f"refusing non-official source_type: {meta.get('source_type')}")
    return meta


def parse_file(year: int) -> dict:
    path = os.path.join(ROOT, "data", "raw", "official", "ceec", str(year),
                        f"score_standards_{year}.xls")
    if not os.path.exists(path):
        raise SystemExit(f"missing raw file: {path}")
    meta = read_meta(year, path)
    digest = sha256_of(path)
    if digest != meta.get("sha256"):
        raise SystemExit(
            f"SHA-256 mismatch for {path}: file={digest} meta={meta.get('sha256')}")

    book = xlrd.open_workbook(path)
    sheet = book.sheet_by_index(0)
    rows = [[sheet.cell_value(r, c) for c in range(sheet.ncols)]
            for r in range(sheet.nrows)]

    title = clean(rows[0][0]) if rows else ""

    # Header row holds subject names; each subject spans TWO columns:
    # (級分, 百分比). Label columns start at index 2.
    header = rows[1] if len(rows) > 1 else []
    sub_header = rows[2] if len(rows) > 2 else []
    subjects: list[tuple[int, int, str, str]] = []  # (grade col, pct col, label, key)
    for c in range(2, len(header)):
        label = clean(header[c])
        if not label:
            continue
        key = SUBJECT_KEYS.get(label)
        if key is None:
            raise SystemExit(f"unexpected subject header: {label!r}")
        if clean(sub_header[c]) not in ("級分", ""):
            raise SystemExit(
                f"unexpected sub-header at col {c}: {clean(sub_header[c])!r}")
        if clean(sub_header[c + 1]) != "百分比":
            raise SystemExit(
                f"expected 百分比 at col {c + 1}, got {clean(sub_header[c + 1])!r}")
        subjects.append((c, c + 1, label, key))

    records: list[dict] = []
    unknown_year_rows = 0
    current_year = year
    for r in range(3, len(rows)):
        row = rows[r]
        if not any(clean(v) for v in row):
            continue
        first = row[0]
        level_label = clean(row[1])
        # Year cells are numeric (113.0) and appear only on the first row of a block.
        if isinstance(first, float) and not clean(first).endswith(".0"):
            pass
        if re.fullmatch(r"\d{3}", clean(first)):
            current_year = int(clean(first))
        elif isinstance(first, float) and float(first).is_integer():
            current_year = int(first)
        elif clean(first) not in ("", "---"):
            unknown_year_rows += 1

        if level_label not in LEVEL_KEYS:
            unknown_year_rows += 1
            continue
        level = LEVEL_KEYS[level_label]
        for grade_col, pct_col, raw_label, key in subjects:
            raw = row[grade_col]
            value, missing = parse_cell(raw)
            pct_raw = row[pct_col] if pct_col < len(row) else ""
            pct_value, pct_missing = parse_cell(pct_raw)
            records.append({
                "admission_year": current_year,
                "exam_type": "gsat",
                "subject": key,
                "subject_label_raw": raw_label,
                "level": level,
                "grade_raw": value,
                "percentile_raw": pct_value,
                "percentile_missing_reason": pct_missing,
                "missing_reason": missing,
                "source_file_year": year,
                "raw_text": clean(raw),
                "percentile_text": clean(pct_raw),
                "sheet": sheet.name,
                "row_index": r,
            })

    out = {
        "dataset": "ceec-score-standards",
        "research_only": True,
        "parser_version": PARSER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "source_name": meta["source_name"],
            "source_type": meta["source_type"],
            "document_title": meta["document_title"],
            "document_page": meta.get("document_page"),
            "source_url": meta["source_url"],
            "sha256": digest,
            "byte_size": os.path.getsize(path),
            "retrieved_at": meta["retrieved_at"],
            "retrieval_method": meta["retrieval_method"],
            "authorization_status": meta.get("authorization_status"),
            "robots_status": meta.get("robots_status"),
        },
        "sheet": {
            "name": sheet.name,
            "title": title,
            "nrows": sheet.nrows,
            "ncols": sheet.ncols,
            "subject_columns": [
                {"grade_col": g, "percentile_col": p, "label": label, "key": key}
                for g, p, label, key in subjects
            ],
        },
        "records": records,
        "stats": {
            "record_count": len(records),
            "years_present": sorted({r_["admission_year"] for r_ in records}),
            "value_null_count": sum(1 for r_ in records if r_["grade_raw"] is None),
            "value_zero_count": sum(
                1 for r_ in records if r_["grade_raw"] == 0 and r_["missing_reason"] is None),
            "unmapped_rows": unknown_year_rows,
        },
    }
    return out


def main() -> None:
    results = []
    for year in (112, 113, 114, 115):
        result = parse_file(year)
        out_dir = os.path.join(ROOT, "data", "processed", "ceec")
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, f"score-standards-{year}.json")
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump(result, fh, ensure_ascii=False, indent=1)
        results.append({
            "year": year,
            "out": os.path.relpath(out_path, ROOT).replace("\\", "/"),
            "records": result["stats"]["record_count"],
            "years_present": result["stats"]["years_present"],
            "null_values": result["stats"]["value_null_count"],
            "zero_values": result["stats"]["value_zero_count"],
        })
    print(json.dumps(results, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()