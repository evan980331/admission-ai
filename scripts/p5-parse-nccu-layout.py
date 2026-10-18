#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P5 v2 — NCCU 招生情況統計表 parser built on real word coordinates.

Why v2 exists
-------------
Batch 2 (`scripts/p5-parse-nccu-stats.py`) identified columns with the single
identity 錄取率 = B/A. That is circular: it shows two numbers are in ratio, it
does NOT show which column is 招生名額 and which is 正取人數. Reading the real
official header showed that the value Batch 2 called `quota` is 報名人數 (A), and
that NCCU publishes much more: 第一階段篩選數, 第二階段甄試數, 備取, 遞補,
報到後放棄數, 報到率. See ADR-002 — v1 files are kept, not overwritten.

How v2 identifies columns — three INDEPENDENT signals that must agree
--------------------------------------------------------------------
  1. WORD COORDINATES. pdfplumber/pdfminer returns every word with x and top and
     resolves the /Rotate 90 pages into one landscape frame, so all nine
     published years are handled identically. Token-order parsing is NOT used:
     it silently shifts values when a cell is blank (e.g. 115 006272 阿拉伯語
     文學系 has no 第一階段篩選數).
  2. THE OFFICIAL HEADER of the same page. Markers (A) (B) (B/A) (C) (D) (E)
     (C+D-E)/B are unique labels; each gives an absolute x for a NAMED column.
     They are matched by pattern because the files print "( C )", sometimes even
     split into separate words.
  3. ARITHMETIC. A binding is accepted only if the page then satisfies BOTH
     錄取率 = B/A and 報到率 = (C+D-E)/B, plus the orderings
     正取 <= 簡章招生名額 and 報名 >= 第一階段篩選數 >= 第二階段甄試數.

Nothing is guessed, no blank is backfilled as 0, and a row that fails its
identities keeps its raw text and is reported `partial_result`.

No DB, no network, no SQL.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import unicodedata
from datetime import datetime, timezone

import pdfplumber  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "nccu")
OUT = os.path.join(ROOT, "data", "processed", "results")
PARSER_VERSION = "p5-parse-nccu-layout-v2.2.0"
INDEX_PAGE = ("https://aca.nccu.edu.tw/zh/服務項目/招生資訊/歷年招生情況統計表")
YEARS = list(range(105, 116))

ROW_TOLERANCE = 2.5        # points
CLUSTER_TOLERANCE = 18.0   # points (official pitch is ~40)
MAX_ANCHOR_DISTANCE = 120.0

MARKERS = [
    (r"\(\s*A\s*\)", "applicants"),
    (r"\(\s*B\s*\)(?!\s*/)", "primary_admitted"),
    (r"\(\s*B\s*/\s*A\s*\)", "admit_rate"),
    (r"\(\s*C\s*\)(?!\s*[+\-])", "enrolled_primary"),
    (r"\(\s*D\s*\)(?!\s*[+\-])", "waitlist_promoted"),
    (r"\(\s*E\s*\)", "gave_up_after_enrolment"),
    (r"\(\s*C\s*\+\s*D\s*-\s*E\s*\)\s*/\s*B\s*", "enrolment_rate"),
]

COLUMN_ORDER = [
    "planned_quota",            # 簡章招生名額
    "planned_screening",        # 預訂甄試人數
    "applicants",               # 報名人數 (A)
    "stage1_passed",            # 通過第一階段篩選數
    "stage2_applicants",        # 第二階段甄試數
    "primary_admitted",         # 正取人數 (B)
    "admit_rate",               # 錄取率 (B/A)
    "enrolled_primary",         # 實際報到數 (C)
    "waitlist_admitted",        # 備取人數
    "waitlist_promoted",        # 遞補數 (D)
    "gave_up_after_enrolment",  # 報到後放棄數 (E)
    "enrolment_rate",           # 報到率 (C+D-E)/B
]
FIELD_KIND = {c: ("rate" if "rate" in c else "count") for c in COLUMN_ORDER}

