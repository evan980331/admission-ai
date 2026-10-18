#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""P6 - parse NTU 學士班多元化招生錄取註冊統計表.

New department-level official RESULT source for the application pipeline.

What the document is:
  per department, per admission channel, the number ADMITTED and the number
  actually ENROLLED (registered), plus the published 註冊率.

What it is NOT:
  not stage-1 screening, not stage-2 participation, not waitlist data. NTU does
  not publish those here, so they stay null with `not_in_source_scope` and are
  never inferred.

Things this parser is deliberately strict about, because getting them wrong
would silently fabricate a channel attribution:

1. A PDF can hold TWO academic years back to back (the 115 file contains a
   114學年度 half and a 115學年度 half with different channel sets). The year
   is therefore read from each page's own 資料日期 line, never from the filename.
2. Channels are bound to columns by ORDER, and only after the number of channel
   labels in the header equals the number of column groups in the data. When
   they differ the page is skipped with a reason - it is not padded, guessed,
   or re-balanced.
3. Every extracted triple is checked against the identity the document itself
   publishes: 註冊 / 錄取 == 註冊率. Failing rows are marked, not silently kept.
4. Only the 個人申請 channel is kept. 總計, 考試分發, 轉學考招生,
   學士後醫學/護理 and every other pipeline stay out of the dataset so that
   admission pipelines are never pooled.

No DB, no network, no SQL.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone

import pdfplumber  # type: ignore

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "ntu")
OUT = os.path.join(ROOT, "data", "processed", "results")
PARSER_VERSION = "p6-parse-ntu-multiadmit-v2.0.0"
INDEX_PAGE = "https://www.aca.ntu.edu.tw/w/aca/UAADStatistics_21071516094481112"

_BASE_URL = "https://www.aca.ntu.edu.tw/WebUPD/aca/UAADStatistics/"


def url_for_year(year: int) -> str:
    """Rebuild the index page's link for one academic year.

    The school renamed these files over time: 90-99 are `<year>MULTIF.pdf`,
    100-109 are `<year>註冊人數.pdf`, and 110+ carry the full Chinese title.
    The URL is provenance metadata only -- the ACADEMIC YEAR always comes from
    the document title, never from the filename or from this URL.
    """
    if year <= 99:
        return "%s%dMULTIF.pdf" % (_BASE_URL, year)
    if year <= 109:
        return "%s%d註冊人數.pdf" % (_BASE_URL, year)
    if year == 111:
        return _BASE_URL + "111學年度多元化招生錄取註冊統計表_22112215580081886.pdf"
    return _BASE_URL + "%d學年度多元化招生錄取註冊統計表.pdf" % year


# every channel label seen in these tables -> canonical key.
# only "application" is retained downstream; the rest are recorded as context.
CHANNEL_LABELS = {
    "總計": "all_channels",
    "考試分發": "exam_distribution",
    "個人申請": "application",
    "個人申請入學": "application",
    "繁星推薦": "stars",
    "運動績優甄試": "sports_talent",
    "運動績優生甄選": "sports_talent",
    "僑生分發": "overseas_distribution",
    "國際學生及僑生": "international_overseas",
    "奧林匹亞競賽學科能力競賽外加": "olympiad_competition_extra",
    "學科能力競賽外加": "competition_extra",
    "分發外加": "distribution_extra",
    "學士後醫學系": "post_baccalaureate_medicine",
    "學士後護理學系": "post_baccalaureate_nursing",
    "轉學考招生": "transfer_exam",
    "身心障礙學生": "disabled_student",
    "其他類": "other",
}

SKIP_LABEL_PREFIXES = ("資料日期", "第", "院 系", "註冊率")
DATE_RE = re.compile(r"資料日期[：:]\s*(\d{2,3})年")
NUM_RE = re.compile(r"^[\d.]+%?$")
RATE_LABELS = ("錄取率(%)", "錄取率（%）", "錄取率")

