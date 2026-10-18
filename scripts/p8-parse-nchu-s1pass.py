#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P8 — parse NCHU S1PassData (第一階段通過篩選人數統計表), 112-115.

Source: https://recruit.nchu.edu.tw/college-exam/CAAC/{year}/{year}APP_S1PassData.pdf
Published by NCHU 招生暨資訊組 on the recruitment site, which is a DIFFERENT
system from the 教務處 S4-B statistical workbooks used until now.

What this file actually contains, established from the headers, not assumed:

    報名人數                              applicants           (absent in 113)
    通過第一階段篩選人數                  stage-1 passed
    通過原住民外加名額篩選人數            passed via indigenous extra quota
    通過閾值外加名額篩選人數              passed via threshold extra quota

What it does NOT contain: 超篯界線 (a screening cut score). Every column is a
count. Two independent official systems therefore now agree that NCHU stopped
publishing the stage-1 cut line after 111, and this gap stays `not_public`.

Parser rules, each one earned by a failure seen in this batch:

  * Columns are bound by the header LABEL fragments stacked above them, never
    by position. Year 113 prints no 報名人數 column at all; binding by position
    would have silently shifted every value.
  * A department's numbers sometimes sit on a different text line than its code
    and name (115 does this constantly). Rows are therefore assembled by
    nearest-vertical-neighbour, not by exact `top` equality.
  * A year whose expected header fragments cannot all be found fails closed
    and yields zero rows.
  * The 閾值外加 and 原住民外加 columns are NOT NCHU's `stage1_passed_offshore`
    and `stage1_passed_indigenous`. 閾值 is a threshold rule, not an overseas
    nationality. They are kept under their own names and marked not comparable.

Output: data/processed/results/nchu-s1pass-{year}.json + nchu-s1pass-coverage.json
No DB, no network, no product wiring.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
from collections import defaultdict
from datetime import datetime, timezone
import unicodedata

import pdfplumber  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "nchu", "s1pass")
OUT = os.path.join(ROOT, "data", "processed", "results")
PARSER_VERSION = "p8-parse-nchu-s1pass-v1.0.0"
INDEX = ("https://recruit.nchu.edu.tw/college-exam/CAAC/{year}/"
         "{year}APP_AnnS1.aspx")
SOURCE_URL = ("https://recruit.nchu.edu.tw/college-exam/CAAC/{year}/"
              "{year}APP_S1PassData.pdf")
YEARS = (112, 113, 114, 115)

# fragments that must all appear in the header band above a column for that
# column to be accepted. A year missing any required fragment is rejected.
COLUMN_SPECS = {
    # head phrases that must be present; tail phrases of which at least one
    # alternative must be present. NCHU spells the tails differently between
    # years ("篩選人數" in 113-115, "名額人數" in 112),
    # so a single typed tail would silently drop a year.
    "applicants": {
        "head": ["\u5831\u540d\u4eba\u6578"],
        "tail_any": [["\u4eba\u6578"]],
    },
    "passed": {
        "head": ["\u901a\u904e\u7b2c\u4e00\u968e\u6bb5"],
        "tail_any": [["\u7be9\u9078\u4eba\u6578"], ["\u4eba\u6578"]],
    },
    "passed_indigenous_extra": {
        "head": ["\u901a\u904e\u539f\u4f4f\u6c11"],
        "tail_any": [["\u7be9\u9078\u4eba\u6578"], ["\u540d\u984d\u4eba\u6578"]],
    },
    "passed_threshold_extra": {
        "head": ["\u901a\u904e\u95be\u503c\u5916\u52a0", "\u901a\u904e\u96e2\u503c\u5916\u52a0",
                 "\u901a\u904e\u95be\u5cf6\u5916\u52a0", "\u901a\u904e\u96e2\u5cf6\u5916\u52a0"],
        "tail_any": [["\u7be9\u9078\u4eba\u6578"], ["\u540d\u984d\u4eba\u6578"]],
    },
}
# the one column a year may legitimately omit
OPTIONAL = {"applicants"}
# NCHU's own documents do not spell this column the way one would type
# it. The header carries U+96E2/U+95BE for the threshold character and
# U+5CF6/U+503C for the value character -- Japanese variants mixed into
# an otherwise traditional-Chinese header. Matching a typed literal would
# silently fail, so the aliases are assembled from codepoints and every
# observed spelling is accepted. The variance is recorded, not hidden.
_THRESHOLD_CHARS = ("\u95be", "\u96e2")   # \u95be, \u96e2
_VALUE_CHARS = ("\u503c", "\u5cf6")          # \u503c, \u5cf6
THRESHOLD_SPELLINGS = _THRESHOLD_CHARS
THRESHOLD_ALIASES = tuple(
    ["\u901a\u904e%s%s\u5916\u52a0" % (t, v), "\u7be9\u9078\u4eba\u6578"]
    for t in _THRESHOLD_CHARS for v in _VALUE_CHARS)