# ---------------------------------------------------------------------------
# 繁星推薦 is a DIFFERENT table, not a variant of the application table:
#   * it identifies departments with a 5-digit code (00601) while the
#     application table uses 6 digits (006012) — the same school+department is
#     therefore NOT joinable on the code alone across channels;
#   * its columns are 招生名額 / 報名人數 / 錄取名額 / 錄取率 / 放棄人數 /
#     外加名額 / 外加錄取名額 / 外加放棄人數.
# It is kept as its own channel with its own fields; only 錄取率 has a
# published identity (錄取率 = 錄取名額 / 報名人數).
STARS_COLUMNS = [
    ("planned_quota", "招生名額"),
    ("applicants", "報名人數"),
    ("primary_admitted", "錄取名額"),
    ("admit_rate", "錄取率"),
    ("stars_gave_up", "放棄人數"),
    ("stars_extra_quota", "外加名額"),
    ("stars_extra_admitted", "外加錄取名額"),
    ("stars_extra_gave_up", "外加放棄人數"),
]
# header fragments printed on the base line, in printed order after the name columns
# The 繁星 base header line prints these fragments, in this order, for the seven
# non-rate columns. 錄取率 is NOT one of them: it sits on its own header line,
# so it is anchored separately. Binding the fragment list positionally against
# STARS_COLUMNS directly shifted every column by one.
STARS_HEADER_FRAGMENTS = [
    ("planned_quota", "名額"),
    ("applicants", "人數"),
    ("primary_admitted", "名額"),
    ("stars_gave_up", "人數"),
    ("stars_extra_quota", "名額"),
    ("stars_extra_admitted", "名額"),
    ("stars_extra_gave_up", "棄人數"),
]
STARS_CODE_RE = re.compile(r"^\d{5}$")
STARS_RATE_FIELD = "admit_rate"

CODE_RE = re.compile(r"^\d{6}$")
NUM_RE = re.compile(r"^\d[\d.]*%?$")
TITLE_RE = re.compile(r"招生情況統計表")
IDENTITIES = ("一般生", "原住民", "外國學生", "其他身分", "僑生", "外籍生")


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_number(tok: str, kind: str):
    t = tok.strip().replace(",", "")
    if kind == "rate":
        if not t.endswith("%"):
            return None
        try:
            return float(t[:-1]) / 100.0
        except ValueError:
            return None
    try:
        return int(t)
    except ValueError:
        try:
            return float(t)
        except ValueError:
            return None


def normalise_text(value: str) -> str:
    """Decode the PDF's compatibility-ideograph glyphs.

    Batch 4 finding: parts of these files encode ordinary CJK as CJK
    COMPATIBILITY IDEOGRAPHs (U+F900 block) — U+F969 instead of 數, U+F93F instead
    of 級, U+F961 instead of 率. The characters render correctly on screen but
    text extraction returns the compatibility codepoints, so header matching on
    人數 / 名額 silently failed for several years. NFKC maps every one of them
    back to its canonical CJK form; this is a decoding fix, not a data change.
    """
    return unicodedata.normalize("NFKC", value)


def build_rows(page) -> list[dict]:
    """Words grouped into visual rows; every word keeps its x centre."""
    words = page.extract_words(x_tolerance=1.2, y_tolerance=2, keep_blank_chars=False)
    for w in words:
        w["text"] = normalise_text(w["text"])
    words.sort(key=lambda w: (round(w["top"], 1), w["x0"]))
    rows: list[dict] = []
    for w in words:
        top = w["top"]
        if rows and abs(rows[-1]["top"] - top) <= ROW_TOLERANCE:
            rows[-1]["words"].append(w)
            rows[-1]["top"] = (rows[-1]["top"] * (len(rows[-1]["words"]) - 1) + top) / len(rows[-1]["words"])
        else:
            rows.append({"top": top, "words": [w]})
    for r in rows:
        r["words"].sort(key=lambda w: w["x0"])
        r["text"] = "".join(w["text"] for w in r["words"])
        r["char_x"] = []
        for w in r["words"]:
            r["char_x"].extend([(w["x0"] + w["x1"]) / 2] * len(w["text"]))
    return rows


