"""P5-L dispute zooms (read-only). s1 zones at 3x + 008422 tail with page context."""
from PIL import Image

img = Image.open(r"D:\落點\data\raw\official\114\apply-sieve\report\114_008.png")
OUT = r"D:\落點\data\research\p5l\strips\\"
import os
os.makedirs(OUT, exist_ok=True)

jobs = [
    ("008062-s1-3x", (1500, 338, 2450, 398), 3),
    ("008212-s1-3x", (1500, 781, 2450, 841), 3),
    ("008362-s1-3x", (1500, 1122, 2450, 1182), 3),
    ("008422-tail-ctx", (0, 1600, 2828, 1760), 1),
]
for name, box, scale in jobs:
    c = img.crop(box)
    w, h = c.size
    c.resize((w * scale, h * scale), Image.LANCZOS).save(OUT + name + ".png")
    print(name, box, "->", (w * scale, h * scale))
