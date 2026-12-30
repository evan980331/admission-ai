"""P5-H-A dispute zooms (read-only)."""
from PIL import Image

img = Image.open(r"D:\落點\data\raw\official\114\apply-sieve\report\114_008.png")
img.crop((60, 781, 320, 841)).resize((260 * 3, 60 * 3), Image.LANCZOS).save(
    r"D:\落點\data\research\p5h\strips\008212-gender-3x.png")
img.crop((2400, 1630, 2828, 1690)).resize((428 * 2, 60 * 2), Image.LANCZOS).save(
    r"D:\落點\data\research\p5h\strips\008422-eq-2x.png")
print("ok")