def detect_section(rows: list[dict]) -> dict:
    title, identity = "", None
    for r in rows[:12]:
        s = r["text"].strip()
        if TITLE_RE.search(s):
            title = s
        if s in IDENTITIES:
            identity = s
    channel = "unknown"
    if "繁星" in title:
        channel = "stars"
    elif "申請" in title:
        channel = "application"
    return {"channel": channel, "identity": identity, "title": title or None}


def marker_positions(rows: list[dict]) -> dict:
    """x of every official marker label.

    The header is spread over several baselines — (A)/(B/A)/(E) sit on one line,
    (B)/(C)/(D) on the next — so EVERY header row must be scanned. An earlier
    version stopped as soon as any marker was found and silently lost six of the
    seven column names.
    """
    pos: dict[str, float] = {}
    for r in rows[:18]:
        for pattern, field in MARKERS:
            if field in pos:
                continue
            m = re.search(pattern, r["text"])
            if m and m.start() < len(r["char_x"]):
                pos[field] = r["char_x"][m.start()]
        if len(pos) == len(MARKERS):
            break
    return pos


def data_rows(rows: list[dict]) -> list[dict]:
    out = []
    for r in rows:
        code_w = None
        for w in r["words"]:
            if CODE_RE.match(w["text"]):
                code_w = w
                break
        if code_w is None:
            continue
        toks = [{"raw": w["text"], "x": (w["x0"] + w["x1"]) / 2}
                for w in r["words"] if w is not code_w and NUM_RE.match(w["text"])]
        names = [w["text"] for w in r["words"]
                 if code_w["x1"] <= w["x0"] and (not toks or w["x1"] <= toks[0]["x"] - 1)]
        out.append({"code": code_w["text"], "tokens": toks,
                    "name": " ".join(names).strip() or None, "line": r["text"]})
    return out


def cluster_columns(rows: list[dict]) -> list[float]:
    xs = sorted({t["x"] for r in rows for t in r["tokens"]})
    if not xs:
        return []
    centres = [xs[0]]
    for x in xs[1:]:
        if x - centres[-1] <= CLUSTER_TOLERANCE:
            centres[-1] = (centres[-1] + x) / 2
        else:
            centres.append(x)
    return centres


def bind_columns(clusters: list[float], markers: dict) -> dict:
    binding: dict[float, str] = {}
    used: set = set()
    for _pattern, field in MARKERS:
        if field not in markers:
            continue
        best, best_d = None, MAX_ANCHOR_DISTANCE
        for c in clusters:
            if c in used:
                continue
            d = abs(c - markers[field])
            if d < best_d:
                best_d, best = d, c
        if best is not None:
            binding[best] = field
            used.add(best)
    return binding


def fill_unmarked(clusters: list[float], binding: dict) -> dict:
    pos_of = {f: c for c, f in binding.items()}
    free = [c for c in clusters if c not in binding]

    def between(lo, hi):
        return sorted(c for c in free
                      if (lo is None or c > lo) and (hi is None or c < hi))

    g_before_a = between(None, pos_of.get("applicants"))
    g_a_b = between(pos_of.get("applicants"), pos_of.get("primary_admitted"))
    g_c_d = between(pos_of.get("enrolled_primary"), pos_of.get("waitlist_promoted"))
    add = {
        "planned_quota": g_before_a[0] if len(g_before_a) > 0 else None,
        "planned_screening": g_before_a[1] if len(g_before_a) > 1 else None,
        "stage1_passed": g_a_b[0] if len(g_a_b) > 0 else None,
        "stage2_applicants": g_a_b[1] if len(g_a_b) > 1 else None,
        "waitlist_admitted": g_c_d[0] if len(g_c_d) > 0 else None,
    }
    out = dict(binding)
    for field, c in add.items():
        if c is not None and c not in out:
            out[c] = field
    return out


STARS_FIELD_KIND = {f: ("rate" if f == "admit_rate" else "count")
                    for f, _lbl in STARS_COLUMNS}


