"""P5-L s1 zone retry (read-only)."""
from PIL import Image

img = Image.open(r"D:\落點\data\raw\official\114\apply-sieve\report\114_008.png")
OUT = r"D:\落點\data\research\p5l\strips\\"

jobs = [
    ("008062-s1b-3x", (1000, 338, 1700, 398)),
    ("008212-s1b-3x", (1000, 781, 1700, 841)),
    ("008362-s1b-3x", (1000, 1122, 1700, 1182)),
]
for name, box in jobs:
    c = img.crop(box)
    w, h = c.size
    c.resize((w * 3, h * 3), Image.LANCZOS).save(OUT + name + ".png")
    print(name, box)
