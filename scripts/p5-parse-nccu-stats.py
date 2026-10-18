#!/usr/bin/env python3
"""P5 — parse NCCU (國立政治大學) 招生情況統計表 PDFs (105-115, 109 missing).

Source: 教務處「歷年招生情況統計表」 — per-department APPLICATION results
(招生名額 / 正取 / 錄取率 / 實際報到 / 備取 / 遞補 / 報到率).

Column semantics are NOT assumed. The PDF header block does not extract in a
reliable order, so:
  * columns A (招生名額) and B (正取人數) are DERIVED, not guessed: the only
    (i, j) pair satisfying pct == j/i for >=80% of rows is accepted, and the
    agreement ratio is reported.
  * every other numeric token keeps its POSITION and raw text; its meaning is
    recorded as `unverified` until a human maps it.
  * if no pair satisfies the invariant, the file is reported as
    `parse_failed` for the typed fields and nothing is invented.

No DB, no network, no SQL.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone

from pypdf import PdfReader  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "nccu")
OUT = os.path.join(ROOT, "data", "processed", "results")
PARSER_VERSION = "p5-parse-nccu-v1.0.0"
INDEX_PAGE = ("https://aca.nccu.edu.tw/zh/服務項目/招生資訊/歷年招生情況統計表")
YEARS = list(range(105, 116))
MIN_AGREEMENT = 0.8

# Some years prefix each row with a 1-based sequence number
# (e.g. "1 006012 中國文學系 ..."), others start straight with the code.
ROW = re.compile(r"^(?:\d{1,3}\s+)?(\d{6})\s*(.+)$")
NUMTOK = re.compile(r"[\d.]+%?")


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def num(token: str):
    t = token.rstrip("%")
    try:
        return float(t)
    except ValueError:
        return None


SKIP_TOKENS = ("合計", "小計", "總計")


def extract_rows(path: str):
    """Return (page_count, rows). Each row is tagged with the section it came from.

    The PDFs contain MORE THAN ONE table (大學申請入學 and 繁星推薦) with
    different column orders, so a single global column mapping would be wrong.
    """
    reader = PdfReader(path)
    pages = [p.extract_text() or "" for p in reader.pages]
    rows = []
    section = "unknown"
    for page_no, text in enumerate(pages, start=1):
        for line in text.splitlines():
            line = line.strip()
            if not line:
                continue
            if ("申請入學" in line and "招生情況統計表" in line) or "繁星" in line:
                if "繁星" in line and "申請" not in line:
                    section = "stars"
                elif "申請入學" in line:
                    section = "application"
                continue
            if line.startswith("國立政治大學"):
                continue
            m = ROW.match(line)
            if not m:
                continue
            code = m.group(1)
            rest = m.group(2)
            tokens = NUMTOK.findall(rest)
            if not tokens:
                continue
            name = rest[: rest.index(tokens[0])].strip()
            if any(t in name for t in SKIP_TOKENS):
                continue
            rows.append({
                "page": page_no,
                "section": section,
                "department_code": code,
                "name_raw": name,
                "tokens": tokens,
            })
    return len(reader.pages), pages, rows


def derive_admit_columns(rows):
    """Find (A_idx, B_idx) such that B/A == first percentage on >=80% of rows."""
    if not rows:
        return None
    width = max(len(r["tokens"]) for r in rows)
    best = None
    for i in range(width):
        for j in range(width):
            if i == j:
                continue
            agree = 0
            total = 0
            for r in rows:
                pcts = [t for t in r["tokens"] if t.endswith("%")]
                if not pcts:
                    continue
                if max(i, j) >= len(r["tokens"]):
                    continue
                a, b = num(r["tokens"][i]), num(r["tokens"][j])
                p = num(pcts[0])
                if p is not None:
                    p = p / 100.0  # the table prints percentages like "17.77%"
                if not a or p is None:
                    continue
                total += 1
                if abs(b / a - p) < 0.004:
                    agree += 1
            if total >= 5 and agree / total >= MIN_AGREEMENT:
                ratio = agree / total
                if best is None or ratio > best[2]:
                    best = (i, j, ratio, total)
    return best


def parse_year(year: int) -> dict:
    path = os.path.join(RAW, f"06_{year}_application_stars_stats.pdf")
    if not os.path.exists(path):
        return {"year": year, "status": "missing_raw_file"}
    pages, texts, rows = extract_rows(path)
    # Column mapping is derived PER SECTION: the PDFs hold a 大學申請入學 table
    # and a 繁星推薦 table with different column orders.
    derived_by_section = {}
    for section in sorted({r["section"] for r in rows}):
        subset = [r for r in rows if r["section"] == section]
        derived_by_section[section] = derive_admit_columns(subset)

    meta_path = path + ".meta.json"
    meta = json.load(open(meta_path, encoding="utf-8")) if os.path.exists(meta_path) else {}

    seen_keys = {}
    duplicate_rows = []
    deduped = []
    for r in rows:
        key = (r["section"], r["department_code"])
        if key in seen_keys:
            duplicate_rows.append({
                "section": r["section"],
                "department_code": r["department_code"],
                "kept_page": seen_keys[key]["page"],
                "dropped_page": r["page"],
                "tokens_identical": seen_keys[key]["tokens"] == r["tokens"],
            })
            continue
        seen_keys[key] = r
        deduped.append(r)
    rows = deduped

    records = []
    for r in rows:
        tokens = r["tokens"]
        derived = derived_by_section.get(r["section"])
        quota = primary = rate = None
        verified = False
        reason = None
        if derived:
            i, j = derived[0], derived[1]
            quota = num(tokens[i]) if i < len(tokens) else None
            primary = num(tokens[j]) if j < len(tokens) else None
            pcts = [t for t in tokens if t.endswith("%")]
            rate = (num(pcts[0]) / 100) if pcts else None
            # Per-row validation: a row only keeps typed values when the
            # identity actually holds for IT. Rows whose layout differs (extra
            # sequence numbers, collapsed columns) keep their raw tokens and
            # are reported as partial instead of being force-fitted.
            if quota and primary is not None and rate is not None:
                if abs(primary / quota - rate) < 0.005:
                    verified = True
                else:
                    quota = primary = rate = None
                    reason = "row_layout_differs_from_derived_columns"
            else:
                reason = "missing_quota_or_primary_or_rate"
        else:
            reason = "no_column_mapping_derived_for_section"
        if not verified:
            # an unproven row keeps its raw tokens but loses every typed value,
            # so a partial row can never be mistaken for a real 0 or a real quota
            quota = primary = rate = None
        records.append({
            "admission_year": year,
            "admission_channel": "stars" if r["section"] == "stars" else "application",
            "data_type": "admission_outcome",
            "school_code": "006",
            "school_name": "\u570b\u7acb\u653f\u6cbb\u5927\u5b78",
            "department_code": r["department_code"],
            "department_name": r["name_raw"],
            "quota": quota,
            "primary_admitted": primary,
            "admit_rate": rate,
            "raw_tokens": tokens,
            "unmapped_columns": len(tokens),
            "field_definitions_verified": verified,
            "verification_status": "verified_result" if verified else "partial_result",
            "missing_reason": None if verified else reason,
            "source_type": "university",
            "source_name": f"nccu-{year}-admission-stats",
            "source_url": f"https://aca.nccu.edu.tw/exam/{year}/stat/06_{year}",
            "document_page_number": r["page"],
            "parser_version": PARSER_VERSION,
        })

    mapping_out = {}
    for section, d in derived_by_section.items():
        mapping_out[section] = (
            {"quota_index": d[0], "primary_index": d[1],
             "agreement": round(d[2], 4), "rows_tested": d[3],
             "evidence": "derived from admit_rate == primary/quota on >=80% of the "
                         "rows in this section; not read from the header block"}
            if d else None
        )

    return {
        "year": year,
        "file": os.path.relpath(path, ROOT).replace("\\", "/"),
        "sha256": sha256_of(path),
        "byte_size": os.path.getsize(path),
        "pages": pages,
        "retrieved_at": meta.get("retrieved_at"),
        "column_mapping": mapping_out,
        "duplicate_rows_dropped": len(duplicate_rows),
        "duplicate_rows": duplicate_rows[:50],
        "unparsed_sections": sorted({r["section"] for r in rows if r["section"] == "unknown"}),
        "records": records,
    }


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    coverage = {
        "dataset": "nccu-admission-stats",
        "research_only": True,
        "parser_version": PARSER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "institution": "國立政治大學 教務處 招生資訊",
            "index_page": INDEX_PAGE,
            "document": "各大學繁星推薦／申請入學招生情況統計表",
            "source_type": "university",
        },
        "years": {},
    }
    for year in YEARS:
        result = parse_year(year)
        if result.get("status") == "missing_raw_file":
            coverage["years"][str(year)] = {
                "status": "not_public",
                "reason": "no 申請/繁星 招生情況統計表 link on the official index page",
            }
            continue
        out_path = os.path.join(OUT, f"nccu-admission-{year}.json")
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump({"dataset": "nccu-admission-stats", "research_only": True,
                       "admission_year": year, "institution": "國立政治大學",
                       "school_code": "006", "source_type": "university",
                       "source_file": result["file"], "source_sha256": result["sha256"],
                       "retrieved_at": result["retrieved_at"],
                       "column_mapping": result["column_mapping"],
                       "duplicate_rows_dropped": result["duplicate_rows_dropped"],
                       "parser_version": PARSER_VERSION,
                       "records": result["records"]}, fh, ensure_ascii=False, indent=1)
        verified = [r for r in result["records"] if r["field_definitions_verified"]]
        coverage["years"][str(year)] = {
            "status": "ok",
            "sha256": result["sha256"],
            "pages": result["pages"],
            "records": len(result["records"]),
            "records_with_verified_columns": len(verified),
            "records_with_primary_count": sum(1 for r in result["records"] if r["primary_admitted"] is not None),
            "records_partial": sum(1 for r in result["records"] if r["verification_status"] == "partial_result"),
            "records_with_quota": sum(1 for r in result["records"] if r["quota"] is not None),
            "column_mapping": result["column_mapping"],
            "duplicate_rows_dropped": result["duplicate_rows_dropped"],
            "output": os.path.relpath(out_path, ROOT).replace("\\", "/"),
        }

    with open(os.path.join(OUT, "nccu-coverage.json"), "w", encoding="utf-8") as fh:
        json.dump(coverage, fh, ensure_ascii=False, indent=1)
    print(json.dumps(coverage["years"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()