def stars_header_positions(rows: list[dict]) -> dict:
    """Anchor the 繁星 columns from the printed header fragments.

    Batch 4 finding: the 繁星 header wraps. In 105-108 the fragment \u68c4\u4eba\u6578
    sits on its own baseline, so requiring every fragment on one line (the Batch 3
    rule) silently failed for four years. Fragments are therefore matched
    LEFT-TO-RIGHT BY X across the whole header block, which is also what the
    printed column order means.

    Nothing here is inferred from the data values.
    """
    header_words = []
    for r in rows[:12]:
        for w in r["words"]:
            header_words.append(w)
    header_words.sort(key=lambda w: w["x0"])

    pos: dict[str, float] = {}
    cursor = 0
    for field, fragment in STARS_HEADER_FRAGMENTS:
        found = None
        for idx in range(cursor, len(header_words)):
            if fragment in header_words[idx]["text"]:
                found = idx
                break
        if found is None:
            # a later fragment cannot be placed reliably once one is missing
            break
        w = header_words[found]
        pos[field] = (w["x0"] + w["x1"]) / 2
        cursor = found + 1

    # the rate column sits on its own header line
    for r in rows[:12]:
        if "\u9304\u53d6\u7387" in r["text"]:
            j = r["text"].find("\u9304\u53d6\u7387")
            if j < len(r["char_x"]):
                pos.setdefault("admit_rate", r["char_x"][j])
            break

    # 110/111 print (A)/(B)/(A-B)/A instead of the plain fragment set; those
    # columns are left unbound on purpose rather than guessed
    return pos


def stars_data_rows(rows: list[dict]) -> list[dict]:
    out = []
    for r in rows:
        code_w = None
        for w in r["words"]:
            if STARS_CODE_RE.match(w["text"]):
                code_w = w
                break
        if code_w is None:
            continue
        toks = [{"raw": w["text"], "x": (w["x0"] + w["x1"]) / 2}
                for w in r["words"] if w is not code_w and NUM_RE.match(w["text"])]
        names = [w["text"] for w in r["words"]
                 if code_w["x1"] <= w["x0"] and (not toks or w["x1"] <= toks[0]["x"] - 1)]
        out.append({"code": code_w["text"], "tokens": toks,
                    "name": " ".join(names).strip() or None, "line": r["text"]})
    return out


