"""P5-G pipeline A smoke (run ONLY with the isolated p5g venv python).
img2table 2.0.0 + PaddleOCR 3.x adapter, lang=ch, official defaults otherwise.
Usage: <venv-python> scripts/p5g-a-smoke.py <image.png> <outdir>
"""
import json
import sys
import time

t0 = time.time()
from img2table.document import Image as ImgDoc
from img2table.ocr import PaddleOCR

print("imports_ok", round(time.time() - t0, 1), flush=True)
src, outdir = sys.argv[1], sys.argv[2]

t0 = time.time()
ocr = PaddleOCR(lang="ch")
print("ocr_init_s", round(time.time() - t0, 1), flush=True)

doc = ImgDoc(src)
t0 = time.time()
tables = doc.extract_tables(ocr=ocr, implicit_rows=False, implicit_columns=False,
                            borderless_tables=False, min_confidence=50)
print("extract_s", round(time.time() - t0, 1), flush=True)
print("num_tables", len(tables))
for i, tb in enumerate(tables):
    print(f"table{i} rows={tb.nb_rows} cols={tb.nb_columns}")
    print(f"table{i} bbox={tb.bbox}")
with open(f"{outdir}/smoke.json", "w", encoding="utf-8") as f:
    json.dump({"tables": len(tables)}, f)
