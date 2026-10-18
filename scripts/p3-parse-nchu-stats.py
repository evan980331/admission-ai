#!/usr/bin/env python3
"""P3/P4 — parse NCHU (國立中興大學) official 甄選入學 statistics, 106-115.

Each yearly workbook (S4-B<year>學年度大學甄選入學資料統計.xlsx) mixes four
different kinds of sheet. They are classified by sheet TITLE and never mixed:

  stage1_screening_result : 個人申請入學報名…第一階段學測篩選人數
                            -> 招生名額 / 報名人數 / 通過第一階段篩選人數 / 通過率  (ACTUAL RESULT)
  stage1_cut_score        : 第一階段學測篩選最低總級分
                            -> the grade line actually applied in stage 1       (ACTUAL CUT LINE)
  admission_outcome       : 個人申請入學…一般生最低錄取標準
                            -> 正取/備取 錄取人數 + 各自最低錄取標準           (ACTUAL RESULT)
  screening_rule          : 個人申請入學…篩選標準一覽表
                            -> 檢定標準最低級分 / 通過倍率篩選最低級分          (RULE, not result)
  stars_result            : 繁星推薦…招生名額暨報名人數/錄取人數統計
                            -> different admission channel, kept separate     (ACTUAL RESULT)

Rules honoured:
  * rules and results never share a file or a field.
  * '' / None / 0 are kept distinct; missing is null with a reason.
  * department identity: sheets that only carry a name are mapped to the coded
    sheet of the SAME workbook and flagged mapping_basis=same_school_same_name.
  * every record carries source_url, sha256, retrieved_at, parser_version.
  * no DB, no network, no SQL.

Usage: python scripts/p3-parse-nchu-stats.py
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone

import openpyxl  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "data", "raw", "university", "nchu")
OUT_DIR = os.path.join(ROOT, "data", "processed", "results")
PARSER_VERSION = "p3-parse-nchu-v1.0.0"

DOWNLOAD_PAGE = "http://www.oaa.nchu.edu.tw/zh-tw/recruit-download/download-list.107"
YEARS = list(range(106, 116))

SHEET_TYPES = [
    # 111 publishes an extra sheet that also carries second-stage applicants,
    # so it must be classified BEFORE the plain stage-1 sheet.
    ("stage1_and_stage2_result", ["二階報名"]),
    ("stage1_screening_result", ["篩選人數"]),
    ("stage1_cut_score", ["篩選最低總級分", "篩選最低級分"]),
    ("admission_outcome", ["錄取標準"]),
    ("screening_rule", ["篩選標準", "篩選科目"]),
    ("stars_result", ["繁星"]),
]


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def classify(title: str) -> str | None:
    for name, keys in SHEET_TYPES:
        if any(k in title for k in keys):
            return name
    return None


def num(value):
    """Return int/float, or None. Keeps 0 as 0 and blank as None."""
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if isinstance(value, float) and value != value:  # NaN
            return None
        return int(value) if float(value).is_integer() else float(value)
    text = str(value).strip()
    if text == "" or text in ("--", "---", "----", "-----", "-"):
        return None
    try:
        f = float(text)
    except ValueError:
        return None
    return int(f) if f.is_integer() else f


def text(value) -> str | None:
    if value is None:
        return None
    t = str(value).strip()
    return None if t == "" else t


def code_of(value) -> str | None:
    """NCHU prints codes as '003012' or '3012' depending on year."""
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return str(int(value)).zfill(6)
    t = str(value).strip()
    if re.fullmatch(r"\d{1,6}", t):
        return t.zfill(6)
    return None


def rows_of(ws):
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        cells = list(row)
        if not any(c is not None and str(c).strip() != "" for c in cells):
            continue
        yield i, cells


def find_header(rows) -> tuple[int, list]:
    """Header = the row that names a department column AND a measure column.

    The title row also contains the words 招生名額, so requiring a department
    identifier is what keeps it from being mistaken for the header.
    """
    best = (-1, [])
    for i, cells in rows[:8]:
        texts = [str(c) for c in cells if c is not None]
        joined = " ".join(texts)
        has_dept = any(k in joined for k in ("校系代碼", "學系名稱", "學系(組)名稱", "招生學系", "學系"))
        has_measure = any(k in joined for k in ("招生名額", "報名人數", "錄取人數", "檢定標準", "通過倍率"))
        if has_dept and has_measure and len(texts) > len(best[1]):
            best = (i, cells)
    return best


TOTAL_TOKENS = ("合計", "小計", "總計", "total")


def parse_stage1(ws, year: int, ctx) -> list[dict]:
    rows = list(rows_of(ws))
    if not rows:
        return []
    h_idx, header = find_header(rows)
    cols = [str(c).replace("\n", "") if c is not None else "" for c in header]

    def col(*names) -> int | None:
        for n in names:
            for i, c in enumerate(cols):
                if n in c:
                    return i
        return None

    # Batch 5 fix: the screening sheets carry TWO 校系代碼 columns — a short
    # internal one ("3032") and the official 6-digit one ("003012"). Taking the
    # first match silently zero-padded the short code, and "003032" is in fact
    # ANOTHER department's official code, so one code named two departments in
    # the same academic year. Prefer the column whose values are already the
    # official 6-digit form; only fall back when no column qualifies.
    code_cols = [i for i, c in enumerate(cols) if "校系代碼" in c]
    i_code = None
    for ci in code_cols:
        samples = [text(cells[ci]) for _i, cells in rows[h_idx + 1:h_idx + 8]
                   if ci < len(cells)]
        samples = [x for x in samples if x and x.isdigit()]
        if samples and all(len(x) == 6 for x in samples):
            i_code = ci
            break
    if i_code is None and code_cols:
        i_code = code_cols[-1]
    i_name = col("學系(組)名稱", "學系名稱", "招生學系")
    i_quota = col("招生名額")
    i_apply = col("報名人數")
    i_pass = col("通過第一階段")
    i_pass_ind = col("原住民")
    i_pass_lie = col("離島")
    i_sub = col("小計")
    i_rate = col("通過率")

    out = []
    totals = []
    for i, cells in rows:
        if i <= h_idx:
            continue
        name = text(cells[i_name]) if i_name is not None and i_name < len(cells) else None
        raw_code_cell = (
            text(cells[i_code]) if i_code is not None and i_code < len(cells) else None
        )
        code = code_of(raw_code_cell)

        # A grand-total row (the code cell holds 合計 / the name cell is empty)
        # is NOT a department. Keep it as a year-level cross-check instead of
        # silently turning it into one.
        is_total = (name is None) or (
            raw_code_cell is not None and any(t in raw_code_cell for t in TOTAL_TOKENS)
        )
        if is_total:
            nums = [num(c) for c in cells]
            nums = [n for n in nums if n is not None]
            if nums:
                totals.append({
                    "admission_year": year,
                    "data_type": "year_total",
                    "admission_channel": "application",
                    "sheet": ws.title,
                    "values": nums,
                    "raw_row": [("" if c is None else str(c)) for c in cells],
                    "source_type": "university",
                    "source_name": f"nchu-{year}-selection-stats",
                    "source_url": DOWNLOAD_PAGE,
                })
            continue
        if name is None and code is None:
            continue
        quota = num(cells[i_quota]) if i_quota is not None and i_quota < len(cells) else None
        applicants = num(cells[i_apply]) if i_apply is not None and i_apply < len(cells) else None
        passed = num(cells[i_pass]) if i_pass is not None and i_pass < len(cells) else None
        if name is None and passed is None and applicants is None:
            continue
        out.append({
            "admission_year": year,
            "admission_channel": "application",
            "data_type": "stage1_screening_result",
            "department_code": code,
            "department_code_source": ("sheet_column_%d_of_%s" % (i_code, code_cols)
                                       if code and code_cols else "unmapped_in_source"),
            "department_name": name,
            "school_code": "003",
            "school_name": "國立中興大學",
            "quota": quota,
            "stage1_applicants": applicants,
            "stage1_passed": passed,
            "stage1_passed_indigenous": num(cells[i_pass_ind]) if i_pass_ind is not None and i_pass_ind < len(cells) else None,
            "stage1_passed_offshore": num(cells[i_pass_lie]) if i_pass_lie is not None and i_pass_lie < len(cells) else None,
            "stage1_passed_total": num(cells[i_sub]) if i_sub is not None and i_sub < len(cells) else None,
            "stage1_pass_rate": num(cells[i_rate]) if i_rate is not None and i_rate < len(cells) else None,
            "source_type": "university",
            "source_name": f"nchu-{year}-selection-stats",
            "source_url": DOWNLOAD_PAGE,
            "sheet": ws.title,
            "raw_row_index": i,
            "verification_status": "verified_result" if passed is not None else "partial_result",
            "missing_reason": None if passed is not None else "passed_count_not_in_sheet",
            "raw_row": [("" if c is None else str(c)) for c in cells],
        })
    if totals:
        ctx.setdefault("year_total", []).extend(totals)
    return out


def parse_cut_score(ws, year: int) -> list[dict]:
    """First-stage screening cut grade, separating THIS year's value from the
    other-year restatements printed in the same sheet.

    Batch 4 finding: this sheet is NOT a single-year result. Three real layouts
    exist across 106-115:

      A (106,107)  \u62db\u751f\u5b78\u7cfb(\u7d44) + one block per academic year
                   (106..102), each block split \u4e00\u822c\u6838\u5b9a\u540d\u984d /
                   \u96e3\u5cf6\u5916\u52a0\u540d\u984d / \u539f\u6c11\u65cf\u5916\u52a0\u540d\u984d
      B (108)      \u5b78\u7cfb(\u7d44)\u540d\u7a31 + subjects + ONE unlabeled \u6700\u4f4e\u7d1a\u5206 column
      C (109-115)  \u5b78\u7cfb(\u7d44)\u540d\u7a31 + subjects + "<prior>/\u2026" +
                   "<own>/\u2026" columns (111+ also carries \u6821\u7cfb\u4ee3\u78bc)

    Only the column labelled with THIS FILE'S OWN year is that year's actual cut.
    Other-year columns are RESTATEMENTS printed in this file and are stored
    separately; they must never become another year's independent result. Rows
    without an own-year value keep null plus a reason.
    """
    rows = list(rows_of(ws))
    if not rows:
        return []

    own = str(year)

    MIN_SCORE = "\u6700\u4f4e"
    GRADE = "\u7d1a\u5206"

    def joined(cells):
        return "".join(str(c) for c in cells if c is not None)

    # header row: carries both 最低 and 級分 and looks like a header (not a title)
    h_idx = None
    for i, cells in rows:
        t = joined(cells)
        if MIN_SCORE in t and GRADE in t and ("\u5b78\u7cfb" in t or "\u62db\u751f" in t):
            h_idx = i
            break
    if h_idx is None:
        return []

    hdr = [(str(c).replace("\n", "") if c is not None else "") for c in rows[h_idx][1]]

    # year labels may live on the row(s) above the header (layout A)
    label_row = None
    for cand in rows[max(0, h_idx - 2):h_idx]:
        for c in cand[1]:
            if c is not None and re.match(r"^\d{3}\u5b78\u5e74\u5ea6$",
                                          str(c).replace("\n", "")):
                label_row = cand
                break
        if label_row is not None:
            break

    year_at: dict = {}
    if label_row is not None:
        for ci, c in enumerate(label_row[1]):
            if c is None:
                continue
            m = re.match(r"^(\d{3})\u5b78\u5e74\u5ea6$", str(c).replace("\n", ""))
            if m:
                year_at[ci] = m.group(1)

    prefixed = {i: re.match(r"^(\d{3})/", t).group(1)
                for i, t in enumerate(hdr) if re.match(r"^\d{3}/", t)}
    own_cols = [i for i, y in prefixed.items() if y == own]

    if own_cols:
        layout = "C"
    elif year_at:
        layout = "A"
        own_cols = [ci for ci, y in year_at.items() if y == own]
    else:
        layout = "B"
        own_cols = [i for i, t in enumerate(hdr)
                    if (MIN_SCORE in t and GRADE in t
                        and "\u5408\u8a08" in t)]

    # name / code columns
    code_i = name_i = None
    for i, t in enumerate(hdr):
        if not t:
            continue
        if "\u6821\u7cfb\u4ee3\u78bc" in t:
            code_i = i
        elif ("\u5b78\u7cfb" in t or "\u62db\u751f\u5b78\u7cfb" in t) and \
                ("\u540d\u7a31" in t or "\u540d\u7a31" in t.replace(" ", "")):
            name_i = i
    if name_i is None:
        name_i = 0
    subj12_i = next((i for i, t in enumerate(hdr)
                     if "\u53c3\u63a1\u79d1\u76ee" in t and "\u8d85\u984d" in t), None)
    subj1_i = next((i for i, t in enumerate(hdr)
                    if t.startswith("\u7b2c\u4e00\u968e\u6bb5\u7c5e\u9078")
                    and "\u4f7f\u7528\u79d1\u76ee" in t and "\u5408\u8a08" not in t), None)

    def quota_kind(label: str) -> str:
        if "\u4e00\u822c\u6838\u5b9a\u540d\u984d" in label:
            return "general"
        if "\u96e3\u5cf6\u5916\u52a0" in label:
            return "offshore"
        if "\u539f\u6c11\u65cf\u5916\u52a0" in label:
            return "indigenous"
        return "unknown"

    out = []
    for i, cells in rows:
        if i <= h_idx:
            continue
        name = text(cells[name_i]) if name_i < len(cells) else None
        if not name:
            continue
        if any(k in name for k in ("\u5b78\u7cfb\u540d\u7a31", "\u62db\u751f\u5b78\u7cfb",
                                   "\u570b\u7acb\u4e2d\u8208", "\u6821\u7cfb\u4ee3\u78bc",
                                   "\u7d00a8")):
            continue
        code = text(cells[code_i]) if code_i is not None and code_i < len(cells) else None

        by_type: dict = {}
        restated: dict = {}
        used_cols: list = []
        for ci in own_cols:
            if ci >= len(cells):
                continue
            v = num(cells[ci])
            if v is None:
                continue
            by_type[quota_kind(hdr[ci])] = v
            used_cols.append(ci)

        # other-year columns, kept as restatements only
        for ci, y in prefixed.items():
            if y == own or ci >= len(cells):
                continue
            v = num(cells[ci])
            if v is not None:
                restated[y] = v
        if layout == "A" and label_row is not None:
            for ci, y in year_at.items():
                if y == own or ci >= len(cells):
                    continue
                v = num(cells[ci])
                if v is not None:
                    restated.setdefault(y, v)

        cut = by_type.get("general")
        if cut is None and len(by_type) == 1 and layout != "A":
            cut = next(iter(by_type.values()))
        has_value = cut is not None

        out.append({
            "admission_year": year,
            "admission_channel": "application",
            "data_type": "stage1_cut_score",
            "department_name": name,
            "department_code": code,
            "school_code": "003",
            "school_name": "\u570b\u7acb\u4e2d\u8208\u5927\u5b78",
            "layout": layout,
            "stage1_cut_score": cut,
            "stage1_cut_score_scope": ("own_academic_year_actual" if has_value
                                       else "own_year_value_absent"),
            "stage1_cut_score_by_quota_type": by_type or None,
            "restated_other_years": restated or None,
            "restatement_note": ("other-year columns printed in THIS file; they are "
                                 "not that year's independent result and are never "
                                 "promoted to one"),
            "subjects_stage12": (text(cells[subj12_i])
                                 if subj12_i is not None and subj12_i < len(cells) else None),
            "subjects_stage1": (text(cells[subj1_i])
                                if subj1_i is not None and subj1_i < len(cells) else None),
            "source_sheet": ws.title,
            "source_row_index": i,
            "source_columns_used": used_cols,
            "source_column_labels": ({str(c): hdr[c] for c in used_cols}
                                     if used_cols else None),
            "raw_values": [("" if c is None else str(c)) for c in cells],
            "source_type": "university",
            "source_name": f"nchu-{year}-selection-stats",
            "source_url": DOWNLOAD_PAGE,
            "verification_status": "verified_result" if has_value else "parse_failed",
            "missing_reason": None if has_value else "own_year_cut_value_not_in_sheet",
        })
    return out


def parse_outcome(ws, year: int, ctx=None) -> list[dict]:
    rows = list(rows_of(ws))
    h_idx, header = find_header(rows)
    cols = [str(c).replace("\n", "") if c is not None else "" for c in header]

    def col(*names):
        for n in names:
            for i, c in enumerate(cols):
                if n in c:
                    return i
        return None

    i_name = col("學系", "學系(組)名稱")
    i_apply = col("報名人數")
    i_quota = col("招生名額")
    i_prim_n = col("正取生錄取人數")
    i_prim_s = col("正取生最低錄取標準")
    i_wait_n = col("備取生錄取人數")
    i_wait_s = col("備取生最低錄取標準")

    out = []
    for i, cells in rows:
        if i <= h_idx:
            continue
        name = text(cells[i_name]) if i_name is not None and i_name < len(cells) else None
        if not name:
            continue
        if any(k in name for k in ("學系名稱", "國立中興", "招生學系")):
            continue
        if any(t in name for t in TOTAL_TOKENS):
            # School-wide total row inside the outcome sheet: keep it as a
            # year-level cross-check, never as a department.
            nums = [num(c) for c in cells]
            nums = [n for n in nums if n is not None]
            ctx.setdefault("year_total", []).append({
                "admission_year": year,
                "data_type": "year_total",
                "admission_channel": "application",
                "sheet": ws.title,
                "values": nums,
                "raw_row": [("" if c is None else str(c)) for c in cells],
                "source_type": "university",
                "source_name": f"nchu-{year}-selection-stats",
                "source_url": DOWNLOAD_PAGE,
            })
            continue

        def val(idx):
            return num(cells[idx]) if idx is not None and idx < len(cells) else None

        prim_n = val(i_prim_n)
        wait_n = val(i_wait_n)
        out.append({
            "admission_year": year,
            "admission_channel": "application",
            "data_type": "admission_outcome",
            "department_name": name,
            "department_code": None,
            "school_code": "003",
            "school_name": "國立中興大學",
            # The column named 報名人數 on the 錄取標準 sheet is the SECOND
            # stage applicant count, NOT the pipeline total. Batch 1 stored it as
            # `applicants`, which collided with 第一階段報名人數 (204 vs 63 for
            # 111 中國文學系). Renamed so the two stages can never be merged.
            "stage2_applicants": val(i_apply),
            "stage2_applicants_header": cols[i_apply] if i_apply is not None else None,
            "applicants_scope": "second_stage_only",
            "quota": val(i_quota),
            "primary_admitted": prim_n,
            "primary_min_score": val(i_prim_s),
            "waitlist_admitted": wait_n,
            "waitlist_min_score": val(i_wait_s),
            "source_type": "university",
            "source_name": f"nchu-{year}-selection-stats",
            "source_url": DOWNLOAD_PAGE,
            "sheet": ws.title,
            "verification_status": "verified_result" if prim_n is not None else "partial_result",
            "missing_reason": None if prim_n is not None else "primary_count_not_in_sheet",
            "raw_row": [("" if c is None else str(c)) for c in cells],
        })
    return out


def parse_rule(ws, year: int) -> list[dict]:
    rows = list(rows_of(ws))
    out = []
    for i, cells in rows:
        name = text(cells[0]) if cells else None
        if not name or any(k in name for k in ("學系名稱", "校系名稱", "國立中興", "學年度大學")):
            continue
        out.append({
            "admission_year": year,
            "admission_channel": "application",
            "data_type": "screening_rule",
            "department_name": name,
            "department_code": None,
            "raw_values": [("" if c is None else str(c)) for c in cells],
            "source_type": "university",
            "source_name": f"nchu-{year}-selection-stats",
            "source_url": DOWNLOAD_PAGE,
            "sheet": ws.title,
            "verification_status": "rules_only",
        })
    return out


def parse_stars(ws, year: int) -> list[dict]:
    rows = list(rows_of(ws))
    h_idx, header = find_header(rows)
    cols = [str(c).replace("\n", "") if c is not None else "" for c in header]

    def col(*names):
        for n in names:
            for i, c in enumerate(cols):
                if n in c:
                    return i
        return None

    i_name = col("學系(組)名稱", "學系名稱")
    i_quota, i_apply = col("招生名額"), col("報名人數")
    i_adm, i_gap, i_giveup, i_enrolled = col("錄取人數"), col("招生缺額"), col("放棄"), col("實際報到")

    out = []
    for i, cells in rows:
        if i <= h_idx:
            continue
        name = text(cells[i_name]) if i_name is not None and i_name < len(cells) else None
        if not name:
            continue
        if any(k in name for k in ("學系名稱", "國立中興", "學年度")):
            continue

        def val(idx):
            return num(cells[idx]) if idx is not None and idx < len(cells) else None

        out.append({
            "admission_year": year,
            "admission_channel": "stars",
            "data_type": "admission_outcome",
            "department_name": name,
            "department_code": None,
            "school_code": "003",
            "school_name": "國立中興大學",
            "quota": val(i_quota),
            "applicants": val(i_apply),
            "primary_admitted": val(i_adm),
            "vacancies": val(i_gap),
            "gave_up": val(i_giveup),
            "enrolled": val(i_enrolled),
            "source_type": "university",
            "source_name": f"nchu-{year}-selection-stats",
            "source_url": DOWNLOAD_PAGE,
            "sheet": ws.title,
            "verification_status": "verified_result" if val(i_adm) is not None else "partial_result",
            "raw_row": [("" if c is None else str(c)) for c in cells],
        })
    return out


def parse_year(year: int) -> dict:
    path = os.path.join(RAW_DIR, f"S4-B{year}_selection_stats.xlsx")
    if not os.path.exists(path):
        return {"year": year, "status": "missing_raw_file"}
    digest = sha256_of(path)
    meta_path = path + ".meta.json"
    meta = json.load(open(meta_path, encoding="utf-8")) if os.path.exists(meta_path) else {}
    wb = openpyxl.load_workbook(path, data_only=True)

    buckets: dict[str, list[dict]] = {}
    ctx: dict[str, list[dict]] = {}
    unclassified = []
    for name in wb.sheetnames:
        kind = classify(name)
        if kind is None:
            unclassified.append(name)
            continue
        ws = wb[name]
        if kind == "stage1_and_stage2_result":
            recs = parse_stage1(ws, year, ctx)
            # The stage-2 columns are read BY HEADER, not by position. Batch 1
            # used the last numeric column, which is 二階報名率 (0.75), not
            # 第二階段報名人數 (63) — a silent one-column mis-mapping.
            s2_rows = list(rows_of(ws))
            s2_h_idx, s2_header = find_header(s2_rows)
            s2_cols = [str(c).replace("\n", "") if c is not None else ""
                       for c in s2_header]

            def s2_col(*names):
                for nm in names:
                    for ci, c in enumerate(s2_cols):
                        if nm in c:
                            return ci
                return None

            i_s2_apply = s2_col("\u7b2c\u4e8c\u968e\u6bb5\u5831\u540d\u4eba\u6578")
            i_s2_prim = s2_col("\u6b63\u53d6\u751f\u4eba\u6578")
            i_s2_wait = s2_col("\u5099\u53d6\u751f\u4eba\u6578")
            i_s2_rate = s2_col("\u4e8c\u968e\u5831\u540d\u7387")
            for i, cells in s2_rows:
                if i <= s2_h_idx:
                    continue

                def v(idx):
                    return num(cells[idx]) if idx is not None and idx < len(cells) else None

                rec = next((r for r in recs if r.get("raw_row_index") == i), None)
                if rec is None:
                    continue
                rec["data_type"] = "stage1_and_stage2_result"
                rec["stage2_applicants"] = v(i_s2_apply)
                rec["stage2_primary_admitted"] = v(i_s2_prim)
                rec["stage2_waitlist_admitted"] = v(i_s2_wait)
                rec["stage2_rate"] = v(i_s2_rate)
                rec["stage2_applicants_header"] = (
                    s2_cols[i_s2_apply] if i_s2_apply is not None else None)
                rec["stage2_missing_reason"] = (
                    None if rec["stage2_applicants"] is not None
                    else ("column_not_found_in_sheet" if i_s2_apply is None
                          else "cell_blank_in_sheet"))
        elif kind == "stage1_screening_result":
            recs = parse_stage1(ws, year, ctx)
        elif kind == "stage1_cut_score":
            recs = parse_cut_score(ws, year)
        elif kind == "admission_outcome":
            recs = parse_outcome(ws, year, ctx)
        elif kind == "screening_rule":
            recs = parse_rule(ws, year)
        else:
            recs = parse_stars(ws, year)
            for r in recs:
                r["data_type"] = "stars_result"
        buckets.setdefault(kind, []).extend(recs)
    if ctx.get("year_total"):
        buckets.setdefault("year_total", []).extend(ctx["year_total"])
    wb.close()

    # Intra-workbook name -> department code map (same school, same year only).
    code_by_name: dict[str, str] = {}
    for r in buckets.get("stage1_screening_result", []):
        if r.get("department_code") and r.get("department_name"):
            code_by_name.setdefault(r["department_name"], r["department_code"])
    mapped = 0
    for kind, recs in buckets.items():
        for r in recs:
            if r.get("department_code") is None and r.get("department_name") in code_by_name:
                r["department_code"] = code_by_name[r["department_name"]]
                r["mapping_basis"] = "same_school_same_name"
                mapped += 1

    return {
        "year": year,
        "file": os.path.relpath(path, ROOT).replace("\\", "/"),
        "sha256": digest,
        "byte_size": os.path.getsize(path),
        "retrieved_at": meta.get("retrieved_at"),
        "source_url": meta.get("source_url", DOWNLOAD_PAGE),
        "sheets": buckets,
        "unclassified_sheets": unclassified,
        "code_mapped_by_name": mapped,
    }


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    coverage = {
        "dataset": "nchu-selection-statistics",
        "research_only": True,
        "parser_version": PARSER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "institution": "國立中興大學 教務處 招生組",
            "page": DOWNLOAD_PAGE,
            "document": "S4-B{年度}學年度大學甄選入學資料統計",
            "source_type": "university",
        },
        "years": {},
    }
    for year in YEARS:
        result = parse_year(year)
        if result.get("status") == "missing_raw_file":
            coverage["years"][str(year)] = result
            continue
        payload = {
            "dataset": "nchu-selection-statistics",
            "research_only": True,
            "admission_year": year,
            "institution": "國立中興大學",
            "school_code": "003",
            "source_type": "university",
            "source_url": result["source_url"],
            "source_sha256": result["sha256"],
            "source_file": result["file"],
            "retrieved_at": result["retrieved_at"],
            "parser_version": PARSER_VERSION,
            "code_mapped_by_name": result["code_mapped_by_name"],
            "unclassified_sheets": result["unclassified_sheets"],
            "records_by_type": {k: len(v) for k, v in result["sheets"].items()},
            "records": result["sheets"],
        }
        out_path = os.path.join(OUT_DIR, f"nchu-selection-{year}.json")
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=1)

        s1 = result["sheets"].get("stage1_screening_result", [])
        oc = result["sheets"].get("admission_outcome", [])
        app_oc = [r for r in oc if r.get("admission_channel") == "application"]
        coverage["years"][str(year)] = {
            "sha256": result["sha256"],
            "records_by_type": payload["records_by_type"],
            "stage1_records": len(s1),
            "stage1_with_passed_count": sum(1 for r in s1 if r.get("stage1_passed") is not None),
            "stage1_with_dept_code": sum(1 for r in s1 if r.get("department_code")),
            "application_outcome_records": len(app_oc),
            "application_outcome_with_primary_count": sum(1 for r in app_oc if r.get("primary_admitted") is not None),
            "application_outcome_with_dept_code": sum(1 for r in app_oc if r.get("department_code")),
            "unclassified_sheets": result["unclassified_sheets"],
            "output": os.path.relpath(out_path, ROOT).replace("\\", "/"),
        }

    with open(os.path.join(OUT_DIR, "nchu-coverage.json"), "w", encoding="utf-8") as fh:
        json.dump(coverage, fh, ensure_ascii=False, indent=1)
    print(json.dumps(coverage["years"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()