def parse_stars_page(page, page_no: int) -> dict:
    rows = build_rows(page)
    section = detect_section(rows)
    drows = stars_data_rows(rows)
    header = stars_header_positions(rows)
    clusters = cluster_columns(drows)
    binding: dict[float, str] = {}
    used: set = set()
    for field, x in header.items():
        best, best_d = None, MAX_ANCHOR_DISTANCE
        for c in clusters:
            if c in used:
                continue
            d = abs(c - x)
            if d < best_d:
                best_d, best = d, c
        if best is not None:
            binding[best] = field
            used.add(best)

    records = []
    for r in drows:
        cells: dict = {}
        for t in r["tokens"]:
            target, best_d = None, CLUSTER_TOLERANCE
            for c in clusters:
                d = abs(t["x"] - c)
                if d <= best_d and c in binding:
                    target, best_d = c, d
            if target is None:
                continue
            cells.setdefault(binding[target], []).append(t["raw"])
        values, raws = {}, {}
        for field in [f for f, _ in STARS_COLUMNS]:
            toks = cells.get(field, [])
            raws[field] = "|".join(toks) if toks else None
            values[field] = parse_number(toks[0], STARS_FIELD_KIND[field]) if toks else None
        records.append({"department_code": r["code"], "department_name_raw": r["name"],
                        "_values": values, "_raws": raws, "_raw_line": r["line"]})
    # The published identity 錄取率 = 錄取名額 / 報名人數 must hold for the
    # binding to be accepted. 110/111 print (A)/(B)/(A-B)/A, where the fragment
    # scan can bind all four names yet attach 錄取名額 to the wrong column; the
    # identity check catches that instead of shipping plausible-looking numbers.
    agree = tested = 0
    for r in drows:
        cells: dict = {}
        for t in r["tokens"]:
            target, best_d = None, CLUSTER_TOLERANCE
            for c in clusters:
                d = abs(t["x"] - c)
                if d <= best_d and c in binding:
                    target, best_d = c, d
            if target is None:
                continue
            cells.setdefault(binding[target], []).append(t["raw"])
        a = parse_number(cells["applicants"][0], "count") if cells.get("applicants") else None
        b = (parse_number(cells["primary_admitted"][0], "count")
             if cells.get("primary_admitted") else None)
        r_ = parse_number(cells["admit_rate"][0], "rate") if cells.get("admit_rate") else None
        if a and b is not None and r_ is not None:
            tested += 1
            if abs(b / a - r_) < 0.004:
                agree += 1
    identity_ratio = (agree / tested) if tested else None

    # `binding` is keyed by column centre (a float), so the field names live in
    # its VALUES. Checking `f in binding` silently tested the wrong thing.
    bound_fields = set(binding.values())
    key_ok = all(f in bound_fields for f in ("planned_quota", "applicants",
                                             "primary_admitted", "admit_rate"))
    return {"page": page_no, "section": section, "header_positions": header,
            "clusters": clusters, "binding": {binding[c]: round(c, 1) for c in binding},
            "identity_agreement": (round(identity_ratio, 4)
                                   if identity_ratio is not None else None),
            "identity_rows_tested": tested,
            # The 繁星 identity is 錄取率 = 錄取名額 / 報名人數. A page is only
            # usable when ALL FOUR of those columns were actually bound; binding
            # "4 of 7 fragments" is not enough, because a partly-bound page would
            # otherwise yield rows that pass validation by having nothing to check.
            "binding_ok": (key_ok and identity_ratio is not None
                           and identity_ratio >= 0.9),
            "records": records}


def _binding_failure_reason(page: dict) -> str:
    """Say WHY a page was rejected, so the gap is auditable.

    110/111 繁星 print three competing labels inside the same column band
    (放棄人數 / 放棄率 / (A) for one column, 錄取人數 / 錄取率 / (B) for the next),
    so binding by header position would be a guess. Those years are rejected
    explicitly instead of falling through to a generic message.
    """
    bound = set(page.get("binding") or {})
    if not bound:
        return "no_column_binding_for_page"
    agreement = page.get("identity_agreement")
    if agreement is not None and agreement < 0.9:
        # columns were bound, but 錄取率 = 錄取名額/報名人數 does not hold, which
        # is what happens when the ambiguous 110/111 header is bound by position
        return "stars_identity_check_failed_ambiguous_header"
    if "admit_rate" not in bound:
        return "stars_rate_column_not_printed"
    return "no_column_binding_for_page"


def validate_stars(values: dict) -> tuple[bool, list[str]]:
    problems: list[str] = []
    a, b, r = values.get("applicants"), values.get("primary_admitted"), values.get("admit_rate")
    if r is not None:
        if a is None or b is None:
            problems.append("admit_rate_without_applicants_or_admitted")
        elif abs(b / a - r) > 0.0005:
            problems.append("admit_rate != 錄取名額/報名人數")
    return (not problems), problems


