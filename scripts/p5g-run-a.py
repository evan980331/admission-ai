"""P5-G pipeline A full run (run ONLY with the isolated p5g venv python).
img2table 2.0.0 + PaddleOCR 3.x adapter (lang=ch), official defaults:
implicit_rows/columns=False, borderless_tables=False, min_confidence=50.
Requires PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT=0 on this host (oneDNN/PIR executor
crash otherwise; documented runtime option, recorded in meta).
Usage: <venv-python> scripts/p5g-run-a.py <image.png> <outdir>
"""
import json
import os
import sys
import time

os.environ.setdefault("PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT", "0")

from img2table.document import Image as ImgDoc  # noqa: E402
from img2table.ocr import PaddleOCR  # noqa: E402

src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)
BORDERLESS = os.environ.get("P5G_BORDERLESS", "0") == "1"
meta = {"research_only": True, "pipeline": "A:img2table+PaddleOCR",
        "image": src, "params": {"lang": "ch", "implicit_rows": False,
        "implicit_columns": False, "borderless_tables": BORDERLESS, "min_confidence": 50,
        "MKLDNN": "disabled-via-PADDLE_PDX_ENABLE_MKLDNN_BYDEFAULT=0"}}

import img2table, paddleocr
import paddle as _paddle  # pip package 'paddlepaddle'
meta["versions"] = {"img2table": img2table.__version__ if hasattr(img2table, "__version__") else "?",
                    "paddleocr": paddleocr.__version__, "paddlepaddle": _paddle.__version__}

t0 = time.time()
ocr = PaddleOCR(lang="ch")
meta["ocr_init_s"] = round(time.time() - t0, 1)

doc = ImgDoc(src)
t0 = time.time()
tables = doc.extract_tables(ocr=ocr, implicit_rows=False, implicit_columns=False,
                            borderless_tables=BORDERLESS, min_confidence=50)
meta["extract_s"] = round(time.time() - t0, 1)
meta["num_tables"] = len(tables)

desc = []
for i, tb in enumerate(tables):
    df = tb.df
    df.to_csv(os.path.join(outdir, f"a-table{i}.csv"), index=False)
    df.to_json(os.path.join(outdir, f"a-table{i}.json"), orient="split", force_ascii=False, indent=1)
    cells = [c for row in tb.content.values() for c in row]
    spans = sum(1 for c in cells if getattr(c, "row_span", 1) != 1 or getattr(c, "col_span", 1) != 1)
    empt = int((df == "").sum().sum()) if df.size else 0
    try:
        bbox = [int(tb.bbox.x1), int(tb.bbox.y1), int(tb.bbox.x2), int(tb.bbox.y2)]
    except Exception:  # noqa: BLE001
        bbox = str(tb.bbox)[:120]
    desc.append({"index": i, "rows": int(df.shape[0]), "cols": int(df.shape[1]),
                 "bbox": bbox, "cells": len(cells), "spanned_cells": spans,
                 "empty_cells": empt, "title": tb.title,
                 "cell_attrs": sorted({a for c in cells[:5] for a in dir(c) if not a.startswith("_")})[:20]})
meta["tables"] = desc

t0 = time.time()
doc.to_xlsx(os.path.join(outdir, "a-native.xlsx"))
meta["xlsx_s"] = round(time.time() - t0, 1)
with open(os.path.join(outdir, "a-meta.json"), "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=1)
print(json.dumps({k: meta[k] for k in ("num_tables", "extract_s", "ocr_init_s")}, ensure_ascii=False))
print(json.dumps(desc, ensure_ascii=False)[:2000])
