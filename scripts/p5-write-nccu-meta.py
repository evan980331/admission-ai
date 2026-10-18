#!/usr/bin/env python3
"""Write provenance sidecars for the acquired NCCU 招生情況統計表 PDFs."""
import hashlib
import json
import os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "university", "nccu")
INDEX = ("https://aca.nccu.edu.tw/zh/服務項目/招生資訊/"
         "歷年招生情況統計表")
HREF = {
    105: "/exam/105/stat/07_大學個人申請招生情況統計表(含繁星1050929.pdf",
    106: "/exam/106/stat/06a_106大學個人及繁星申請招生情況統計表綜網版.pdf",
    107: "/exam/107/stat/06all_107大學個人申請及繁星招生情況統計表.pdf",
    108: "/exam/108/stat/06a_網頁版_108大學個人申請招生情況統計表.pdf",
    110: "/exam/110/stat/06_110大學個人申請及繁星推薦招生情況統計表1100929.pdf",
    111: "/exam/111/stat/06_111大學繁星推薦申請入學招生情況統計表.pdf",
    112: "/exam/112/stat/06_112大學繁星推薦申請入學招生情況統計表.pdf",
    113: "/exam/113/stat/06_113大學繁星推薦及申請入學招生情況統計表.pdf",
    114: "/exam/114/stat/06_114大學繁星推薦及申請入學招生情況統計表.pdf",
    115: "/exam/115/stat/06_115大學繁星推薦、申請入學招生情況統計表.pdf",
}

out = []
for year in sorted(HREF):
    path = os.path.join(RAW, f"06_{year}_application_stars_stats.pdf")
    if not os.path.exists(path):
        continue
    meta_path = path + ".meta.json"
    if os.path.exists(meta_path):
        continue
    data = open(path, "rb").read()
    meta = {
        "source_name": f"nccu-{year}-admission-stats",
        "source_type": "university",
        "institution": "國立政治大學 教務處",
        "document_title": f"{year}學年度大學申請入學(暨繁星推薦)招生情況統計表",
        "document_page": INDEX,
        "source_url": "https://aca.nccu.edu.tw" + HREF[year],
        "academic_year": str(year),
        "admission_channels_in_file": ["application", "stars"],
        "retrieval_method": "browser_download",
        "retrieved_at": datetime.fromtimestamp(os.stat(path).st_mtime, tz=timezone.utc)
                          .strftime("%Y-%m-%dT%H:%M:%SZ"),
        "retrieved_at_basis": "file mtime in workdir (UTC)",
        "sha256": hashlib.sha256(data).hexdigest(),
        "byte_size": len(data),
        "format": "pdf",
        "robots_status": "aca.nccu.edu.tw/robots.txt not checked in this batch; "
                         "downloaded via the official index page only",
        "authorization_status": "public_official_statistics_page",
        "human_verified": False,
        "verified_by": None,
        "verified_at": None,
        "notes": "Batch 2. Department-level APPLICATION results. Column meanings are "
                 "derived from an arithmetic identity, not read from the header; "
                 "unmapped columns keep their raw text.",
    }
    with open(meta_path, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=1)
    out.append({"year": year, "sha256": meta["sha256"], "bytes": meta["byte_size"]})

print(json.dumps(out, ensure_ascii=False, indent=1))