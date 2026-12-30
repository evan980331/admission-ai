"""P5-M tail adjudication crops v2 (read-only, wider)."""
from PIL import Image

JOBS = [
    ("008382-tail2", "114_008.png", (1200, 1176, 2828, 1236), 2),
    ("008392-tail2", "114_008.png", (1200, 1209, 2828, 1269), 2),
    ("001462-tail2", "114_001.png", (900, 1666, 2008, 1726), 2),
    ("002492-tail2", "114_002.png", (1500, 3187, 2828, 3247), 2),
    ("002502-tail2", "114_002.png", (1500, 3495, 2828, 3555), 2),
]
for name, src, box, s in JOBS:
    img = Image.open(r"D:\落點\data\raw\official\114\apply-sieve\report\\" + src)
    c = img.crop(box)
    w, h = c.size
    c.resize((w * s, h * s), Image.LANCZOS).save(
        r"D:\落點\data\research\p5m\strips\\" + name + ".png")
    print(name, box)