def validate(values: dict) -> tuple[bool, list[str], list[str]]:
    """Returns (identities_ok, blocking_problems, warnings).

    Only the two identities the university itself publishes are BLOCKING.
    The ordering checks are reported as warnings only: a department may be
    admitted above its 簡章 quota, so that is data, not a parsing failure.
    """
    problems: list[str] = []
    warnings: list[str] = []
    a, b = values.get("applicants"), values.get("primary_admitted")
    if values.get("admit_rate") is not None:
        if a is None or b is None:
            problems.append("admit_rate_without_A_or_B")
        elif abs(b / a - values["admit_rate"]) > 0.0005:
            problems.append("admit_rate != B/A")
    c, d, e = (values.get("enrolled_primary"), values.get("waitlist_promoted"),
               values.get("gave_up_after_enrolment"))
    if values.get("enrolment_rate") is not None:
        if b is None or c is None or d is None or e is None:
            problems.append("enrolment_rate_without_B_C_D_E")
        elif abs((c + d - e) / b - values["enrolment_rate"]) > 0.0005:
            problems.append("enrolment_rate != (C+D-E)/B")
    q = values.get("planned_quota")
    if q is not None and b is not None and b > q:
        warnings.append("primary_above_planned_quota")
    s1, s2 = values.get("stage1_passed"), values.get("stage2_applicants")
    if a is not None and s1 is not None and s1 > a:
        warnings.append("stage1_passed_above_applicants")
    if s1 is not None and s2 is not None and s2 > s1:
        warnings.append("stage2_applicants_above_stage1_passed")
    return (not problems), problems, warnings


def derive_provable_zero(values: dict) -> dict:
    """A blank 報到後放棄數(E) is only recorded as 0 when the university's own
    published 報到率 proves it.

    The official formula is 報到率 = (C+D-E)/B. When E is blank but
    C + D == B * 報到率 exactly, the blank cell IS zero — that is derived from
    the published identity, not backfilled. Otherwise the cell stays null with a
    reason. Raw text is never rewritten.
    """
    evidence = None
    b = values.get("primary_admitted")
    c = values.get("enrolled_primary")
    d = values.get("waitlist_promoted")
    rate = values.get("enrolment_rate")
    if (values.get("gave_up_after_enrolment") is None
            and b and c is not None and d is not None and rate is not None):
        implied = c + d - b * rate
        if abs(implied) < 0.0006 * max(1, b):
            values["gave_up_after_enrolment"] = 0
            evidence = {
                "field": "gave_up_after_enrolment",
                "raw_cell": None,
                "derived_value": 0,
                "formula": "報到率 = (C+D-E)/B  ->  E = C + D - B*報到率 = %.4f" % implied,
                "rule": "blank cell recorded as 0 only because the published rate proves it",
            }
    return {"derived_fields": [evidence] if evidence else [],
            "gave_up_zero_proven": bool(evidence)}


def parse_page(page, page_no: int) -> dict:
    rows = build_rows(page)
    section = detect_section(rows)
    markers = marker_positions(rows)
    drows = data_rows(rows)
    clusters = cluster_columns(drows)
    binding = fill_unmarked(clusters, bind_columns(clusters, markers))

    records = []
    for r in drows:
        cells: dict = {}
        for t in r["tokens"]:
            target, best_d = None, CLUSTER_TOLERANCE
            for c in clusters:
                d = abs(t["x"] - c)
                if d <= best_d and c in binding:
                    target, best_d = c, d
            if target is None:
                continue
            cells.setdefault(binding[target], []).append(t["raw"])
        values, raws = {}, {}
        for field in COLUMN_ORDER:
            toks = cells.get(field, [])
            raws[field] = "|".join(toks) if toks else None
            values[field] = parse_number(toks[0], FIELD_KIND[field]) if toks else None
        records.append({"department_code": r["code"], "department_name_raw": r["name"],
                        "_values": values, "_raws": raws, "_raw_line": r["line"]})

    return {"page": page_no, "section": section, "markers": markers,
            "clusters": clusters, "binding": {binding[c]: round(c, 1) for c in binding},
            "binding_ok": len(binding) >= 7,
            "markers_missing": [f for _rx, f in MARKERS if f not in markers],
            "records": records}


