#!/usr/bin/env python3
"""Write provenance sidecars for the acquired NCHU yearly workbooks.

One sidecar per file, real values only (sha256 / size / mtime-derived
retrieved_at). Never invents a timestamp or hash.
"""
import hashlib
import json
import os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "nchu")
PAGE = "http://www.oaa.nchu.edu.tw/zh-tw/recruit-download/download-list.107"
HASHES = {
    115: "180efe257dbeb1567bb55167cc31169ff0a40235",
    114: "8a17a970db268cfb5ec74153257b8c70e3c5621e",
    113: "449a76bbfb3e3b5996bde05e44d35dd410082dce",
    112: "652d25168f77def1fcc95efe078c54519dc26c95",
    111: "99d82abdf4f563fd79eb03d69ad1af7d1c019e48",
    110: "f53f0c5293f93a33023e422a86eeb716e8633da8",
    109: "8cf83bf15f64c125d5c2bc8a2813b690fa1458fa",
    108: "ed7adf271ad500115e8140f0ea7546b87dfd34e1",
    107: "d73e36fb9e2e9c1e71c2ec070f7aa25a27128e5f",
    106: "ad3d72ed366d22cdbe12b0d3166c4d7995a248c4",
}

written = []
for year in range(106, 116):
    path = os.path.join(RAW, f"S4-B{year}_selection_stats.xlsx")
    if not os.path.exists(path):
        continue
    meta_path = path + ".meta.json"
    if os.path.exists(meta_path):
        continue
    data = open(path, "rb").read()
    stat = os.stat(path)
    meta = {
        "source_name": f"nchu-{year}-selection-stats",
        "source_type": "university",
        "institution": "國立中興大學 教務處 招生組",
        "document_title": f"S4-B{year}學年度大學甄選入學資料統計",
        "document_page": PAGE,
        "source_url": f"http://www.oaa.nchu.edu.tw/_run.php?work=down&file={HASHES[year]}.xlsx",
        "academic_year": str(year),
        "admission_channels_in_file": ["application", "stars", "distribution"],
        "retrieval_method": "browser_download",
        "retrieved_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "retrieved_at_basis": "file mtime in workdir (UTC)",
        "sha256": hashlib.sha256(data).hexdigest(),
        "byte_size": len(data),
        "format": "xlsx",
        "robots_status": "oaa.nchu.edu.tw/robots.txt not found (returns homepage) — no robots directives",
        "authorization_status": "public_official_statistics_page",
        "human_verified": False,
        "verified_by": None,
        "verified_at": None,
        "notes": "Mixed workbook: application stage-1 results, stage-1 cut grades, screening rules, application outcomes and stars outcomes. Sheets are typed by title; nothing is merged across types.",
    }
    with open(meta_path, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=1)
    written.append({"year": year, "sha256": meta["sha256"], "bytes": meta["byte_size"], "retrieved_at": meta["retrieved_at"]})

print(json.dumps(written, ensure_ascii=False, indent=1))