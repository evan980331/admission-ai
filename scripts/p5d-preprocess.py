"""P5-D preprocessing with preinstalled PIL only (research_only).

Variants:
  A : strip copy (no transform; control for strip-vs-full geometry)
  B : 2x upscale (LANCZOS)
  C : grayscale + autocontrast
  D : grayscale + autocontrast + fixed threshold binarization
  E : field-zone crop + 2x upscale (caller passes --crop x,y,w,h)

Inputs are never overwritten; outputs go to a caller-chosen directory
(default data/research/p5d, untracked experiment products).
Prints "<outpath> <sha256> <WxH>" per output.
"""
import argparse
import hashlib
import os
import sys

from PIL import Image, ImageOps


def sha_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def save(img, path):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    img.save(path)
    w, h = img.size
    print(f"{path} {sha_of(path)} {w}x{h}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="src", required=True)
    ap.add_argument("--outdir", default=os.path.join("data", "research", "p5d"))
    ap.add_argument("--name", required=True)
    ap.add_argument("--variant", required=True, choices=["A", "B", "C", "D", "E"])
    ap.add_argument("--crop", default="")  # x,y,w,h in source pixels (E only)
    ap.add_argument("--stripy", default="")  # y0,y1 full-width strip first (A-D)
    ap.add_argument("--threshold", type=int, default=150)  # D only
    args = ap.parse_args()

    img = Image.open(args.src)
    if args.stripy:
        y0, y1 = [int(v) for v in args.stripy.split(",")]
        w, _ = img.size
        img = img.crop((0, y0, w, y1))
    if args.variant == "A":
        out = img.copy()
    elif args.variant == "B":
        w, h = img.size
        out = img.resize((w * 2, h * 2), Image.LANCZOS)
    elif args.variant == "C":
        g = ImageOps.grayscale(img)
        out = ImageOps.autocontrast(g, cutoff=1)
    elif args.variant == "D":
        g = ImageOps.autocontrast(ImageOps.grayscale(img), cutoff=1)
        out = g.point(lambda v: 255 if v >= args.threshold else 0, mode="1").convert("L")
    elif args.variant == "E":
        if not args.crop:
            print("E requires --crop x,y,w,h", file=sys.stderr)
            sys.exit(2)
        x, y, w, h = [int(v) for v in args.crop.split(",")]
        out = img.crop((x, y, x + w, y + h))
        ow, oh = out.size
        out = out.resize((ow * 2, oh * 2), Image.LANCZOS)
    outpath = os.path.join(args.outdir, args.name + ".png")
    save(out, outpath)


if __name__ == "__main__":
    main()