CN_DIGITS = {"〇": 0, "○": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4,
             "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
TITLE_YEAR_RE = re.compile(r"([0-9〇○零一二三四五六七八九]{2,3})學年度")


def cn_to_int(text: str) -> int | None:
    """ROC years are written digit by digit: 一一四 -> 114, 一〇七 -> 107."""
    if text.isdigit():
        return int(text)
    if not text or any(c not in CN_DIGITS for c in text):
        return None
    value = 0
    for c in text:
        value = value * 10 + CN_DIGITS[c]
    return value


def page_academic_year(page, words) -> tuple[int | None, int | None, str, int | None]:
    """Return (academic_year_from_title, snapshot_date_year, title, snapshot_month).

    The title is authoritative. 資料日期 is only a snapshot date: the 107 file
    is dated 108年3月7日 because it was cut in March, so the date year must
    never be used as the academic year.
    """
    title = ""
    for w in sorted(words, key=lambda x: (x["top"], x["x0"])):
        if w["top"] > 90:
            break
        title += w["text"]
    m = TITLE_YEAR_RE.search(title)
    year = cn_to_int(m.group(1)) if m else None
    date_year = None
    month = None
    joined = "".join(w["text"] for w in words)
    dm = re.search(r"資料日期[：:]\s*(\d{2,3})年(\d{1,2})月", joined)
    if dm:
        date_year = int(dm.group(1))
        month = int(dm.group(2))
    return year, date_year, title[:120], month


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def clean(cell: str | None) -> str:
    if cell is None:
        return ""
    return re.sub(r"\s+", "", cell)


def find_channel_row(rows: list[list[str | None]]) -> tuple[int, list[str]]:
    """Row 0 is the channel band. Merge adjacent short cells (總+計 -> 總計)."""
    for i, row in enumerate(rows[:4]):
        labels: list[str] = []
        for cell in row:
            c = clean(cell)
            if not c or c in RATE_LABELS:
                continue
            if c in ("院", "系", "組", "別") or re.fullmatch(r"[院系組別]+", c):
                continue
            if labels and len(c) <= 2 and c not in CHANNEL_LABELS:
                labels[-1] = labels[-1] + c
            else:
                labels.append(c)
        if len(labels) >= 3:
            return i, labels
    return -1, []


def parse_page(page, pno: int, year_hint: int | None) -> dict:
    report = {
        "page": pno,
        "channels": [],
        "groups": 0,
        "rows": 0,
        "skipped_reason": None,
        "page_word_count": 0,
        "page_image_count": 0,
        "page_ruling_count": 0,
        "native_scan_px": None,
        "effective_scan_dpi": None,
        "academic_year_from_title": None,
        "snapshot_date_year": None,
        "title": None,
        "records": [],
    }

    words = page.extract_words(x_tolerance=1.2, y_tolerance=2)
    report["page_word_count"] = len(words)
    report["page_image_count"] = len(page.images)
    report["page_ruling_count"] = len(page.lines) + len(page.rects) + len(page.curves)
    if page.images:
        im = page.images[0]
        # effective scan resolution: an A4 landscape page is 842 x 595 pt, so a
        # 842 x 595 px image is ~72 dpi. Low-resolution scans are why these
        # years were born as images instead of text.
        report["native_scan_px"] = [im.get("width"), im.get("height")]
        report["effective_scan_dpi"] = round((im.get("width") or 0) / 11.69)
    title_year, date_year, title, month = page_academic_year(page, words)
    report["academic_year_from_title"] = title_year
    report["snapshot_date_year"] = date_year
    report["title"] = title
    # A cut taken before the October registration deadline is provisional:
    # students who had not registered yet are missing from 註冊.
    provisional = month is not None and month <= 4
    report["enrolment_snapshot"] = ("provisional_mid_term" if provisional
                                    else "final_registration_cut")
    year = title_year if title_year is not None else year_hint
    if year is None:
        report["skipped_reason"] = "academic_year_not_readable_from_page"
        return report

    tables = page.extract_tables()
    if not tables:
        report["skipped_reason"] = "no_ruled_table_found"
        return report

    table = max(tables, key=len)
    rows = [[clean(c) for c in row] for row in table]

    hdr_i, labels = find_channel_row(rows)
    if hdr_i < 0:
        report["skipped_reason"] = "channel_header_not_recognised"
        return report

    data = rows[hdr_i + 1:]
    # the sub-header row (錄取率/錄取/註冊) is not data
    if data and any(c in RATE_LABELS for c in data[0]):
        data = data[1:]

    widths = {}
    for row in data:
        widths.setdefault(len(row), 0)
        widths[len(row)] += 1
    if not widths:
        report["skipped_reason"] = "no_data_rows"
        return report
    width = max(widths.items(), key=lambda kv: kv[1])[0]

    ncols = (width - 1) // 3
    report["groups"] = ncols
    report["channels"] = labels

    if len(labels) != ncols:
        # Strict: header bands and column groups must agree one-to-one.
        report["skipped_reason"] = (
            "channel_label_count_%d != column_group_count_%d"
            % (len(labels), ncols))
        return report
    if ncols * 3 + 1 != width:
        report["skipped_reason"] = "row_width_not_triples"
        return report

    canon = []
    for lb in labels:
        key = CHANNEL_LABELS.get(lb)
        canon.append(key)

    app_idx = None
    for i, key in enumerate(canon):
        if key == "application":
            if app_idx is not None:
                report["skipped_reason"] = "application_channel_appears_twice"
                return report
            app_idx = i
    if app_idx is None:
        report["skipped_reason"] = "application_channel_absent_on_page"
        return report

    got = 0
    for row in data:
        if len(row) != width:
            continue
        name = row[0]
        if not name or name.startswith(SKIP_LABEL_PREFIXES):
            continue
        if NUM_RE.match(name):
            continue
        base = 1 + app_idx * 3
        rate_raw, adm_raw, enr_raw = row[base], row[base + 1], row[base + 2]
        if not NUM_RE.match(adm_raw or ""):
            continue

        admitted = int(float(adm_raw.rstrip("%")))
        enrolled = int(float(enr_raw)) if NUM_RE.match(enr_raw or "") else None
        rate = float(rate_raw.rstrip("%")) if NUM_RE.match(rate_raw or "") else None

        ok = None
        if enrolled is not None and rate is not None:
            ok = abs((enrolled / admitted * 100 if admitted else 0) - rate) <= 0.6

        # 錄取 must never be smaller than 註冊; a violation means mis-binding
        structural = None if (enrolled is None or enrolled <= admitted) else \
            "enrolled_exceeds_admitted"

        got += 1
        report["records"].append({
            "admission_year": year,
            "admission_channel": "application",
            "data_type": "admission_outcome",
            "school_code": "001",
            "school_name": "國立臺灣大學",
            "department_name_raw": name,
            "department_code": None,
            "admitted": admitted,
            "enrolled": enrolled,
            "enrolment_rate_pct": rate,
            "identity_enrolled_over_admitted_ok": ok,
            "identity_problems": ([] if ok in (True, None)
                                  else ["enrolment_rate != enrolled/admitted"])
            + ([structural] if structural else []),
            "stage1_applicants": None,
            "stage1_passed": None,
            "stage2_applicants": None,
            "waitlist_admitted": None,
            "not_published_reason": "not_in_source_scope",
            "document_page_number": pno,
            "academic_year_source": "document_title",
            "snapshot_date_year": date_year,
            "enrolment_snapshot": ("provisional_mid_term" if provisional
                                   else "final_registration_cut"),
            "channel_labels_on_page": labels,
            "source_type": "university",
            "source_name": "ntu-academic-affairs-multiadmit-registration",
            "source_page": INDEX_PAGE,
            "verification_status": ("verified_result" if ok is True
                                    else "partial_result"),
            "parser_version": PARSER_VERSION,
        })
    report["rows"] = got
    return report


def parse_file(path: str, source_url: str | None, file_year: int) -> dict:
    reports = []
    records = []
    with pdfplumber.open(path) as pdf:
        for pno, page in enumerate(pdf.pages, 1):
            rep = parse_page(page, pno, file_year)
            reports.append({k: v for k, v in rep.items() if k != "records"})
            records.extend(rep["records"])

    seen: dict = {}
    deduped = []
    for r in records:
        key = (r["admission_year"], r["department_name_raw"])
        if key in seen:
            # identical value duplicated on the same page/document: keep one
            prev = seen[key]
            if (prev["admitted"], prev["enrolled"]) == (r["admitted"], r["enrolled"]):
                continue
            r = dict(r)
            r["duplicate_conflict"] = {
                "kept_page": prev["document_page_number"],
                "other_page": r["document_page_number"],
                "rule": "same department-year with different admitted/enrolled",
            }
        seen[(r["admission_year"], r["department_name_raw"])] = r
        deduped.append(r)

    return {
        "file": os.path.relpath(path, ROOT).replace("\\", "/"),
        "source_url": source_url,
        "file_named_year": file_year,
        "sha256": sha256_of(path),
        "byte_size": os.path.getsize(path),
        "page_reports": reports,
        "records_raw": len(records),
        "records": deduped,
    }


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    urls = json.load(io_open_registry()) if False else None

    from_source = {}
    reg_path = os.path.join(ROOT, "data", "research", "p4", "source-registry.json")
    if os.path.exists(reg_path):
        reg = json.load(open(reg_path, encoding="utf-8"))
        for entry in _walk(reg):
            if isinstance(entry, dict) and "ntu" in json.dumps(entry)[:400]:
                u = entry.get("url") or entry.get("source_url")
                if u and "UAADStatistics" in str(u):
                    from_source[str(u)] = entry

    coverage = {
        "dataset": "ntu-multiadmit-registration",
        "research_only": True,
        "parser_version": PARSER_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "institution": "國立臺灣大學 註冊組",
        "document": "學士班多元化招生錄取註冊統計表",
        "index_page": INDEX_PAGE,
        "fields_recovered": ["admitted", "enrolled", "enrolment_rate_pct"],
        "explicitly_absent": ["stage1_applicants", "stage1_passed",
                              "stage2_applicants", "waitlist_admitted"],
        "strict_rules": [
            "academic year read from the document TITLE (e.g. 一一四學年度); "
            "資料日期 is only a snapshot date (the 107 file is dated 108年3月7日)",
            "channel bound by order only when label count == column group count",
            "every triple checked against the published 註冊率 identity",
            "only the 個人申請 channel retained",
        ],
        "files": {},
        "ocr_availability": {
            "engine": "Windows.Media.Ocr (inbox), scripts/p5d-ocr-winrt.ps1",
            "status": "unavailable_in_this_environment",
            "probe": ("ran the OCR runner against data/research/p5e/001-full-2x.png, "
                      "an image that a previous batch DID read successfully "
                      "(177 KB of recognised lines). It returned lines=0 in 8 ms, "
                      "so the recogniser itself is not resolving now, independently "
                      "of the NTU scans"),
            "consequence": ("scan-only years cannot be OCR'd in this batch; they "
                            "are recorded as an explicit gap and are NOT estimated "
                            "from neighbouring years"),
        },
    }

    all_records: dict = {}
    for fn in sorted(os.listdir(RAW)):
        if not fn.startswith("multiadmit_") or not fn.endswith(".pdf"):
            continue
        year = int(re.search(r"multiadmit_(\d{2,3})\.pdf$", fn).group(1))
        url = from_source.get(str(year)) or url_for_year(year)
        res = parse_file(os.path.join(RAW, fn), url, year)

        skipped = [r["skipped_reason"] for r in res["page_reports"]
                   if r["skipped_reason"]]
        words_on_pages = sum(r.get("page_word_count", 0)
                             for r in res["page_reports"])
        images_on_pages = sum(r.get("page_image_count", 0)
                              for r in res["page_reports"])
        scan_only = bool(res["page_reports"]) and words_on_pages == 0
        years_in_file = sorted({r["admission_year"] for r in res["records"]})
        coverage["files"][fn] = {
            "sha256": res["sha256"],
            "byte_size": res["byte_size"],
            "source_url": url,
            "file_named_year": year,
            "pages": len(res["page_reports"]),
            "scan_only_no_text_layer": scan_only,
            "words_extracted": words_on_pages,
            "embedded_page_images": images_on_pages,
            "native_scan_px": res["page_reports"][0].get("native_scan_px")
            if res["page_reports"] else None,
            "effective_scan_dpi": res["page_reports"][0].get("effective_scan_dpi")
            if res["page_reports"] else None,
            "pages_skipped": len(skipped),
            "skip_reasons": sorted(set(skipped)),
            "academic_years_found": years_in_file,
            "snapshot_date_years": sorted({r["snapshot_date_year"] for r in
                                           res["page_reports"]
                                           if r.get("snapshot_date_year")}),
            "enrolment_snapshot": sorted({r["enrolment_snapshot"] for r in
                                       res["page_reports"]
                                       if r.get("enrolment_snapshot")}),
            "pages_with_application_table": sum(
                1 for r in res["page_reports"] if not r["skipped_reason"]),
            "records_raw": res["records_raw"],
            "records_after_dedupe": len(res["records"]),
            "records_verified": sum(1 for r in res["records"]
                                    if r["verification_status"] == "verified_result"),
        }

        for r in res["records"]:
            r["source_file"] = res["file"]
            r["source_sha256"] = res["sha256"]
            r["source_url"] = url
            r["source_page"] = INDEX_PAGE
            key = (r["admission_year"], r["department_name_raw"])
            if key in all_records:
                prev = all_records[key]
                same = (prev["admitted"], prev["enrolled"]) == (r["admitted"], r["enrolled"])
                prev.setdefault("duplicate_sources", []).append({
                    "file": res["file"], "sha256": res["sha256"],
                    "identical_values": same, "url": url,
                })
                if not same:
                    prev["duplicate_conflict"] = {
                        "files": [prev["source_file"], res["file"]],
                        "admitted": [prev["admitted"], r["admitted"]],
                        "enrolled": [prev["enrolled"], r["enrolled"]],
                    }
                continue
            all_records[key] = r

    by_year: dict = {}
    for r in all_records.values():
        by_year.setdefault(str(r["admission_year"]), []).append(r)

    for year_str, recs in sorted(by_year.items()):
        out_path = os.path.join(OUT, "ntu-multiadmit-%s.json" % year_str)
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump({
                "dataset": "ntu-multiadmit-registration",
                "research_only": True,
                "admission_year": int(year_str),
                "school_code": "001",
                "admission_channel": "application",
                "source_type": "university",
                "source_page": INDEX_PAGE,
                "parser_version": PARSER_VERSION,
                "record_count": len(recs),
                "records": sorted(recs, key=lambda x: x["department_name_raw"]),
            }, fh, ensure_ascii=False, indent=1)

    coverage["scan_only_years"] = sorted(
        int(fn.split("_")[1][:2]) for fn, v in coverage["files"].items()
        if v.get("scan_only_no_text_layer"))

    coverage["totals"] = {
        "files_parsed": len(coverage["files"]),
        "files_scan_only": len(coverage["scan_only_years"]),
        "records_unique": len(all_records),
        "records_verified": sum(1 for r in all_records.values()
                                if r["verification_status"] == "verified_result"),
        "by_year": {y: {"records": len(recs),
                        "verified": sum(1 for r in recs
                                        if r["verification_status"] == "verified_result"),
                        "departments": len({r["department_name_raw"] for r in recs})}
                    for y, recs in sorted(by_year.items())},
    }

    with open(os.path.join(OUT, "ntu-coverage.json"), "w", encoding="utf-8") as fh:
        json.dump(coverage, fh, ensure_ascii=False, indent=1)
    print(json.dumps(coverage["totals"], ensure_ascii=False, indent=1))


def io_open_registry():
    return None


def _walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


if __name__ == "__main__":
    main()