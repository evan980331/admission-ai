"""P5-H-A strip builder (read-only on source image).
Crops 12 sample row strips (anchor±30px, full width) at 1x and 2x into
data/research/p5h/strips/. Prints sha + boxes. Original untouched.
"""
import hashlib
import os

from PIL import Image

ROOT = r"D:\落點"
SRC = os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve", "report", "114_008.png")
OUT = os.path.join(ROOT, "data", "research", "p5h", "strips")
os.makedirs(OUT, exist_ok=True)

h = hashlib.sha256()
with open(SRC, "rb") as f:
    for ch in iter(lambda: f.read(1 << 20), b""):
        h.update(ch)
print("src_sha", h.hexdigest())

SAMPLES = ["008012", "008022", "008062", "008152", "008212", "008302",
           "008332", "008362", "008372", "008402", "008412", "008422"]
import json
cand = json.load(open(os.path.join(ROOT, "data", "raw", "official", "114", "apply-sieve",
                                    "report", "114_008.candidates.json"), encoding="utf-8"))
img = Image.open(SRC)
W, H = img.size
for code in SAMPLES:
    r = next(x for x in cand["rows"] if x["department_code"] == code)
    y0, y1 = max(0, r["anchor_y"] - 30), min(H, r["anchor_y"] + 30)
    strip = img.crop((0, y0, W, y1))
    strip.save(os.path.join(OUT, f"{code}-1x.png"))
    w, hh = strip.size
    strip.resize((w * 2, hh * 2), Image.LANCZOS).save(os.path.join(OUT, f"{code}-2x.png"))
    print(code, f"y[{y0},{y1}]", strip.size)