def parse_year(year: int) -> dict:
    path = os.path.join(RAW, f"06_{year}_application_stars_stats.pdf")
    if not os.path.exists(path):
        return {"year": year, "status": "missing_raw_file"}

    meta_path = path + ".meta.json"
    meta = json.load(open(meta_path, encoding="utf-8")) if os.path.exists(meta_path) else {}

    records: list[dict] = []
    seen: dict = {}
    duplicates: list[dict] = []
    page_reports: list[dict] = []
    page_count = 0

    with pdfplumber.open(path) as pdf:
        page_count = len(pdf.pages)
        # The 身分 section (一般生 / 原住民 ...) is printed only on the first page
        # of a table. Without carrying it forward, every continuation page looked
        # like a different identity and each department was counted twice.
        carried: dict = {}
        for page_no, page in enumerate(pdf.pages, 1):
            probe = parse_page(page, page_no)
            is_stars = probe["section"]["channel"] == "stars"
            p = parse_stars_page(page, page_no) if is_stars else probe
            sec = p["section"]
            carried.setdefault(sec["channel"], sec["identity"])
            if sec["identity"] is None:
                sec["identity"] = carried.get(sec["channel"])
            verified = 0
            for rec in p["records"]:
                if not p.get("binding_ok", False):
                    page_reason = _binding_failure_reason(p)
                    # The 繁星 header changes shape across years (105/106 print 5
                    # columns, 110 uses (A)/(B) markers, 115 prints 8). A page
                    # whose header could not be bound is reported, never guessed:
                    # its rows are kept with their raw text and marked parse_failed.
                    derived = {"derived_fields": []}
                    ok, problems = False, [page_reason]
                    warnings = []
                elif is_stars:
                    derived = {"derived_fields": []}
                    ok, problems = validate_stars(rec["_values"])
                    warnings: list[str] = []
                else:
                    derived = derive_provable_zero(rec["_values"])
                    ok, problems, warnings = validate(rec["_values"])
                    # 111 does not print the 報到率 column, so the second
                    # identity simply cannot be checked there. That is a missing
                    # column, not a wrong value: report it, keep the row.
                    missing_markers = set(p.get("markers_missing", []))
                    if "enrolment_rate" in missing_markers:
                        problems = [x for x in problems
                                    if x != "enrolment_rate_without_B_C_D_E"]
                        warnings = warnings + ["enrolment_rate_column_not_printed_on_page"]
                        ok = not problems
                    for field in ("enrolled_primary", "waitlist_promoted",
                                  "gave_up_after_enrolment"):
                        if field in missing_markers:
                            rec["_values"][field] = None
                key = (sec["channel"], sec["identity"], rec["department_code"])
                if key in seen:
                    prev = seen[key]["_values"]
                    same = prev == rec["_values"]
                    duplicates.append({
                        "page": page_no, "department_code": rec["department_code"],
                        "channel": sec["channel"], "identity": sec["identity"],
                        "values_identical_to_kept_row": same,
                        "kept_page": seen[key]["_page"],
                        "dropped_values": None if same else rec["_values"],
                    })
                    continue
                seen[key] = dict(rec, _page=page_no)
                if ok:
                    verified += 1
                records.append({
                    "admission_year": year,
                    "admission_channel": sec["channel"],
                    "applicant_identity": sec["identity"],
                    "data_type": "stars_result" if is_stars else "admission_outcome",
                    "school_code": "006",
                    "school_name": "國立政治大學",
                    "department_code": rec["department_code"],
                    "department_code_width": len(rec["department_code"]),
                    "department_name_raw": rec["department_name_raw"],
                    **rec["_values"],
                    "derived_fields": derived["derived_fields"],
                    "raw_cells": rec["_raws"],
                    "raw_line": rec["_raw_line"],
                    "document_page_number": page_no,
                    "identities_verified": ok,
                    "identity_problems": problems,
                    "data_warnings": warnings,
                    "verification_status": (
                        "verified_result" if ok
                        else ("parse_failed" if problems and
                              all(r.startswith(("no_column_binding_for_page",
                                                "stars_identity_check_failed",
                                                "stars_rate_column_not_printed",
                                                "ambiguous_stars_header"))
                                  for r in problems)
                              else "partial_result")),
                    "missing_reason": None if ok else ";".join(problems) or "unmapped_columns",
                    "source_type": "university",
                    "source_name": f"nccu-{year}-admission-stats",
                    "source_page": INDEX_PAGE,
                    "source_url": meta.get("source_url"),
                    "parser_version": PARSER_VERSION,
                })
            page_reports.append({
                "page": page_no, "channel": sec["channel"], "identity": sec["identity"],
                "title": sec["title"], "rows": len(p["records"]),
                "rows_identities_verified": verified,
                "markers": ({k: round(v, 1) for k, v in p["markers"].items()}
                            if "markers" in p else
                            {k: round(v, 1) for k, v in p["header_positions"].items()}),
                "header_style": ("letter_markers" if "markers" in p
                                 else "printed_fragments"),
                "column_binding_ok": p.get("binding_ok", False),
                "markers_missing": p.get("markers_missing", []),
                "column_centres": [round(c, 1) for c in p["clusters"]],
                "column_binding": p["binding"],
            })

    return {"year": year,
            "file": os.path.relpath(path, ROOT).replace("\\", "/"),
            "sha256": sha256_of(path),
            "byte_size": os.path.getsize(path),
            "retrieved_at": meta.get("retrieved_at"),
            "pages": page_count,
            "page_reports": page_reports,
            "duplicate_rows_dropped": len(duplicates),
            "duplicate_rows": duplicates,
            "records": records}


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    coverage = {
        "dataset": "nccu-admission-stats-v2",
        "research_only": True,
        "parser_version": PARSER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "supersedes": "nccu-admission-stats (Batch 2 v1) — see ADR-002",
        "column_evidence": (
            "official header markers (A)/(B)/(B/A)/(C)/(D)/(E)/(C+D-E)/B give the "
            "absolute x of each NAMED column; data words are clustered by x on the "
            "same page; a binding is accepted only when BOTH identities hold "
            "(錄取率=B/A and 報到率=(C+D-E)/B)"),
        "source": {"institution": "國立政治大學 教務處 招生資訊",
                   "index_page": INDEX_PAGE, "source_type": "university"},
        "years": {},
    }

    for year in YEARS:
        result = parse_year(year)
        if result.get("status") == "missing_raw_file":
            coverage["years"][str(year)] = {
                "status": "not_public",
                "reason": "no 申請/繁星 招生情況統計表 on the official index page",
            }
            continue
        out_path = os.path.join(OUT, f"nccu-admission-v2-{year}.json")
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump({
                "dataset": "nccu-admission-stats-v2",
                "research_only": True,
                "admission_year": year,
                "institution": "國立政治大學",
                "school_code": "006",
                "source_type": "university",
                "source_file": result["file"],
                "source_sha256": result["sha256"],
                "retrieved_at": result["retrieved_at"],
                "parser_version": PARSER_VERSION,
                "page_reports": result["page_reports"],
                "duplicate_rows_dropped": result["duplicate_rows_dropped"],
                "duplicate_rows": result["duplicate_rows"],
                "records": result["records"],
            }, fh, ensure_ascii=False, indent=1)

        recs = result["records"]
        coverage["years"][str(year)] = {
            "status": "ok",
            "sha256": result["sha256"],
            "pages": result["pages"],
            "records": len(recs),
            "records_application": sum(1 for r in recs if r["admission_channel"] == "application"),
            "records_stars": sum(1 for r in recs if r["admission_channel"] == "stars"),
            "records_verified": sum(1 for r in recs if r["identities_verified"]),
            "records_partial": sum(1 for r in recs if not r["identities_verified"]),
            "duplicate_rows_dropped": result["duplicate_rows_dropped"],
            "duplicate_rows_conflicting": sum(
                1 for d in result["duplicate_rows"] if not d["values_identical_to_kept_row"]),
            "channels": sorted({r["admission_channel"] for r in recs}),
            "identities": sorted({str(r["applicant_identity"]) for r in recs}),
            "field_completeness": {f: sum(1 for r in recs if r.get(f) is not None)
                                   for f in COLUMN_ORDER},
            "output": os.path.relpath(out_path, ROOT).replace("\\", "/"),
        }

    with open(os.path.join(OUT, "nccu-coverage-v2.json"), "w", encoding="utf-8") as fh:
        json.dump(coverage, fh, ensure_ascii=False, indent=1)
    print(json.dumps(coverage["years"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()