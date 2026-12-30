"""P5-L eq zoom (read-only)."""
from PIL import Image

img = Image.open(r"D:\落點\data\raw\official\114\apply-sieve\report\114_008.png")
c = img.crop((2550, 1630, 2828, 1690))
w, h = c.size
c.resize((w * 3, h * 3), Image.LANCZOS).save(
    r"D:\落點\data\research\p5l\strips\008422-eq-3x.png")
print("ok")