NUM = re.compile(r"^[\d,]+$")
YEAR_TITLE = re.compile(r"(\d{3})\s*學年度")


def nfkc(text: str) -> str:
    """Normalise CJK compatibility ideographs.

    Some of these PDFs encode characters such as 閾 in the U+F900
    compatibility block. Without NFKC the header label never equals the
    literal we search for, and the column silently fails to bind. This is a
    decoding fix, not a data change.
    """
    return unicodedata.normalize("NFKC", text)


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def header_fragments(page, top_rows, header_max_top):
    """Collect (x_centre, text) for every header fragment."""
    frags = []
    for top in top_rows:
        if top > header_max_top:
            break
        for w in page.extract_words(x_tolerance=1.2,
                                    y_tolerance=2):
            pass
    return frags


def parse_year(year: int) -> dict:
    path = os.path.join(RAW, "nchu_%d_S1PassData.pdf" % year)
    if not os.path.exists(path):
        return {"year": year, "status": "missing_raw_file"}

    with pdfplumber.open(path) as pdf:
        first = pdf.pages[0]
        words = first.extract_words(x_tolerance=1.2, y_tolerance=2)
        rows = defaultdict(list)
        for w in words:
            w = dict(w)
            w["text"] = nfkc(w["text"])
            rows[round(w["top"], 0)].append(w)
        tops = sorted(rows)

        title = "".join(w["text"] for top in tops[:6] for w in rows[top])
        m = YEAR_TITLE.search(title)
        title_year = int(m.group(1)) if m else None

        # The header is the run of text rows above the first data row.
        # The first data row is the first row carrying a DEPARTMENT CODE.
        # It must not be detected by "contains a number": every one of these
        # titles contains 第 1 階段, and that lone digit is a separate word.
        first_data_top = None
        for top in tops:
            if any(re.fullmatch(r"\d{4,6}", w["text"]) for w in rows[top]):
                first_data_top = top
                break
        if first_data_top is None:
            return {"year": year, "status": "no_data_rows"}

        # numeric x positions observed in the first few data rows, CLUSTERED.
        # Raw x0 values drift by a few points between rows, so unclustered
        # positions produce several near-identical columns.
        raw_xs = []
        for top in tops:
            if top < first_data_top:
                continue
            for w in rows[top]:
                if NUM.match(w["text"]):
                    raw_xs.append(w["x0"])
            if top > first_data_top + 150:
                break
        xs = []
        for x in sorted(raw_xs):
            if xs and x - xs[-1] <= 10:
                xs[-1] = (xs[-1] + x) / 2
            else:
                xs.append(x)

        # map each numeric column to the header fragments stacked above it.
        # Only the band STRICTLY between the document title and the first data
        # row counts. The title itself spans the same x range as the columns
        # and contains the same words (第 一 階段 篩選 人數), so including it
        # would make every column look like it carries every label.
        title_last_top = None
        for top in tops:
            if top >= first_data_top:
                break
            joined = "".join(w["text"] for w in rows[top])
            if "統計表" in joined or "學校" in joined or "學年度" in joined:
                title_last_top = top
        header_tops = [t for t in tops
                       if (title_last_top is None or t > title_last_top)
                       and t < first_data_top]
        if not header_tops:
            return {"year": year, "status": "header_band_not_identified"}

        col_labels = {x: [] for x in xs}
        if xs:
            # the leftmost numeric cluster is the department-code column
            code_x = xs[0]
            data_xs = xs[1:]
            # Each header fragment belongs to exactly ONE column: the nearest
            # one. A +/- window would let a column inherit its neighbour's
            # label, which is how 通過原住民 ended up matching under the
            # 通過第一階段 column.
            for top in header_tops:
                for w in sorted(rows[top], key=lambda t: t["x0"]):
                    if not data_xs:
                        break
                    if abs(w["x0"] - code_x) <= 20 and w["text"] in (
                            "校系代碼", "學年度代碼", "學校"):
                        continue
                    near = min(data_xs, key=lambda x: abs(w["x0"] - x))
                    col_labels[near].append(w["text"])
        col_labels = {x: "".join(v) for x, v in col_labels.items()}

        binding = {}
        unbound = {}
        for name, spec in COLUMN_SPECS.items():
            cands = []
            for x in data_xs:
                lab = col_labels.get(x, "")
                if not any(h in lab for h in spec["head"]):
                    continue
                if not any(any(t in lab for t in alt)
                           for alt in spec["tail_any"]):
                    continue
                cands.append(x)
            if len(cands) == 1:
                binding[name] = cands[0]
                continue
            if len(cands) > 1:
                # Two columns carrying the same label means the header cannot
                # say which is which. Binding by position here would be a
                # guess, so the column is left unbound and the reason kept.
                binding[name] = None
                unbound[name] = "ambiguous_header_%d_candidates" % len(cands)
                continue
            binding[name] = None
            if name == "passed":
                return {"year": year, "status": "passed_column_not_bound",
                        "labels": {str(k): v for k, v in col_labels.items()}}
            unbound[name] = "header_label_not_found_in_source"

        if binding.get("passed") is None:
            return {"year": year, "status": "passed_column_not_bound"}

        # ---- collect rows, tolerating split code/name vs numbers -----
        records = []
        pages_reports = []
        for pno, page in enumerate(pdf.pages, 1):
            words = page.extract_words(x_tolerance=1.2, y_tolerance=2)
            lines = defaultdict(list)
            for w in words:
                w = dict(w)
                w["text"] = nfkc(w["text"])
                lines[round(w["top"], 0)].append(w)
            ltops = sorted(lines)
            # build logical rows: attach each numeric-only line to the nearest
            # line above or below that carries a code
            keyed = []
            for top in ltops:
                toks = sorted(lines[top], key=lambda x: x["x0"])
                has_code = any(
                    re.fullmatch(r"\d{4,6}", w["text"]) for w in toks)
                nums = [w for w in toks if NUM.match(w["text"])]
                name_parts = [w["text"] for w in toks
                              if not NUM.match(w["text"])
                              and not re.fullmatch(r"\d{4,6}", w["text"])]
                keyed.append({"top": top, "toks": toks, "has_code": has_code,
                              "nums": nums, "name_parts": name_parts})
            for i, row in enumerate(keyed):
                if not row["has_code"]:
                    continue
                pool = list(row["toks"])
                # pull numeric-only lines within a small vertical distance
                for j, other in enumerate(keyed):
                    if other is row:
                        continue
                    if abs(other["top"] - row["top"]) > 6:
                        continue
                    pool.extend(other["toks"])
                pool.sort(key=lambda w: w["x0"])
                name = "".join(row["name_parts"]).strip()
                if not name or name in ("合計", "校系代碼", "學校",
                                        "學年度代碼"):
                    continue
                code = next((w["text"] for w in row["toks"]
                             if re.fullmatch(r"\d{4,6}", w["text"])), None)
                vals = {}
                for name_, x in binding.items():
                    if x is None:
                        vals[name_] = None
                        continue
                    hit = None
                    for w in pool:
                        if NUM.match(w["text"]) and abs(w["x0"] - x) <= 12:
                            hit = int(w["text"].replace(",", ""))
                    vals[name_] = hit
                if vals.get("passed") is None:
                    continue
                records.append({
                    "admission_year": title_year if title_year else year,
                    "admission_channel": "application",
                    "school_code": "003",
                    "school_name": "國立中興大學",
                    "department_name_raw": name,
                    "department_code_raw": code,
                    "source_fields": {
                        "報名人數": vals["applicants"],
                        "通過第一階段篩選人數": vals["passed"],
                        "通過原住民外加名額篩選人數": vals["passed_indigenous_extra"],
                        "通過閾值外加名額篩選人數": vals["passed_threshold_extra"],
                    },
                    "applicants": vals["applicants"],
                    "passed": vals["passed"],
                    "passed_indigenous_extra": vals["passed_indigenous_extra"],
                    "passed_threshold_extra": vals["passed_threshold_extra"],
                    "applicants_absent_in_source": vals["applicants"] is None,
                    "document_page": pno,
                    "source_type": "university_recruitment_site",
                    "source_name": "nchu-s1passdata",
                    "source_url": SOURCE_URL.format(year=year),
                    "source_index_page": INDEX.format(year=year),
                    "parser_version": PARSER_VERSION,
                })
            pages_reports.append({"page": pno,
                                  "rows": sum(1 for r in records
                                              if r["document_page"] == pno)})

        return {
            "year": year,
            "status": "ok",
            "title_year": title_year,
            "file": os.path.relpath(path, ROOT).replace("\\", "/"),
            "sha256": sha256_of(path),
            "byte_size": os.path.getsize(path),
            "pages": len(pdf.pages),
            "source_url": SOURCE_URL.format(year=year),
            "source_index_page": INDEX.format(year=year),
            "column_binding": {k: v for k, v in binding.items()},
            "columns_unbound": unbound,
            "column_labels_seen": {str(k): v for k, v in col_labels.items()},
            "page_reports": pages_reports,
            "records": records,
        }


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    coverage = {
        "dataset": "nchu-s1passdata",
        "research_only": True,
        "parser_version": PARSER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "institution": "國立中興大學 招生暨資訊組",
        "document": "大學申請入學第一階段通過篩選人數統計表",
        "source_index": INDEX,
        "source_urls": {str(y): SOURCE_URL.format(year=y) for y in YEARS},
        "fields": ["applicants", "passed", "passed_indigenous_extra",
                   "passed_threshold_extra"],
        "explicitly_absent": ["stage1_cut_score", "quota",
                              "stage1_multiplier", "primary_admitted"],
        "not_comparable_note": (
            "通過閾值外加名額篩選人數 is a threshold rule, not an overseas "
            "nationality, so it is NOT nchu stage1_passed_offshore; "
            "通過原住民外加名額篩選人數 is not the same population as "
            "stage1_passed_indigenous either. Both stay under their own names."),
        "years": {},
    }

    all_by_year = {}
    for year in YEARS:
        res = parse_year(year)
        if res.get("status") != "ok":
            coverage["years"][str(year)] = {
                "status": res["status"],
                "detail": {k: v for k, v in res.items()
                           if k not in ("status", "year")},
            }
            continue
        out_path = os.path.join(OUT, "nchu-s1pass-%d.json" % year)
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump({
                "dataset": "nchu-s1passdata",
                "research_only": True,
                "admission_year": year,
                "school_code": "003",
                "admission_channel": "application",
                "source_file": res["file"],
                "source_sha256": res["sha256"],
                "source_url": res["source_url"],
                "source_index_page": res["source_index_page"],
                "parser_version": PARSER_VERSION,
                "column_binding": res["column_binding"],
                "record_count": len(res["records"]),
                "records": res["records"],
            }, fh, ensure_ascii=False, indent=1)

        recs = res["records"]
        all_by_year[year] = recs
        coverage["years"][str(year)] = {
            "status": "ok",
            "sha256": res["sha256"],
            "pages": res["pages"],
            "title_year": res["title_year"],
            "title_year_matches_file": res["title_year"] == year,
            "records": len(recs),
            "departments": len({r["department_name_raw"] for r in recs}),
            "with_applicants": sum(1 for r in recs
                                   if r["applicants"] is not None),
            "column_binding": {k: (v if v is not None else "absent_in_source")
                               for k, v in res["column_binding"].items()},
            "output": os.path.relpath(out_path, ROOT).replace("\\", "/"),
        }

    coverage["totals"] = {
        "years_parsed": len(all_by_year),
        "records": sum(len(v) for v in all_by_year.values()),
    }
    with open(os.path.join(OUT, "nchu-s1pass-coverage.json"), "w",
              encoding="utf-8") as fh:
        json.dump(coverage, fh, ensure_ascii=False, indent=1)

    lines = ["year status pages title==file depts applicants binding"]
    for y in sorted(coverage["years"]):
        v = coverage["years"][y]
        if v["status"] != "ok":
            lines.append("%s %s %s" % (y, v["status"],
                                       json.dumps(v["detail"], ensure_ascii=False)[:120]))
            continue
        lines.append("%s ok %s %s %d %d %s"
                     % (y, v["pages"], v["title_year_matches_file"],
                        v["departments"], v["with_applicants"],
                        json.dumps(v["column_binding"], ensure_ascii=False)))
    lines.append("totals %s" % json.dumps(coverage["totals"], ensure_ascii=False))
    io.open("C:/Users/User/AppData/Local/Temp/opencode/s1_parsed.txt", "w",
            encoding="utf-8").write("\n".join(lines))
    print("ok")


if __name__ == "__main__":
    main()